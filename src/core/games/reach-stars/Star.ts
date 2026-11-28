import { LateralidadeService } from '../../motion/LateralidadeService';
import type { HandType, StarData, StarType } from './types';

export class Star {
  public readonly id: string;
  public x: number;
  public y: number;
  public radius: number;
  public points: number;
  public spawnTime: number;

  public collected: boolean = false;
  public collectedBy?: HandType;
  public collectedAt?: number;
  public starType: StarType;
  public targetLimb?: 'right' | 'left' | 'both';
  public pulsePhase: number = 0;

  // Estados da Animação de Coleta, Proteção Anti-Camping e Alerta de Mão Incorreta
  public isCollecting: boolean = false;
  public collectProgress: number = 0;
  public collectDurationMs: number = 280;
  public isFinished: boolean = false;
  public wrongHitFlash: number = 0;
  public armedAt: number;
  public blockedUntilCleared: boolean = false;
  public hitConfirmFrames: number = 0;

  constructor(
    x: number,
    y: number,
    radius = 0.065,
    points = 10,
    starType: StarType = 'standard',
    spawnTime = performance.now(),
    targetLimb: 'right' | 'left' | 'both' = 'both',
    spawnGraceMs = 450
  ) {
    this.id = `star_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.points = points;
    this.starType = starType;
    this.spawnTime = spawnTime;
    this.armedAt = spawnTime + spawnGraceMs;
    this.targetLimb = targetLimb;
  }

  public static spawnRandom(bounds?: {
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
    radius?: number;
    type?: StarType;
    targetLimb?: 'right' | 'left' | 'both';
    spawnTime?: number;
    spawnGraceMs?: number;
  }): Star {
    const minX = bounds?.minX ?? 0.15;
    const maxX = bounds?.maxX ?? 0.85;
    const minY = bounds?.minY ?? 0.15;
    const maxY = bounds?.maxY ?? 0.65;
    const radius = bounds?.radius ?? 0.065;
    const starType = bounds?.type ?? (Math.random() > 0.8 ? 'golden' : 'standard');
    const points = starType === 'golden' ? 25 : 10;
    const spawnTime = bounds?.spawnTime ?? performance.now();

    const x = minX + Math.random() * (maxX - minX);
    const y = minY + Math.random() * (maxY - minY);

    return new Star(
      x,
      y,
      radius,
      points,
      starType,
      spawnTime,
      bounds?.targetLimb ?? 'both',
      bounds?.spawnGraceMs ?? 450
    );
  }

  public update(dtMs: number): void {
    if (this.wrongHitFlash > 0) {
      this.wrongHitFlash = Math.max(0, this.wrongHitFlash - dtMs / 350);
    }

    if (this.isCollecting) {
      this.collectProgress += dtMs / this.collectDurationMs;
      if (this.collectProgress >= 1.0) {
        this.collectProgress = 1.0;
        this.isFinished = true;
      }
      return;
    }

    if (this.collected) return;
    this.pulsePhase = (this.pulsePhase + (dtMs / 1000) * 4) % (Math.PI * 2);
  }

  public collect(hand: HandType, timestampMs = performance.now()): number {
    if (this.collected) return 0;
    this.collected = true;
    this.collectedBy = hand;
    this.collectedAt = timestampMs;
    this.isCollecting = true;
    this.collectProgress = 0;
    return this.points;
  }

  public toJSON(): StarData {
    return {
      id: this.id,
      x: this.x,
      y: this.y,
      radius: this.radius,
      points: this.points,
      spawnTime: this.spawnTime,
      collected: this.collected,
      isCollecting: this.isCollecting,
      collectProgress: this.collectProgress,
      collectedBy: this.collectedBy,
      collectedAt: this.collectedAt,
      starType: this.starType,
      targetLimb: this.targetLimb,
      pulsePhase: this.pulsePhase,
    };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    currentTimeMs = performance.now()
  ): void {
    if (this.isFinished) return;

    const shakeOffset =
      this.wrongHitFlash > 0 ? Math.sin(this.wrongHitFlash * Math.PI * 6) * 8 : 0;
    const cx = this.x * width + shakeOffset;
    const cy = this.y * height;
    const baseRadius = this.radius * Math.min(width, height);

    const isGolden = this.starType === 'golden';
    const mainColor =
      this.targetLimb === 'right'
        ? '#f97316'
        : this.targetLimb === 'left'
          ? '#06b6d4'
          : isGolden
            ? '#facc15'
            : '#38bdf8';

    ctx.save();

    if (this.isCollecting) {
      const p = this.collectProgress;
      const scale = p < 0.25 ? 1.0 + p * 0.8 : Math.max(0, 1.2 - (p - 0.25) * 1.6);
      const alpha = Math.max(0, 1.0 - p);
      const rotation = p * Math.PI * 3;

      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.rotate(rotation);

      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * scale * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = isGolden ? 'rgba(254, 240, 138, 0.9)' : 'rgba(224, 242, 254, 0.9)';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 20;
      ctx.fill();

      this.drawStarPolygon(ctx, 0, 0, 5, baseRadius * scale, baseRadius * scale * 0.45);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.restore();
      return;
    }

    const graceDuration = Math.max(1, this.armedAt - this.spawnTime);
    const armingProgress =
      this.armedAt > this.spawnTime
        ? Math.max(0, Math.min(1, (currentTimeMs - this.spawnTime) / graceDuration))
        : 1;
    const isArmed = currentTimeMs >= this.armedAt;
    const armScale = isArmed ? 1 : 0.72 + 0.28 * armingProgress;

    if (!isArmed) {
      ctx.globalAlpha = 0.52 + 0.48 * armingProgress;
    } else if (this.blockedUntilCleared) {
      ctx.globalAlpha = 0.68;
    }

    const animatedRadius = baseRadius * armScale * (1.0 + Math.sin(this.pulsePhase) * 0.1);
    const glowColor =
      this.targetLimb === 'right'
        ? 'rgba(249, 115, 22, 0.42)'
        : this.targetLimb === 'left'
          ? 'rgba(6, 182, 212, 0.42)'
          : isGolden
            ? 'rgba(250, 204, 21, 0.45)'
            : 'rgba(56, 189, 248, 0.45)';

    ctx.beginPath();
    ctx.arc(cx, cy, animatedRadius * 1.6, 0, 2 * Math.PI);
    ctx.fillStyle = glowColor;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, animatedRadius * 1.15, 0, 2 * Math.PI);
    ctx.strokeStyle =
      this.wrongHitFlash > 0
        ? `rgba(239, 68, 68, ${this.wrongHitFlash})`
        : isGolden
          ? 'rgba(254, 240, 138, 0.7)'
          : 'rgba(186, 230, 253, 0.7)';
    ctx.lineWidth = this.wrongHitFlash > 0 ? 4.5 : 2.5;
    ctx.stroke();

    if (!isArmed || this.blockedUntilCleared) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, animatedRadius * 1.38, 0, Math.PI * 2);
      ctx.strokeStyle = this.blockedUntilCleared
        ? 'rgba(251, 191, 36, 0.85)'
        : 'rgba(226, 232, 240, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    this.drawStarPolygon(ctx, cx, cy, 5, animatedRadius, animatedRadius * 0.48);
    ctx.fillStyle = mainColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, animatedRadius * 0.22, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Badge de lateralidade estrita (DIREITA / ESQUERDA)
    if (this.targetLimb && this.targetLimb !== 'both') {
      const isMirrored = LateralidadeService.getInstance().getCalibration().isMirrored;
      ctx.save();
      ctx.translate(cx, cy + animatedRadius + 14);
      const badgeW = 68;
      const badgeH = 18;
      ctx.fillStyle = this.targetLimb === 'right' ? '#f97316' : '#06b6d4';
      ctx.beginPath();
      ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 5);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.targetLimb === 'right' ? 'DIREITA' : 'ESQUERDA', 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawStarPolygon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    spikes: number,
    outerRadius: number,
    innerRadius: number
  ): void {
    let rot = (Math.PI / 2) * 3;
    let x = cx;
    let y = cy;
    const step = Math.PI / spikes;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);

    for (let i = 0; i < spikes; i++) {
      x = cx + Math.cos(rot) * outerRadius;
      y = cy + Math.sin(rot) * outerRadius;
      ctx.lineTo(x, y);
      rot += step;

      x = cx + Math.cos(rot) * innerRadius;
      y = cy + Math.sin(rot) * innerRadius;
      ctx.lineTo(x, y);
      rot += step;
    }
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
  }
}
