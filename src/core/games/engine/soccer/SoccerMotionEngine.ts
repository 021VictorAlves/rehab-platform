import { isLowerLimbSpec } from '../rules/singleHandRule';
import type { BallSpeed, DynamicTarget, GameSpecification, SoccerRole } from '../types';

export interface SoccerTargetMotion {
  role: SoccerRole;
  speed: BallSpeed;
  // Coordenadas no quadrante terapêutico
  destX: number;
  destY: number;
  // Modo Goleiro (bola vindo do campo em perspectiva para o gol)
  startX: number;
  startY: number;
  arcHeight: number;
  flightDurationMs: number;
  hangDurationMs: number;
  elapsedMs: number;
  // Modo Chute (rolagem limitada dentro do quadrante do pé prescrito)
  vx: number;
  minX: number;
  maxX: number;
  baseY: number;
  bobPhase: number;
  // Estado visual
  visualScale: number;
  rotation: number;
  trail: Array<{ x: number; y: number; radiusScale: number; alpha: number }>;
}

export interface SoccerAnimationEffect {
  id: string;
  kind: 'goalkeeper_catch' | 'kick_to_goal' | 'goalkeeper_miss';
  targetLimb: 'right' | 'left' | 'both';
  handType?: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  controlX: number;
  controlY: number;
  goalX: number;
  goalY: number;
  baseRadius: number;
  pointsAdded: number;
  elapsedMs: number;
  durationMs: number;
  rotation: number;
  trail: Array<{ x: number; y: number; scale: number }>;
}

const GOALKEEPER_SPEED_TABLE: Record<
  BallSpeed,
  { flightDurationMs: number; hangDurationMs: number; spinSpeed: number }
> = {
  slow: { flightDurationMs: 2400, hangDurationMs: 1300, spinSpeed: 3.2 },
  normal: { flightDurationMs: 1750, hangDurationMs: 950, spinSpeed: 4.6 },
  fast: { flightDurationMs: 1250, hangDurationMs: 700, spinSpeed: 6.5 },
};

const KICKER_SPEED_TABLE: Record<BallSpeed, number> = {
  slow: 0.085,
  normal: 0.145,
  fast: 0.22,
};

export function isSoccerGameSpec(
  spec: Pick<GameSpecification, 'targetType' | 'scenarioId'> | null | undefined
): boolean {
  if (!spec) return false;
  return (
    spec.targetType === 'soccer' ||
    spec.targetType === 'ball' ||
    Boolean(spec.scenarioId && spec.scenarioId.startsWith('soccer'))
  );
}

export function getSoccerRole(
  spec: Pick<GameSpecification, 'movements' | 'posture' | 'bodySegment'>
): SoccerRole {
  return isLowerLimbSpec(spec) ? 'kicker' : 'goalkeeper';
}

export function getSoccerTargetMotion(target: DynamicTarget): SoccerTargetMotion | null {
  const motion = target.customData?.soccerMotion;
  if (!motion || typeof motion !== 'object') return null;
  return motion as SoccerTargetMotion;
}

export function attachSoccerMotion(
  target: DynamicTarget,
  spec: GameSpecification,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): void {
  if (!isSoccerGameSpec(spec) || spec.ballMotionMode !== 'moving') {
    if (target.customData && 'soccerMotion' in target.customData) {
      const prevMotion = getSoccerTargetMotion(target);
      if (prevMotion?.role === 'goalkeeper') {
        target.x = prevMotion.destX;
        target.y = prevMotion.destY;
      } else if (prevMotion?.role === 'kicker') {
        target.y = prevMotion.baseY;
      }
      const nextData = { ...target.customData };
      delete nextData.soccerMotion;
      target.customData = nextData;
    }
    return;
  }

  const role = getSoccerRole(spec);
  const speed: BallSpeed = spec.ballSpeed ?? 'normal';
  const existing = getSoccerTargetMotion(target);

  if (role === 'goalkeeper') {
    const cfg = GOALKEEPER_SPEED_TABLE[speed];
    const isSameRole = existing?.role === 'goalkeeper';
    const destX = isSameRole ? existing.destX : target.x;
    const destY = isSameRole ? existing.destY : target.y;
    const startX = isSameRole ? existing.startX : 0.5 + (Math.random() - 0.5) * 0.12;
    const startY = isSameRole ? existing.startY : 0.72 + Math.random() * 0.06;
    const arcHeight = isSameRole ? existing.arcHeight : 0.08 + Math.random() * 0.05;
    const elapsedMs = isSameRole ? Math.min(existing.elapsedMs, cfg.flightDurationMs * 0.9) : 0;

    if (!isSameRole) {
      target.x = startX;
      target.y = startY;
      target.armedAt = Math.max(
        target.armedAt ?? target.spawnTime + 450,
        target.spawnTime + Math.round(cfg.flightDurationMs * 0.45)
      );
    }

    const motion: SoccerTargetMotion = {
      role: 'goalkeeper',
      speed,
      destX,
      destY,
      startX,
      startY,
      arcHeight,
      flightDurationMs: cfg.flightDurationMs,
      hangDurationMs: cfg.hangDurationMs,
      elapsedMs,
      vx: 0,
      minX: bounds.minX,
      maxX: bounds.maxX,
      baseY: destY,
      bobPhase: 0,
      visualScale: isSameRole ? existing.visualScale : 0.34,
      rotation: isSameRole ? existing.rotation : 0,
      trail: isSameRole ? existing.trail : [],
    };

    target.customData = {
      ...(target.customData ?? {}),
      soccerMotion: motion,
    };
    return;
  }

  const rollSpeed = KICKER_SPEED_TABLE[speed];
  const isSameRole = existing?.role === 'kicker';
  const rawMinX = Math.max(0.12, Math.min(target.x, bounds.minX + 0.015));
  const rawMaxX = Math.min(0.88, Math.max(target.x, bounds.maxX - 0.015));
  const maxX = Math.min(0.88, Math.max(rawMinX + 0.06, rawMaxX));
  const minX = Math.max(0.12, Math.min(rawMinX, maxX - 0.06));
  const baseY = isSameRole ? existing.baseY : target.y;
  const dir = isSameRole ? (existing.vx >= 0 ? 1 : -1) : Math.random() < 0.5 ? 1 : -1;

  const motion: SoccerTargetMotion = {
    role: 'kicker',
    speed,
    destX: target.x,
    destY: baseY,
    startX: target.x,
    startY: baseY,
    arcHeight: 0,
    flightDurationMs: 0,
    hangDurationMs: 0,
    elapsedMs: isSameRole ? existing.elapsedMs : 0,
    vx: dir * rollSpeed,
    minX,
    maxX,
    baseY,
    bobPhase: isSameRole ? existing.bobPhase : 0,
    visualScale: 1.0,
    rotation: isSameRole ? existing.rotation : 0,
    trail: isSameRole ? existing.trail : [],
  };

  target.customData = {
    ...(target.customData ?? {}),
    soccerMotion: motion,
  };
}

