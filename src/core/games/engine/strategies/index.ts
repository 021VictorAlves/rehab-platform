import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../../motion/LateralidadeService';
import type {
  CompletionStrategy,
  DynamicTarget,
  GameSpecification,
  MovementRuleStrategy,
  RuntimeMetrics,
  ScoreResult,
  ScoringStrategy,
  TargetHitEvent,
  TargetSpawnStrategy,
} from '../types';

// =========================================================================
// 1. STRATEGY: Geração de Alvos Adaptativos à Biomecânica dos Movimentos
// =========================================================================

export class AdaptiveQuadrantSpawnStrategy implements TargetSpawnStrategy {
  public spawn(
    spec: GameSpecification,
    existingTargets: DynamicTarget[],
    timestamp: number
  ): DynamicTarget {
    const movements = spec.movements || [];
    const isStandingOrLower =
      spec.posture === 'standing' ||
      spec.posture === 'em_pe' ||
      spec.bodySegment === 'lower_limbs' ||
      spec.bodySegment === 'pernas' ||
      spec.targetType === 'soccer' ||
      movements.some((m) =>
        m.includes('foot') || m.includes('kick') || m.includes('leg') || m.includes('chute') || m.includes('pe')
      );

    const isRightLimb = movements.some((m) => m.includes('right') || m.includes('direito'));
    const isLeftLimb = movements.some((m) => m.includes('left') || m.includes('esquerdo'));

    let targetLimb: 'right' | 'left' | 'both' = 'both';

    if (isRightLimb && !isLeftLimb) {
      targetLimb = 'right';
    } else if (isLeftLimb && !isRightLimb) {
      targetLimb = 'left';
    } else {
      // Se bilateral, alterna lados baseado no número de alvos existentes
      targetLimb = existingTargets.length % 2 === 0 ? 'right' : 'left';
    }

    // Obtém os limites espaciais calibrados para modo espelho e orientação da câmera
    const lateralidade = LateralidadeService.getInstance();
    const bounds = lateralidade.getTargetBounds(targetLimb, isStandingOrLower);

    const x = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);
    // Para jogos de futebol/chute, bola tem raio ligeiramente mais confortável
    const baseRadius = spec.targetType === 'soccer' ? 0.08 : 0.065;
    const radius = spec.difficulty === 'hard' ? baseRadius * 0.8 : spec.difficulty === 'easy' ? baseRadius * 1.2 : baseRadius;

