import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../motion/LateralidadeService';
import type { Star } from './Star';
import type { CollisionConfig, CollisionResult, HandCoordinates, HandPoint, HandType } from './types';

export class CollisionDetector {
  private handRadius: number;
  private minConfidence: number;
  private margin: number;
  private useMultiPoint: boolean;

  constructor(options?: Partial<CollisionConfig>) {
    this.handRadius = options?.handRadius ?? 0.032;
    this.minConfidence = options?.minConfidence ?? 0.45;
    this.margin = options?.margin ?? 0.028;
    this.useMultiPoint = options?.useMultiPoint ?? true;
  }

  public setMargin(margin: number): void {
    this.margin = Math.max(0, Math.min(0.15, margin));
  }

  public getMargin(): number {
    return this.margin;
  }

  public setHandRadius(radius: number): void {
    this.handRadius = Math.max(0.01, Math.min(0.12, radius));
  }

  public getHandRadius(): number {
    return this.handRadius;
  }

  public setUseMultiPoint(use: boolean): void {
    this.useMultiPoint = use;
  }

  /**
   * Extração completa e protegida das coordenadas anatômicas das mãos via LateralidadeService:
   * Respeita calibração, inversão de câmera e proteção contra sobreposição de mão fantasma.
   */
  public extractHandCoordinates(landmarks: NormalizedLandmark[]): HandCoordinates[] {
    const hands: HandCoordinates[] = [];
    const lateralidade = LateralidadeService.getInstance();
    const indices = lateralidade.getEffectiveIndices();

    const buildFromSide = (side: 'left' | 'right'): HandCoordinates | null => {
      const point = lateralidade.getHandPoint(landmarks, side, this.minConfidence);
      if (!point) return null;

      const type: HandType = side === 'left' ? 'left_hand' : 'right_hand';
      const wristLm = landmarks[side === 'left' ? indices.leftWrist : indices.rightWrist];
      const indexLm = landmarks[side === 'left' ? indices.leftIndex : indices.rightIndex];
      const thumbLm = landmarks[side === 'left' ? indices.leftThumb : indices.rightThumb];
      const pinkyLm = landmarks[side === 'left' ? indices.leftPinky : indices.rightPinky];

      return {
        type,
        wrist: {
          x: wristLm?.x ?? point.x,
          y: wristLm?.y ?? point.y,
          confidence: point.confidence,
        },
        index:
          indexLm && (indexLm.visibility ?? 1.0) >= this.minConfidence
            ? { x: indexLm.x, y: indexLm.y, confidence: indexLm.visibility ?? 1.0 }
            : undefined,
        thumb:
          thumbLm && (thumbLm.visibility ?? 1.0) >= this.minConfidence
            ? { x: thumbLm.x, y: thumbLm.y, confidence: thumbLm.visibility ?? 1.0 }
            : undefined,
        pinky:
          pinkyLm && (pinkyLm.visibility ?? 1.0) >= this.minConfidence
            ? { x: pinkyLm.x, y: pinkyLm.y, confidence: pinkyLm.visibility ?? 1.0 }
            : undefined,
        center: { x: point.x, y: point.y },
        keyPoints: point.keyPoints,
        radius: this.handRadius,
        confidence: point.confidence,
      };
    };

    const leftCoords = buildFromSide('left');
    if (leftCoords) hands.push(leftCoords);

    const rightCoords = buildFromSide('right');
    if (rightCoords) hands.push(rightCoords);

    return hands;
  }

  /**
   * Mantém compatibilidade com HandPoint[] para testes e renderização rápida
   */
  public extractHands(landmarks: NormalizedLandmark[]): HandPoint[] {
    const coords = this.extractHandCoordinates(landmarks);
    return coords.map((c) => ({
      x: c.center.x,
      y: c.center.y,
      confidence: c.confidence,
      type: c.type,
    }));
  }

  /**
   * Checa se uma coordenada manual colidiu com a estrela considerando a margem configurável
   */
  public checkHandCoordinates(hand: HandCoordinates, star: Star): CollisionResult {
    if (star.collected) {
      return { hasCollided: false, distance: Infinity, proximityPercentage: 0 };
    }

    const collisionThreshold = star.radius + hand.radius + this.margin;
    const proximityOuterLimit = collisionThreshold * 2.2;

    let closestDistance = Infinity;
    let closestPoint = hand.center;
    let hasCollided = false;

    const rawPoints = [
      hand.center,
      ...(hand.wrist ? [hand.wrist] : []),
      ...(hand.index ? [hand.index] : []),
    ];
    const primaryPoints =
      rawPoints.length > 1 ? rawPoints : [hand.center, ...hand.keyPoints.slice(0, 2)];
    const pointsToCheck = this.useMultiPoint ? primaryPoints : [hand.center];

    for (const pt of pointsToCheck) {
      const dx = pt.x - star.x;
      const dy = pt.y - star.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < closestDistance) {
        closestDistance = dist;
        closestPoint = pt;
      }

      if (dist <= collisionThreshold) {
        hasCollided = true;
        closestPoint = pt;
        break;
      }
    }

    const proximityPercentage = Math.max(
      0,
      Math.min(
        100,
        Math.round(((proximityOuterLimit - closestDistance) / (proximityOuterLimit - collisionThreshold)) * 100)
      )
    );

    return {
      hasCollided,
      handType: hand.type,
      distance: closestDistance,
      touchPoint: closestPoint,
      collisionThreshold,
      margin: this.margin,
      proximityPercentage,
    };
  }

  /**
   * Checagem pontual (compatibilidade com Star e testes)
   */
  public checkPoint(
    hand: HandPoint,
    star: Star,
    customHandRadius?: number
  ): CollisionResult {
    if (star.collected) {
      return { hasCollided: false, distance: Infinity, proximityPercentage: 0 };
    }

    const effectiveHandRadius = customHandRadius ?? this.handRadius;
    const dx = hand.x - star.x;
    const dy = hand.y - star.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    const collisionThreshold = star.radius + effectiveHandRadius + this.margin;
    const hasCollided = distance <= collisionThreshold;

    return {
      hasCollided,
      handType: hand.type,
      distance,
      touchPoint: hasCollided ? { x: hand.x, y: hand.y } : undefined,
      collisionThreshold,
      margin: this.margin,
      proximityPercentage: hasCollided ? 100 : Math.max(0, Math.round((1 - distance / (collisionThreshold * 2)) * 100)),
    };
  }

  /**
   * Checa se qualquer uma das mãos tocou na estrela
   */
  public checkHands(hands: HandPoint[], star: Star): CollisionResult {
    if (star.collected || hands.length === 0) {
      return { hasCollided: false, distance: Infinity, proximityPercentage: 0 };
    }

    let closestResult: CollisionResult = {
      hasCollided: false,
      distance: Infinity,
      proximityPercentage: 0,
    };

    for (const hand of hands) {
      const result = this.checkPoint(hand, star);
      if (result.hasCollided) {
        return result;
      }
      if (result.distance < closestResult.distance) {
        closestResult = result;
      }
    }

    return closestResult;
  }
}
