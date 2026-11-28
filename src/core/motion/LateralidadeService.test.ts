import { describe, it, expect, beforeEach } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from './LateralidadeService';
import { AdaptiveQuadrantSpawnStrategy, LimbAwareMovementRuleStrategy } from '../games/engine/strategies';
import { GameFactory } from '../games/engine/GameFactory';
import { GameEngine } from '../games/reach-stars/GameEngine';
import { LandmarkFilter, analyzeFraming } from '../../components/pose/LandmarkFilter';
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

describe('LateralidadeService, Bloqueio Estrito & Calibração de Webcam', () => {
  let service: LateralidadeService;

  beforeEach(() => {
    service = LateralidadeService.getInstance();
    service.resetCalibration();
  });

  it('deve inicializar com configurações clínicas padrão seguras', () => {
    const calib = service.getCalibration();
    expect(calib.isMirrored).toBe(true);
    expect(calib.isInverted).toBe(false);
    expect(calib.strictLimbEnforcement).toBe(true);
    expect(calib.smoothingProfile).toBe('balanced');
    expect(calib.rightWristIndex).toBe(16);
    expect(calib.leftWristIndex).toBe(15);
    expect(calib.marginTolerance).toBe(0.028);
    expect(calib.rightHandColor).toBe('#f97316');
    expect(calib.leftHandColor).toBe('#06b6d4');
  });

  it('deve retornar índices anatômicos efetivos no modo padrão e inverter corretamente', () => {
    const indices = service.getEffectiveIndices();
    expect(indices.rightWrist).toBe(16);
    expect(indices.rightIndex).toBe(20);
    expect(indices.leftWrist).toBe(15);
    expect(indices.leftIndex).toBe(19);

    service.toggleInvert();
    const inv = service.getEffectiveIndices();
    expect(inv.rightWrist).toBe(15);
    expect(inv.leftWrist).toBe(16);
    expect(inv.rightAnkle).toBe(27);
    expect(inv.leftAnkle).toBe(28);

    service.toggleInvert();
    const restored = service.getEffectiveIndices();
    expect(restored.rightWrist).toBe(16);
    expect(restored.leftWrist).toBe(15);
  });

  it('deve avaliar corretamente a elevação unilateral do braço direito e esquerdo', () => {
    const landmarksRight = createMockLandmarks({
      12: { x: 0.35, y: 0.45, visibility: 0.95 },
      16: { x: 0.30, y: 0.20, visibility: 0.95 },
      11: { x: 0.65, y: 0.45, visibility: 0.95 },
      15: { x: 0.70, y: 0.60, visibility: 0.95 },
    });

    const resultR = service.evaluateArmElevation(landmarksRight, 'right');
    expect(resultR.isTargetRaised).toBe(true);
    expect(resultR.isOppositeRaised).toBe(false);
    expect(resultR.detectedSide).toBe('right');
    expect(resultR.elevationProgress).toBeGreaterThanOrEqual(0.9);

    const landmarksLeft = createMockLandmarks({
      12: { x: 0.35, y: 0.45, visibility: 0.95 },
      16: { x: 0.30, y: 0.65, visibility: 0.95 },
      11: { x: 0.65, y: 0.45, visibility: 0.95 },
      15: { x: 0.70, y: 0.18, visibility: 0.95 },
    });

    const resultL = service.evaluateArmElevation(landmarksLeft, 'left');
    expect(resultL.isTargetRaised).toBe(true);
    expect(resultL.isOppositeRaised).toBe(false);
    expect(resultL.detectedSide).toBe('left');
    expect(resultL.elevationProgress).toBeGreaterThanOrEqual(0.9);
  });

  it('deve alertar isOppositeRaised quando o paciente levanta o braço oposto', () => {
    const landmarks = createMockLandmarks({
      12: { x: 0.35, y: 0.45, visibility: 0.95 },
      16: { x: 0.30, y: 0.60, visibility: 0.95 },
      11: { x: 0.65, y: 0.45, visibility: 0.95 },
      15: { x: 0.70, y: 0.20, visibility: 0.95 },
    });

    const result = service.evaluateArmElevation(landmarks, 'right');
    expect(result.isTargetRaised).toBe(false);
    expect(result.isOppositeRaised).toBe(true);
    expect(result.detectedSide).toBe('left');
  });

  it('deve manter limites de alvos alinhados ao espaço MediaPipe independentemente do espelhamento CSS', () => {
    const rightBounds = service.getTargetBounds('right');
    expect(rightBounds.minX).toBe(0.15);
    expect(rightBounds.maxX).toBe(0.42);

    const leftBounds = service.getTargetBounds('left');
    expect(leftBounds.minX).toBe(0.58);
    expect(leftBounds.maxX).toBe(0.85);

    // Desativar espelho CSS não deve quebrar o alinhamento com os landmarks brutos
    service.setMirrored(false);
    expect(service.getTargetBounds('right').minX).toBe(0.15);
    expect(service.getTargetBounds('left').minX).toBe(0.58);

    // Inverter lados anatômicos (driver espelhado) inverte os quadrantes acompanhando o swap dos landmarks
    service.toggleInvert();
    expect(service.getTargetBounds('right').minX).toBe(0.58);
    expect(service.getTargetBounds('left').minX).toBe(0.15);
  });

  it('BLOQUEIO ESTRITO: NÃO deve pontuar quando a Mão Esquerda toca um alvo de Mão Direita', () => {
    const strategy = new LimbAwareMovementRuleStrategy();

    const targetRight: DynamicTarget = {
      id: 'target_test_strict_right',
      x: 0.30,
      y: 0.30,
      radius: 0.065,
      type: 'star',
      points: 10,
      spawnTime: Date.now(),
      active: true,
      pulsePhase: 0,
      targetLimb: 'right',
      targetSegment: 'upper',
    };

    // 1. Mão Esquerda toca o alvo DIREITA -> BLOQUEADO! (hasHit: false, wrongLimbHit: true)
    const landmarksLeftOnRightTarget = createMockLandmarks({
      16: { x: 0.10, y: 0.80, visibility: 0.95 }, // Direita longe
      20: { x: 0.10, y: 0.80, visibility: 0.95 },
      18: { x: 0.10, y: 0.80, visibility: 0.95 },
      22: { x: 0.10, y: 0.80, visibility: 0.95 },
      15: { x: 0.30, y: 0.30, visibility: 0.95 }, // Esquerda em cima do alvo
      19: { x: 0.30, y: 0.30, visibility: 0.95 },
    });

    const blocked = strategy.validate(targetRight, landmarksLeftOnRightTarget, 0.035);
    expect(blocked.hasHit).toBe(false);
    expect(blocked.isCorrectLimb).toBe(false);
    expect(blocked.wrongLimbHit).toBe(true);
    expect(blocked.handType).toBe('left_hand');
    expect(blocked.expectedLimbLabel).toBe('MÃO DIREITA');

    // 2. Mão Direita toca o alvo DIREITA -> PERMITIDO!
    const landmarksRightOnRightTarget = createMockLandmarks({
      16: { x: 0.30, y: 0.30, visibility: 0.95 },
      20: { x: 0.30, y: 0.30, visibility: 0.95 },
      15: { x: 0.75, y: 0.80, visibility: 0.95 },
      19: { x: 0.75, y: 0.80, visibility: 0.95 },
    });

    const allowed = strategy.validate(targetRight, landmarksRightOnRightTarget, 0.035);
    expect(allowed.hasHit).toBe(true);
    expect(allowed.isCorrectLimb).toBe(true);
    expect(allowed.wrongLimbHit).toBe(false);
    expect(allowed.handType).toBe('right_hand');
  });

  it('BLOQUEIO ESTRITO no GameRuntime: pontuação permanece ZERO ao usar mão errada', () => {
    const runtime = GameFactory.createReachStars(5, 60, ['right_arm_up']);
    runtime.start();

    const target = runtime.getActiveTargets()[0];
    expect(target.targetLimb).toBe('right');

    // Move SOMENTE a mão esquerda sobre o alvo direito (direita fica afastada)
    const wrongHandLandmarks = createMockLandmarks({
      16: { x: 0.1, y: 0.9, visibility: 0.95 },
      18: { x: 0.1, y: 0.9, visibility: 0.95 },
      20: { x: 0.1, y: 0.9, visibility: 0.95 },
      22: { x: 0.1, y: 0.9, visibility: 0.95 },
      15: { x: target.x, y: target.y, visibility: 0.95 },
      19: { x: target.x, y: target.y, visibility: 0.95 },
    });

    runtime.update(wrongHandLandmarks, Date.now() + 1000);

    // Não pode pontuar nem consumir o alvo!
    expect(runtime.getMetrics().score).toBe(0);
    expect(runtime.getMetrics().targetsHit).toBe(0);
    expect(runtime.getMetrics().wrongLimbAttempts).toBe(1);
    expect(runtime.getActiveTargets().length).toBe(1);
    expect(runtime.getActiveTargets()[0].id).toBe(target.id);
  });

  it('BLOQUEIO ESTRITO no ReachStars clássico: modo "right" rejeita mão esquerda e aceita direita', () => {
    const engine = new GameEngine({
      targetLimbMode: 'right',
      collisionMargin: 0.028,
    });
    engine.start(1000);
    const star = engine.getStars()[0];
    expect(star.targetLimb).toBe('right');

    // Tenta coletar com mão esquerda -> BLOQUEADO
    const leftHandLandmarks = createMockLandmarks({
      16: { x: 0.95, y: 0.95, visibility: 0.95 },
      18: { x: 0.95, y: 0.95, visibility: 0.95 },
      20: { x: 0.95, y: 0.95, visibility: 0.95 },
      22: { x: 0.95, y: 0.95, visibility: 0.95 },
      15: { x: star.x, y: star.y, visibility: 0.95 },
      19: { x: star.x, y: star.y, visibility: 0.95 },
    });
    engine.update(leftHandLandmarks, 2000);
    expect(engine.getMetrics(2000).score).toBe(0);
    expect(star.collected).toBe(false);

    // Coleta com mão direita -> ACEITO após 2 frames consecutivos válidos
    const rightHandLandmarks = createMockLandmarks({
      16: { x: star.x, y: star.y, visibility: 0.95 },
      20: { x: star.x, y: star.y, visibility: 0.95 },
      15: { x: 0.95, y: 0.95, visibility: 0.95 },
      19: { x: 0.95, y: 0.95, visibility: 0.95 },
    });
    engine.update(rightHandLandmarks, 2500);
    expect(engine.getMetrics(2500).score).toBe(0);
    engine.update(rightHandLandmarks, 2517);
    expect(engine.getMetrics(2517).score).toBeGreaterThan(0);
    expect(star.collected).toBe(true);
  });

  it('deve alternar corretamente entre DIREITA e ESQUERDA em jogos bilaterais', () => {
    const spawner = new AdaptiveQuadrantSpawnStrategy();
    const spec = {
      game: 'Treino Bilateral',
      targets: 10,
      duration: 120,
      movements: ['right_arm_up', 'left_arm_up'],
    };

    const t1 = spawner.spawn(spec, [], 1000);
    const t2 = spawner.spawn(spec, [], 2000);
    const t3 = spawner.spawn(spec, [], 3000);
    const t4 = spawner.spawn(spec, [], 4000);

    expect(t1.targetLimb).toBe('right');
    expect(t2.targetLimb).toBe('left');
    expect(t3.targetLimb).toBe('right');
    expect(t4.targetLimb).toBe('left');
  });

  it('deve bloquear mão em jogo de chute com os pés (futebol membros inferiores)', () => {
    const strategy = new LimbAwareMovementRuleStrategy();
    const soccerTarget: DynamicTarget = {
      id: 'target_soccer_strict',
      x: 0.30,
      y: 0.75,
      radius: 0.08,
      type: 'soccer',
      points: 10,
      spawnTime: Date.now(),
      active: true,
      pulsePhase: 0,
      targetLimb: 'right',
      targetSegment: 'lower',
    };

    // Paciente tenta usar a mão direita para tocar a bola no chão -> BLOQUEADO!
    const handOnSoccer = createMockLandmarks({
      28: { x: 0.85, y: 0.90, visibility: 0.95 },
      30: { x: 0.85, y: 0.90, visibility: 0.95 },
      32: { x: 0.85, y: 0.90, visibility: 0.95 },
      27: { x: 0.85, y: 0.90, visibility: 0.95 },
      29: { x: 0.85, y: 0.90, visibility: 0.95 },
      31: { x: 0.85, y: 0.90, visibility: 0.95 },
      16: { x: 0.30, y: 0.75, visibility: 0.95 },
      20: { x: 0.30, y: 0.75, visibility: 0.95 },
    });

    const blockedHand = strategy.validate(soccerTarget, handOnSoccer, 0.04);
    expect(blockedHand.hasHit).toBe(false);
    expect(blockedHand.wrongLimbHit).toBe(true);

    // Paciente chuta com o PÉ DIREITO -> ACEITO!
    const footRightKick = createMockLandmarks({
      28: { x: 0.30, y: 0.75, visibility: 0.95 },
      32: { x: 0.30, y: 0.75, visibility: 0.95 },
      27: { x: 0.75, y: 0.88, visibility: 0.95 },
      16: { x: 0.30, y: 0.30, visibility: 0.95 },
    });

    const kickHit = strategy.validate(soccerTarget, footRightKick, 0.04);
    expect(kickHit.hasHit).toBe(true);
    expect(kickHit.handType).toBe('right_foot');
    expect(kickHit.isCorrectLimb).toBe(true);
  });

  it('deve estabilizar jitter com LandmarkFilter (One Euro Filter) e analisar enquadramento', () => {
    const filter = new LandmarkFilter('parkinson');
    const base = createMockLandmarks({
      11: { x: 0.62, y: 0.42, visibility: 0.95 },
      12: { x: 0.38, y: 0.42, visibility: 0.95 },
      15: { x: 0.68, y: 0.55, visibility: 0.92 },
      16: { x: 0.32, y: 0.55, visibility: 0.92 },
    });

    const f1 = filter.filterLandmarks(base, 1000);
    // Simula jitter rápido de tremor (+0.04 em 33ms)
    const noisy = base.map((lm, i) => (i === 16 ? { ...lm, x: lm.x + 0.04 } : lm));
    const f2 = filter.filterLandmarks(noisy, 1033);

    // O filtro Parkinson deve amortecer o salto brusco
    expect(f2[16].x - f1[16].x).toBeLessThan(0.03);

    const framing = analyzeFraming(f1, false);
    expect(framing.status).toBe('good');
    expect(framing.shouldersVisible).toBe(true);
    expect(framing.rightHandVisible).toBe(true);
    expect(framing.leftHandVisible).toBe(true);
  });

  it('deve calcular limites relativos aos ombros reais (getBodyRelativeTargetBounds)', () => {
    const shiftedLeftLandmarks = createMockLandmarks({
      12: { x: 0.30, y: 0.42, visibility: 0.95 },
      11: { x: 0.50, y: 0.42, visibility: 0.95 }, // midX = 0.40
    });

    const rightZone = service.getBodyRelativeTargetBounds('right', false, shiftedLeftLandmarks);
    const leftZone = service.getBodyRelativeTargetBounds('left', false, shiftedLeftLandmarks);

    expect(rightZone.maxX).toBeLessThanOrEqual(0.32); // <= midX - 0.08
    expect(rightZone.maxX - rightZone.minX).toBeGreaterThanOrEqual(0.16);
    expect(rightZone.minX).toBeGreaterThanOrEqual(0.12);

    expect(leftZone.minX).toBeGreaterThanOrEqual(0.48); // >= midX + 0.08
    expect(leftZone.maxX - leftZone.minX).toBeGreaterThanOrEqual(0.16);
    expect(leftZone.maxX).toBeLessThanOrEqual(0.88);
  });

  it('EXCLUSIVIDADE ESTRITA: quando AMBAS as mãos encostam no alvo unilateral, bloqueia pontuação', () => {
    const strategy = new LimbAwareMovementRuleStrategy();
    const targetLeftOnly: DynamicTarget = {
      id: 'target_exclusive_left',
      x: 0.65,
      y: 0.32,
      radius: 0.065,
      type: 'star',
      points: 10,
      spawnTime: 1000,
      active: true,
      pulsePhase: 0,
      targetLimb: 'left',
      targetSegment: 'upper',
    };

    const bothHandsTouching = createMockLandmarks({
      15: { x: 0.65, y: 0.32, visibility: 0.95 }, // Mão esquerda no alvo
      19: { x: 0.65, y: 0.32, visibility: 0.95 },
      16: { x: 0.59, y: 0.32, visibility: 0.95 }, // Mão direita encostando na borda do alvo (dist = 0.06)
      20: { x: 0.59, y: 0.32, visibility: 0.95 },
    });

    const res = strategy.validate(targetLeftOnly, bothHandsTouching, 0.028);
    expect(res.hasHit).toBe(false);
    expect(res.isCorrectLimb).toBe(false);
    expect(res.wrongLimbHit).toBe(true);
    expect(res.handType).toBe('right_hand');
    expect(res.expectedLimbLabel).toBe('MÃO ESQUERDA');
  });

  it('deve rejeitar outliers extremos de dedos (> 0.11) e ponta do pé (> 0.12)', () => {
    const glitchLandmarks = createMockLandmarks({
      16: { x: 0.25, y: 0.35, visibility: 0.95 },
      20: { x: 0.55, y: 0.35, visibility: 0.95 }, // Indicador anômalo cruzando tela (dist 0.30 > 0.11)
      28: { x: 0.25, y: 0.80, visibility: 0.95 },
      32: { x: 0.60, y: 0.80, visibility: 0.95 }, // Ponta do pé anômala (dist 0.35 > 0.12)
    });

    const hand = service.getHandPoint(glitchLandmarks, 'right', 0.45);
    expect(hand).not.toBeNull();
    expect(hand!.keyPoints.length).toBe(1); // Apenas punho mantido
    expect(hand!.x).toBeCloseTo(0.25, 3);

    const foot = service.getFootPoint(glitchLandmarks, 'right', 0.45);
    expect(foot).not.toBeNull();
    expect(foot!.keyPoints.length).toBe(1); // Apenas tornozelo mantido
    expect(foot!.x).toBeCloseTo(0.25, 3);
  });

  it('REGRA DE MÃO ÚNICA no enquadramento: não exige manter a mão oposta levantada ou visível', () => {
    const onlyRightHandVisible = createMockLandmarks({
      11: { x: 0.62, y: 0.42, visibility: 0.95 },
      12: { x: 0.38, y: 0.42, visibility: 0.95 },
      16: { x: 0.32, y: 0.35, visibility: 0.95 }, // Mão direita visível
      15: { x: 0.70, y: 0.99, visibility: 0.0 },  // Mão esquerda abaixada/fora do quadro
    });

    const framingRight = analyzeFraming(onlyRightHandVisible, false, 0.45, 'right', false);
    expect(framingRight.status).toBe('good');
    expect(framingRight.rightHandVisible).toBe(true);
    expect(framingRight.leftHandVisible).toBe(false);

    // Se a mão direita exigida sumir, alerta pede apenas a Direita sem exigir a esquerda
    const missingRightHand = createMockLandmarks({
      11: { x: 0.62, y: 0.42, visibility: 0.95 },
      12: { x: 0.38, y: 0.42, visibility: 0.95 },
      16: { x: 0.32, y: 0.99, visibility: 0.0 },
      15: { x: 0.70, y: 0.40, visibility: 0.95 },
    });

    const framingMissingRight = analyzeFraming(missingRightHand, false, 0.45, 'right', false);
    expect(framingMissingRight.status).toBe('arms_hidden');
    expect(framingMissingRight.message).toContain('Mão Direita');
    expect(framingMissingRight.message).toContain('não precisa levantar a esquerda');

    // Simétrico para Mão Esquerda
    const onlyLeftHandVisible = createMockLandmarks({
      11: { x: 0.62, y: 0.42, visibility: 0.95 },
      12: { x: 0.38, y: 0.42, visibility: 0.95 },
      15: { x: 0.70, y: 0.35, visibility: 0.95 },
      16: { x: 0.30, y: 0.99, visibility: 0.0 },
    });

    const framingLeft = analyzeFraming(onlyLeftHandVisible, false, 0.45, 'left', false);
    expect(framingLeft.status).toBe('good');

    const framingMissingLeft = analyzeFraming(onlyRightHandVisible, false, 0.45, 'left', false);
    expect(framingMissingLeft.status).toBe('arms_hidden');
    expect(framingMissingLeft.message).toContain('Mão Esquerda');
    expect(framingMissingLeft.message).toContain('não precisa levantar a direita');
  });
});