    return {
      id: `target_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      x,
      y,
      radius,
      type: spec.targetType || 'star',
      points: 10,
      spawnTime: timestamp,
      active: true,
      pulsePhase: 0,
      targetLimb,
    };
  }
}

// =========================================================================
// 2. STRATEGY: Validação de Movimento com MediaPipe Pose
// =========================================================================

export class LimbAwareMovementRuleStrategy implements MovementRuleStrategy {
  private minConfidence: number;

  constructor(minConfidence = 0.35) {
    this.minConfidence = minConfidence;
  }

  public validate(
    target: DynamicTarget,
    landmarks: NormalizedLandmark[],
    collisionMargin: number
  ): {
    hasHit: boolean;
    hitPoint?: { x: number; y: number };
    handType?: 'left_hand' | 'right_hand' | 'left_foot' | 'right_foot' | string;
    isCorrectLimb: boolean;
  } {
    if (!target.active || landmarks.length < 21) {
      return { hasHit: false, isCorrectLimb: false };
    }

    const lateralidade = LateralidadeService.getInstance();
    const calib = lateralidade.getCalibration();
    const indices = lateralidade.getEffectiveIndices();

    const effectiveMargin = collisionMargin > 0 ? collisionMargin : calib.marginTolerance;
    const collisionThreshold = target.radius + 0.045 + effectiveMargin;

    // Se o alvo estiver na parte inferior da tela (y >= 0.52) ou for bola de futebol, prioriza pés/chutes
    const isLowerFieldTarget = target.y >= 0.52 || target.type === 'soccer';

    // Helper: Checar Pé Direito
    const checkRightFoot = () => {
      if (landmarks.length < 33) return null;
      const rAnkle = landmarks[indices.rightAnkle];
      const rFoot = landmarks[indices.rightFootIndex];
      if (rAnkle && (rAnkle.visibility ?? 1.0) >= this.minConfidence) {
        const fx = rFoot && (rFoot.visibility ?? 1.0) >= this.minConfidence ? (rAnkle.x + rFoot.x) / 2 : rAnkle.x;
        const fy = rFoot && (rFoot.visibility ?? 1.0) >= this.minConfidence ? (rAnkle.y + rFoot.y) / 2 : rAnkle.y;
        const dx = fx - target.x;
        const dy = fy - target.y;
        if (Math.sqrt(dx * dx + dy * dy) <= collisionThreshold) {
          const isCorrectLimb = target.targetLimb === 'right' || target.targetLimb === 'both';
          return {
            hasHit: true,
            hitPoint: { x: fx, y: fy },
            handType: 'right_foot',
            isCorrectLimb,
          };
        }
      }
      return null;
    };

    // Helper: Checar Pé Esquerdo
    const checkLeftFoot = () => {
      if (landmarks.length < 33) return null;
      const lAnkle = landmarks[indices.leftAnkle];
      const lFoot = landmarks[indices.leftFootIndex];
      if (lAnkle && (lAnkle.visibility ?? 1.0) >= this.minConfidence) {
        const fx = lFoot && (lFoot.visibility ?? 1.0) >= this.minConfidence ? (lAnkle.x + lFoot.x) / 2 : lAnkle.x;
        const fy = lFoot && (lFoot.visibility ?? 1.0) >= this.minConfidence ? (lAnkle.y + lFoot.y) / 2 : lAnkle.y;
        const dx = fx - target.x;
        const dy = fy - target.y;
        if (Math.sqrt(dx * dx + dy * dy) <= collisionThreshold) {
          const isCorrectLimb = target.targetLimb === 'left' || target.targetLimb === 'both';
          return {
            hasHit: true,
            hitPoint: { x: fx, y: fy },
            handType: 'left_foot',
            isCorrectLimb,
          };
        }
      }
      return null;
    };

    // Helper: Checar Mão Direita
    const checkRightHand = () => {
      const rWrist = landmarks[indices.rightWrist];
      const rIndex = landmarks[indices.rightIndex];
      if (rWrist && (rWrist.visibility ?? 1.0) >= this.minConfidence) {
        const rx = rIndex && (rIndex.visibility ?? 1.0) >= this.minConfidence ? (rWrist.x + rIndex.x) / 2 : rWrist.x;
        const ry = rIndex && (rIndex.visibility ?? 1.0) >= this.minConfidence ? (rWrist.y + rIndex.y) / 2 : rWrist.y;
        const dx = rx - target.x;
        const dy = ry - target.y;
        if (Math.sqrt(dx * dx + dy * dy) <= collisionThreshold) {
          const isCorrectLimb = target.targetLimb === 'right' || target.targetLimb === 'both';
          return {
            hasHit: true,
            hitPoint: { x: rx, y: ry },
            handType: 'right_hand',
            isCorrectLimb,
          };
        }
      }
      return null;
    };

    // Helper: Checar Mão Esquerda
    const checkLeftHand = () => {
      const lWrist = landmarks[indices.leftWrist];
      const lIndex = landmarks[indices.leftIndex];
      if (lWrist && (lWrist.visibility ?? 1.0) >= this.minConfidence) {
        const lx = lIndex && (lIndex.visibility ?? 1.0) >= this.minConfidence ? (lWrist.x + lIndex.x) / 2 : lWrist.x;
        const ly = lIndex && (lIndex.visibility ?? 1.0) >= this.minConfidence ? (lWrist.y + lIndex.y) / 2 : lWrist.y;
        const dx = lx - target.x;
        const dy = ly - target.y;
        if (Math.sqrt(dx * dx + dy * dy) <= collisionThreshold) {
          const isCorrectLimb = target.targetLimb === 'left' || target.targetLimb === 'both';
          return {
            hasHit: true,
            hitPoint: { x: lx, y: ly },
            handType: 'left_hand',
            isCorrectLimb,
          };
        }
      }
      return null;
    };

    // Se o alvo for inferior (futebol/pés), prioriza os pés primeiro
    if (isLowerFieldTarget) {
      const footRightHit = checkRightFoot();
      if (footRightHit) return footRightHit;

      const footLeftHit = checkLeftFoot();
      if (footLeftHit) return footLeftHit;

      const handRightHit = checkRightHand();
      if (handRightHit) return handRightHit;

      const handLeftHit = checkLeftHand();
      if (handLeftHit) return handLeftHit;
    } else {
      // Se for alvo superior (braços/sentado), prioriza mãos primeiro
      const handRightHit = checkRightHand();
      if (handRightHit) return handRightHit;

      const handLeftHit = checkLeftHand();
      if (handLeftHit) return handLeftHit;

      const footRightHit = checkRightFoot();
      if (footRightHit) return footRightHit;

      const footLeftHit = checkLeftFoot();
      if (footLeftHit) return footLeftHit;
    }

    return { hasHit: false, isCorrectLimb: false };
  }
}

// =========================================================================
// 3. STRATEGY: Pontuação com Combos e Bônus Terapêutico
// =========================================================================

export class ComboNeuroScoringStrategy implements ScoringStrategy {
  private comboTimeoutMs = 4500;

  public calculate(
    event: TargetHitEvent,
    currentScore: number,
    currentCombo: number,
    lastHitTime: number
  ): ScoreResult {
    let nextCombo = 1;
    if (lastHitTime > 0 && event.timestamp - lastHitTime <= this.comboTimeoutMs) {
      nextCombo = currentCombo + 1;
    }

    // Multiplicador de combo
    let multiplier = 1.0;
    if (nextCombo >= 8) multiplier = 2.5;
    else if (nextCombo >= 5) multiplier = 2.0;
    else if (nextCombo >= 3) multiplier = 1.5;

    // Bônus se usou o membro prescrito correto
    const limbBonus = event.isCorrectLimb ? 5 : 0;

    // Bônus de velocidade de reação motora
    let speedBonus = 0;
    if (event.reactionTimeMs <= 1800) speedBonus = 8;
    else if (event.reactionTimeMs <= 2800) speedBonus = 4;

    const pointsAdded = Math.round(event.target.points * multiplier + limbBonus + speedBonus);
    const totalScore = currentScore + pointsAdded;

    return {
      pointsAdded,
      totalScore,
      comboCount: nextCombo,
      multiplier,
    };
  }
}

// =========================================================================
// 4. STRATEGY: Condição de Término de Jogo (Metas e Duração)
// =========================================================================

export class TargetAndTimerCompletionStrategy implements CompletionStrategy {
  public isCompleted(
    metrics: RuntimeMetrics,
    spec: GameSpecification
  ): { completed: boolean; goalAchieved: boolean } {
    const goalAchieved = metrics.targetsHit >= spec.targets;
    const timeExpired = metrics.elapsedSeconds >= spec.duration;

    return {
      completed: goalAchieved || timeExpired,
      goalAchieved,
    };
  }
}
