import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../motion/LateralidadeService';
import { BiomechanicsSessionCollector } from '../../tracking/BiomechanicsSessionCollector';
import type { SessionBiomechanicsSummary } from '../../tracking/BiomechanicsSessionCollector';
import { SoundManager } from '../reach-stars/SoundManager';
import type {
  BallMotionMode,
  BallSpeed,
  CompletionStrategy,
  DynamicTarget,
  GameCompletionSummary,
  GameObserver,
  GameSpecification,
  GameStatus,
  MovementRuleStrategy,
  RuntimeMetrics,
  RuntimeStateSnapshot,
  ScoreResult,
  ScoringStrategy,
  SpawnContext,
  TargetHitEvent,
  TargetSpawnStrategy,
  WrongLimbAttemptEvent,
} from './types';
import { MetricsCollectorObserver } from './observers/MetricsCollectorObserver';
import { AdaptiveDifficultyController } from './AdaptiveDifficultyController';
import {
  attachSoccerMotion,
  createGoalkeeperCatchEffect,
  createGoalkeeperMissEffect,
  createKickToGoalEffect,
  getSoccerRole,
  getSoccerTargetMotion,
  isSoccerGameSpec,
  stepSoccerAnimationEffects,
  stepSoccerTargetMotion,
  type SoccerAnimationEffect,
} from './soccer/SoccerMotionEngine';
import {
  renderSoccerAnimationEffects,
  renderSoccerTargetPrePass,
} from './soccer/SoccerVisualRenderer';

interface VisualParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  color: string;
  size: number;
  life: number;
}

interface VisualShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface FloatingScoreText {
  x: number;
  y: number;
  text: string;
  color: string;
  alpha: number;
  vy: number;
}

export class GameRuntime {
  private spec: GameSpecification;
  private status: GameStatus = 'IDLE';
  private activeTargets: DynamicTarget[] = [];
  private score = 0;
  private combo = 0;
  private lastHitTime = 0;
  private startTime = 0;
  private collisionMargin: number;
  private spawnGraceMs: number;
  private hitCooldownMs: number;
  private requiredHitFrames: number;
  private lastHitPoint: { x: number; y: number } | null = null;
  private lastLandmarks: NormalizedLandmark[] = [];
  private lastRenderTimestamp: number = Date.now();
  private lastUpdateTimestampMs: number = 0;
  private soccerEffects: SoccerAnimationEffect[] = [];

  private spawnStrategy: TargetSpawnStrategy;
  private movementRule: MovementRuleStrategy;
  private scoringStrategy: ScoringStrategy;
  private completionStrategy: CompletionStrategy;

  private observers: GameObserver[] = [];
  private metricsCollector: MetricsCollectorObserver;
  private biomechanicsCollector = new BiomechanicsSessionCollector();
  private ddaController = new AdaptiveDifficultyController();
  private ddaEnabled = false;
  private spawnCounter = 0;
  private trunkTiltStartMs: number | null = null;
  private lastTrunkAlertMs = 0;
  private pausedAt = 0;
  private soundManager: SoundManager;
  private lastWrongLimbWarningMs = 0;

  // Visual Effects
  private particles: VisualParticle[] = [];
  private shockwaves: VisualShockwave[] = [];
  private floatingTexts: FloatingScoreText[] = [];

  constructor(
    spec: GameSpecification,
    spawnStrategy: TargetSpawnStrategy,
    movementRule: MovementRuleStrategy,
    scoringStrategy: ScoringStrategy,
    completionStrategy: CompletionStrategy
  ) {
    this.spec = spec;
    this.ddaEnabled = Boolean(spec.enableAdaptiveDifficulty);
    this.spawnStrategy = spawnStrategy;
    this.movementRule = movementRule;
    this.scoringStrategy = scoringStrategy;
    this.completionStrategy = completionStrategy;
    this.collisionMargin = spec.margin ?? 0.028;
    this.spawnGraceMs = spec.spawnGraceMs ?? 450;
    this.hitCooldownMs = spec.hitCooldownMs ?? 450;
    this.requiredHitFrames = Math.max(1, spec.requiredHitFrames ?? 2);
    this.soundManager = new SoundManager({ volume: 0.55 });

    this.metricsCollector = new MetricsCollectorObserver(spec.targets, spec.duration);
    this.addObserver(this.metricsCollector);
  }

  public isAdaptiveDifficultyEnabled(): boolean {
    return this.ddaEnabled;
  }

  public setAdaptiveDifficultyEnabled(enabled: boolean): void {
    this.ddaEnabled = enabled;
    if (!enabled) {
      this.ddaController.reset();
      this.metricsCollector.setDdaLevel(0);
    } else {
      this.metricsCollector.setDdaLevel(this.ddaController.getLevel());
    }
  }

  public getDdaLevel(): number {
    return this.ddaEnabled ? this.ddaController.getLevel() : 0;
  }

  public getBallMotionMode(): BallMotionMode {
    return this.spec.ballMotionMode ?? 'static';
  }

  public setBallMotionMode(mode: BallMotionMode): void {
    this.spec = { ...this.spec, ballMotionMode: mode };
    if (!isSoccerGameSpec(this.spec)) return;

    const lateralidade = LateralidadeService.getInstance();
    for (const target of this.activeTargets) {
      if (!target.active) continue;
      const bounds = lateralidade.getBodyRelativeTargetBounds(
        target.targetLimb ?? 'both',
        target.targetSegment === 'lower',
        this.lastLandmarks
      );
      attachSoccerMotion(target, this.spec, bounds);
    }
  }

  public getBallSpeed(): BallSpeed {
    return this.spec.ballSpeed ?? 'normal';
  }

  public setBallSpeed(speed: BallSpeed): void {
    this.spec = { ...this.spec, ballSpeed: speed };
    if (!isSoccerGameSpec(this.spec) || this.spec.ballMotionMode !== 'moving') return;

    const lateralidade = LateralidadeService.getInstance();
    for (const target of this.activeTargets) {
      if (!target.active) continue;
      const bounds = lateralidade.getBodyRelativeTargetBounds(
        target.targetLimb ?? 'both',
        target.targetSegment === 'lower',
        this.lastLandmarks
      );
      attachSoccerMotion(target, this.spec, bounds);
    }
  }

  public getActiveSoccerEffects(): readonly SoccerAnimationEffect[] {
    return this.soccerEffects;
  }

  // ==========================================
  // OBSERVER MANAGEMENT
  // ==========================================

  public addObserver(observer: GameObserver): void {
    if (!this.observers.includes(observer)) {
      this.observers.push(observer);
    }
  }

  public removeObserver(observer: GameObserver): void {
    this.observers = this.observers.filter((obs) => obs !== observer);
  }

