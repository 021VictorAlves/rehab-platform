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
    this.handRadius = options?.handRadius ?? 0.045;
    this.minConfidence = options?.minConfidence ?? 0.35;
    this.margin = options?.margin ?? 0.035; // Margem extra configurável (ex: 3.5%)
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
   * Extração completa das coordenadas anatômicas das mãos a partir dos landmarks do MediaPipe:
   * Punho (15/16), Polegar (21/22), Indicador (19/20) e Mínimo (17/18)
   */
  public extractHandCoordinates(landmarks: NormalizedLandmark[]): HandCoordinates[] {
    const hands: HandCoordinates[] = [];
    const indices = LateralidadeService.getInstance().getEffectiveIndices();

    // 1. Mão Esquerda Efetiva
    const leftCoords = this.buildHandCoordinates(
      'left_hand',
      landmarks[indices.leftWrist],
      landmarks[indices.leftIndex],
      landmarks[indices.leftThumb],
      landmarks[indices.leftPinky]
    );
    if (leftCoords) {
      hands.push(leftCoords);
    }

    // 2. Mão Direita Efetiva
    const rightCoords = this.buildHandCoordinates(
      'right_hand',
      landmarks[indices.rightWrist],
      landmarks[indices.rightIndex],
      landmarks[indices.rightThumb],
      landmarks[indices.rightPinky]
    );
    if (rightCoords) {
      hands.push(rightCoords);
    }

    return hands;
  }

  private buildHandCoordinates(
    type: HandType,
    wrist?: NormalizedLandmark,
    index?: NormalizedLandmark,
    thumb?: NormalizedLandmark,
    pinky?: NormalizedLandmark
  ): HandCoordinates | null {
    if (!wrist || (wrist.visibility ?? 1.0) < this.minConfidence) {
      return null;
    }

    const keyPoints: Array<{ x: number; y: number }> = [{ x: wrist.x, y: wrist.y }];
    let sumX = wrist.x;
    let sumY = wrist.y;
    let validCount = 1;

    let indexData: { x: number; y: number; confidence: number } | undefined;
    if (index && (index.visibility ?? 1.0) >= this.minConfidence) {
      indexData = { x: index.x, y: index.y, confidence: index.visibility ?? 1.0 };
      keyPoints.push({ x: index.x, y: index.y });
      sumX += index.x;
      sumY += index.y;
      validCount++;
    }

    let thumbData: { x: number; y: number; confidence: number } | undefined;
    if (thumb && (thumb.visibility ?? 1.0) >= this.minConfidence) {
      thumbData = { x: thumb.x, y: thumb.y, confidence: thumb.visibility ?? 1.0 };
      keyPoints.push({ x: thumb.x, y: thumb.y });
      sumX += thumb.x;
      sumY += thumb.y;
      validCount++;
    }

    let pinkyData: { x: number; y: number; confidence: number } | undefined;
    if (pinky && (pinky.visibility ?? 1.0) >= this.minConfidence) {
      pinkyData = { x: pinky.x, y: pinky.y, confidence: pinky.visibility ?? 1.0 };
      keyPoints.push({ x: pinky.x, y: pinky.y });
      sumX += pinky.x;
      sumY += pinky.y;
      validCount++;
    }

    // Centroide da palma da mão
    const center = {
      x: sumX / validCount,
      y: sumY / validCount,
    };

    return {
      type,
      wrist: { x: wrist.x, y: wrist.y, confidence: wrist.visibility ?? 1.0 },
      index: indexData,
      thumb: thumbData,
      pinky: pinkyData,
      center,
      keyPoints,
      radius: this.handRadius,
      confidence: wrist.visibility ?? 1.0,
    };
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

    // Se multi-ponto estiver ativado, avalia todos os pontos da mão (dedos, punho e centro)
    const pointsToCheck = this.useMultiPoint
      ? [hand.center, ...hand.keyPoints]
      : [hand.center];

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

    // Calcula a porcentagem de proximidade (0% longe -> 100% tocando)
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
