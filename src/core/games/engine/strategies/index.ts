import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../../motion/LateralidadeService';
import type { CalibratedLimbPoint } from '../../../motion/LateralidadeService';
import { RomCalibrationService } from '../../../motion/RomCalibrationService';
import { PatientProfileService } from '../../../patients/PatientProfileService';
import type {
  CompletionStrategy,
  DynamicTarget,
  GameSpecification,
  MovementRuleStrategy,
  MovementValidationResult,
  RuntimeMetrics,
  ScoreResult,
  ScoringStrategy,
  SpawnContext,
  TargetHitEvent,
  TargetSpawnStrategy,
  TraceWaypoint,
} from '../types';

function clampVal(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

// =========================================================================
// 1. STRATEGY: Geração de Alvos Adaptativos à Biomecânica dos Movimentos
// =========================================================================

export class AdaptiveQuadrantSpawnStrategy implements TargetSpawnStrategy {
  private spawnCounter = 0;

  public spawn(
    spec: GameSpecification,
    existingTargets: DynamicTarget[],
    timestamp: number,
    context?: SpawnContext
  ): DynamicTarget {
    const movements = (spec.movements || []).map((m) => m.toLowerCase());

    const explicitlyUpper =
      spec.bodySegment === 'upper_limbs' ||
      spec.bodySegment === 'bracos' ||
      movements.some((m) => m.includes('arm') || m.includes('hand') || m.includes('braco') || m.includes('mao'));

    const explicitlyLower =
      spec.bodySegment === 'lower_limbs' ||
      spec.bodySegment === 'pernas' ||
      movements.some(
        (m) =>
          m.includes('foot') ||
          m.includes('feet') ||
          m.includes('kick') ||
          m.includes('leg') ||
          m.includes('chute') ||
          m.includes('pe_') ||
          m.endsWith('_pe')
      );

    // Só classifica como membros inferiores se explicitamente for pernas/pés ou em pé sem ser exercício de braços
    const isLowerLimb =
      explicitlyLower ||
      ((spec.posture === 'standing' || spec.posture === 'em_pe') && !explicitlyUpper);

    const hasRight = movements.some((m) => m.includes('right') || m.includes('direit'));
    const hasLeft = movements.some((m) => m.includes('left') || m.includes('esquerd'));
    const hasBothOnly =
      !hasRight &&
      !hasLeft &&
      movements.some((m) => m.includes('both') || m.includes('ambos') || m.includes('bilateral'));

    let targetLimb: 'right' | 'left' | 'both' = 'both';

    if (hasRight && !hasLeft) {
      targetLimb = 'right';
    } else if (hasLeft && !hasRight) {
      targetLimb = 'left';
    } else if (hasBothOnly) {
      targetLimb = 'both';
    } else {
      // Bilateral com lados explícitos (ex: ['right_arm_up', 'left_arm_up']): alterna rigorosamente Direita / Esquerda
      targetLimb = this.spawnCounter % 2 === 0 ? 'right' : 'left';
    }
    this.spawnCounter += 1;

    const lateralidade = LateralidadeService.getInstance();
    let bounds =
      context?.romBoundsOverride ??
      lateralidade.getBodyRelativeTargetBounds(
        targetLimb,
        isLowerLimb,
        context?.landmarks
      );

    if (!context?.romBoundsOverride) {
      const exp = context?.ddaBoundsExpansion ?? 0;
      if (!isLowerLimb) {
        const activePatientId = PatientProfileService.getInstance().getActivePatientId();
        bounds = RomCalibrationService.getInstance().applyToBounds(
          bounds,
          targetLimb,
          activePatientId,
          exp
        );
      } else if (exp !== 0) {
        let minX = clampVal(bounds.minX - exp, 0.12, 0.74);
        let maxX = clampVal(bounds.maxX + exp, 0.26, 0.88);
        if (maxX - minX < 0.14) {
          const cx = (minX + maxX) / 2;
          minX = clampVal(cx - 0.07, 0.12, 0.74);
          maxX = minX + 0.14;
        }
        let minY = clampVal(bounds.minY - exp * 0.7, 0.14, 0.70);
        let maxY = clampVal(bounds.maxY + exp * 0.7, 0.28, 0.84);
        if (maxY - minY < 0.14) {
          const cy = (minY + maxY) / 2;
          minY = clampVal(cy - 0.07, 0.14, 0.70);
          maxY = minY + 0.14;
        }
        bounds = { minX, maxX, minY, maxY };
      }
    }

    const baseRadius = spec.targetType === 'soccer' ? 0.08 : 0.065;
    const diffMult =
      spec.difficulty === 'hard' ? 0.8 : spec.difficulty === 'easy' ? 1.2 : 1.0;
    const ddaMult =
      typeof context?.ddaRadiusMultiplier === 'number' && Number.isFinite(context.ddaRadiusMultiplier)
        ? clampVal(context.ddaRadiusMultiplier, 0.72, 1.3)
        : 1.0;
    const radius = baseRadius * diffMult * ddaMult;

    const effectiveMargin =
      typeof spec.margin === 'number' && Number.isFinite(spec.margin)
        ? spec.margin
        : lateralidade.getCalibration().marginTolerance;
    const avoidLimbs = context?.avoidLimbs ?? [];
    const lastHit = context?.lastHitPoint ?? null;
    const minLimbSafeDist = radius + 0.032 + effectiveMargin + 0.14;
    const minLastHitDist = 0.2;
    const minExistingDist = radius * 2.4;

    let chosenX = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
    let chosenY = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);
    let bestFallbackScore = -Infinity;

    for (let attempt = 0; attempt < 28; attempt++) {
      const cx = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
      const cy = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);

      let minLimbDist = Infinity;
      for (const pt of avoidLimbs) {
        const d = Math.hypot(cx - pt.x, cy - pt.y);
        if (d < minLimbDist) minLimbDist = d;
      }

      const lastHitDist = lastHit ? Math.hypot(cx - lastHit.x, cy - lastHit.y) : Infinity;

      let minExistingTargetDist = Infinity;
      for (const existing of existingTargets) {
        if (!existing.active) continue;
        const d = Math.hypot(cx - existing.x, cy - existing.y);
        if (d < minExistingTargetDist) minExistingTargetDist = d;
      }

      if (
        minLimbDist >= minLimbSafeDist &&
        lastHitDist >= minLastHitDist &&
        minExistingTargetDist >= minExistingDist
      ) {
        chosenX = cx;
        chosenY = cy;
        bestFallbackScore = Infinity;
        break;
      }

      const clearanceScore = Math.min(minLimbDist, lastHitDist, minExistingTargetDist);
      if (clearanceScore > bestFallbackScore) {
        bestFallbackScore = clearanceScore;
        chosenX = cx;
        chosenY = cy;
      }
    }

    // Se ainda assim o alvo surgiu próximo/sobreposto a algum membro (ex: paciente com braços muito abertos),
    // ativa trava anti-camping até que todos os membros se afastem do alvo.
    const immediateOverlapLimit = radius + 0.032 + effectiveMargin + 0.035;
    const spawnedInsideLimb = avoidLimbs.some(
      (pt) => Math.hypot(chosenX - pt.x, chosenY - pt.y) <= immediateOverlapLimit
    );

    const spawnGraceMs = spec.spawnGraceMs ?? 450;
    const mechanic = spec.mechanic ?? 'reach';
    const spawnIdx = context?.spawnIndex ?? Math.max(0, this.spawnCounter - 1);
    const isNoGo = mechanic === 'go_nogo' && spawnIdx > 0 && spawnIdx % 3 === 2;

    let traceWaypoints: TraceWaypoint[] | undefined;
    if (mechanic === 'trace') {
      const spanX = bounds.maxX - bounds.minX;
      const spanY = bounds.maxY - bounds.minY;
      const midX = (bounds.minX + bounds.maxX) / 2;
      const midY = (bounds.minY + bounds.maxY) / 2;
      const stepX = (chosenX <= midX ? 1 : -1) * Math.max(0.08, Math.min(0.14, spanX * 0.45));
      const stepY = (chosenY <= midY ? 1 : -1) * Math.max(0.06, Math.min(0.11, spanY * 0.45));

      const wp0: TraceWaypoint = { x: chosenX, y: chosenY, reached: false };
      const wp1: TraceWaypoint = {
        x: clampVal(chosenX + stepX, bounds.minX, bounds.maxX),
        y: clampVal(chosenY + stepY, bounds.minY, bounds.maxY),
        reached: false,
      };
      const wp2: TraceWaypoint = {
        x: clampVal(chosenX + stepX * 1.7, bounds.minX, bounds.maxX),
        y: clampVal(chosenY + stepY * 0.25, bounds.minY, bounds.maxY),
        reached: false,
      };
      traceWaypoints = [wp0, wp1, wp2];
    }

    return {
      id: `target_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      x: chosenX,
      y: chosenY,
      radius,
      type: spec.targetType || 'star',
      points: 10,
      spawnTime: timestamp,
      active: true,
      pulsePhase: 0,
      targetLimb,
      targetSegment: isLowerLimb ? 'lower' : 'upper',
      wrongHitFlash: 0,
      armedAt: timestamp + spawnGraceMs,
      blockedUntilCleared: spawnedInsideLimb,
      hitConfirmFrames: 0,
      mechanic,
      ...(mechanic === 'hold'
        ? {
            holdDurationMs: spec.holdDurationMs ?? 1800,
            holdAccumulatedMs: 0,
            holdProgress: 0,
          }
        : {}),
      ...(isNoGo
        ? {
            isNoGo: true,
            expiresAt: timestamp + 2600,
          }
        : {}),
      ...(traceWaypoints ? { traceWaypoints } : {}),
    };
  }
}

// =========================================================================
// 2. STRATEGY: Validação Estrita de Lateralidade e Segmento (MediaPipe Pose)
// =========================================================================

export class LimbAwareMovementRuleStrategy implements MovementRuleStrategy {
  private minConfidence: number;

  constructor(minConfidence = 0.45) {
    this.minConfidence = minConfidence;
  }

  private checkPointCollision(
    limb: CalibratedLimbPoint | null,
    target: DynamicTarget,
    threshold: number
  ): { point: { x: number; y: number }; distance: number } | null {
    if (!limb) return null;

    // Restringe a checagem a centroide da palma/pé + punho/tornozelo + indicador/ponta do pé
    // (descarta polegar/mínimo/calcanhar que costumam ter ruído lateral amplo)
    const points = [{ x: limb.x, y: limb.y }, ...limb.keyPoints.slice(0, 2)];
    let bestPoint: { x: number; y: number } | null = null;
    let bestDist = Infinity;

    for (const pt of points) {
      const dist = Math.hypot(pt.x - target.x, pt.y - target.y);
      if (dist <= threshold && dist < bestDist) {
        bestDist = dist;
        bestPoint = pt;
      }
    }

    return bestPoint ? { point: bestPoint, distance: bestDist } : null;
  }

  public validate(
    target: DynamicTarget,
    landmarks: NormalizedLandmark[],
    collisionMargin: number
  ): MovementValidationResult {
    if (!target.active || !landmarks || landmarks.length < 21) {
      return { hasHit: false, isCorrectLimb: false, wrongLimbHit: false };
    }

    const lateralidade = LateralidadeService.getInstance();
    const calib = lateralidade.getCalibration();
    const effectiveMinConf = Math.max(this.minConfidence, calib.minLandmarkConfidence ?? 0.45);
    const effectiveMargin =
      Number.isFinite(collisionMargin) && collisionMargin >= 0
        ? collisionMargin
        : calib.marginTolerance;
    const collisionThreshold = target.radius + 0.032 + effectiveMargin;

    // Determina se o alvo pertence a membros inferiores (pés) ou superiores (mãos)
    const isLowerTarget =
      target.targetSegment === 'lower' ||
      (target.targetSegment !== 'upper' && (target.y >= 0.58 || target.type === 'soccer'));

    const requiredSide = target.targetLimb ?? 'both';

    const rightHand = lateralidade.getHandPoint(landmarks, 'right', effectiveMinConf);
    const leftHand = lateralidade.getHandPoint(landmarks, 'left', effectiveMinConf);
    const rightFoot = landmarks.length >= 33 ? lateralidade.getFootPoint(landmarks, 'right', effectiveMinConf) : null;
    const leftFoot = landmarks.length >= 33 ? lateralidade.getFootPoint(landmarks, 'left', effectiveMinConf) : null;

    const primaryRight = isLowerTarget ? rightFoot : rightHand;
    const primaryLeft = isLowerTarget ? leftFoot : leftHand;
    const rightType = isLowerTarget ? 'right_foot' : 'right_hand';
    const leftType = isLowerTarget ? 'left_foot' : 'left_hand';

    const rightHit = this.checkPointCollision(primaryRight, target, collisionThreshold);
    const leftHit = this.checkPointCollision(primaryLeft, target, collisionThreshold);

    // -------------------------------------------------------------------------
    // REGRA ESTRITA DE EXCLUSIVIDADE LATERAL:
    // Verifica o membro proibido PRIMEIRO! Se o membro errado tocar o alvo,
    // a pontuação é BLOQUEADA mesmo que a mão correta também encoste na borda.
    // -------------------------------------------------------------------------
    if (requiredSide === 'right') {
      if (leftHit) {
        return {
          hasHit: false,
          hitPoint: leftHit.point,
          distance: leftHit.distance,
          handType: leftType,
          isCorrectLimb: false,
          wrongLimbHit: true,
          expectedLimbLabel: isLowerTarget ? 'PÉ DIREITO' : 'MÃO DIREITA',
        };
      }
      if (rightHit) {
        return {
          hasHit: true,
          hitPoint: rightHit.point,
          distance: rightHit.distance,
          handType: rightType,
          isCorrectLimb: true,
          wrongLimbHit: false,
        };
      }
    } else if (requiredSide === 'left') {
      if (rightHit) {
        return {
          hasHit: false,
          hitPoint: rightHit.point,
          distance: rightHit.distance,
          handType: rightType,
          isCorrectLimb: false,
          wrongLimbHit: true,
          expectedLimbLabel: isLowerTarget ? 'PÉ ESQUERDO' : 'MÃO ESQUERDA',
        };
      }
      if (leftHit) {
        return {
          hasHit: true,
          hitPoint: leftHit.point,
          distance: leftHit.distance,
          handType: leftType,
          isCorrectLimb: true,
          wrongLimbHit: false,
        };
      }
    } else {
      // Alvo bilateral ('both'): pontua com o membro mais próximo caso ambos encostem
      if (rightHit && leftHit) {
        const useRight = rightHit.distance <= leftHit.distance;
        const chosen = useRight ? rightHit : leftHit;
        return {
          hasHit: true,
          hitPoint: chosen.point,
          distance: chosen.distance,
          handType: useRight ? rightType : leftType,
          isCorrectLimb: true,
          wrongLimbHit: false,
        };
      }
      if (rightHit) {
        return {
          hasHit: true,
          hitPoint: rightHit.point,
          distance: rightHit.distance,
          handType: rightType,
          isCorrectLimb: true,
          wrongLimbHit: false,
        };
      }
      if (leftHit) {
        return {
          hasHit: true,
          hitPoint: leftHit.point,
          distance: leftHit.distance,
          handType: leftType,
          isCorrectLimb: true,
          wrongLimbHit: false,
        };
      }
    }

    // Verifica se o paciente tentou usar o segmento errado (ex: usar a mão em jogo de chute com os pés)
    if (isLowerTarget) {
      const wrongHandRight = this.checkPointCollision(rightHand, target, collisionThreshold * 0.85);
      const wrongHandLeft = this.checkPointCollision(leftHand, target, collisionThreshold * 0.85);
      const wrongHit = wrongHandRight ?? wrongHandLeft;
      if (wrongHit) {
        return {
          hasHit: false,
          hitPoint: wrongHit.point,
          distance: wrongHit.distance,
          handType: wrongHandRight ? 'right_hand' : 'left_hand',
          isCorrectLimb: false,
          wrongLimbHit: true,
          expectedLimbLabel:
            requiredSide === 'right'
              ? 'PÉ DIREITO'
              : requiredSide === 'left'
                ? 'PÉ ESQUERDO'
                : 'OS PÉS',
        };
      }
    }

    return { hasHit: false, isCorrectLimb: false, wrongLimbHit: false };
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
    // Segurança adicional: nunca pontua se o evento não for do membro correto
    if (!event.isCorrectLimb) {
      return {
        pointsAdded: 0,
        totalScore: currentScore,
        comboCount: 0,
        multiplier: 1.0,
      };
    }

    let nextCombo = 1;
    if (lastHitTime > 0 && event.timestamp - lastHitTime <= this.comboTimeoutMs) {
      nextCombo = currentCombo + 1;
    }

    let multiplier = 1.0;
    if (nextCombo >= 8) multiplier = 2.5;
    else if (nextCombo >= 5) multiplier = 2.0;
    else if (nextCombo >= 3) multiplier = 1.5;

    const limbBonus = 5;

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