  private notifyObservers(fn: (obs: GameObserver) => void): void {
    for (const observer of this.observers) {
      try {
        fn(observer);
      } catch (err) {
        console.error('Error in GameObserver notification:', err);
      }
    }
  }

  // ==========================================
  // CONTROLE DE CICLO DE VIDA DO JOGO
  // ==========================================

  public start(startTime = Date.now()): void {
    this.status = 'RUNNING';
    this.startTime = startTime;
    this.pausedAt = 0;
    this.lastRenderTimestamp = startTime;
    this.lastUpdateTimestampMs = startTime;
    this.score = 0;
    this.combo = 0;
    this.lastHitTime = 0;
    this.lastWrongLimbWarningMs = 0;
    this.lastHitPoint = null;
    this.lastLandmarks = [];
    this.activeTargets = [];
    this.soccerEffects = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.spawnCounter = 0;
    this.trunkTiltStartMs = null;
    this.lastTrunkAlertMs = 0;
    this.ddaController.reset();
    this.metricsCollector.setDdaLevel(0);
    this.biomechanicsCollector.reset();

    this.notifyObservers((obs) => obs.onGameStart?.(this.getSnapshot()));

    // Spawna o primeiro alvo
    this.spawnNextTarget(startTime, this.lastLandmarks);
  }

  public pause(timestampMs = Date.now()): void {
    if (this.status === 'RUNNING') {
      this.status = 'PAUSED';
      this.pausedAt = timestampMs;
      this.notifyObservers((obs) => obs.onGamePause?.(timestampMs));
    }
  }

  public resume(timestampMs = Date.now()): void {
    if (this.status === 'PAUSED') {
      const pausedDelta = this.pausedAt > 0 ? Math.max(0, timestampMs - this.pausedAt) : 0;
      if (pausedDelta > 0) {
        for (const target of this.activeTargets) {
          target.spawnTime += pausedDelta;
          if (target.armedAt !== undefined) {
            target.armedAt += pausedDelta;
          }
          if (target.expiresAt !== undefined) {
            target.expiresAt += pausedDelta;
          }
        }
        if (this.lastHitTime > 0) {
          this.lastHitTime += pausedDelta;
        }
      }
      this.pausedAt = 0;
      this.lastUpdateTimestampMs = timestampMs;
      this.status = 'RUNNING';
      this.notifyObservers((obs) => obs.onGameResume?.(timestampMs));
    }
  }

  public reset(): void {
    this.status = 'IDLE';
    this.pausedAt = 0;
    this.score = 0;
    this.combo = 0;
    this.lastHitTime = 0;
    this.lastUpdateTimestampMs = 0;
    this.lastWrongLimbWarningMs = 0;
    this.lastHitPoint = null;
    this.lastLandmarks = [];
    this.activeTargets = [];
    this.soccerEffects = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.spawnCounter = 0;
    this.trunkTiltStartMs = null;
    this.lastTrunkAlertMs = 0;
    this.ddaController.reset();
    this.metricsCollector.setDdaLevel(0);
    this.biomechanicsCollector.reset();
  }

  public stop(timestampMs = Date.now()): GameCompletionSummary {
    this.status = 'COMPLETED';
    this.pausedAt = 0;
    this.metricsCollector.onGameComplete(timestampMs);
    const summary = this.metricsCollector.getSummary(
      this.spec,
      this.biomechanicsCollector.getSummary()
    );
    this.notifyObservers((obs) => obs.onGameComplete?.(summary));
    return summary;
  }

  public getBiomechanicsSummary(): SessionBiomechanicsSummary {
    return this.biomechanicsCollector.getSummary();
  }

  // ==========================================
  // SPAWN E GESTÃO DE ALVOS
  // ==========================================

  private extractAvoidLimbs(landmarks?: NormalizedLandmark[]): Array<{ x: number; y: number }> {
    if (!landmarks || landmarks.length < 21) return [];

    const lateralidade = LateralidadeService.getInstance();
    const points: Array<{ x: number; y: number }> = [];
    const limbs = [
      lateralidade.getHandPoint(landmarks, 'right', 0.35),
      lateralidade.getHandPoint(landmarks, 'left', 0.35),
      ...(landmarks.length >= 33
        ? [
            lateralidade.getFootPoint(landmarks, 'right', 0.35),
            lateralidade.getFootPoint(landmarks, 'left', 0.35),
          ]
        : []),
    ];

    for (const limb of limbs) {
      if (!limb) continue;
      points.push({ x: limb.x, y: limb.y }, ...limb.keyPoints.slice(0, 2));
    }

    return points;
  }

  private spawnNextTarget(timestampMs = Date.now(), landmarks?: NormalizedLandmark[]): void {
    const metrics = this.getMetrics();
    if (metrics.targetsHit >= this.spec.targets) {
      return;
    }

    const effectiveLandmarks = landmarks ?? this.lastLandmarks;
    const ddaMods = this.ddaEnabled ? this.ddaController.getModifiers() : null;
    const spawnIndex = this.spawnCounter;
    this.spawnCounter += 1;

    const spawnContext: SpawnContext = {
      landmarks: effectiveLandmarks,
      lastHitPoint: this.lastHitPoint,
      avoidLimbs: this.extractAvoidLimbs(effectiveLandmarks),
      spawnIndex,
      ...(ddaMods
        ? {
            ddaRadiusMultiplier: ddaMods.radiusMultiplier,
            ddaBoundsExpansion: ddaMods.boundsExpansion,
          }
        : {}),
    };

    const newTarget = this.spawnStrategy.spawn(
      this.spec,
      this.activeTargets,
      timestampMs,
      spawnContext
    );

    if (newTarget.armedAt === undefined) {
      newTarget.armedAt = newTarget.spawnTime + this.spawnGraceMs;
    }
    if (newTarget.hitConfirmFrames === undefined) {
      newTarget.hitConfirmFrames = 0;
    }

    if (isSoccerGameSpec(this.spec) && this.spec.ballMotionMode === 'moving') {
      const bounds = LateralidadeService.getInstance().getBodyRelativeTargetBounds(
        newTarget.targetLimb ?? 'both',
        newTarget.targetSegment === 'lower',
        effectiveLandmarks
      );
      const effectiveSpeed =
        ddaMods && ddaMods.level >= 2
          ? 'fast'
          : ddaMods && ddaMods.level <= -2
            ? 'slow'
            : this.spec.ballSpeed;
      attachSoccerMotion(newTarget, { ...this.spec, ballSpeed: effectiveSpeed }, bounds);
    }

    if (!newTarget.blockedUntilCleared && effectiveLandmarks.length >= 21) {
      const immediateOverlap = this.movementRule.validate(
        newTarget,
        effectiveLandmarks,
        this.collisionMargin + 0.035
      );
      if (immediateOverlap.hasHit || immediateOverlap.wrongLimbHit) {
        newTarget.blockedUntilCleared = true;
      }
    }

    this.activeTargets.push(newTarget);
    this.biomechanicsCollector.onTargetSpawned(
      newTarget.targetLimb ?? 'both',
      newTarget.targetSegment === 'lower' ? 'lower' : 'upper'
    );
    this.notifyObservers((obs) => obs.onTargetSpawned?.(newTarget));
  }

