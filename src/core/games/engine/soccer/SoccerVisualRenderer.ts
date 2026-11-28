import type { DynamicTarget } from '../types';
import {
  evaluateKickBallPosition,
  getSoccerTargetMotion,
  type SoccerAnimationEffect,
} from './SoccerMotionEngine';

export type BallGraphicDrawer = (
  ctx: CanvasRenderingContext2D,
  radius: number,
  rotation: number
) => void;

/**
 * Desenha guias antecipatórias de trajetória, sombra no gramado e rastro da bola
 * imediatamente antes do desenho principal do alvo.
 */
export function renderSoccerTargetPrePass(
  ctx: CanvasRenderingContext2D,
  target: DynamicTarget,
  width: number,
  height: number,
  isMirrored: boolean
): void {
  const motion = getSoccerTargetMotion(target);
  if (!motion) return;

  const minDim = Math.min(width, height);
  const sideColor =
    target.targetLimb === 'right'
      ? '#f97316'
      : target.targetLimb === 'left'
        ? '#06b6d4'
        : '#10b981';

  ctx.save();

  if (motion.role === 'goalkeeper') {
    const destPx = motion.destX * width;
    const destPy = motion.destY * height;
    const startPx = motion.startX * width;
    const startPy = motion.startY * height;
    const midPx = (startPx + destPx) / 2;
    const midPy = (startPy + destPy) / 2 - motion.arcHeight * height;
    const destRadius = target.radius * minDim;
    const progress = Math.min(1, motion.elapsedMs / Math.max(1, motion.flightDurationMs));

    // Curva pontilhada indicando trajetória futura até o quadrante da defesa
    ctx.beginPath();
    ctx.setLineDash([7, 7]);
    ctx.moveTo(target.x * width, target.y * height);
    ctx.quadraticCurveTo(midPx, midPy, destPx, destPy);
    ctx.strokeStyle =
      target.targetLimb === 'right'
        ? 'rgba(249, 115, 22, 0.45)'
        : target.targetLimb === 'left'
          ? 'rgba(6, 182, 212, 0.45)'
          : 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);

    // Retículo projetado no ponto de defesa
    ctx.beginPath();
    ctx.setLineDash([6, 5]);
    ctx.arc(destPx, destPy, destRadius * 1.15, 0, Math.PI * 2);
    ctx.strokeStyle = sideColor;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.72;
    ctx.stroke();
    ctx.setLineDash([]);

    // Anel contraindo sincronizado com a chegada da bola
    const approachScale = 1.9 - 0.75 * progress;
    ctx.beginPath();
    ctx.arc(destPx, destPy, destRadius * approachScale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Sombra sutil no campo acompanhando X da bola
    ctx.beginPath();
    ctx.ellipse(
      target.x * width,
      (motion.startY + 0.04) * height,
      destRadius * (0.4 + 0.3 * progress),
      destRadius * 0.16,
      0,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
    ctx.fill();

    // Rastro translúcido da trajetória
    for (let i = 0; i < motion.trail.length; i++) {
      const node = motion.trail[i];
      const frac = (i + 1) / motion.trail.length;
      ctx.beginPath();
      ctx.arc(
        node.x * width,
        node.y * height,
        target.radius * minDim * node.radiusScale * 0.72 * frac,
        0,
        Math.PI * 2
      );
      ctx.fillStyle =
        target.targetLimb === 'right'
          ? `rgba(251, 146, 60, ${0.18 * frac})`
          : `rgba(56, 189, 248, ${0.18 * frac})`;
      ctx.fill();
    }
  } else {
    // Modo Chute: sombra de contato no gramado e rastro de rolagem
    const rPx = target.radius * minDim;
    ctx.beginPath();
    ctx.ellipse(
      target.x * width,
      (motion.baseY + target.radius * 0.9) * height,
      rPx * 0.92,
      rPx * 0.24,
      0,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
    ctx.fill();

    for (let i = 0; i < motion.trail.length; i++) {
      const node = motion.trail[i];
      const frac = (i + 1) / motion.trail.length;
      ctx.beginPath();
      ctx.arc(node.x * width, node.y * height, rPx * 0.55 * frac, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.16 * frac})`;
      ctx.fill();
    }

    // Subtítulo discreto na zona de rolagem sem interferir com a leitura
    if (isMirrored) {
      // Mantém referência de parâmetro usada pelo canvas para simetria da assinatura
      ctx.globalAlpha = 1;
    }
  }

  ctx.restore();
}

/**
 * Renderiza animações pós-interação (Defesa agarrando a bola nas luvas,
 * Chute parabólico estufando a rede do gol, ou bola perdida na rede).
 */
export function renderSoccerAnimationEffects(
  ctx: CanvasRenderingContext2D,
  effects: SoccerAnimationEffect[],
  width: number,
  height: number,
  isMirrored: boolean,
  drawBallGraphic: BallGraphicDrawer
): void {
  if (effects.length === 0) return;

  const minDim = Math.min(width, height);

  for (const effect of effects) {
    const progress = Math.max(0, Math.min(1, effect.elapsedMs / effect.durationMs));

    if (effect.kind === 'goalkeeper_catch') {
      const px = effect.x * width;
      const py = effect.y * height;
      const baseR = effect.baseRadius * minDim;

      // Squash-and-stretch elástico ao agarrar a bola
      const squash = progress < 0.28 ? 1 + Math.sin((progress / 0.28) * Math.PI) * 0.22 : 1;
      const scaleX = squash;
      const scaleY = 1 / squash;
      const fadeAlpha = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;

      ctx.save();
      ctx.globalAlpha = fadeAlpha;
      ctx.translate(px, py);

      // Aura dourada/esmeralda de defesa
      const glow = ctx.createRadialGradient(0, 0, baseR * 0.4, 0, 0, baseR * 1.9);
      glow.addColorStop(0, 'rgba(16, 185, 129, 0.55)');
      glow.addColorStop(0.6, 'rgba(250, 204, 21, 0.25)');
      glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.9, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();

      // Bola deformada pelo impacto nas luvas
      ctx.save();
      ctx.scale(scaleX, scaleY);
      drawBallGraphic(ctx, baseR * 0.94, effect.rotation);
      ctx.restore();

      // Arcos estilizados representando as luvas de goleiro segurando a bola
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = Math.max(4, baseR * 0.18);
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.arc(-baseR * 0.12, 0, baseR * 1.12, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(baseR * 0.12, 0, baseR * 1.12, -Math.PI * 0.35, Math.PI * 0.35);
      ctx.stroke();

      // Texto de feedback "🧤 DEFESA!" desespelhado quando necessário
      ctx.save();
      ctx.translate(0, -baseR * 1.48);
      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = '900 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#34d399';
      ctx.shadowColor = 'rgba(2, 6, 23, 0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText('🧤 DEFESA!', 0, 0);
      ctx.restore();

      ctx.restore();
    } else if (effect.kind === 'kick_to_goal') {
      const evaluated = evaluateKickBallPosition(effect, progress);
      const px = evaluated.x * width;
      const py = evaluated.y * height;
      const ballRadius = effect.baseRadius * minDim * evaluated.scale;
      const fadeAlpha =
        evaluated.phase === 'net_impact' && evaluated.netProgress > 0.7
          ? Math.max(0, 1 - (evaluated.netProgress - 0.7) / 0.3)
          : 1;

      ctx.save();
      ctx.globalAlpha = fadeAlpha;

      // Sombra no gramado correndo até a linha do gol
      const tFlight = Math.min(1, progress / 0.62);
      const groundX = effect.startX + (effect.goalX - effect.startX) * tFlight;
      const groundY = effect.startY + (0.56 - effect.startY) * tFlight;
      ctx.beginPath();
      ctx.ellipse(
        groundX * width,
        groundY * height,
        ballRadius * 0.9,
        ballRadius * 0.25,
        0,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(2, 6, 23, 0.32)';
      ctx.fill();

      // Rastro estilo cometa do chute
      for (let i = 0; i < effect.trail.length; i++) {
        const pt = effect.trail[i];
        const frac = (i + 1) / effect.trail.length;
        ctx.beginPath();
        ctx.arc(
          pt.x * width,
          pt.y * height,
          effect.baseRadius * minDim * pt.scale * 0.65 * frac,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = `rgba(250, 204, 21, ${0.26 * frac})`;
        ctx.fill();
      }

      // Bola voando / girando em direção ao fundo da rede
      ctx.save();
      ctx.translate(px, py);
      drawBallGraphic(ctx, ballRadius, effect.rotation);
      ctx.restore();

      // Ondas de rede estufando no impacto + comemoração "⚽ GOLAÇO!"
      if (evaluated.phase === 'net_impact') {
        const netGx = effect.goalX * width;
        const netGy = effect.goalY * height;

        for (let ring = 0; ring < 2; ring++) {
          const ringP = Math.max(0, Math.min(1, evaluated.netProgress * 1.15 - ring * 0.22));
          if (ringP <= 0) continue;
          const netR = effect.baseRadius * minDim * (0.6 + ringP * 2.1);
          ctx.beginPath();
          ctx.moveTo(netGx, netGy - netR);
          ctx.lineTo(netGx + netR, netGy);
          ctx.lineTo(netGx, netGy + netR);
          ctx.lineTo(netGx - netR, netGy);
          ctx.closePath();
          ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - ringP) * 0.85})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Partículas douradas de celebração ao bater na rede
        for (let spark = 0; spark < 8; spark++) {
          const angle = (spark * Math.PI * 2) / 8 + evaluated.netProgress * 0.8;
          const dist = effect.baseRadius * minDim * (0.5 + evaluated.netProgress * 1.9);
          ctx.beginPath();
          ctx.arc(
            netGx + Math.cos(angle) * dist,
            netGy + Math.sin(angle) * dist,
            3.5,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = `rgba(250, 204, 21, ${1 - evaluated.netProgress})`;
          ctx.fill();
        }

        ctx.save();
        ctx.translate(netGx, Math.max(28, netGy - effect.baseRadius * minDim * 1.45));
        if (isMirrored) ctx.scale(-1, 1);
        ctx.font = '900 22px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#facc15';
        ctx.shadowColor = 'rgba(2, 6, 23, 0.95)';
        ctx.shadowBlur = 10;
        ctx.fillText('⚽ GOLAÇO!', 0, 0);
        ctx.restore();
      }

      ctx.restore();
    } else if (effect.kind === 'goalkeeper_miss') {
      const px = effect.x * width;
      const py = effect.y * height;
      const r = effect.baseRadius * minDim * Math.max(0.38, 1 - progress * 0.45);
      const alpha = Math.max(0, 1 - progress);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(px, py, r * (1.2 + progress * 1.1), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.translate(px, py);
      drawBallGraphic(ctx, r, effect.rotation);
      ctx.restore();

      ctx.save();
      ctx.translate(px, py - r * 1.5);
      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = 'bold 14px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fbbf24';
      ctx.shadowColor = 'rgba(2, 6, 23, 0.9)';
      ctx.shadowBlur = 6;
      ctx.fillText('Passou!', 0, 0);
      ctx.restore();

      ctx.restore();
    }
  }
}
