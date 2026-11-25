import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type {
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
  TargetHitEvent,
  TargetSpawnStrategy,
} from './types';
import { MetricsCollectorObserver } from './observers/MetricsCollectorObserver';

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

  private spawnStrategy: TargetSpawnStrategy;
  private movementRule: MovementRuleStrategy;
  private scoringStrategy: ScoringStrategy;
  private completionStrategy: CompletionStrategy;

  private observers: GameObserver[] = [];
  private metricsCollector: MetricsCollectorObserver;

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
    this.spawnStrategy = spawnStrategy;
    this.movementRule = movementRule;
    this.scoringStrategy = scoringStrategy;
    this.completionStrategy = completionStrategy;
    this.collisionMargin = spec.margin ?? 0.04;

    this.metricsCollector = new MetricsCollectorObserver(spec.targets, spec.duration);
    this.addObserver(this.metricsCollector);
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

  public start(): void {
    this.status = 'RUNNING';
    this.startTime = Date.now();
    this.score = 0;
    this.combo = 0;
    this.lastHitTime = 0;
    this.activeTargets = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];

    this.notifyObservers((obs) => obs.onGameStart?.(this.getSnapshot()));

    // Spawna o primeiro alvo
    this.spawnNextTarget();
  }

  public pause(): void {
    if (this.status === 'RUNNING') {
      this.status = 'PAUSED';
    }
  }

  public resume(): void {
    if (this.status === 'PAUSED') {
      this.status = 'RUNNING';
    }
  }

  public reset(): void {
    this.status = 'IDLE';
    this.score = 0;
    this.combo = 0;
    this.lastHitTime = 0;
    this.activeTargets = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
  }

  public stop(): GameCompletionSummary {
    this.status = 'COMPLETED';
    const summary = this.metricsCollector.getSummary(this.spec);
    this.notifyObservers((obs) => obs.onGameComplete?.(summary));
    return summary;
  }

  // ==========================================
  // SPAWN E GESTÃO DE ALVOS
  // ==========================================

  private spawnNextTarget(): void {
    const metrics = this.getMetrics();
    if (metrics.targetsHit >= this.spec.targets) {
      return;
    }

    const newTarget = this.spawnStrategy.spawn(this.spec, this.activeTargets, Date.now());
    this.activeTargets.push(newTarget);
    this.notifyObservers((obs) => obs.onTargetSpawned?.(newTarget));
  }

  // ==========================================
  // ATUALIZAÇÃO DO MOTOR (FRAME LOOP)
  // ==========================================

  public update(landmarks: NormalizedLandmark[], timestampMs = Date.now()): void {
    if (this.status !== 'RUNNING') {
      this.updateVisualEffects();
      return;
    }

    // 1. Garante que haja alvos ativos se a meta não foi alcançada
    const currentMetrics = this.getMetrics();
    if (this.activeTargets.length === 0 && currentMetrics.targetsHit < this.spec.targets) {
      this.spawnNextTarget();
    }

    // 2. Valida colisões e regras de movimento nos alvos ativos
    for (let i = this.activeTargets.length - 1; i >= 0; i--) {
      const target = this.activeTargets[i];
      if (!target.active) continue;

      // Anima pulsação do alvo
      target.pulsePhase = (target.pulsePhase + 0.05) % (Math.PI * 2);

      const validation = this.movementRule.validate(target, landmarks, this.collisionMargin);

      if (validation.hasHit && validation.hitPoint && validation.handType) {
        // Alvo atingido com sucesso!
        target.active = false;
        this.activeTargets.splice(i, 1);

        const reactionTimeMs = Math.max(50, timestampMs - target.spawnTime);

        const hitEvent: TargetHitEvent = {
          target,
          hitPoint: validation.hitPoint,
          handType: validation.handType,
          timestamp: timestampMs,
          reactionTimeMs,
          isCorrectLimb: validation.isCorrectLimb,
        };

        // Calcula pontuação pela Strategy
        const scoreResult = this.scoringStrategy.calculate(
          hitEvent,
          this.score,
          this.combo,
          this.lastHitTime
        );

        this.score = scoreResult.totalScore;
        this.combo = scoreResult.comboCount;
        this.lastHitTime = timestampMs;

        // Dispara efeitos visuais e notificações
        this.createHitEffects(validation.hitPoint.x, validation.hitPoint.y, scoreResult);
        this.notifyObservers((obs) => obs.onTargetHit?.(hitEvent, scoreResult));
        this.notifyObservers((obs) =>
          obs.onScoreUpdated?.(this.score, scoreResult.pointsAdded, this.combo)
        );

        // Se ainda faltam alvos, gera o próximo
        if (currentMetrics.targetsHit + 1 < this.spec.targets) {
          this.spawnNextTarget();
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

    // 1. Renderiza alvos dinâmicos
    for (const target of this.activeTargets) {
      if (!target.active) continue;

      const px = target.x * width;
      const py = target.y * height;
      const baseR = target.radius * Math.min(width, height);
      const pulseScale = 1 + Math.sin(target.pulsePhase) * 0.12;
      const r = baseR * pulseScale;

      ctx.save();
      ctx.translate(px, py);

      if (target.type === 'star') {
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
        this.renderSoccerBall(ctx, r, target.targetLimb, target.pulsePhase);
      } else {
        this.renderOrb(ctx, r, target.targetLimb);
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

    // 4. Renderiza Textos Flutuantes (desespelhados para leitura natural)
    for (const ft of this.floatingTexts) {
      const px = ft.x * width;
      const py = ft.y * height;

      ctx.save();
      ctx.translate(px, py);
      ctx.scale(-1, 1); // Desfaz espelhamento do CSS overlay
      ctx.font = 'bold 20px Inter, sans-serif';
      ctx.fillStyle = ft.color;
      ctx.globalAlpha = ft.alpha;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 6;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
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
    pulsePhase = 0
  ): void {
    ctx.save();

    // Rotação sutil conforme o tempo
    ctx.rotate(pulsePhase * 0.4);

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

    this.renderLimbBadge(ctx, radius, targetLimb);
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
      ctx.save();
      const label = targetLimb === 'right' ? 'DIREITA' : 'ESQUERDA';
      const bgCol = targetLimb === 'right' ? '#f97316' : '#06b6d4';
      ctx.fillStyle = bgCol;
      ctx.beginPath();
      ctx.roundRect(-26, outerR * 0.75, 52, 16, 4);
      ctx.fill();

      // Desfaz espelhamento horizontal para texto perfeitamente legível
      ctx.translate(0, outerR * 0.75 + 8);
      ctx.scale(-1, 1);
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
    return this.metricsCollector.getSummary(this.spec);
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
