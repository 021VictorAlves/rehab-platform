import type { GameSpecification } from '../types';

export const SINGLE_HAND_SCORING_RULE =
  'Quando o jogo pontuar apenas com uma mão por vez, não é necessário manter a outra mão levantada.';

const LOWER_LIMB_KEYWORDS = ['foot', 'feet', 'kick', 'leg', 'chute', 'pe_'] as const;
const UPPER_LIMB_KEYWORDS = ['arm', 'hand', 'braco', 'mao'] as const;
const REDUNDANT_BILATERAL_TOKENS = new Set(['both_arms_up', 'both', 'ambos', 'bilateral']);

export function isLowerLimbSpec(
  spec: Pick<GameSpecification, 'movements' | 'posture' | 'bodySegment'>
): boolean {
  const movements = (spec.movements || []).map((m) => m.toLowerCase());

  const explicitlyUpper =
    spec.bodySegment === 'upper_limbs' ||
    spec.bodySegment === 'bracos' ||
    movements.some((m) => UPPER_LIMB_KEYWORDS.some((kw) => m.includes(kw)));

  const explicitlyLower =
    spec.bodySegment === 'lower_limbs' ||
    spec.bodySegment === 'pernas' ||
    movements.some(
      (m) => LOWER_LIMB_KEYWORDS.some((kw) => m.includes(kw)) || m.endsWith('_pe')
    );

  return (
    explicitlyLower ||
    ((spec.posture === 'standing' || spec.posture === 'em_pe') && !explicitlyUpper)
  );
}

export function isSingleHandScoringSpec(
  spec: Pick<GameSpecification, 'movements' | 'posture' | 'bodySegment'>
): boolean {
  return !isLowerLimbSpec(spec);
}

export function normalizeGameSpecForSingleHandRule(spec: GameSpecification): GameSpecification {
  if (isLowerLimbSpec(spec)) {
    return { ...spec };
  }

  const rawMovements = Array.isArray(spec.movements) ? [...spec.movements] : ['right_arm_up'];
  const lowered = rawMovements.map((m) => m.toLowerCase());
  const hasExplicitSide = lowered.some(
    (m) => m.includes('right') || m.includes('direit') || m.includes('left') || m.includes('esquerd')
  );
  const hasRedundantBilateral = lowered.some((m) => REDUNDANT_BILATERAL_TOKENS.has(m));

  let normalizedMovements = rawMovements;
  if (hasExplicitSide && hasRedundantBilateral) {
    const filtered = rawMovements.filter(
      (m) => !REDUNDANT_BILATERAL_TOKENS.has(m.trim().toLowerCase())
    );
    if (filtered.length > 0) {
      normalizedMovements = filtered;
    }
  }

  return {
    ...spec,
    movements: normalizedMovements,
    requireOppositeHandRaised: false,
  };
}

export function getSingleHandScreenInstruction(
  targetLimb?: 'right' | 'left' | 'both' | null,
  targetSegment: 'upper' | 'lower' = 'upper'
): { primary: string; secondary?: string } | null {
  if (!targetLimb || targetLimb === 'both') {
    return null;
  }

  if (targetSegment === 'lower') {
    return {
      primary: targetLimb === 'right' ? 'Use o PÉ DIREITO' : 'Use o PÉ ESQUERDO',
    };
  }

  if (targetLimb === 'right') {
    return {
      primary: 'Use a MÃO DIREITA',
      secondary: 'Não precisa manter a esquerda levantada',
    };
  }

  return {
    primary: 'Use a MÃO ESQUERDA',
    secondary: 'Não precisa manter a direita levantada',
  };
}

export function formatGameMovementsSummary(spec: GameSpecification | null | undefined): string {
  if (!spec) return '';

  const movements = (spec.movements || []).map((m) => m.toLowerCase());
  const hasRight = movements.some((m) => m.includes('right') || m.includes('direit'));
  const hasLeft = movements.some((m) => m.includes('left') || m.includes('esquerd'));

  if (isLowerLimbSpec(spec)) {
    if (hasRight && !hasLeft) return 'Pé Direito';
    if (hasLeft && !hasRight) return 'Pé Esquerdo';
    return 'Pés Alternados (D/E)';
  }

  if (hasRight && !hasLeft) return 'Mão Direita (outra mão livre)';
  if (hasLeft && !hasRight) return 'Mão Esquerda (outra mão livre)';
  if (hasRight && hasLeft) return 'Alternado D/E (uma mão por vez)';
  return 'Qualquer mão (uma por alvo)';
}