export function stepSoccerTargetMotion(
  target: DynamicTarget,
  dtMs: number,
  _timestampMs: number
): 'active' | 'missed' {
  const motion = getSoccerTargetMotion(target);
  if (!motion) return 'active';

  const safeDtMs = Math.max(0, dtMs);
  motion.elapsedMs += safeDtMs;

  if (motion.role === 'goalkeeper') {
    const cfg = GOALKEEPER_SPEED_TABLE[motion.speed];
    const progress = Math.min(1, motion.elapsedMs / Math.max(1, motion.flightDurationMs));
    const ease = 1 - Math.pow(1 - progress, 3);

    target.x = motion.startX + (motion.destX - motion.startX) * ease;
    const linearY = motion.startY + (motion.destY - motion.startY) * ease;
    const arcLift = Math.sin(progress * Math.PI) * motion.arcHeight;
    target.y = linearY - arcLift;

    motion.visualScale = 0.34 + (1.05 - 0.34) * ease;
    motion.rotation += (safeDtMs / 1000) * cfg.spinSpeed;

    motion.trail.push({
      x: target.x,
      y: target.y,
      radiusScale: motion.visualScale,
      alpha: 0.65,
    });
    if (motion.trail.length > 8) {
      motion.trail.shift();
    }

    if (motion.elapsedMs > motion.flightDurationMs + motion.hangDurationMs) {
      return 'missed';
    }
    return 'active';
  }

  // Modo Chute: rolagem suave limitada ao quadrante do pé prescrito
  const dtSec = safeDtMs / 1000;
  const prevX = target.x;
  let nextX = target.x + motion.vx * dtSec;

  if (nextX <= motion.minX) {
    nextX = motion.minX;
    motion.vx = Math.abs(motion.vx);
  } else if (nextX >= motion.maxX) {
    nextX = motion.maxX;
    motion.vx = -Math.abs(motion.vx);
  }

  target.x = nextX;
  motion.bobPhase = (motion.bobPhase + dtSec * 7.5) % (Math.PI * 2);
  target.y = motion.baseY + Math.sin(motion.bobPhase) * 0.005;
  motion.visualScale = 1.0;
  motion.rotation += ((nextX - prevX) / Math.max(0.02, target.radius)) * 1.4;

  motion.trail.push({
    x: target.x,
    y: target.y,
    radiusScale: 1.0,
    alpha: 0.45,
  });
  if (motion.trail.length > 8) {
    motion.trail.shift();
  }

  return 'active';
}

