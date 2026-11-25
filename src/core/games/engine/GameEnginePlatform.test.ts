import { describe, it, expect, vi } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { GameFactory } from './GameFactory';
import { GameBuilder } from './GameBuilder';
import { GameRuntime } from './GameRuntime';
import type {
  GameObserver,
  GameSpecification,
  TargetHitEvent,
  ScoreResult,
  GameCompletionSummary,
} from './types';

// Helper mock landmarks do MediaPipe Pose
function createMockPoseLandmarks(overrides: Partial<Record<number, { x: number; y: number; visibility?: number }>> = {}): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0.0,
    visibility: 0.9,
  }));

  for (const [indexStr, lm] of Object.entries(overrides)) {
    const idx = Number(indexStr);
    if (!lm) continue;
    landmarks[idx] = {
      x: lm.x,
      y: lm.y,
      z: 0,
      visibility: lm.visibility ?? 0.9,
    };
  }

  return landmarks;
}

describe('Plataforma de Jogos Terapêuticos Gerados por IA', () => {
  it('deve construir um jogo dinamicamente a partir do JSON exato fornecido', () => {
    const aiJson = JSON.stringify({
      game: 'ReachStars',
      targets: 20,
      duration: 300,
      movements: ['right_arm_up'],
    });

    const runtime = GameFactory.createFromJson(aiJson);

    expect(runtime).toBeInstanceOf(GameRuntime);
    expect(runtime.getStatus()).toBe('IDLE');
    expect(runtime.getSpecification().game).toBe('ReachStars');
    expect(runtime.getSpecification().targets).toBe(20);
    expect(runtime.getSpecification().duration).toBe(300);
    expect(runtime.getSpecification().movements).toEqual(['right_arm_up']);
    expect(runtime.getSpecification().targetType).toBe('star');
  });

  it('deve gerar alvos no quadrante direito ao prescrever "right_arm_up"', () => {
    const spec: GameSpecification = {
      game: 'ReachStars',
      targets: 5,
      duration: 60,
      movements: ['right_arm_up'],
    };

    const runtime = GameFactory.createFromSpec(spec);
    runtime.start();

    const targets = runtime.getActiveTargets();
    expect(targets.length).toBe(1);
    const target = targets[0];

    // Para estímulo de braço direito em modo espelho webcam: x deve estar entre 0.15 e 0.48 (aparece à direita no monitor e alinha ao landmark 16)
    expect(target.x).toBeGreaterThanOrEqual(0.15);
    expect(target.x).toBeLessThanOrEqual(0.48);
    expect(target.y).toBeLessThanOrEqual(0.48); // Altura elevada para estímulo de elevação
    expect(target.targetLimb).toBe('right');
    expect(target.type).toBe('star');
  });

  it('deve notificar observadores (Observer Pattern) durante os eventos do jogo', () => {
    const observer: GameObserver = {
      onGameStart: vi.fn(),
      onTargetSpawned: vi.fn(),
      onTargetHit: vi.fn(),
      onScoreUpdated: vi.fn(),
      onGameComplete: vi.fn(),
    };

    const runtime = GameFactory.createReachStars(2, 60, ['right_arm_up'], [observer]);

    // 1. Início do jogo
    runtime.start();
    expect(observer.onGameStart).toHaveBeenCalledTimes(1);
    expect(observer.onTargetSpawned).toHaveBeenCalledTimes(1);

    const activeTarget = runtime.getActiveTargets()[0];
    expect(activeTarget).toBeDefined();

    // 2. Simula toque com a mão direita nos landmarks 16 (punho) e 20 (dedo)
    const landmarks = createMockPoseLandmarks({
      16: { x: activeTarget.x, y: activeTarget.y, visibility: 0.95 },
      20: { x: activeTarget.x, y: activeTarget.y, visibility: 0.95 },
    });

    runtime.update(landmarks, Date.now() + 500);

    expect(observer.onTargetHit).toHaveBeenCalledTimes(1);
    expect(observer.onScoreUpdated).toHaveBeenCalledTimes(1);

    const hitCallArg = (observer.onTargetHit as ReturnType<typeof vi.fn>).mock.calls[0][0] as TargetHitEvent;
    expect(hitCallArg.handType).toBe('right_hand');
    expect(hitCallArg.isCorrectLimb).toBe(true);

    const scoreArg = (observer.onTargetHit as ReturnType<typeof vi.fn>).mock.calls[0][1] as ScoreResult;
    expect(scoreArg.totalScore).toBeGreaterThan(0);
  });

  it('deve calcular combos e pontuações progressivas com bônus de membro prescrito', () => {
    const runtime = GameFactory.createReachStars(5, 60, ['right_arm_up']);
    runtime.start();

    // Primeiro acerto
    let target = runtime.getActiveTargets()[0];
    let landmarks = createMockPoseLandmarks({
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    const t1 = Date.now();
    runtime.update(landmarks, t1 + 300);

    const metrics1 = runtime.getMetrics();
    expect(metrics1.targetsHit).toBe(1);
    expect(metrics1.currentCombo).toBe(1);
    expect(metrics1.rightLimbHits).toBe(1);
    const score1 = metrics1.score;

    // Segundo acerto rápido dentro da janela de combo
    target = runtime.getActiveTargets()[0];
    landmarks = createMockPoseLandmarks({
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks, t1 + 800);

    const metrics2 = runtime.getMetrics();
    expect(metrics2.targetsHit).toBe(2);
    expect(metrics2.currentCombo).toBe(2);
    expect(metrics2.score).toBeGreaterThan(score1);
  });

  it('deve concluir o jogo ao atingir a meta de alvos e gerar resumo com métricas', () => {
    let summaryResult: GameCompletionSummary | undefined;
    const observer: GameObserver = {
      onGameComplete: (summary) => {
        summaryResult = summary;
      },
    };

    const runtime = GameFactory.createReachStars(2, 60, ['right_arm_up'], [observer]);
    runtime.start();

    // Acerto 1
    let target = runtime.getActiveTargets()[0];
    let landmarks = createMockPoseLandmarks({
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks);

    // Acerto 2 (Atinge a meta de 2)
    target = runtime.getActiveTargets()[0];
    landmarks = createMockPoseLandmarks({
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks);

    expect(runtime.getStatus()).toBe('COMPLETED');
    expect(summaryResult).toBeDefined();
    expect(summaryResult?.completedGoal).toBe(true);
    expect(summaryResult?.metrics.targetsHit).toBe(2);
    expect(summaryResult?.metrics.accuracyPercentage).toBe(100);
  });

  it('deve permitir montagem customizada através do GameBuilder (Builder Pattern)', () => {
    const customSpawn = {
      spawn: () => ({
        id: 'custom_target',
        x: 0.77,
        y: 0.33,
        radius: 0.08,
        type: 'orb',
        points: 50,
        spawnTime: 1000,
        active: true,
        pulsePhase: 0,
      }),
    };

    const builder = new GameBuilder()
      .setSpecification({
        game: 'CustomBrainQuest',
        targets: 10,
        duration: 120,
        movements: ['left_arm_up'],
      })
      .setTargetSpawnStrategy(customSpawn);

    const runtime = builder.build();
    runtime.start();

    const targets = runtime.getActiveTargets();
    expect(targets[0].id).toBe('custom_target');
    expect(targets[0].points).toBe(50);
    expect(targets[0].type).toBe('orb');
  });

  it('deve suportar criação de jogos com cenários temáticos e imagens de fundo de domínio público', () => {
    const spec: GameSpecification = {
      game: 'Fundo do Mar (Coleta de Bolhas)',
      targets: 15,
      duration: 180,
      movements: ['right_arm_up'],
      targetType: 'bubble',
      scenarioId: 'ocean',
      scenarioName: 'Fundo do Mar',
      backgroundUrl: '/backgrounds/ocean.svg',
      cameraOpacity: 0.7,
      backgroundOpacity: 0.85,
    };

    const runtime = GameFactory.createFromSpec(spec);
    expect(runtime.getSpecification().scenarioId).toBe('ocean');
    expect(runtime.getSpecification().backgroundUrl).toBe('/backgrounds/ocean.svg');
    expect(runtime.getSpecification().targetType).toBe('bubble');
    expect(runtime.getSpecification().cameraOpacity).toBe(0.7);

    runtime.start();
    const targets = runtime.getActiveTargets();
    expect(targets.length).toBe(1);
    expect(targets[0].type).toBe('bubble');
  });

  it('deve configurar corretamente jogos temáticos como Pomar da Natureza com alvo fruit', () => {
    const aiJson = JSON.stringify({
      game: 'Pomar da Natureza',
      targets: 25,
      duration: 240,
      movements: ['left_arm_up'],
      targetType: 'fruit',
      scenarioId: 'forest',
      backgroundUrl: '/backgrounds/forest.svg',
    });

    const runtime = GameFactory.createFromJson(aiJson);
    expect(runtime.getSpecification().targetType).toBe('fruit');
    expect(runtime.getSpecification().backgroundUrl).toBe('/backgrounds/forest.svg');
    expect(runtime.getSpecification().scenarioId).toBe('forest');
  });
});
