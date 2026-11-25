import { describe, it, expect, beforeEach } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from './LateralidadeService';
import { LimbAwareMovementRuleStrategy } from '../games/engine/strategies';
import type { DynamicTarget } from '../games/engine/types';

function createMockLandmarks(overrides: Record<number, Partial<NormalizedLandmark>> = {}): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = [];
  for (let i = 0; i < 33; i++) {
    landmarks.push({
      x: 0.5,
      y: 0.7,
      z: 0.0,
      visibility: 0.9,
      ...overrides[i],
    });
  }
  return landmarks;
}

describe('LateralidadeService & Calibração Anatômica de Mãos', () => {
  let service: LateralidadeService;

  beforeEach(() => {
    service = LateralidadeService.getInstance();
    service.resetCalibration();
  });

  it('deve inicializar com configurações clínicas padrão seguras', () => {
    const calib = service.getCalibration();
    expect(calib.isMirrored).toBe(true);
    expect(calib.isInverted).toBe(false);
    expect(calib.rightWristIndex).toBe(16);
    expect(calib.leftWristIndex).toBe(15);
    expect(calib.marginTolerance).toBe(0.045);
    expect(calib.rightHandColor).toBe('#f97316');
    expect(calib.leftHandColor).toBe('#06b6d4');
  });

  it('deve retornar índices anatômicos efetivos no modo padrão', () => {
    const indices = service.getEffectiveIndices();
    expect(indices.rightWrist).toBe(16);
    expect(indices.rightIndex).toBe(20);
    expect(indices.leftWrist).toBe(15);
    expect(indices.leftIndex).toBe(19);
  });

  it('deve inverter os índices anatômicos quando o modo espelho invertido for ativado', () => {
    service.toggleInvert();
    const indices = service.getEffectiveIndices();
    expect(indices.rightWrist).toBe(15); // Invertido
    expect(indices.leftWrist).toBe(16);  // Invertido

    service.toggleInvert();
    const restored = service.getEffectiveIndices();
    expect(restored.rightWrist).toBe(16);
    expect(restored.leftWrist).toBe(15);
  });

  it('deve avaliar corretamente a elevação do braço direito', () => {
    // Ombro direito em y=0.45, Punho direito em y=0.20 (elevação vertical de 0.25 acima do ombro)
    const landmarks = createMockLandmarks({
      12: { x: 0.35, y: 0.45, visibility: 0.95 }, // Ombro D
      16: { x: 0.30, y: 0.20, visibility: 0.95 }, // Punho D (elevado)
      11: { x: 0.65, y: 0.45, visibility: 0.95 }, // Ombro E
      15: { x: 0.70, y: 0.60, visibility: 0.95 }, // Punho E (abaixado)
    });

    const result = service.evaluateArmElevation(landmarks, 'right');
    expect(result.isTargetRaised).toBe(true);
    expect(result.isOppositeRaised).toBe(false);
    expect(result.detectedSide).toBe('right');
    expect(result.elevationProgress).toBeGreaterThanOrEqual(0.9);
  });

  it('deve avaliar corretamente a elevação do braço esquerdo', () => {
    // Ombro esquerdo em y=0.45, Punho esquerdo em y=0.18
    const landmarks = createMockLandmarks({
      12: { x: 0.35, y: 0.45, visibility: 0.95 }, // Ombro D
      16: { x: 0.30, y: 0.65, visibility: 0.95 }, // Punho D (abaixado)
      11: { x: 0.65, y: 0.45, visibility: 0.95 }, // Ombro E
      15: { x: 0.70, y: 0.18, visibility: 0.95 }, // Punho E (elevado)
    });

    const result = service.evaluateArmElevation(landmarks, 'left');
    expect(result.isTargetRaised).toBe(true);
    expect(result.isOppositeRaised).toBe(false);
    expect(result.detectedSide).toBe('left');
    expect(result.elevationProgress).toBeGreaterThanOrEqual(0.9);
  });

  it('deve alertar isOppositeRaised quando o paciente levanta o braço oposto', () => {
    // Paciente instruído a levantar o direito, mas levanta o esquerdo
    const landmarks = createMockLandmarks({
      12: { x: 0.35, y: 0.45, visibility: 0.95 },
      16: { x: 0.30, y: 0.60, visibility: 0.95 }, // Punho D abaixado
      11: { x: 0.65, y: 0.45, visibility: 0.95 },
      15: { x: 0.70, y: 0.20, visibility: 0.95 }, // Punho E levantado
    });

    const result = service.evaluateArmElevation(landmarks, 'right');
    expect(result.isTargetRaised).toBe(false);
    expect(result.isOppositeRaised).toBe(true);
    expect(result.detectedSide).toBe('left');
  });

  it('deve calcular limites de alvos coerentes com espelhamento webcam', () => {
    // Em modo espelho, alvos para o braço direito ficam em x < 0.5 (aparecem no monitor à direita)
    const rightBounds = service.getTargetBounds('right');
    expect(rightBounds.minX).toBe(0.15);
    expect(rightBounds.maxX).toBe(0.48);

    // Alvos para o braço esquerdo ficam em x > 0.5
    const leftBounds = service.getTargetBounds('left');
    expect(leftBounds.minX).toBe(0.52);
    expect(leftBounds.maxX).toBe(0.85);
  });

  it('deve integrar perfeitamente com LimbAwareMovementRuleStrategy', () => {
    const strategy = new LimbAwareMovementRuleStrategy();

    // Alvo prescrito para braço direito posicionado em x=0.30, y=0.30
    const targetRight: DynamicTarget = {
      id: 'target_test_1',
      x: 0.30,
      y: 0.30,
      radius: 0.065,
      type: 'star',
      points: 10,
      spawnTime: Date.now(),
      active: true,
      pulsePhase: 0,
      targetLimb: 'right',
    };

    // 1. Toque correto com a Mão Direita (landmark 16 em 0.30, 0.30)
    const landmarksRightHit = createMockLandmarks({
      16: { x: 0.30, y: 0.30, visibility: 0.95 },
      20: { x: 0.30, y: 0.30, visibility: 0.95 },
      15: { x: 0.75, y: 0.60, visibility: 0.95 },
    });

    const hitRight = strategy.validate(targetRight, landmarksRightHit, 0.035);
    expect(hitRight.hasHit).toBe(true);
    expect(hitRight.handType).toBe('right_hand');
    expect(hitRight.isCorrectLimb).toBe(true);

    // 2. Toque incorreto com a Mão Esquerda no alvo do braço direito
    const landmarksLeftHit = createMockLandmarks({
      16: { x: 0.10, y: 0.70, visibility: 0.95 },
      15: { x: 0.30, y: 0.30, visibility: 0.95 }, // Mão esquerda tocou o alvo
      19: { x: 0.30, y: 0.30, visibility: 0.95 },
    });

    const hitLeft = strategy.validate(targetRight, landmarksLeftHit, 0.035);
    expect(hitLeft.hasHit).toBe(true);
    expect(hitLeft.handType).toBe('left_hand');
    expect(hitLeft.isCorrectLimb).toBe(false); // Membro incorreto!
  });

  it('deve mapear corretamente os índices dos membros inferiores e inverter sob espelhamento', () => {
    const indicesNormal = service.getEffectiveIndices();
    expect(indicesNormal.rightAnkle).toBe(28);
    expect(indicesNormal.rightFootIndex).toBe(32);
    expect(indicesNormal.leftAnkle).toBe(27);
    expect(indicesNormal.leftFootIndex).toBe(31);

    service.toggleInvert();
    const indicesInvert = service.getEffectiveIndices();
    expect(indicesInvert.rightAnkle).toBe(27);
    expect(indicesInvert.rightFootIndex).toBe(31);
    expect(indicesInvert.leftAnkle).toBe(28);
    expect(indicesInvert.leftFootIndex).toBe(32);
  });

  it('deve gerar limites espaciais no quadrante inferior para jogos em pé / chute a gol', () => {
    // Membros superiores (padrão): minY=0.12, maxY=0.48
    const upperBounds = service.getTargetBounds('right', false);
    expect(upperBounds.minY).toBe(0.12);
    expect(upperBounds.maxY).toBe(0.48);

    // Membros inferiores (em pé / futebol): minY=0.65, maxY=0.88
    const lowerBoundsRight = service.getTargetBounds('right', true);
    expect(lowerBoundsRight.minY).toBe(0.65);
    expect(lowerBoundsRight.maxY).toBe(0.88);
    expect(lowerBoundsRight.minX).toBe(0.15); // Em modo espelho, pé direito no monitor à direita (x < 0.5)

    const lowerBoundsLeft = service.getTargetBounds('left', true);
    expect(lowerBoundsLeft.minY).toBe(0.65);
    expect(lowerBoundsLeft.maxY).toBe(0.88);
    expect(lowerBoundsLeft.minX).toBe(0.52);
  });

  it('deve avaliar chute de pé direito e detecção de lateralidade podal', () => {
    // Tornozelo direito elevado (y=0.72) vs tornozelo esquerdo de apoio no chão (y=0.85)
    const landmarksKickRight = createMockLandmarks({
      28: { x: 0.30, y: 0.72, visibility: 0.95 }, // Tornozelo D elevado
      32: { x: 0.32, y: 0.73, visibility: 0.95 }, // Ponta do Pé D
      27: { x: 0.70, y: 0.85, visibility: 0.95 }, // Tornozelo E no chão
      31: { x: 0.72, y: 0.86, visibility: 0.95 }, // Ponta do Pé E
    });

    const kickEval = service.evaluateFootKick(landmarksKickRight, 'right');
    expect(kickEval.isKickDetected).toBe(true);
    expect(kickEval.isOppositeKicking).toBe(false);
    expect(kickEval.detectedSide).toBe('right');
    expect(kickEval.kickAmplitude).toBeGreaterThanOrEqual(0.7);
  });

  it('deve detectar colisão com o pé em jogos em pé/futebol terapêutico com LimbAwareMovementRuleStrategy', () => {
    const strategy = new LimbAwareMovementRuleStrategy();

    // Bola de futebol posicionada no chão (y=0.75, x=0.30) para chute com pé direito
    const soccerTarget: DynamicTarget = {
      id: 'target_soccer_1',
      x: 0.30,
      y: 0.75,
      radius: 0.08,
      type: 'soccer',
      points: 10,
      spawnTime: Date.now(),
      active: true,
      pulsePhase: 0,
      targetLimb: 'right',
    };

    // Paciente chuta a bola com o pé direito (tornozelo 28 em x=0.30, y=0.75)
    const landmarksRightKick = createMockLandmarks({
      28: { x: 0.30, y: 0.75, visibility: 0.95 },
      32: { x: 0.30, y: 0.75, visibility: 0.95 },
      27: { x: 0.75, y: 0.88, visibility: 0.95 }, // Pé esquerdo apoiado
      16: { x: 0.30, y: 0.30, visibility: 0.95 }, // Mão direita no alto
    });

    const kickHit = strategy.validate(soccerTarget, landmarksRightKick, 0.04);
    expect(kickHit.hasHit).toBe(true);
    expect(kickHit.handType).toBe('right_foot');
    expect(kickHit.isCorrectLimb).toBe(true);
  });
});
