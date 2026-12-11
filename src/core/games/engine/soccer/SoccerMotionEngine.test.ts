import { describe, it, expect } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { GameFactory } from '../GameFactory';
import type { GameSpecification } from '../types';
import {
  evaluateKickBallPosition,
  getSoccerRole,
  getSoccerTargetMotion,
  isSoccerGameSpec,
} from './SoccerMotionEngine';

function createPoseLandmarks(
  overrides: Partial<Record<number, { x: number; y: number; visibility?: number }>> = {}
): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }));

  for (const [key, value] of Object.entries(overrides)) {
    if (!value) continue;
    landmarks[Number(key)] = {
      x: value.x,
      y: value.y,
      z: 0,
      visibility: value.visibility ?? 0.9,
    };
  }

  return landmarks;
}

describe('Futebol Terapêutico: Dinâmica de Movimento e Animações', () => {
  it('identifica corretamente jogos de futebol e papéis Goleiro vs Chute', () => {
    const gkSpec: GameSpecification = {
      game: 'Futebol Goleiro',
      targets: 10,
      duration: 120,
      movements: ['right_arm_up', 'left_arm_up'],
      targetType: 'soccer',
      bodySegment: 'upper_limbs',
      posture: 'sentado',
    };

    const kickerSpec: GameSpecification = {
      game: 'Futebol Chute',
      targets: 10,
      duration: 120,
      movements: ['right_foot_kick', 'left_foot_kick'],
      targetType: 'soccer',
      bodySegment: 'lower_limbs',
      posture: 'em_pe',
    };

    const starSpec: GameSpecification = {
      game: 'Alcance Estrelas',
      targets: 10,
      duration: 120,
      movements: ['right_arm_up'],
      targetType: 'star',
    };

    expect(isSoccerGameSpec(gkSpec)).toBe(true);
    expect(isSoccerGameSpec(kickerSpec)).toBe(true);
    expect(isSoccerGameSpec(starSpec)).toBe(false);
    expect(getSoccerRole(gkSpec)).toBe('goalkeeper');
    expect(getSoccerRole(kickerSpec)).toBe('kicker');
  });

  it('GameFactory.createFromJson deve preservar ballMotionMode e ballSpeed', () => {
    const runtime = GameFactory.createFromJson(
      JSON.stringify({
        game: 'Futebol Terapêutico Teste',
        targets: 12,
        duration: 120,
        movements: ['right_arm_up'],
        targetType: 'soccer',
        bodySegment: 'upper_limbs',
        ballMotionMode: 'moving',
        ballSpeed: 'fast',
      })
    );

    expect(runtime.getBallMotionMode()).toBe('moving');
    expect(runtime.getBallSpeed()).toBe('fast');
    expect(runtime.getSpecification().ballMotionMode).toBe('moving');
    expect(runtime.getSpecification().ballSpeed).toBe('fast');
  });

  it('MODO GOLEIRO EM MOVIMENTO: bola aproxima em perspectiva, agarra na mão correta (goalkeeper_catch) e trata defesa perdida', () => {
    const runtime = GameFactory.createFromSpec({
      game: 'Futebol: Defesa do Goleiro',
      targets: 5,
      duration: 120,
      movements: ['right_arm_up'],
      targetType: 'soccer',
      bodySegment: 'upper_limbs',
      posture: 'sentado',
      ballMotionMode: 'moving',
      ballSpeed: 'normal',
    });

    const t0 = 10000;
    runtime.start(t0);

    const firstTarget = runtime.getActiveTargets()[0];
    const initialMotion = getSoccerTargetMotion(firstTarget);
    expect(initialMotion).not.toBeNull();
    expect(initialMotion!.role).toBe('goalkeeper');
    expect(initialMotion!.visualScale).toBeLessThan(0.5);

    const idlePose = createPoseLandmarks({
      11: { x: 0.62, y: 0.42 },
      12: { x: 0.38, y: 0.42 },
      16: { x: 0.1, y: 0.9 },
      15: { x: 0.9, y: 0.9 },
    });

    // Avança o voo até completar a trajetória ao ponto de defesa (~1800ms)
    let ts = t0;
    for (let step = 0; step < 12; step++) {
      ts += 150;
      runtime.update(idlePose, ts);
    }

    const arrivedTarget = runtime.getActiveTargets()[0];
    const arrivedMotion = getSoccerTargetMotion(arrivedTarget);
    expect(arrivedMotion).not.toBeNull();
    expect(arrivedMotion!.visualScale).toBeGreaterThan(0.95);
    expect(arrivedTarget.x).toBeCloseTo(arrivedMotion!.destX, 2);

    // Tenta agarrar com a MÃO ESQUERDA (errada) -> BLOQUEADO!
    const wrongLeftCatch = createPoseLandmarks({
      11: { x: 0.62, y: 0.42 },
      12: { x: 0.38, y: 0.42 },
      15: { x: arrivedTarget.x, y: arrivedTarget.y, visibility: 0.95 },
      19: { x: arrivedTarget.x, y: arrivedTarget.y, visibility: 0.95 },
      16: { x: 0.1, y: 0.9, visibility: 0.95 },
    });
    runtime.update(wrongLeftCatch, ts + 20);
    runtime.update(wrongLeftCatch, ts + 40);
    expect(runtime.getMetrics().targetsHit).toBe(0);

    // Agarra com a MÃO DIREITA em 2 frames consecutivos -> pontuação + efeito goalkeeper_catch
    const rightCatch = createPoseLandmarks({
      11: { x: 0.62, y: 0.42 },
      12: { x: 0.38, y: 0.42 },
      16: { x: arrivedTarget.x, y: arrivedTarget.y, visibility: 0.95 },
      20: { x: arrivedTarget.x, y: arrivedTarget.y, visibility: 0.95 },
      15: { x: 0.9, y: 0.9, visibility: 0.95 },
    });
    runtime.update(rightCatch, ts + 60);
    runtime.update(rightCatch, ts + 80);

    expect(runtime.getMetrics().targetsHit).toBe(1);
    const catchEffects = runtime.getActiveSoccerEffects();
    expect(catchEffects.some((e) => e.kind === 'goalkeeper_catch')).toBe(true);

    // Segunda bola nasce para defesa: se paciente não alcançar a tempo (> 2700ms), contabiliza miss e lança a próxima
    const secondBallId = runtime.getActiveTargets()[0].id;
    let missTs = ts + 80;
    for (let step = 0; step < 22; step++) {
      missTs += 150;
      runtime.update(idlePose, missTs);
    }

    expect(runtime.getMetrics().targetsHit).toBe(1);
    expect(runtime.getActiveTargets().length).toBe(1);
    expect(runtime.getActiveTargets()[0].id).not.toBe(secondBallId);
  });

  it('MODO CHUTE A GOL EM MOVIMENTO: bola rola no quadrante e chute cria trajetória parabólica até a rede (kick_to_goal)', () => {
    const runtime = GameFactory.createFromSpec({
      game: 'Futebol: Chute a Gol',
      targets: 5,
      duration: 120,
      movements: ['right_foot_kick'],
      targetType: 'soccer',
      bodySegment: 'lower_limbs',
      posture: 'em_pe',
      ballMotionMode: 'moving',
      ballSpeed: 'normal',
    });

    const t0 = 20000;
    runtime.start(t0);

    const ball = runtime.getActiveTargets()[0];
    const initialMotion = getSoccerTargetMotion(ball);
    expect(initialMotion).not.toBeNull();
    expect(initialMotion!.role).toBe('kicker');

    const startX = ball.x;
    const idleStanding = createPoseLandmarks({
      11: { x: 0.62, y: 0.3 },
      12: { x: 0.38, y: 0.3 },
      28: { x: 0.1, y: 0.95 },
      32: { x: 0.1, y: 0.95 },
      27: { x: 0.85, y: 0.95 },
    });

    // Atualiza por ~600ms em passos de 150ms -> bola rola respeitando limites do quadrante direito
    let ts = t0;
    let maxDisplacement = 0;
    for (let step = 0; step < 4; step++) {
      ts += 150;
      runtime.update(idleStanding, ts);
      maxDisplacement = Math.max(maxDisplacement, Math.abs(ball.x - startX));
      expect(ball.x).toBeGreaterThanOrEqual(initialMotion!.minX - 0.0001);
      expect(ball.x).toBeLessThanOrEqual(initialMotion!.maxX + 0.0001);
    }

    expect(maxDisplacement).toBeGreaterThan(0.01);
    expect(Math.abs(getSoccerTargetMotion(ball)!.rotation)).toBeGreaterThan(0);

    // Chuta com o PÉ DIREITO em 2 frames consecutivos -> gera kick_to_goal indo para a boca do gol
    const kickRightPose = createPoseLandmarks({
      11: { x: 0.62, y: 0.3 },
      12: { x: 0.38, y: 0.3 },
      28: { x: ball.x, y: ball.y, visibility: 0.95 },
      32: { x: ball.x, y: ball.y, visibility: 0.95 },
      27: { x: 0.85, y: 0.95, visibility: 0.95 },
    });

    runtime.update(kickRightPose, ts + 30);
    runtime.update(kickRightPose, ts + 60);

    expect(runtime.getMetrics().targetsHit).toBe(1);
    const effects = runtime.getActiveSoccerEffects();
    const kickEffect = effects.find((e) => e.kind === 'kick_to_goal');
    expect(kickEffect).toBeDefined();
    expect(kickEffect!.goalX).toBeGreaterThanOrEqual(0.33);
    expect(kickEffect!.goalX).toBeLessThanOrEqual(0.67);
    expect(kickEffect!.goalY).toBeGreaterThanOrEqual(0.3);
    expect(kickEffect!.goalY).toBeLessThanOrEqual(0.48);

    const midFlight = evaluateKickBallPosition(kickEffect!, 0.35);
    expect(midFlight.phase).toBe('flight');
    expect(midFlight.scale).toBeGreaterThan(0.44);
    expect(midFlight.scale).toBeLessThan(1.0);

    const impact = evaluateKickBallPosition(kickEffect!, 0.8);
    expect(impact.phase).toBe('net_impact');
    expect(impact.x).toBeCloseTo(kickEffect!.goalX, 3);
    expect(impact.y).toBeGreaterThanOrEqual(0.3);
    expect(impact.y).toBeLessThanOrEqual(0.48);
  });

  it('deve permitir alternar ao vivo entre Bola Parada e Bola em Movimento e restaurar posição segura', () => {
    const runtime = GameFactory.createFromSpec({
      game: 'Futebol Goleiro Alternado',
      targets: 4,
      duration: 120,
      movements: ['right_arm_up'],
      targetType: 'soccer',
      bodySegment: 'upper_limbs',
      posture: 'sentado',
    });

    runtime.start(5000);
    expect(runtime.getBallMotionMode()).toBe('static');
    expect(getSoccerTargetMotion(runtime.getActiveTargets()[0])).toBeNull();

    runtime.setBallSpeed('fast');
    runtime.setBallMotionMode('moving');
    expect(runtime.getBallMotionMode()).toBe('moving');
    expect(runtime.getBallSpeed()).toBe('fast');
    const movingMeta = getSoccerTargetMotion(runtime.getActiveTargets()[0]);
    expect(movingMeta).not.toBeNull();
    expect(movingMeta!.speed).toBe('fast');

    const expectedDestX = movingMeta!.destX;
    runtime.setBallMotionMode('static');
    expect(runtime.getBallMotionMode()).toBe('static');
    expect(getSoccerTargetMotion(runtime.getActiveTargets()[0])).toBeNull();
    expect(runtime.getActiveTargets()[0].x).toBeCloseTo(expectedDestX, 3);
  });
});
