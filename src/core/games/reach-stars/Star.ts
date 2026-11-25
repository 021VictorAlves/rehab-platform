import type { HandType, StarData, StarType } from './types';

export class Star {
  public readonly id: string;
  public x: number;
  public y: number;
  public radius: number;
  public points: number;
  public readonly spawnTime: number;

  public collected: boolean = false;
  public collectedBy?: HandType;
  public collectedAt?: number;
  public starType: StarType;
  public pulsePhase: number = 0;

  // Estados da Animação de Coleta
  public isCollecting: boolean = false;
  public collectProgress: number = 0;
  public collectDurationMs: number = 280; // Duração da animação de implosão/brilho
  public isFinished: boolean = false;

  constructor(
    x: number,
    y: number,
    radius = 0.065,
    points = 10,
    starType: StarType = 'standard',
    spawnTime = performance.now()
  ) {
    this.id = `star_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.points = points;
    this.starType = starType;
    this.spawnTime = spawnTime;
  }

  public static spawnRandom(bounds?: {
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
    radius?: number;
    type?: StarType;
  }): Star {
    const minX = bounds?.minX ?? 0.15;
    const maxX = bounds?.maxX ?? 0.85;
    const minY = bounds?.minY ?? 0.15;
    const maxY = bounds?.maxY ?? 0.65;
    const radius = bounds?.radius ?? 0.065;
    const starType = bounds?.type ?? (Math.random() > 0.8 ? 'golden' : 'standard');
    const points = starType === 'golden' ? 25 : 10;

    const x = minX + Math.random() * (maxX - minX);
    const y = minY + Math.random() * (maxY - minY);

    return new Star(x, y, radius, points, starType);
  }

  public update(dtMs: number): void {
    if (this.isCollecting) {
      this.collectProgress += dtMs / this.collectDurationMs;
      if (this.collectProgress >= 1.0) {
        this.collectProgress = 1.0;
        this.isFinished = true;
      }
      return;
    }

    if (this.collected) return;
    // Animação de pulsação suave contínua
    this.pulsePhase = (this.pulsePhase + (dtMs / 1000) * 4) % (Math.PI * 2);
  }

  /**
   * Inicia a animação de coleta e marca a estrela como pontuada
   */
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
      pulsePhase: this.pulsePhase,
    };
  }

  /**
   * Renderiza a estrela ou a sua animação de coleta no Canvas
   */
  public render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (this.isFinished) return;

    const cx = this.x * width;
    const cy = this.y * height;
    const baseRadius = this.radius * width;

    const isGolden = this.starType === 'golden';
    const mainColor = isGolden ? '#facc15' : '#38bdf8';

    ctx.save();

    // 1. Renderização durante a Animação de Coleta (Implosão, Rotação e Flash de Luz)
    if (this.isCollecting) {
      const p = this.collectProgress; // 0.0 a 1.0
      // Escala: inicia em 1.0, infla para 1.2 e implode para 0.0
      const scale = p < 0.25 ? 1.0 + p * 0.8 : Math.max(0, 1.2 - (p - 0.25) * 1.6);
      const alpha = Math.max(0, 1.0 - p);
      const rotation = p * Math.PI * 3; // Rotação rápida na coleta

      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.rotate(rotation);

      // Flash brilhante no centro da estrela
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * scale * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = isGolden ? 'rgba(254, 240, 138, 0.9)' : 'rgba(224, 242, 254, 0.9)';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 20;
      ctx.fill();

      // Polígono da estrela encolhendo com rotação
      this.drawStarPolygon(ctx, 0, 0, 5, baseRadius * scale, baseRadius * scale * 0.45);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.restore();
      return;
    }

    // 2. Renderização em estado normal (Flutuando e Pulsando)
    const animatedRadius = baseRadius * (1.0 + Math.sin(this.pulsePhase) * 0.1);
    const glowColor = isGolden ? 'rgba(250, 204, 21, 0.45)' : 'rgba(56, 189, 248, 0.45)';

    // Halo externo
    ctx.beginPath();
    ctx.arc(cx, cy, animatedRadius * 1.6, 0, 2 * Math.PI);
    ctx.fillStyle = glowColor;
    ctx.fill();

    // Anel de alcance pulsante
    ctx.beginPath();
    ctx.arc(cx, cy, animatedRadius * 1.15, 0, 2 * Math.PI);
    ctx.strokeStyle = isGolden ? 'rgba(254, 240, 138, 0.7)' : 'rgba(186, 230, 253, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Desenho da Estrela de 5 pontas
    this.drawStarPolygon(ctx, cx, cy, 5, animatedRadius, animatedRadius * 0.48);
    ctx.fillStyle = mainColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Centro brilhante
    ctx.beginPath();
    ctx.arc(cx, cy, animatedRadius * 0.22, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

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
