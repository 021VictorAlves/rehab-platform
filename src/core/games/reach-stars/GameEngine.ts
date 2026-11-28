import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../motion/LateralidadeService';
import { BiomechanicsSessionCollector } from '../../tracking/BiomechanicsSessionCollector';
import type { SessionBiomechanicsSummary } from '../../tracking/BiomechanicsSessionCollector';
import { Star } from './Star';
import { CollisionDetector } from './CollisionDetector';
import { ScoreSystem } from './ScoreSystem';
import { SoundManager } from './SoundManager';
import type {
  FloatingText,
  GameEngineConfig,
  GameMetrics,
  GameState,
  GameStateSnapshot,
  GameSummary,
  HandCoordinates,
  HandType,
  Particle,
  ScoreEvent,
  Shockwave,
  StarData,
  TargetLimbMode,
} from './types';

export class GameEngine {
  private state: GameState = 'IDLE';
  private stars: Star[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private floatingTexts: FloatingText[] = [];

  private collisionDetector: CollisionDetector;
  private scoreSystem: ScoreSystem;
  private soundManager: SoundManager;
  private biomechanicsCollector = new BiomechanicsSessionCollector();
  private pausedAt: number = 0;

  private config: Required<
    Omit<
      GameEngineConfig,
      'onScoreEvent' | 'onStarCollected' | 'onWrongHandAttempt' | 'onStateChange' | 'onGameOver'
    >
  > & {
    onScoreEvent?: (event: ScoreEvent) => void;
    onStarCollected?: (star: StarData, hand: HandType) => void;
    onWrongHandAttempt?: (expectedLimb: 'right' | 'left', attemptedHand: HandType) => void;
    onStateChange?: (state: GameState) => void;
    onGameOver?: (summary: GameSummary) => void;
  };

  private lastHandCoordinates: HandCoordinates[] = [];
  private lastUpdateTimestamp: number = 0;
  private isProcessingCollision: boolean = false;
  private spawnCounter: number = 0;
  private lastWrongHandWarningMs: number = 0;
  private lastHitTimestamp: number = 0;
  private lastHitPoint: { x: number; y: number } | null = null;
  private lastLandmarks: NormalizedLandmark[] = [];

  constructor(config?: GameEngineConfig) {
    this.config = {
      gameMode: config?.gameMode ?? 'FREE_PLAY',
      targetLimbMode: config?.targetLimbMode ?? 'both',
      timeLimitSeconds: config?.timeLimitSeconds ?? 60,
      targetStarCount: config?.targetStarCount ?? 20,
      starRadius: config?.starRadius ?? 0.065,
      handRadius: config?.handRadius ?? 0.032,
      collisionMargin: config?.collisionMargin ?? 0.028, // 2.8% margem configurável
      spawnGraceMs: config?.spawnGraceMs ?? 450,
      hitCooldownMs: config?.hitCooldownMs ?? 450,
      requiredHitFrames: Math.max(1, config?.requiredHitFrames ?? 2),
      maxSimultaneousStars: config?.maxSimultaneousStars ?? 1,
      minReachX: config?.minReachX ?? 0.15,
      maxReachX: config?.maxReachX ?? 0.85,
      minReachY: config?.minReachY ?? 0.15,
      maxReachY: config?.maxReachY ?? 0.65,
      enableVisualProximity: config?.enableVisualProximity ?? true,
      soundEnabled: config?.soundEnabled ?? true,
      soundVolume: config?.soundVolume ?? 0.6,
      onScoreEvent: config?.onScoreEvent,
      onStarCollected: config?.onStarCollected,
      onWrongHandAttempt: config?.onWrongHandAttempt,
      onStateChange: config?.onStateChange,
      onGameOver: config?.onGameOver,
    };

    this.collisionDetector = new CollisionDetector({
      handRadius: this.config.handRadius,
      margin: this.config.collisionMargin,
      useMultiPoint: true,
    });

    this.scoreSystem = new ScoreSystem();
    this.soundManager = new SoundManager({
      muted: !this.config.soundEnabled,
      volume: this.config.soundVolume,
    });
  }

  public getState(): GameState {
    return this.state;
  }

  public getScoreSystem(): ScoreSystem {
    return this.scoreSystem;
  }

  public getSoundManager(): SoundManager {
    return this.soundManager;
  }

  public getCollisionDetector(): CollisionDetector {
    return this.collisionDetector;
  }

  public setCollisionMargin(margin: number): void {
    this.config.collisionMargin = margin;
    this.collisionDetector.setMargin(margin);
  }

  public getCollisionMargin(): number {
    return this.collisionDetector.getMargin();
  }

  public setSoundEnabled(enabled: boolean): void {
    this.config.soundEnabled = enabled;
    this.soundManager.setMuted(!enabled);
  }

  public isSoundEnabled(): boolean {
    return !this.soundManager.isSoundMuted();
  }

  public setSoundVolume(volume: number): void {
    this.config.soundVolume = volume;
    this.soundManager.setVolume(volume);
  }

  public setVisualProximity(enabled: boolean): void {
    this.config.enableVisualProximity = enabled;
  }

  public setTargetLimbMode(mode: TargetLimbMode): void {
    this.config.targetLimbMode = mode;
    // Respawna estrelas ativas para refletir imediatamente a nova restrição lateral
    if (this.state === 'PLAYING') {
      this.stars = this.stars.filter((s) => s.collected);
      this.ensureStarsCount(this.lastUpdateTimestamp || performance.now(), this.lastLandmarks);
    }
  }

  public getTargetLimbMode(): TargetLimbMode {
    return this.config.targetLimbMode;
  }

  public getStars(): Star[] {
    return this.stars;
  }

  public getActiveStarsData(): StarData[] {
    return this.stars.filter((s) => !s.collected).map((s) => s.toJSON());
  }

  public start(startTime = performance.now()): void {
    this.reset(startTime);
    this.state = 'PLAYING';
    this.config.onStateChange?.(this.state);
    this.ensureStarsCount(startTime, this.lastLandmarks);
  }

  public pause(now = performance.now()): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.pausedAt = now;
      this.scoreSystem.pause(now);
      this.config.onStateChange?.(this.state);
    }
  }

  public resume(now = performance.now()): void {
    if (this.state === 'PAUSED') {
      const pausedDelta = this.pausedAt > 0 ? Math.max(0, now - this.pausedAt) : 0;
      if (pausedDelta > 0) {
        for (const star of this.stars) {
          if (!star.collected) {
            star.spawnTime += pausedDelta;
            star.armedAt += pausedDelta;
          }
        }
        if (this.lastHitTimestamp > 0) {
          this.lastHitTimestamp += pausedDelta;
        }
      }
      this.pausedAt = 0;
      this.lastUpdateTimestamp = now;
      this.state = 'PLAYING';
      this.scoreSystem.resume(now);
      this.config.onStateChange?.(this.state);
    }
  }

  public reset(startTime = performance.now()): void {
    this.stars = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.lastHandCoordinates = [];
    this.lastLandmarks = [];
    this.lastHitPoint = null;
    this.lastHitTimestamp = 0;
    this.lastWrongHandWarningMs = 0;
    this.spawnCounter = 0;
    this.pausedAt = 0;
    this.biomechanicsCollector.reset();
    this.scoreSystem.reset(startTime);
    this.lastUpdateTimestamp = startTime;
    this.isProcessingCollision = false;
    this.state = 'IDLE';
  }

  public stop(endTime = performance.now()): GameSummary {
    this.state = 'GAME_OVER';
    this.scoreSystem.finish(endTime);
    this.config.onStateChange?.(this.state);

    const summary = this.getSummary(endTime);
    this.config.onGameOver?.(summary);
    return summary;
  }

  public spawnStar(
    timestampMs = this.lastUpdateTimestamp || performance.now(),
    landmarks?: NormalizedLandmark[]
  ): Star {
    const mode = this.config.targetLimbMode;
    let targetLimb: 'right' | 'left' | 'both' = 'both';
    if (mode === 'right') targetLimb = 'right';
    else if (mode === 'left') targetLimb = 'left';
    else if (mode === 'alternate') {
      targetLimb = this.spawnCounter % 2 === 0 ? 'right' : 'left';
    }
    this.spawnCounter += 1;

    const effectiveLandmarks = landmarks ?? this.lastLandmarks;
    let minX = this.config.minReachX;
    let maxX = this.config.maxReachX;
    let minY = this.config.minReachY;
    let maxY = this.config.maxReachY;

    if (targetLimb !== 'both') {
      const bounds = LateralidadeService.getInstance().getBodyRelativeTargetBounds(
        targetLimb,
        false,
        effectiveLandmarks
      );
      minX = bounds.minX;
      maxX = bounds.maxX;
      minY = bounds.minY;
      maxY = bounds.maxY;
    }

    const avoidPoints: Array<{ x: number; y: number }> = [];
    if (effectiveLandmarks.length >= 21) {
      const hands = this.collisionDetector.extractHandCoordinates(effectiveLandmarks);
      for (const hand of hands) {
        avoidPoints.push(
          hand.center,
          ...(hand.wrist ? [hand.wrist] : []),
          ...(hand.index ? [hand.index] : [])
        );
      }
    }

    const activeStars = this.stars.filter((s) => !s.collected);
    const minHandSafeDist =
      this.config.starRadius + this.config.handRadius + this.config.collisionMargin + 0.14;
    const minLastHitDist = 0.2;
    const minStarDist = this.config.starRadius * 2.4;

    let chosenX = minX + Math.random() * (maxX - minX);
    let chosenY = minY + Math.random() * (maxY - minY);
    let bestFallbackScore = -Infinity;

    for (let attempt = 0; attempt < 28; attempt++) {
      const cx = minX + Math.random() * (maxX - minX);
      const cy = minY + Math.random() * (maxY - minY);

      let minHandDist = Infinity;
      for (const pt of avoidPoints) {
        const d = Math.hypot(cx - pt.x, cy - pt.y);
        if (d < minHandDist) minHandDist = d;
      }

      const lastHitDist = this.lastHitPoint
        ? Math.hypot(cx - this.lastHitPoint.x, cy - this.lastHitPoint.y)
        : Infinity;

      let minExistingStarDist = Infinity;
      for (const s of activeStars) {
        const d = Math.hypot(cx - s.x, cy - s.y);
        if (d < minExistingStarDist) minExistingStarDist = d;
      }

      if (
        minHandDist >= minHandSafeDist &&
        lastHitDist >= minLastHitDist &&
        minExistingStarDist >= minStarDist
      ) {
        chosenX = cx;
        chosenY = cy;
        break;
      }

      const clearance = Math.min(minHandDist, lastHitDist, minExistingStarDist);
      if (clearance > bestFallbackScore) {
        bestFallbackScore = clearance;
        chosenX = cx;
        chosenY = cy;
      }
    }

    const star = Star.spawnRandom({
      minX: chosenX,
      maxX: chosenX,
      minY: chosenY,
      maxY: chosenY,
      radius: this.config.starRadius,
      targetLimb,
      spawnTime: timestampMs,
      spawnGraceMs: this.config.spawnGraceMs,
    });

    const immediateOverlapLimit =
      this.config.starRadius + this.config.handRadius + this.config.collisionMargin + 0.035;
    if (
      avoidPoints.some(
        (pt) => Math.hypot(star.x - pt.x, star.y - pt.y) <= immediateOverlapLimit
      )
    ) {
      star.blockedUntilCleared = true;
    }

    this.stars.push(star);
    this.biomechanicsCollector.onTargetSpawned(star.targetLimb ?? 'both', 'upper');
    return star;
  }

  private ensureStarsCount(
    timestampMs = this.lastUpdateTimestamp || performance.now(),
    landmarks?: NormalizedLandmark[]
  ): void {
    const activeCount = this.stars.filter((s) => !s.collected).length;
    const needed = this.config.maxSimultaneousStars - activeCount;
    for (let i = 0; i < needed; i++) {
      this.spawnStar(timestampMs, landmarks);
    }
  }

  /**
   * Ciclo principal de atualização (60 FPS):
   * Coordenadas anatômicas das mãos, checagem de colisão com margem, animações e áudio
   */
  public update(
    landmarks: NormalizedLandmark[],
    timestampMs: number = performance.now(),
    poseMeta?: { worldLandmarks?: Landmark[]; rawLandmarks?: NormalizedLandmark[] }
  ): GameStateSnapshot {
    if (this.state !== 'PLAYING') {
      return this.getSnapshot(timestampMs);
    }

    const rawDt = this.lastUpdateTimestamp > 0 ? timestampMs - this.lastUpdateTimestamp : 16.6;
    const dtMs = Math.max(0, Math.min(rawDt, 100));
    this.lastUpdateTimestamp = timestampMs;
    this.lastLandmarks = landmarks;

    this.biomechanicsCollector.update(
      landmarks,
      poseMeta?.worldLandmarks,
      poseMeta?.rawLandmarks,
      timestampMs,
      'upper'
    );

    // 1. Checagem de término de jogo nos modos específicos
    if (this.config.gameMode === 'TIMED') {
      const metrics = this.scoreSystem.getMetrics(timestampMs);
      if (metrics.elapsedSeconds >= this.config.timeLimitSeconds) {
        this.stop(timestampMs);
        return this.getSnapshot(timestampMs);
      }
    } else if (this.config.gameMode === 'TARGET_COUNT') {
      const metrics = this.scoreSystem.getMetrics(timestampMs);
      if (metrics.starsCollected >= this.config.targetStarCount) {
        this.stop(timestampMs);
        return this.getSnapshot(timestampMs);
      }
    }

    // 2. Extração detalhada das coordenadas anatômicas das mãos
    const handCoords = this.collisionDetector.extractHandCoordinates(landmarks);
    this.lastHandCoordinates = handCoords;

    // 3. Atualização das estrelas (pulsação ou animação de coleta)
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const star = this.stars[i];
      star.update(dtMs);
      if (star.isFinished) {
        this.stars.splice(i, 1);
      }
    }

    // 4. Detecção de Colisão Mãos x Estrelas Ativas (com bloqueio estrito, carência e anti-camping)
    if (!this.isProcessingCollision && handCoords.length > 0) {
      let maxProximity = 0;
      const activeStars = this.stars.filter((s) => !s.collected);
      const inGlobalCooldown =
        this.lastHitTimestamp > 0 && timestampMs - this.lastHitTimestamp < this.config.hitCooldownMs;

      for (const star of activeStars) {
        if (star.collected) continue;

        // Passo 1: Carência de armamento pós-spawn
        if (timestampMs < star.armedAt) {
          star.hitConfirmFrames = 0;
          continue;
        }

        const requiredLimb = star.targetLimb ?? 'both';
        const clearBandLimit =
          star.radius + this.config.handRadius + this.config.collisionMargin + 0.035;

        let anyWithinClearBand = false;
        let wrongHandHit: { handType: HandType; touchPoint: { x: number; y: number } } | null = null;
        let allowedHandHit: {
          handType: HandType;
          touchPoint: { x: number; y: number };
          distance: number;
        } | null = null;

        for (const hand of handCoords) {
          const isAllowedHand =
            requiredLimb === 'both' ||
            (requiredLimb === 'right' && hand.type === 'right_hand') ||
            (requiredLimb === 'left' && hand.type === 'left_hand');

          const collision = this.collisionDetector.checkHandCoordinates(hand, star);

          if (collision.distance <= clearBandLimit) {
            anyWithinClearBand = true;
          }

          if (
            isAllowedHand &&
            !star.blockedUntilCleared &&
            !inGlobalCooldown &&
            collision.proximityPercentage &&
            collision.proximityPercentage > maxProximity
          ) {
            maxProximity = collision.proximityPercentage;
          }

          if (collision.hasCollided && collision.handType) {
            if (!isAllowedHand) {
              wrongHandHit = {
                handType: collision.handType,
                touchPoint: collision.touchPoint ?? hand.center,
              };
            } else if (!allowedHandHit || collision.distance < allowedHandHit.distance) {
              allowedHandHit = {
                handType: collision.handType,
                touchPoint: collision.touchPoint ?? hand.center,
                distance: collision.distance,
              };
            }
          }
        }

        // Passo 2: Trava anti-camping (exige saída de todas as mãos se nasceu sobreposta)
        if (star.blockedUntilCleared) {
          if (!anyWithinClearBand) {
            star.blockedUntilCleared = false;
          } else {
            star.hitConfirmFrames = 0;
            continue;
          }
        }

        // Passo 3: Cooldown global entre pontuações
        if (inGlobalCooldown) {
          star.hitConfirmFrames = 0;
          continue;
        }

        // Passo 4: Exclusividade estrita + confirmação por frames consecutivos
        if (wrongHandHit) {
          star.hitConfirmFrames = 0;
          star.wrongHitFlash = 1.0;
          if (timestampMs - this.lastWrongHandWarningMs > 900) {
            this.lastWrongHandWarningMs = timestampMs;
            this.soundManager.playWrongLimbFeedback();
            this.config.onWrongHandAttempt?.(
              requiredLimb === 'right' ? 'right' : 'left',
              wrongHandHit.handType
            );
            this.floatingTexts.push({
              id: `warn_${Date.now()}_${Math.random()}`,
              text: requiredLimb === 'right' ? '✗ Use MÃO DIREITA!' : '✗ Use MÃO ESQUERDA!',
              x: star.x,
              y: Math.max(0.08, star.y - 0.05),
              color: '#f87171',
              alpha: 1.0,
              scale: 1.0,
              life: 0,
              maxLife: 900,
            });
          }
        } else if (allowedHandHit) {
          star.hitConfirmFrames += 1;
          if (star.hitConfirmFrames >= this.config.requiredHitFrames) {
            this.handleStarCollision(
              star,
              allowedHandHit.handType,
              allowedHandHit.touchPoint,
              timestampMs
            );
            // Máximo de 1 estrela pontuada por frame (também evita iterar recém-spawnada)
            break;
          }
        } else {
          star.hitConfirmFrames = 0;
        }
      }

      // Feedback sonoro de proximidade apenas para a mão permitida
      if (maxProximity > 75) {
        this.soundManager.playProximityFeedback(maxProximity / 100);
      }
    }

    // 5. Atualização dos sistemas visuais
    this.updateShockwaves(dtMs);
    this.updateParticles(dtMs);
    this.updateFloatingTexts(dtMs);

    // 6. Garante a contagem correta de estrelas ativas
    this.ensureStarsCount(timestampMs, landmarks);

    return this.getSnapshot(timestampMs);
  }

  /**
   * Resposta imediata à colisão:
   * - Inicia animação de coleta na estrela
   * - Gera onda de choque (Shockwave)
   * - Gera explosão de partículas com rotação
   * - Toca som sintetizado com arpejo e escala de combo
   * - Gera texto flutuante
   * - Spawna nova estrela imediatamente
   */
  private handleStarCollision(
    star: Star,
    hand: HandType,
    touchPoint: { x: number; y: number },
    timestampMs: number
  ): void {
    this.isProcessingCollision = true;
    this.lastHitTimestamp = timestampMs;
    this.lastHitPoint = { x: star.x, y: star.y };

    // 1. Coleta e inicia animação visual na estrela
    star.collect(hand, timestampMs);

    // 2. Pontuação e Combo
    const scoreEvent = this.scoreSystem.recordHit(star, hand, timestampMs);
    scoreEvent.touchPoint = touchPoint;
    this.biomechanicsCollector.recordTargetHit(hand, scoreEvent.reactionTimeMs);

    // 3. Feedback Sonoro Rico
    const isGolden = star.starType === 'golden';
    this.soundManager.playStarCollect(isGolden, scoreEvent.comboCount);
    if (scoreEvent.comboCount > 0 && scoreEvent.comboCount % 5 === 0) {
      this.soundManager.playComboFanfare();
    }

    // 4. Feedback Visual: Onda de Choque (Shockwave)
    this.spawnShockwave(touchPoint.x, touchPoint.y, star.starType);

    // 5. Feedback Visual: Explosão de Partículas (Stardust)
    this.spawnParticles(star.x, star.y, star.starType);

    // 6. Feedback Visual: Texto Flutuante de Pontuação
    this.spawnFloatingScore(star.x, star.y, scoreEvent);

    // 7. Callbacks externos
    this.config.onScoreEvent?.(scoreEvent);
    this.config.onStarCollected?.(star.toJSON(), hand);

    // 8. Spawna nova estrela com referência temporal e pose atualizada
    this.spawnStar(timestampMs, this.lastLandmarks);

    this.isProcessingCollision = false;
  }

  /**
   * Gera uma onda de choque expansiva concêntrica no ponto de toque
   */
  private spawnShockwave(x: number, y: number, starType: string): void {
    const isGolden = starType === 'golden';
    this.shockwaves.push({
      id: `shock_${Date.now()}_${Math.random()}`,
      x,
      y,
      radius: 0.015,
      maxRadius: this.config.starRadius * 2.8,
      color: isGolden ? '#facc15' : '#38bdf8',
      alpha: 1.0,
      lineWidth: 5.0,
      life: 0,
      maxLife: 380, // Duração de 380ms
    });
  }

  private spawnParticles(normalizedX: number, normalizedY: number, starType: string): void {
    const isGolden = starType === 'golden';
    const particleCount = isGolden ? 28 : 20;
    const colors = isGolden
      ? ['#facc15', '#fde047', '#ffffff', '#fbbf24', '#f59e0b']
      : ['#38bdf8', '#7dd3fc', '#ffffff', '#0284c7', '#3b82f6'];

    for (let i = 0; i < particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.002 + Math.random() * 0.005;
      const size = 3 + Math.random() * 6;
      const color = colors[Math.floor(Math.random() * colors.length)];
      const maxLife = 400 + Math.random() * 350;

      this.particles.push({
        x: normalizedX,
        y: normalizedY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.0015,
        size,
        color,
        alpha: 1.0,
        life: 0,
        maxLife,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.2,
      });
    }
  }

  private spawnFloatingScore(x: number, y: number, event: ScoreEvent): void {
    const isCombo = event.comboCount > 1;
    const text = isCombo
      ? `+${event.pointsAdded} (x${event.multiplier}!)`
      : `+${event.pointsAdded}`;

    this.floatingTexts.push({
      id: `float_${Date.now()}_${Math.random()}`,
      text,
      x,
      y: y - 0.03,
      color: event.multiplier > 1.5 ? '#facc15' : '#38bdf8',
      alpha: 1.0,
      scale: 1.0,
      life: 0,
      maxLife: 800,
    });
  }

  private updateShockwaves(dtMs: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dtMs;

      if (sw.life >= sw.maxLife) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      const progress = sw.life / sw.maxLife; // 0.0 a 1.0
      sw.radius = 0.015 + (sw.maxRadius - 0.015) * Math.sin((progress * Math.PI) / 2);
      sw.alpha = Math.max(0, 1.0 - progress);
      sw.lineWidth = Math.max(1, 5.0 * (1.0 - progress));
    }
  }

  private updateParticles(dtMs: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dtMs;

      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      p.x += p.vx * (dtMs / 16.6);
      p.y += p.vy * (dtMs / 16.6);
      p.vy += 0.00008 * (dtMs / 16.6);
      p.alpha = Math.max(0, 1.0 - p.life / p.maxLife);
      if (p.rotation !== undefined && p.vRot !== undefined) {
        p.rotation += p.vRot;
      }
    }
  }

  private updateFloatingTexts(dtMs: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dtMs;

      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }

      ft.y -= 0.00035 * (dtMs / 16.6);
      ft.scale = 1.0 + (ft.life / ft.maxLife) * 0.3;
      ft.alpha = Math.max(0, 1.0 - ft.life / ft.maxLife);
    }
  }

  /**
   * Renderização completa de alta performance em Canvas (60 FPS)
   */
  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    options?: { showHands?: boolean }
  ): void {
    // 1. Linhas de Proximidade (Feixe de Energia Magnética) entre mão e estrela
    if (this.config.enableVisualProximity && this.lastHandCoordinates.length > 0) {
      this.renderProximityBeams(ctx, width, height);
    }

    // 2. Estrelas ativas e animações de coleta
    const renderTimeMs = this.lastUpdateTimestamp || performance.now();
    for (const star of this.stars) {
      star.render(ctx, width, height, renderTimeMs);
    }

    // 3. Ondas de Choque (Shockwaves)
    for (const sw of this.shockwaves) {
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.beginPath();
      ctx.arc(sw.x * width, sw.y * height, sw.radius * width, 0, Math.PI * 2);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Partículas brilhantes
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Textos flutuantes de pontuação (desespelhados apenas quando o overlay estiver espelhado)
    const isMirrored = LateralidadeService.getInstance().getCalibration().isMirrored;
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.translate(ft.x * width, ft.y * height);
      if (isMirrored) ctx.scale(-1, 1);
      ctx.globalAlpha = ft.alpha;
      ctx.fillStyle = ft.color;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 8;
      ctx.font = `bold ${Math.round(20 * ft.scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    // 6. Auras visuais das mãos com indicação de raio base e margem configurável
    if (options?.showHands !== false && this.lastHandCoordinates.length > 0) {
      this.renderHandAuras(ctx, width, height);
    }
  }

  /**
   * Renderiza feixes visuais de proximidade quando a mão está na zona de alcance
   */
  private renderProximityBeams(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number
  ): void {
    const activeStar = this.stars.find((s) => !s.collected);
    if (!activeStar) return;

    const starX = activeStar.x * width;
    const starY = activeStar.y * height;
    const maxBeamDistance = 0.28 * width;

    for (const hand of this.lastHandCoordinates) {
      const handX = hand.center.x * width;
      const handY = hand.center.y * height;
      const dx = starX - handX;
      const dy = starY - handY;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance < maxBeamDistance) {
        const proximity = 1.0 - distance / maxBeamDistance; // 0.0 a 1.0
        const isLeft = hand.type === 'left_hand';
        const color = isLeft ? 'rgba(34, 211, 238,' : 'rgba(251, 146, 60,';

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(handX, handY);
        ctx.lineTo(starX, starY);
        ctx.strokeStyle = `${color} ${proximity * 0.6})`;
        ctx.lineWidth = 1.5 + proximity * 3.5;
        ctx.setLineDash([6, 6]);
        ctx.shadowColor = isLeft ? '#22d3ee' : '#fb923c';
        ctx.shadowBlur = 8 * proximity;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /**
   * Renderiza as auras das mãos com o anel de margem configurável pontilhado
   */
  private renderHandAuras(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();
    const marginPx = this.collisionDetector.getMargin() * width;

    for (const hand of this.lastHandCoordinates) {
      const cx = hand.center.x * width;
      const cy = hand.center.y * height;
      const baseRadiusPx = hand.radius * width;
      const totalCollisionRadiusPx = baseRadiusPx + marginPx;

      const isLeft = hand.type === 'left_hand';
      const mainColor = isLeft ? '#22d3ee' : '#fb923c';

      // 1. Centro e Pontos dos Dedos
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadiusPx * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = mainColor;
      ctx.shadowColor = mainColor;
      ctx.shadowBlur = 10;
      ctx.fill();

      // Renderiza pontos dos dedos ativos
      for (const pt of hand.keyPoints) {
        ctx.beginPath();
        ctx.arc(pt.x * width, pt.y * height, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }

      // 2. Anel de Raio Anatômico da Mão
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadiusPx, 0, Math.PI * 2);
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // 3. Anel Pontilhado da Margem Configurável de Tolerância
      if (marginPx > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, totalCollisionRadiusPx, 0, Math.PI * 2);
        ctx.strokeStyle = isLeft ? 'rgba(34, 211, 238, 0.5)' : 'rgba(251, 146, 60, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
      }

      // 4. Badge flutuante de lateralidade anatômica (desespelhado somente se overlay estiver espelhado)
      const isMirrored = LateralidadeService.getInstance().getCalibration().isMirrored;
      ctx.save();
      ctx.translate(cx, cy - baseRadiusPx - 14);
      if (isMirrored) ctx.scale(-1, 1);
      const badgeW = 86;
      const badgeH = 18;
      ctx.fillStyle = mainColor;
      ctx.beginPath();
      ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 5);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = 'bold 9.5px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isLeft ? 'E • ESQUERDA' : 'D • DIREITA', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  public getMetrics(timestampMs: number = performance.now()): GameMetrics {
    return this.scoreSystem.getMetrics(timestampMs);
  }

  public getSnapshot(timestampMs: number = performance.now()): GameStateSnapshot {
    const metrics = this.getMetrics(timestampMs);
    let remainingTimeSeconds: number | undefined;

    if (this.config.gameMode === 'TIMED') {
      remainingTimeSeconds = Math.max(0, this.config.timeLimitSeconds - metrics.elapsedSeconds);
    }

    return {
      state: this.state,
      metrics,
      activeStars: this.getActiveStarsData(),
      particlesCount: this.particles.length,
      shockwavesCount: this.shockwaves.length,
      remainingTimeSeconds,
    };
  }

  public getBiomechanicsSummary(): SessionBiomechanicsSummary {
    return this.biomechanicsCollector.getSummary();
  }

  public getSummary(endTime: number = performance.now()): GameSummary {
    const metrics = this.scoreSystem.getMetrics(endTime);
    const minutes = Math.floor(metrics.elapsedSeconds / 60);
    const seconds = Math.floor(metrics.elapsedSeconds % 60);
    const durationFormatted = `${minutes}m ${seconds}s`;

    let performanceGrade: 'S' | 'A' | 'B' | 'C' = 'C';
    if (metrics.accuracyPercentage >= 90 && metrics.averageReactionTimeMs <= 1800) {
      performanceGrade = 'S';
    } else if (metrics.accuracyPercentage >= 75) {
      performanceGrade = 'A';
    } else if (metrics.accuracyPercentage >= 55) {
      performanceGrade = 'B';
    }

    return {
      metrics,
      completedAt: new Date().toISOString(),
      durationFormatted,
      performanceGrade,
      biomechanics: this.biomechanicsCollector.getSummary(),
    };
  }
}