  // ==========================================
  // ATUALIZAÇÃO DO MOTOR (FRAME LOOP)
  // ==========================================

  public update(
    landmarks: NormalizedLandmark[],
    timestampMs = Date.now(),
    poseMeta?: { worldLandmarks?: Landmark[]; rawLandmarks?: NormalizedLandmark[] }
  ): void {
    this.lastLandmarks = landmarks;
    this.lastRenderTimestamp = timestampMs;

    const dtMs =
      this.lastUpdateTimestampMs > 0
        ? Math.max(0, Math.min(timestampMs - this.lastUpdateTimestampMs, 250))
        : 16.6;
    this.lastUpdateTimestampMs = timestampMs;

    if (this.soccerEffects.length > 0) {
      const lateralidade = LateralidadeService.getInstance();
      const liveHands =
        landmarks.length >= 21
          ? {
              right: lateralidade.getHandPoint(landmarks, 'right', 0.35),
              left: lateralidade.getHandPoint(landmarks, 'left', 0.35),
            }
          : undefined;
      this.soccerEffects = stepSoccerAnimationEffects(this.soccerEffects, dtMs, liveHands);
    }

    if (this.status !== 'RUNNING') {
      this.updateVisualEffects();
      return;
    }

    // Telemetria biomecânica real contínua (ROM 3D, compensação de tronco, trajetória e tremor)
    const activeTargetSeg = this.activeTargets[0]?.targetSegment;
    const activeSegment: 'upper' | 'lower' =
      activeTargetSeg === 'lower' ||
      this.spec.bodySegment === 'lower_limbs' ||
      this.spec.posture === 'standing' ||
      this.spec.posture === 'em_pe'
        ? 'lower'
        : 'upper';
    this.biomechanicsCollector.update(
      landmarks,
      poseMeta?.worldLandmarks,
      poseMeta?.rawLandmarks,
      timestampMs,
      activeSegment
    );

    // Alerta contínuo de compensação lateral de tronco (> 14° sustentado por >= 700ms)
    const trunkTiltDeg = this.biomechanicsCollector.getCurrentTrunkTiltDeg();
    if (trunkTiltDeg > 14) {
      if (this.trunkTiltStartMs === null) {
        this.trunkTiltStartMs = timestampMs;
      } else if (
        timestampMs - this.trunkTiltStartMs >= 700 &&
        timestampMs - this.lastTrunkAlertMs >= 7000
      ) {
        this.lastTrunkAlertMs = timestampMs;
        const roundedTilt = Math.round(trunkTiltDeg);
        this.notifyObservers((obs) => obs.onTrunkCompensation?.(roundedTilt, timestampMs));
      }
    } else if (trunkTiltDeg <= 12) {
      this.trunkTiltStartMs = null;
    }

    // 1. Garante que haja alvos ativos se a meta não foi alcançada
    const currentMetrics = this.getMetrics();
    if (this.activeTargets.length === 0 && currentMetrics.targetsHit < this.spec.targets) {
      this.spawnNextTarget(timestampMs, landmarks);
    }

    // 2. Valida colisões e regras de movimento nos alvos ativos
    const inGlobalCooldown =
      this.lastHitTime > 0 && timestampMs - this.lastHitTime < this.hitCooldownMs;

    for (let i = this.activeTargets.length - 1; i >= 0; i--) {
      const target = this.activeTargets[i];
      if (!target.active) continue;

      // Anima pulsação do alvo e decaimento do alerta visual de membro incorreto
      target.pulsePhase = (target.pulsePhase + 0.05) % (Math.PI * 2);
      if (target.wrongHitFlash && target.wrongHitFlash > 0) {
        target.wrongHitFlash = Math.max(0, target.wrongHitFlash - 0.05);
      }

      // Alvo inibitório No-Go expirado com sucesso -> recompensa controle inibitório
      if (target.isNoGo && target.expiresAt && timestampMs >= target.expiresAt) {
        const bonusPts = 50;
        this.score += bonusPts;
        target.active = false;
        this.activeTargets.splice(i, 1);
        this.soundManager.playStarCollect(false, 1);
        this.floatingTexts.push({
          x: target.x,
          y: Math.max(0.08, target.y - 0.03),
          text: `✓ INIBIÇÃO +${bonusPts}`,
          color: '#34d399',
          alpha: 1.0,
          vy: -0.0014,
        });
        this.notifyObservers((obs) => obs.onNoGoInhibited?.(target, bonusPts, timestampMs));
        this.notifyObservers((obs) => obs.onScoreUpdated?.(this.score, bonusPts, this.combo));
        if (currentMetrics.targetsHit < this.spec.targets) {
          this.spawnNextTarget(timestampMs, landmarks);
        }
        continue;
      }

      // Atualiza física da bola (Goleiro em trajetória ou Chute rolando no quadrante)
      const motionState = stepSoccerTargetMotion(target, dtMs, timestampMs);
      if (motionState === 'missed') {
        this.soccerEffects.push(createGoalkeeperMissEffect(target));
        this.biomechanicsCollector.recordTargetAttempt({ x: target.x, y: target.y });
        if (this.ddaEnabled) {
          this.ddaController.recordErrorOrMiss();
          this.metricsCollector.setDdaLevel(this.ddaController.getLevel());
        }
        target.active = false;
        this.activeTargets.splice(i, 1);
        this.combo = 0;
        if (currentMetrics.targetsHit < this.spec.targets) {
          this.spawnNextTarget(timestampMs, landmarks);
        }
        continue;
      }

      const validation = this.movementRule.validate(target, landmarks, this.collisionMargin);

      // Passo 1: Carência de armamento pós-spawn (evita pontuação acidental ao surgir)
      const armedAt = target.armedAt ?? target.spawnTime + this.spawnGraceMs;
      if (timestampMs < armedAt) {
        target.hitConfirmFrames = 0;
        continue;
      }

      // Passo 2: Trava anti-camping (se surgiu encostando em algum membro, exige afastamento prévio)
      if (target.blockedUntilCleared) {
        const clearCheck = this.movementRule.validate(
          target,
          landmarks,
          this.collisionMargin + 0.035
        );
        if (!clearCheck.hasHit && !clearCheck.wrongLimbHit) {
          target.blockedUntilCleared = false;
        } else {
          target.hitConfirmFrames = 0;
          continue;
        }
      }

      // Passo 3: Cooldown global entre pontuações consecutivas
      if (inGlobalCooldown) {
        target.hitConfirmFrames = 0;
        continue;
      }

      // Passo 3.5: Alvo inibitório Go / No-Go — tocar gera erro de falso alarme
      if (target.isNoGo) {
        if ((validation.hasHit || validation.wrongLimbHit) && validation.hitPoint) {
          target.hitConfirmFrames = (target.hitConfirmFrames ?? 0) + 1;
          if (target.hitConfirmFrames < this.requiredHitFrames) {
            continue;
          }
          target.active = false;
          this.activeTargets.splice(i, 1);
          this.combo = 0;
          if (this.ddaEnabled) {
            this.ddaController.recordErrorOrMiss();
            this.metricsCollector.setDdaLevel(this.ddaController.getLevel());
          }
          this.biomechanicsCollector.recordTargetAttempt({ x: target.x, y: target.y });
          this.soundManager.playWrongLimbFeedback();
          this.floatingTexts.push({
            x: target.x,
            y: Math.max(0.08, target.y - 0.04),
            text: '✕ NÃO TOQUE!',
            color: '#f87171',
            alpha: 1.0,
            vy: -0.0014,
          });
          this.notifyObservers((obs) => obs.onNoGoError?.(target, timestampMs));
          if (currentMetrics.targetsHit < this.spec.targets) {
            this.spawnNextTarget(timestampMs, landmarks);
          }
          break;
        } else {
          target.hitConfirmFrames = 0;
          continue;
        }
      }

      // Passo 4: Bloqueio de membro incorreto ou confirmação de estabilidade / isometria / trajeto
      if (validation.wrongLimbHit && validation.hitPoint) {
        // Membro incorreto tocou o alvo: zera confirmação, BLOQUEIA pontuação e exibe feedback educativo!
        target.hitConfirmFrames = 0;
        if (target.mechanic === 'hold') {
          target.holdAccumulatedMs = 0;
          target.holdProgress = 0;
        }
        target.wrongHitFlash = 1.0;

        if (timestampMs - this.lastWrongLimbWarningMs > 900) {
          this.lastWrongLimbWarningMs = timestampMs;
          this.combo = 0;
          if (this.ddaEnabled) {
            this.ddaController.recordErrorOrMiss();
            this.metricsCollector.setDdaLevel(this.ddaController.getLevel());
          }
          this.biomechanicsCollector.recordTargetAttempt({ x: target.x, y: target.y });

          const expectedLabel =
            validation.expectedLimbLabel ??
            (target.targetLimb === 'right' ? 'MÃO DIREITA' : 'MÃO ESQUERDA');

          this.soundManager.playWrongLimbFeedback();
          this.floatingTexts.push({
            x: target.x,
            y: Math.max(0.08, target.y - 0.06),
            text: `✗ Use ${expectedLabel}!`,
            color: '#f87171',
            alpha: 1.0,
            vy: -0.0012,
          });

          const wrongEvent: WrongLimbAttemptEvent = {
            target,
            attemptedLimb: validation.handType ?? 'unknown',
            expectedLimbLabel: expectedLabel,
            hitPoint: validation.hitPoint,
            timestamp: timestampMs,
          };
          this.notifyObservers((obs) => obs.onWrongLimbAttempt?.(wrongEvent));
        }
      } else if (
        validation.hasHit &&
        validation.isCorrectLimb &&
        validation.hitPoint &&
        validation.handType
      ) {
        if (target.mechanic === 'hold') {
          const holdTargetMs = Math.max(250, target.holdDurationMs ?? 1800);
          target.holdAccumulatedMs = (target.holdAccumulatedMs ?? 0) + dtMs;
          target.holdProgress = Math.min(1, target.holdAccumulatedMs / holdTargetMs);
          if (target.holdProgress < 1) {
            continue;
          }
        } else {
          target.hitConfirmFrames = (target.hitConfirmFrames ?? 0) + 1;
          if (target.hitConfirmFrames < this.requiredHitFrames) {
            continue;
          }
        }

        // Mecânica Trajeto Guiado (Path Tracing): avança waypoint até concluir a constelação
        if (target.mechanic === 'trace' && target.traceWaypoints && target.traceWaypoints.length > 0) {
          const currIdx = target.traceWaypoints.findIndex((wp) => !wp.reached);
          if (currIdx >= 0) {
            target.traceWaypoints[currIdx].reached = true;
            const nextWp = target.traceWaypoints.find((wp) => !wp.reached);
            if (nextWp) {
              target.x = nextWp.x;
              target.y = nextWp.y;
              target.hitConfirmFrames = 0;
              target.armedAt = timestampMs + 100;
              this.soundManager.playPianoNote(Math.min(3, currIdx) as 0 | 1 | 2 | 3);
              this.shockwaves.push({
                x: validation.hitPoint.x,
                y: validation.hitPoint.y,
                radius: 0.01,
                maxRadius: 0.08,
                alpha: 0.85,
                color: '#34d399',
              });
              continue;
            }
          }
        }

        target.active = false;
        this.activeTargets.splice(i, 1);

        const reactionTimeMs = Math.max(50, timestampMs - target.spawnTime);

        const hitEvent: TargetHitEvent = {
          target,
          hitPoint: validation.hitPoint,
          handType: validation.handType,
          timestamp: timestampMs,
          reactionTimeMs,
          isCorrectLimb: true,
        };

        const scoreResult = this.scoringStrategy.calculate(
          hitEvent,
          this.score,
          this.combo,
          this.lastHitTime
        );

        this.score = scoreResult.totalScore;
        this.combo = scoreResult.comboCount;
        this.lastHitTime = timestampMs;
        this.lastHitPoint = { x: target.x, y: target.y };

        if (this.ddaEnabled) {
          this.ddaController.recordHit(reactionTimeMs);
          this.metricsCollector.setDdaLevel(this.ddaController.getLevel());
        }

        const soccerMoving = isSoccerGameSpec(this.spec) && this.spec.ballMotionMode === 'moving';
        if (soccerMoving) {
          if (getSoccerRole(this.spec) === 'goalkeeper') {
            this.soundManager.playGoalkeeperCatch(this.combo);
            this.soccerEffects.push(
              createGoalkeeperCatchEffect(
                target,
                validation.hitPoint,
                validation.handType,
                scoreResult.pointsAdded
              )
            );
          } else {
            this.soundManager.playSoccerKick(this.combo);
            this.soccerEffects.push(
              createKickToGoalEffect(target, validation.hitPoint, scoreResult.pointsAdded)
            );
          }
        } else {
          this.soundManager.playStarCollect(
            target.type === 'gem' || target.type === 'soccer',
            this.combo
          );
        }

        this.createHitEffects(validation.hitPoint.x, validation.hitPoint.y, scoreResult);
        this.biomechanicsCollector.recordTargetHit(hitEvent.handType, reactionTimeMs, {
          x: target.x,
          y: target.y,
        });
        this.notifyObservers((obs) => obs.onTargetHit?.(hitEvent, scoreResult));
        this.notifyObservers((obs) =>
          obs.onScoreUpdated?.(this.score, scoreResult.pointsAdded, this.combo)
        );

        if (currentMetrics.targetsHit + 1 < this.spec.targets) {
          this.spawnNextTarget(timestampMs, landmarks);
        }

        // Máximo de 1 alvo pontuado por frame para evitar bursts acidentais
        break;
      } else {
        target.hitConfirmFrames = 0;
        if (target.mechanic === 'hold' && target.holdAccumulatedMs && target.holdAccumulatedMs > 0) {
          const holdTargetMs = Math.max(250, target.holdDurationMs ?? 1800);
          target.holdAccumulatedMs = Math.max(0, target.holdAccumulatedMs - dtMs * 1.5);
          target.holdProgress = Math.min(1, target.holdAccumulatedMs / holdTargetMs);
        }
      }
    }

    // 3. Atualiza efeitos visuais
    this.updateVisualEffects();

    // 4. Checa condição de término (CompletionStrategy)
    const updatedMetrics = this.getMetrics();
    const completionStatus = this.completionStrategy.isCompleted(updatedMetrics, this.spec);

    if (completionStatus.completed) {
      this.stop();
    } else {
      this.notifyObservers((obs) => obs.onMetricsUpdated?.(updatedMetrics));
    }
  }