export function createGoalkeeperCatchEffect(
  target: DynamicTarget,
  hitPoint: { x: number; y: number },
  handType: string,
  pointsAdded: number
): SoccerAnimationEffect {
  const motion = getSoccerTargetMotion(target);
  return {
    id: `gk_catch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'goalkeeper_catch',
    targetLimb: target.targetLimb ?? 'both',
    handType,
    startX: target.x,
    startY: target.y,
    x: hitPoint.x,
    y: hitPoint.y,
    controlX: hitPoint.x,
    controlY: hitPoint.y,
    goalX: hitPoint.x,
    goalY: hitPoint.y,
    baseRadius: target.radius * (motion?.visualScale ?? 1),
    pointsAdded,
    elapsedMs: 0,
    durationMs: 540,
    rotation: motion?.rotation ?? 0,
    trail: [],
  };
}

export function createGoalkeeperMissEffect(target: DynamicTarget): SoccerAnimationEffect {
  const motion = getSoccerTargetMotion(target);
  return {
    id: `gk_miss_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'goalkeeper_miss',
    targetLimb: target.targetLimb ?? 'both',
    startX: target.x,
    startY: target.y,
    x: target.x,
    y: target.y,
    controlX: target.x,
    controlY: target.y,
    goalX: target.x,
    goalY: Math.max(0.18, target.y - 0.06),
    baseRadius: target.radius * (motion?.visualScale ?? 1),
    pointsAdded: 0,
    elapsedMs: 0,
    durationMs: 500,
    rotation: motion?.rotation ?? 0,
    trail: [],
  };
}

export function createKickToGoalEffect(
  target: DynamicTarget,
  _hitPoint: { x: number; y: number },
  pointsAdded: number
): SoccerAnimationEffect {
  const motion = getSoccerTargetMotion(target);
  const goalX = 0.34 + Math.random() * 0.32;
  const goalY = 0.31 + Math.random() * 0.14;
  const controlX = (target.x + goalX) / 2 + (goalX - target.x) * 0.14;
  const controlY = Math.min(target.y, goalY) - 0.18;

  return {
    id: `kick_goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'kick_to_goal',
    targetLimb: target.targetLimb ?? 'both',
    startX: target.x,
    startY: target.y,
    x: target.x,
    y: target.y,
    controlX,
    controlY,
    goalX,
    goalY,
    baseRadius: target.radius,
    pointsAdded,
    elapsedMs: 0,
    durationMs: 880,
    rotation: motion?.rotation ?? 0,
    trail: [{ x: target.x, y: target.y, scale: 1.0 }],
  };
}

export function evaluateKickBallPosition(
  effect: SoccerAnimationEffect,
  progress: number
): { x: number; y: number; scale: number; phase: 'flight' | 'net_impact'; netProgress: number } {
  const p = Math.max(0, Math.min(1, progress));

  if (p <= 0.62) {
    const t = p / 0.62;
    const inv = 1 - t;
    const x =
      inv * inv * effect.startX + 2 * inv * t * effect.controlX + t * t * effect.goalX;
    const y =
      inv * inv * effect.startY + 2 * inv * t * effect.controlY + t * t * effect.goalY;
    const scale = 1.0 + (0.44 - 1.0) * t;
    return { x, y, scale, phase: 'flight', netProgress: 0 };
  }

  const netProgress = (p - 0.62) / (1 - 0.62);
  const dampedDrop = Math.sin(netProgress * Math.PI * 0.85) * 0.015 + netProgress * 0.02;
  return {
    x: effect.goalX,
    y: Math.min(0.475, effect.goalY + dampedDrop),
    scale: 0.44 - netProgress * 0.03,
    phase: 'net_impact',
    netProgress,
  };
}

export function stepSoccerAnimationEffects(
  effects: SoccerAnimationEffect[],
  dtMs: number,
  liveHandPoints?: {
    right?: { x: number; y: number } | null;
    left?: { x: number; y: number } | null;
  }
): SoccerAnimationEffect[] {
  if (effects.length === 0) return effects;

  const active: SoccerAnimationEffect[] = [];
  const safeDtMs = Math.max(0, dtMs);

  for (const effect of effects) {
    effect.elapsedMs += safeDtMs;
    if (effect.elapsedMs >= effect.durationMs) continue;

    const progress = effect.elapsedMs / effect.durationMs;

    if (effect.kind === 'goalkeeper_catch') {
      if (effect.elapsedMs < 380 && liveHandPoints) {
        const handPt = effect.handType?.includes('right')
          ? liveHandPoints.right
          : effect.handType?.includes('left')
            ? liveHandPoints.left
            : null;
        if (handPt) {
          effect.x += (handPt.x - effect.x) * 0.65;
          effect.y += (handPt.y - effect.y) * 0.65;
        }
      }
      effect.rotation += (safeDtMs / 1000) * 1.5;
    } else if (effect.kind === 'kick_to_goal') {
      const evaluated = evaluateKickBallPosition(effect, progress);
      effect.x = evaluated.x;
      effect.y = evaluated.y;
      effect.rotation += (safeDtMs / 1000) * (evaluated.phase === 'flight' ? 14 : 2.5);
      if (evaluated.phase === 'flight') {
        effect.trail.push({ x: evaluated.x, y: evaluated.y, scale: evaluated.scale });
        if (effect.trail.length > 10) {
          effect.trail.shift();
        }
      }
    } else if (effect.kind === 'goalkeeper_miss') {
      effect.y -= (safeDtMs / 1000) * 0.06;
      effect.rotation += (safeDtMs / 1000) * 4;
    }

    active.push(effect);
  }

  return active;
}
