import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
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

  private config: Required<
    Omit<GameEngineConfig, 'onScoreEvent' | 'onStarCollected' | 'onStateChange' | 'onGameOver'>
  > & {
    onScoreEvent?: (event: ScoreEvent) => void;
    onStarCollected?: (star: StarData, hand: HandType) => void;
    onStateChange?: (state: GameState) => void;
    onGameOver?: (summary: GameSummary) => void;
  };

  private lastHandCoordinates: HandCoordinates[] = [];
  private lastUpdateTimestamp: number = 0;
  private isProcessingCollision: boolean = false;

  constructor(config?: GameEngineConfig) {
    this.config = {
      gameMode: config?.gameMode ?? 'FREE_PLAY',
      timeLimitSeconds: config?.timeLimitSeconds ?? 60,
      targetStarCount: config?.targetStarCount ?? 20,
      starRadius: config?.starRadius ?? 0.065,
      handRadius: config?.handRadius ?? 0.045,
      collisionMargin: config?.collisionMargin ?? 0.035, // 3.5% margem configurável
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
    this.ensureStarsCount();
  }

  public pause(): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.config.onStateChange?.(this.state);
    }
  }

  public resume(): void {
    if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.config.onStateChange?.(this.state);
    }
  }

  public reset(startTime = performance.now()): void {
    this.stars = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.lastHandCoordinates = [];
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

  public spawnStar(): Star {
    const star = Star.spawnRandom({
      minX: this.config.minReachX,
      maxX: this.config.maxReachX,
      minY: this.config.minReachY,
      maxY: this.config.maxReachY,
      radius: this.config.starRadius,
    });
    this.stars.push(star);
    return star;
  }

  private ensureStarsCount(): void {
    const activeCount = this.stars.filter((s) => !s.collected).length;
    const needed = this.config.maxSimultaneousStars - activeCount;
    for (let i = 0; i < needed; i++) {
      this.spawnStar();
    }
  }

  /**
   * Ciclo principal de atualização (60 FPS):
   * Coordenadas anatômicas das mãos, checagem de colisão com margem, animações e áudio
   */
  public update(
    landmarks: NormalizedLandmark[],
    timestampMs: number = performance.now()
  ): GameStateSnapshot {
    if (this.state !== 'PLAYING') {
      return this.getSnapshot(timestampMs);
    }

    const rawDt = this.lastUpdateTimestamp > 0 ? timestampMs - this.lastUpdateTimestamp : 16.6;
    const dtMs = Math.max(0, Math.min(rawDt, 100));
    this.lastUpdateTimestamp = timestampMs;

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

    // 4. Detecção de Colisão Mãos x Estrelas Ativas
    if (!this.isProcessingCollision && handCoords.length > 0) {
      let maxProximity = 0;

      for (const star of this.stars) {
        if (star.collected) continue;

        for (const hand of handCoords) {
          const collision = this.collisionDetector.checkHandCoordinates(hand, star);

          if (collision.proximityPercentage && collision.proximityPercentage > maxProximity) {
            maxProximity = collision.proximityPercentage;
          }

          if (collision.hasCollided && collision.handType) {
            this.handleStarCollision(
              star,
              collision.handType,
              collision.touchPoint ?? hand.center,
              timestampMs
            );
            break;
          }
        }
      }

      // Feedback sonoro de proximidade se mão estiver próxima
      if (maxProximity > 75) {
        this.soundManager.playProximityFeedback(maxProximity / 100);
      }
    }

    // 5. Atualização dos sistemas visuais
    this.updateShockwaves(dtMs);
    this.updateParticles(dtMs);
    this.updateFloatingTexts(dtMs);

    // 6. Garante a contagem correta de estrelas ativas
    this.ensureStarsCount();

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

    // 1. Coleta e inicia animação visual na estrela
    star.collect(hand, timestampMs);

    // 2. Pontuação e Combo
    const scoreEvent = this.scoreSystem.recordHit(star, hand, timestampMs);
    scoreEvent.touchPoint = touchPoint;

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

    // 8. Spawna nova estrela para continuidade imediata do treino
    this.spawnStar();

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
    for (const star of this.stars) {
      star.render(ctx, width, height);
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

    // 5. Textos flutuantes de pontuação (desespelhados para leitura natural)
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.translate(ft.x * width, ft.y * height);
      ctx.scale(-1, 1); // Desfaz espelhamento do CSS overlay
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

      // 4. Badge flutuante de lateralidade anatômica (desespelhado)
      ctx.save();
      ctx.translate(cx, cy - baseRadiusPx - 14);
      ctx.scale(-1, 1); // Desfaz espelhamento do CSS overlay
      const badgeW = 82;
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
    };
  }
}