  // ==========================================
  // EFEITOS VISUAIS E ANIMAÇÕES
  // ==========================================

  private createHitEffects(normX: number, normY: number, scoreResult: ScoreResult): void {
    const colors = ['#f59e0b', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6'];
    const particleCount = 20;

    for (let i = 0; i < particleCount; i++) {
      const angle = (Math.PI * 2 * i) / particleCount + (Math.random() - 0.5) * 0.5;
      const speed = 0.002 + Math.random() * 0.005;
      this.particles.push({
        x: normX,
        y: normY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1.0,
        color: colors[i % colors.length],
        size: 3 + Math.random() * 5,
        life: 1.0,
      });
    }

    this.shockwaves.push({
      x: normX,
      y: normY,
      radius: 0.01,
      maxRadius: 0.12,
      alpha: 0.9,
      color: '#fbbf24',
    });

    const comboText = scoreResult.comboCount > 2 ? ` 🔥 x${scoreResult.multiplier}` : '';
    this.floatingTexts.push({
      x: normX,
      y: normY - 0.03,
      text: `+${scoreResult.pointsAdded}${comboText}`,
      color: scoreResult.comboCount > 3 ? '#ec4899' : '#fbbf24',
      alpha: 1.0,
      vy: -0.0015,
    });
  }

  private updateVisualEffects(): void {
    // Partículas
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.035;
      p.alpha = Math.max(0, p.life);
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += 0.005;
      sw.alpha -= 0.04;
      if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Floating text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy;
      ft.alpha -= 0.025;
      if (ft.alpha <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  // ==========================================
  // RENDERIZAÇÃO EM CANVAS (60 FPS)
  // ==========================================

  public render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();

    // 1. Renderiza alvos dinâmicos, guias de trajeto e trajetória do futebol
    const isMirrored = LateralidadeService.getInstance().getCalibration().isMirrored;
    for (const target of this.activeTargets) {
      if (!target.active) continue;

      if (target.mechanic === 'trace' && target.traceWaypoints && target.traceWaypoints.length > 1) {
        this.renderTracePath(ctx, target.traceWaypoints, width, height, isMirrored);
      }

      renderSoccerTargetPrePass(ctx, target, width, height, isMirrored);

      const shakeOffset =
        target.wrongHitFlash && target.wrongHitFlash > 0
          ? Math.sin(target.wrongHitFlash * Math.PI * 6) * 8
          : 0;
      const px = target.x * width + shakeOffset;
      const py = target.y * height;
      const baseR = target.radius * Math.min(width, height);
      const pulseScale = 1 + Math.sin(target.pulsePhase) * 0.12;
      const soccerMotion = getSoccerTargetMotion(target);
      const motionScale = soccerMotion ? soccerMotion.visualScale : 1;
      const armedAt = target.armedAt ?? target.spawnTime + this.spawnGraceMs;
      const graceDuration = Math.max(1, armedAt - target.spawnTime);
      const armingProgress =
        armedAt > target.spawnTime
          ? Math.max(0, Math.min(1, (this.lastRenderTimestamp - target.spawnTime) / graceDuration))
          : 1;
      const isArmed = this.lastRenderTimestamp >= armedAt;
      const armScale = isArmed ? 1 : 0.72 + 0.28 * armingProgress;
      const r = baseR * pulseScale * armScale * motionScale;

      ctx.save();
      ctx.translate(px, py);
      if (!isArmed) {
        ctx.globalAlpha = 0.52 + 0.48 * armingProgress;
      } else if (target.blockedUntilCleared) {
        ctx.globalAlpha = 0.68;
      }

      if (target.isNoGo) {
        this.renderNoGoTarget(ctx, r, target, isMirrored);
      } else if (target.type === 'star') {
        this.renderStar(ctx, r, target.targetLimb);
      } else if (target.type === 'fruit' || target.type === 'apple') {
        this.renderFruit(ctx, r, target.targetLimb);
      } else if (target.type === 'bubble') {
        this.renderBubble(ctx, r, target.targetLimb);
      } else if (target.type === 'gem' || target.type === 'crystal') {
        this.renderGem(ctx, r, target.targetLimb);
      } else if (target.type === 'butterfly') {
        this.renderButterfly(ctx, r, target.targetLimb, target.pulsePhase);
      } else if (target.type === 'soccer' || target.type === 'ball') {
        const ballRotation = soccerMotion ? soccerMotion.rotation : target.pulsePhase * 0.4;
        this.renderSoccerBall(ctx, r, target.targetLimb, ballRotation);
      } else {
        this.renderOrb(ctx, r, target.targetLimb);
      }

      // Anel radial de progresso isométrico (Hold 2s)
      if (target.mechanic === 'hold' && !target.isNoGo) {
        const progress = Math.max(0, Math.min(1, target.holdProgress ?? 0));
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 4;
        ctx.stroke();

        if (progress > 0.01) {
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.shadowColor = '#34d399';
          ctx.shadowBlur = 12;
          ctx.stroke();
        }

        const remainingSec = Math.max(
          0,
          ((target.holdDurationMs ?? 1800) - (target.holdAccumulatedMs ?? 0)) / 1000
        );
        ctx.translate(0, -r * 1.48);
        if (isMirrored) ctx.scale(-1, 1);
        ctx.fillStyle = '#065f46';
        ctx.beginPath();
        ctx.roundRect(-38, -10, 76, 18, 6);
        ctx.fill();
        ctx.strokeStyle = '#6ee7b7';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillStyle = '#ecfdf5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`SEGURE ${remainingSec.toFixed(1)}s`, 0, 0);
        ctx.restore();
      }

      // Anel visual tracejado durante período de carência ou trava anti-camping
      if (!isArmed || target.blockedUntilCleared) {
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
        ctx.strokeStyle = target.blockedUntilCleared
          ? 'rgba(251, 191, 36, 0.85)'
          : 'rgba(226, 232, 240, 0.75)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Alerta visual vermelho pulsante se membro incorreto tocou o alvo
      if (target.wrongHitFlash && target.wrongHitFlash > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(239, 68, 68, ${target.wrongHitFlash})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      ctx.restore();
    }

    // 2. Renderiza Shockwaves
    for (const sw of this.shockwaves) {
      const px = sw.x * width;
      const py = sw.y * height;
      const r = sw.radius * Math.min(width, height);

      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3;
      ctx.globalAlpha = sw.alpha;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 15;
      ctx.stroke();
      ctx.restore();
    }

    // 3. Renderiza Partículas
    for (const p of this.particles) {
      const px = p.x * width;
      const py = p.y * height;

      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.restore();
    }

    // 4. Renderiza Textos Flutuantes (desespelhados apenas quando o overlay estiver espelhado)
    for (const ft of this.floatingTexts) {
      const px = ft.x * width;
      const py = ft.y * height;

      ctx.save();
      ctx.translate(px, py);
      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = 'bold 20px Inter, sans-serif';
      ctx.fillStyle = ft.color;
      ctx.globalAlpha = ft.alpha;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 6;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    // 5. Renderiza cursor/aura proprioceptiva dos membros e feixe de proximidade
    this.renderActiveLimbFeedback(ctx, width, height, isMirrored);

    // 6. Renderiza animações especiais do Futebol (Defesa com luvas / Chute parabólico no gol)
    renderSoccerAnimationEffects(
      ctx,
      this.soccerEffects,
      width,
      height,
      isMirrored,
      (ballCtx, ballRad, ballRot) => this.renderSoccerBallGraphic(ballCtx, ballRad, ballRot)
    );

    ctx.restore();
  }

  private renderActiveLimbFeedback(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    isMirrored: boolean
  ): void {
    if (!this.lastLandmarks || this.lastLandmarks.length < 21) return;

    const lateralidade = LateralidadeService.getInstance();
    const activeTarget = this.activeTargets.find((t) => t.active);
    const isLower =
      activeTarget?.targetSegment === 'lower' ||
      this.spec.bodySegment === 'lower_limbs' ||
      this.spec.posture === 'standing' ||
      this.spec.posture === 'em_pe';

    const points =
      isLower && this.lastLandmarks.length >= 33
        ? [
            lateralidade.getFootPoint(this.lastLandmarks, 'right', 0.35),
            lateralidade.getFootPoint(this.lastLandmarks, 'left', 0.35),
          ]
        : [
            lateralidade.getHandPoint(this.lastLandmarks, 'right', 0.35),
            lateralidade.getHandPoint(this.lastLandmarks, 'left', 0.35),
          ];

    const baseCursorR = Math.max(12, Math.min(width, height) * 0.032);

    for (const limb of points) {
      if (!limb) continue;

      const isRight = limb.side === 'right';
      const color = isRight ? '#f97316' : '#06b6d4';
      const fillTint = isRight ? 'rgba(249, 115, 22, 0.22)' : 'rgba(6, 182, 212, 0.22)';
      const isRequired =
        !activeTarget || !activeTarget.targetLimb || activeTarget.targetLimb === 'both' || activeTarget.targetLimb === limb.side;

      const cx = limb.x * width;
      const cy = limb.y * height;

      // Linha sutil de proximidade quando o membro ativo aproxima-se do alvo
      if (activeTarget && isRequired) {
        const normDist = Math.hypot(activeTarget.x - limb.x, activeTarget.y - limb.y);
        if (normDist < 0.32) {
          const proximity = 1 - normDist / 0.32;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(activeTarget.x * width, activeTarget.y * height);
          ctx.strokeStyle = isRight
            ? `rgba(249, 115, 22, ${0.25 + proximity * 0.55})`
            : `rgba(6, 182, 212, ${0.25 + proximity * 0.55})`;
          ctx.lineWidth = 1.5 + proximity * 2.5;
          ctx.setLineDash([6, 5]);
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.save();
      ctx.globalAlpha = isRequired ? 0.92 : 0.42;

      // Aura de alcance anatômico
      ctx.beginPath();
      ctx.arc(cx, cy, baseCursorR, 0, Math.PI * 2);
      ctx.fillStyle = fillTint;
      ctx.fill();
      ctx.lineWidth = isRequired ? 2.5 : 1.5;
      ctx.strokeStyle = color;
      ctx.stroke();

      // Ponto central nítido
      ctx.beginPath();
      ctx.arc(cx, cy, baseCursorR * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // Badge compacto D / E sobre a mão ou pé requerido
      if (isRequired) {
        ctx.save();
        ctx.translate(cx, cy - baseCursorR - 11);
        if (isMirrored) ctx.scale(-1, 1);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(-14, -9, 28, 18, 5);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isRight ? 'D' : 'E', 0, 0);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  private renderStar(
    ctx: CanvasRenderingContext2D,
    outerR: number,
    targetLimb?: 'right' | 'left' | 'both'
  ): void {
    const innerR = outerR * 0.45;
    const spikes = 5;

    // Halo Glow
    const haloGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR * 1.5);
    haloGrad.addColorStop(0, 'rgba(251, 191, 36, 0.4)');
    haloGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.beginPath();
    ctx.arc(0, 0, outerR * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = haloGrad;
    ctx.fill();

    // Estrela de 5 pontas
    ctx.beginPath();
    let rot = (Math.PI / 2) * 3;
    let x = 0;
    let y = 0;
    const step = Math.PI / spikes;

    ctx.moveTo(0, -outerR);
    for (let i = 0; i < spikes; i++) {
      x = Math.cos(rot) * outerR;
      y = Math.sin(rot) * outerR;
      ctx.lineTo(x, y);
      rot += step;

      x = Math.cos(rot) * innerR;
      y = Math.sin(rot) * innerR;
      ctx.lineTo(x, y);
      rot += step;
    }
    ctx.lineTo(0, -outerR);
    ctx.closePath();

    const starGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
    starGrad.addColorStop(0, '#fef08a');
    starGrad.addColorStop(0.5, '#f59e0b');
    starGrad.addColorStop(1, '#d97706');

    ctx.fillStyle = starGrad;
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 18;
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();

    // Badge com indicação do membro terapêutico
    this.renderLimbBadge(ctx, outerR, targetLimb);
  }

  private renderOrb(
    ctx: CanvasRenderingContext2D,
    radius: number,
    targetLimb?: 'right' | 'left' | 'both'
  ): void {
    const orbGrad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, 0, 0, 0, radius);
    const colorPrimary = targetLimb === 'right' ? '#60a5fa' : '#34d399';
    const colorSecondary = targetLimb === 'right' ? '#1d4ed8' : '#059669';

    orbGrad.addColorStop(0, '#ffffff');
    orbGrad.addColorStop(0.4, colorPrimary);
    orbGrad.addColorStop(1, colorSecondary);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = orbGrad;
    ctx.shadowColor = colorPrimary;
    ctx.shadowBlur = 20;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    this.renderLimbBadge(ctx, radius, targetLimb);
  }

  /**
   * Renderiza uma Maçã/Fruta orgânica para o tema "Pomar Terapêutico".
   * Estimula o alcance vertical com feedback visual estimulante.
   */
  private renderFruit(
    ctx: CanvasRenderingContext2D,
    radius: number,
    targetLimb?: 'right' | 'left' | 'both'
  ): void {
    ctx.save();

    // Brilho Halo
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 15;

    // Corpo da Maçã
    ctx.beginPath();
    ctx.arc(-radius * 0.35, 0, radius * 0.65, 0, Math.PI * 2);
    ctx.arc(radius * 0.35, 0, radius * 0.65, 0, Math.PI * 2);
    ctx.arc(0, radius * 0.2, radius * 0.7, 0, Math.PI * 2);

    const fruitGrad = ctx.createRadialGradient(-radius * 0.2, -radius * 0.2, 0, 0, 0, radius);
    fruitGrad.addColorStop(0, '#fca5a5');
    fruitGrad.addColorStop(0.3, '#ef4444');
    fruitGrad.addColorStop(0.8, '#b91c1c');
    fruitGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = fruitGrad;
    ctx.fill();

    // Cabinho da Fruta
    ctx.beginPath();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.5;
    ctx.moveTo(0, -radius * 0.5);
    ctx.quadraticCurveTo(radius * 0.2, -radius * 0.9, radius * 0.3, -radius * 1.1);
    ctx.stroke();

    // Folhinha Verde
    ctx.beginPath();
    ctx.fillStyle = '#22c55e';
    ctx.ellipse(radius * 0.35, -radius * 0.95, radius * 0.3, radius * 0.15, Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();

    // Badge com indicação do membro terapêutico
    this.renderLimbBadge(ctx, radius, targetLimb);

    ctx.restore();
  }

  /**
   * Renderiza uma Bolha translúcida aquática para o tema "Fundo do Mar".
   * Estimula movimentos fluidos com reflexos e brilho submarino.
   */
  private renderBubble(
    ctx: CanvasRenderingContext2D,
    radius: number,
    targetLimb?: 'right' | 'left' | 'both'
  ): void {
    ctx.save();

    // Gradiente Translúcido
    const bubbleGrad = ctx.createRadialGradient(
      -radius * 0.3,
      -radius * 0.3,
      radius * 0.1,
      0,
      0,
      radius
    );
    bubbleGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    bubbleGrad.addColorStop(0.3, 'rgba(125, 211, 252, 0.5)');
    bubbleGrad.addColorStop(0.8, 'rgba(2, 132, 199, 0.4)');
    bubbleGrad.addColorStop(1, 'rgba(56, 189, 248, 0.7)');

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = bubbleGrad;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 18;
    ctx.fill();

    // Borda Iluminada
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Reflexo Especular da Bolha
    ctx.beginPath();
    ctx.arc(-radius * 0.35, -radius * 0.35, radius * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fill();

    this.renderLimbBadge(ctx, radius, targetLimb);
    ctx.restore();
  }

  /**
   * Renderiza um Cristal / Diamante facetado para o tema "Caverna dos Cristais".
   */
  private renderGem(
    ctx: CanvasRenderingContext2D,
    radius: number,
    targetLimb?: 'right' | 'left' | 'both'
  ): void {
    ctx.save();

    // Facetas do Diamante
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.85, -radius * 0.3);
    ctx.lineTo(radius * 0.55, radius * 0.9);
    ctx.lineTo(-radius * 0.55, radius * 0.9);
    ctx.lineTo(-radius * 0.85, -radius * 0.3);
    ctx.closePath();

    const gemGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
    gemGrad.addColorStop(0, '#f0abfc');
    gemGrad.addColorStop(0.5, '#c084fc');
    gemGrad.addColorStop(1, '#7e22ce');
    ctx.fillStyle = gemGrad;
    ctx.shadowColor = '#d8b4fe';
    ctx.shadowBlur = 20;
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Linhas de facetação interna
    ctx.beginPath();
    ctx.moveTo(-radius * 0.85, -radius * 0.3);
    ctx.lineTo(radius * 0.85, -radius * 0.3);
    ctx.moveTo(0, -radius);
    ctx.lineTo(0, radius * 0.9);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    this.renderLimbBadge(ctx, radius, targetLimb);
    ctx.restore();
  }

  /**
   * Renderiza uma Borboleta animada para o tema "Jardim Terapêutico".
   * As asas batem de acordo com o pulsePhase.
   */
  private renderButterfly(
    ctx: CanvasRenderingContext2D,
    radius: number,
    targetLimb?: 'right' | 'left' | 'both',
    pulsePhase = 0
  ): void {
    ctx.save();

    // Fator de batimento de asas
    const wingFlap = Math.cos(pulsePhase * 4) * 0.35 + 0.75;

    // Asa Esquerda
    ctx.save();
    ctx.scale(wingFlap, 1);
    ctx.beginPath();
    ctx.ellipse(-radius * 0.6, -radius * 0.2, radius * 0.55, radius * 0.45, Math.PI / 6, 0, Math.PI * 2);
    ctx.ellipse(-radius * 0.5, radius * 0.3, radius * 0.4, radius * 0.3, -Math.PI / 6, 0, Math.PI * 2);
    ctx.fillStyle = '#f43f5e';
    ctx.shadowColor = '#fb7185';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.restore();

    // Asa Direita
    ctx.save();
    ctx.scale(wingFlap, 1);
    ctx.beginPath();
    ctx.ellipse(radius * 0.6, -radius * 0.2, radius * 0.55, radius * 0.45, -Math.PI / 6, 0, Math.PI * 2);
    ctx.ellipse(radius * 0.5, radius * 0.3, radius * 0.4, radius * 0.3, Math.PI / 6, 0, Math.PI * 2);
    ctx.fillStyle = '#f43f5e';
    ctx.fill();
    ctx.restore();

    // Corpo da Borboleta
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.12, radius * 0.65, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1e1b4b';
    ctx.fill();

    this.renderLimbBadge(ctx, radius, targetLimb);
    ctx.restore();
  }

  /**
   * Renderiza uma Bola de Futebol estilizada para o jogo "Futebol Terapêutico".
   * Projetada para jogos de projetor e reabilitação de membros inferiores/superiores (chute ou defesa).
   */
  private renderSoccerBall(
    ctx: CanvasRenderingContext2D,
    radius: number,
    targetLimb?: 'right' | 'left' | 'both',
    rotationAngle = 0
  ): void {
    this.renderSoccerBallGraphic(ctx, radius, rotationAngle);
    this.renderLimbBadge(ctx, radius, targetLimb);
  }

  private renderSoccerBallGraphic(
    ctx: CanvasRenderingContext2D,
    radius: number,
    rotationAngle = 0
  ): void {
    ctx.save();

    // Rotação sutil/realista conforme movimento ou respiração do alvo
    ctx.rotate(rotationAngle);

    // Corpo esférico com gradiente 3D
    const ballGrad = ctx.createRadialGradient(-radius * 0.35, -radius * 0.35, radius * 0.1, 0, 0, radius);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.75, '#f1f5f9');
    ballGrad.addColorStop(1, '#94a3b8');

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = ballGrad;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 16;
    ctx.fill();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Pentágono central
    ctx.beginPath();
    const pR = radius * 0.38;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const x = Math.cos(a) * pR;
      const y = Math.sin(a) * pR;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#0f172a';
    ctx.fill();

    // Costuras e gomos
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const x1 = Math.cos(a) * pR;
      const y1 = Math.sin(a) * pR;
      const x2 = Math.cos(a) * radius;
      const y2 = Math.sin(a) * radius;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderTracePath(
    ctx: CanvasRenderingContext2D,
    waypoints: Array<{ x: number; y: number; reached: boolean }>,
    width: number,
    height: number,
    isMirrored: boolean
  ): void {
    ctx.save();
    ctx.beginPath();
    waypoints.forEach((wp, idx) => {
      const wx = wp.x * width;
      const wy = wp.y * height;
      if (idx === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    });
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();

    waypoints.forEach((wp, idx) => {
      const wx = wp.x * width;
      const wy = wp.y * height;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.beginPath();
      ctx.arc(0, 0, wp.reached ? 13 : 15, 0, Math.PI * 2);
      ctx.fillStyle = wp.reached ? 'rgba(16, 185, 129, 0.9)' : 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = wp.reached ? '#a7f3d0' : '#fbbf24';
      ctx.stroke();

      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(wp.reached ? '✓' : String(idx + 1), 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }

  private renderNoGoTarget(
    ctx: CanvasRenderingContext2D,
    radius: number,
    target: DynamicTarget,
    isMirrored: boolean
  ): void {
    ctx.save();
    const grad = ctx.createRadialGradient(-radius * 0.25, -radius * 0.25, 0, 0, 0, radius);
    grad.addColorStop(0, '#fca5a5');
    grad.addColorStop(0.55, '#ef4444');
    grad.addColorStop(1, '#991b1b');

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fee2e2';
    ctx.stroke();

    // Arco regressivo de expiração do sinal No-Go
    if (target.expiresAt && target.expiresAt > target.spawnTime) {
      const total = Math.max(1, target.expiresAt - target.spawnTime);
      const remRatio = Math.max(0, Math.min(1, (target.expiresAt - this.lastRenderTimestamp) / total));
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remRatio);
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Símbolo X central branco
    const arm = radius * 0.42;
    ctx.beginPath();
    ctx.moveTo(-arm, -arm);
    ctx.lineTo(arm, arm);
    ctx.moveTo(arm, -arm);
    ctx.lineTo(-arm, arm);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Etiqueta NÃO TOQUE desespelhada
    ctx.save();
    ctx.translate(0, radius * 0.8 + 9);
    if (isMirrored) ctx.scale(-1, 1);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.roundRect(-40, -9, 80, 18, 5);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = 'bold 9.5px Inter, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NÃO TOQUE', 0, 0);
    ctx.restore();

    ctx.restore();
  }

  /**
   * Renderiza badge com indicação do membro terapêutico (DIREITA / ESQUERDA)
   */
  private renderLimbBadge(
    ctx: CanvasRenderingContext2D,
    outerR: number,
    targetLimb?: 'right' | 'left' | 'both'
  ): void {
    if (targetLimb && targetLimb !== 'both') {
      const isMirrored = LateralidadeService.getInstance().getCalibration().isMirrored;
      ctx.save();
      const label = targetLimb === 'right' ? 'DIREITA' : 'ESQUERDA';
      const bgCol = targetLimb === 'right' ? '#f97316' : '#06b6d4';
      const badgeW = 64;
      const badgeH = 18;
      ctx.fillStyle = bgCol;
      ctx.beginPath();
      ctx.roundRect(-badgeW / 2, outerR * 0.78, badgeW, badgeH, 5);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Desfaz espelhamento horizontal somente quando o overlay estiver espelhado
      ctx.translate(0, outerR * 0.78 + badgeH / 2);
      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }

  // ==========================================
  // GETTERS DE ESTADO E MÉTRICAS
  // ==========================================

  public getStatus(): GameStatus {
    return this.status;
  }

  public setCollisionMargin(margin: number): void {
    this.collisionMargin = Math.max(0, Math.min(0.15, margin));
  }

  public getStartTime(): number {
    return this.startTime;
  }

  public getSpecification(): GameSpecification {
    return this.spec;
  }

  public getActiveTargets(): DynamicTarget[] {
    return [...this.activeTargets];
  }

  public getMetrics(): RuntimeMetrics {
    return this.metricsCollector.getMetrics();
  }

  public getSummary(): GameCompletionSummary {
    return this.metricsCollector.getSummary(
      this.spec,
      this.biomechanicsCollector.getSummary()
    );
  }

  public getSnapshot(): RuntimeStateSnapshot {
    return {
      status: this.status,
      metrics: this.getMetrics(),
      activeTargets: [...this.activeTargets],
      particlesCount: this.particles.length,
    };
  }
}
