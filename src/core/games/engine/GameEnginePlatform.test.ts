import { describe, it, expect, vi } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { GameFactory } from './GameFactory';
import { GameBuilder } from './GameBuilder';
import { GameRuntime } from './GameRuntime';
import {
  normalizeGameSpecForSingleHandRule,
  getSingleHandScreenInstruction,
  formatGameMovementsSummary,
} from './rules/singleHandRule';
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

    const t0 = Date.now();
    // 1. Início do jogo
    runtime.start(t0);
    expect(observer.onGameStart).toHaveBeenCalledTimes(1);
    expect(observer.onTargetSpawned).toHaveBeenCalledTimes(1);

    const activeTarget = runtime.getActiveTargets()[0];
    expect(activeTarget).toBeDefined();

    // 2. Simula toque com a mão direita nos landmarks 16 (punho) e 20 (dedo) após carência + 2 frames
    const landmarks = createMockPoseLandmarks({
      16: { x: activeTarget.x, y: activeTarget.y, visibility: 0.95 },
      20: { x: activeTarget.x, y: activeTarget.y, visibility: 0.95 },
    });

    runtime.update(landmarks, t0 + 500);
    expect(observer.onTargetHit).not.toHaveBeenCalled();

    runtime.update(landmarks, t0 + 517);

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
    const t1 = Date.now();
    runtime.start(t1);

    // Primeiro acerto (após carência de 450ms + 2 frames consecutivos)
    let target = runtime.getActiveTargets()[0];
    let landmarks = createMockPoseLandmarks({
      15: { x: 0.92, y: 0.92, visibility: 0.95 },
      19: { x: 0.92, y: 0.92, visibility: 0.95 },
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks, t1 + 480);
    runtime.update(landmarks, t1 + 497);

    const metrics1 = runtime.getMetrics();
    expect(metrics1.targetsHit).toBe(1);
    expect(metrics1.currentCombo).toBe(1);
    expect(metrics1.rightLimbHits).toBe(1);
    const score1 = metrics1.score;

    // Segundo acerto dentro da janela de combo após cooldown e carência de armamento
    target = runtime.getActiveTargets()[0];
    landmarks = createMockPoseLandmarks({
      15: { x: 0.92, y: 0.92, visibility: 0.95 },
      19: { x: 0.92, y: 0.92, visibility: 0.95 },
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks, t1 + 980);
    runtime.update(landmarks, t1 + 997);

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
    const t0 = Date.now();
    runtime.start(t0);

    // Acerto 1
    let target = runtime.getActiveTargets()[0];
    let landmarks = createMockPoseLandmarks({
      15: { x: 0.92, y: 0.92, visibility: 0.95 },
      19: { x: 0.92, y: 0.92, visibility: 0.95 },
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks, t0 + 500);
    runtime.update(landmarks, t0 + 517);

    // Acerto 2 (Atinge a meta de 2)
    target = runtime.getActiveTargets()[0];
    landmarks = createMockPoseLandmarks({
      15: { x: 0.92, y: 0.92, visibility: 0.95 },
      19: { x: 0.92, y: 0.92, visibility: 0.95 },
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });
    runtime.update(landmarks, t0 + 1050);
    runtime.update(landmarks, t0 + 1067);

    expect(runtime.getStatus()).toBe('COMPLETED');
    expect(summaryResult).toBeDefined();
    expect(summaryResult?.completedGoal).toBe(true);
    expect(summaryResult?.metrics.targetsHit).toBe(2);
    expect(summaryResult?.metrics.accuracyPercentage).toBe(100);
  });

  it('ANTI-BURST: respeita carência de 450ms, confirmação de 2 frames consecutivos e cooldown pós-acerto', () => {
    const seq = [0.15, 0.25, 0.85, 0.75, 0.2, 0.8];
    let seqIdx = 0;
    const randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => seq[seqIdx++ % seq.length]);
    try {
      const runtime = GameFactory.createReachStars(5, 60, ['right_arm_up']);
      const t0 = 10000;
      runtime.start(t0);

      const target1 = runtime.getActiveTargets()[0];
      const hitRight1 = createMockPoseLandmarks({
        16: { x: target1.x, y: target1.y, visibility: 0.95 },
        20: { x: target1.x, y: target1.y, visibility: 0.95 },
        15: { x: 0.85, y: 0.85, visibility: 0.95 },
      });

      // Durante carência (< 450ms), não pontua
      runtime.update(hitRight1, t0 + 200);
      runtime.update(hitRight1, t0 + 400);
      expect(runtime.getMetrics().targetsHit).toBe(0);

      // Após armamento, 1 frame dentro não pontua; saída reseta contador
      runtime.update(hitRight1, t0 + 460);
      expect(runtime.getMetrics().targetsHit).toBe(0);
      const farAway = createMockPoseLandmarks({
        16: { x: 0.1, y: 0.9, visibility: 0.95 },
        15: { x: 0.9, y: 0.9, visibility: 0.95 },
      });
      runtime.update(farAway, t0 + 480);

      // Precisa de 2 frames consecutivos após reentrada
      runtime.update(hitRight1, t0 + 500);
      expect(runtime.getMetrics().targetsHit).toBe(0);
      runtime.update(hitRight1, t0 + 520);
      expect(runtime.getMetrics().targetsHit).toBe(1);

      // Novo alvo gerado deve manter distância segura do ponto anterior e respeitar cooldown de 450ms
      const target2 = runtime.getActiveTargets()[0];
      expect(Math.hypot(target2.x - target1.x, target2.y - target1.y)).toBeGreaterThanOrEqual(0.19);
      const hitRight2 = createMockPoseLandmarks({
        16: { x: target2.x, y: target2.y, visibility: 0.95 },
        20: { x: target2.x, y: target2.y, visibility: 0.95 },
        15: { x: 0.85, y: 0.85, visibility: 0.95 },
      });
      runtime.update(hitRight2, t0 + 700);
      runtime.update(hitRight2, t0 + 720);
      expect(runtime.getMetrics().targetsHit).toBe(1);

      // Somente após cooldown + carência (t0 + 520 + 450 = t0 + 970) aceita 2 frames válidos
      runtime.update(hitRight2, t0 + 1000);
      runtime.update(hitRight2, t0 + 1020);
      expect(runtime.getMetrics().targetsHit).toBe(2);
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('ANTI-CAMPING & MÃO ERRADA: alvo nascido sob a mão parada exige afastamento e bloqueia ambas as mãos juntas', () => {
    const fixedTargets = [
      {
        id: 't_camp',
        x: 0.30,
        y: 0.30,
        radius: 0.065,
        type: 'star',
        points: 10,
        spawnTime: 1000,
        active: true,
        pulsePhase: 0,
        targetLimb: 'right' as const,
        targetSegment: 'upper' as const,
        armedAt: 1450,
        blockedUntilCleared: true,
        hitConfirmFrames: 0,
      },
    ];

    const runtime = new GameBuilder()
      .setSpecification({
        game: 'TesteAntiCamping',
        targets: 3,
        duration: 60,
        movements: ['right_arm_up'],
      })
      .setTargetSpawnStrategy({
        spawn: () => fixedTargets[0],
      })
      .build();

    runtime.start(1000);

    // Mão direita já parada em cima do alvo -> continua bloqueada até afastar
    const campingRight = createMockPoseLandmarks({
      16: { x: 0.30, y: 0.30, visibility: 0.95 },
      20: { x: 0.30, y: 0.30, visibility: 0.95 },
      15: { x: 0.85, y: 0.85, visibility: 0.95 },
    });
    runtime.update(campingRight, 1600);
    runtime.update(campingRight, 1620);
    expect(runtime.getMetrics().targetsHit).toBe(0);

    // Jogador afasta as mãos -> libera trava anti-camping
    const cleared = createMockPoseLandmarks({
      16: { x: 0.10, y: 0.85, visibility: 0.95 },
      15: { x: 0.90, y: 0.85, visibility: 0.95 },
    });
    runtime.update(cleared, 1700);

    // Se ambas as mãos (direita e esquerda) encostam no alvo de DIREITA -> BLOQUEADO!
    const bothHandsOnTarget = createMockPoseLandmarks({
      16: { x: 0.30, y: 0.30, visibility: 0.95 },
      20: { x: 0.30, y: 0.30, visibility: 0.95 },
      15: { x: 0.33, y: 0.30, visibility: 0.95 },
      19: { x: 0.33, y: 0.30, visibility: 0.95 },
    });
    runtime.update(bothHandsOnTarget, 1800);
    runtime.update(bothHandsOnTarget, 1820);
    expect(runtime.getMetrics().targetsHit).toBe(0);

    // Agora somente a mão direita realiza o alcance intencional -> pontua!
    runtime.update(campingRight, 1900);
    runtime.update(campingRight, 1920);
    expect(runtime.getMetrics().targetsHit).toBe(1);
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

  it('REGRA DE MÃO ÚNICA: normaliza JSON/spec removendo "both_arms_up" misturado e define requireOppositeHandRaised=false', () => {
    const normalized = normalizeGameSpecForSingleHandRule({
      game: 'Treino Futuro Misto',
      targets: 20,
      duration: 180,
      movements: ['right_arm_up', 'left_arm_up', 'both_arms_up'],
    });
    expect(normalized.movements).toEqual(['right_arm_up', 'left_arm_up']);
    expect(normalized.requireOppositeHandRaised).toBe(false);

    const runtimeFromJson = GameFactory.createFromJson(
      JSON.stringify({
        game: 'Jogo IA Futuro',
        targets: 15,
        duration: 120,
        movements: ['right_arm_up', 'both_arms_up'],
        posture: 'sentado',
        bodySegment: 'upper_limbs',
      })
    );
    expect(runtimeFromJson.getSpecification().movements).toEqual(['right_arm_up']);
    expect(runtimeFromJson.getSpecification().requireOppositeHandRaised).toBe(false);
    expect(runtimeFromJson.getSpecification().posture).toBe('sentado');
    expect(runtimeFromJson.getSpecification().bodySegment).toBe('upper_limbs');
  });

  it('deve gerar instruções de tela e resumos corretos sem exigir outra mão levantada', () => {
    expect(getSingleHandScreenInstruction('right', 'upper')).toEqual({
      primary: 'Use a MÃO DIREITA',
      secondary: 'Não precisa manter a esquerda levantada',
    });
    expect(getSingleHandScreenInstruction('left', 'upper')).toEqual({
      primary: 'Use a MÃO ESQUERDA',
      secondary: 'Não precisa manter a direita levantada',
    });
    expect(getSingleHandScreenInstruction('right', 'lower')).toEqual({
      primary: 'Use o PÉ DIREITO',
    });
    expect(getSingleHandScreenInstruction('both', 'upper')).toBeNull();

    expect(
      formatGameMovementsSummary({ game: 'R', targets: 10, duration: 60, movements: ['right_arm_up'] })
    ).toBe('Mão Direita (outra mão livre)');
    expect(
      formatGameMovementsSummary({ game: 'L', targets: 10, duration: 60, movements: ['left_arm_up'] })
    ).toBe('Mão Esquerda (outra mão livre)');
    expect(
      formatGameMovementsSummary({
        game: 'Alt',
        targets: 10,
        duration: 60,
        movements: ['right_arm_up', 'left_arm_up'],
      })
    ).toBe('Alternado D/E (uma mão por vez)');
    expect(
      formatGameMovementsSummary({
        game: 'Futebol',
        targets: 10,
        duration: 60,
        movements: ['right_foot_kick', 'left_foot_kick'],
        bodySegment: 'lower_limbs',
      })
    ).toBe('Pés Alternados (D/E)');
  });

  it('deve pontuar normalmente com a mão direita mesmo com a mão esquerda abaixada/invisível', () => {
    const runtime = GameFactory.createReachStars(3, 60, ['right_arm_up']);
    const t0 = 5000;
    runtime.start(t0);

    const target = runtime.getActiveTargets()[0];
    const onlyRightRaised = createMockPoseLandmarks({
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
      15: { x: 0.7, y: 0.98, visibility: 0.0 },
      19: { x: 0.7, y: 0.98, visibility: 0.0 },
    });

    runtime.update(onlyRightRaised, t0 + 480);
    runtime.update(onlyRightRaised, t0 + 500);

    expect(runtime.getMetrics().targetsHit).toBe(1);
    expect(runtime.getMetrics().rightLimbHits).toBe(1);
    expect(runtime.getMetrics().score).toBeGreaterThan(0);
  });

  it('PAUSA: deve descontar tempo pausado do relógio e ajustar tempos de reação', () => {
    const runtime = GameFactory.createReachStars(3, 120, ['right_arm_up']);
    const t0 = 10000;
    runtime.start(t0);

    const firstTarget = runtime.getActiveTargets()[0];
    const initialSpawnTime = firstTarget.spawnTime;

    runtime.pause(t0 + 2000);
    expect(runtime.getStatus()).toBe('PAUSED');

    // Simula 10 segundos pausado antes de retomar
    runtime.resume(t0 + 12000);
    expect(runtime.getStatus()).toBe('RUNNING');
    expect(firstTarget.spawnTime).toBe(initialSpawnTime + 10000);

    const hitLandmarks = createMockPoseLandmarks({
      16: { x: firstTarget.x, y: firstTarget.y, visibility: 0.95 },
      20: { x: firstTarget.x, y: firstTarget.y, visibility: 0.95 },
    });
    runtime.update(hitLandmarks, t0 + 13000);
    runtime.update(hitLandmarks, t0 + 13020);

    const metrics = runtime.getMetrics();
    expect(metrics.targetsHit).toBe(1);
    // Tempo de reação líquido (3s ativos em vez de 13s brutos)
    expect(metrics.averageReactionTimeMs).toBeLessThan(4000);
  });

  it('MECÂNICA HOLD (ISOMETRIA): exige sustentação contínua antes de pontuar', () => {
    const runtime = GameFactory.createFromSpec({
      game: 'TesteHold',
      targets: 2,
      duration: 60,
      movements: ['right_arm_up'],
      mechanic: 'hold',
      holdDurationMs: 600,
    });

    const t0 = 10000;
    runtime.start(t0);
    const target = runtime.getActiveTargets()[0];
    expect(target.mechanic).toBe('hold');

    const holdLandmarks = createMockPoseLandmarks({
      16: { x: target.x, y: target.y, visibility: 0.95 },
      20: { x: target.x, y: target.y, visibility: 0.95 },
    });

    // Primeiro avanço após carência: acumula parte da sustentação sem pontuar ainda
    runtime.update(holdLandmarks, t0 + 500);
    runtime.update(holdLandmarks, t0 + 700);
    expect(runtime.getMetrics().targetsHit).toBe(0);
    expect(runtime.getActiveTargets()[0].holdProgress ?? 0).toBeGreaterThan(0);

    // Completa >= 600ms dentro do alvo -> pontua
    runtime.update(holdLandmarks, t0 + 950);
    runtime.update(holdLandmarks, t0 + 1200);
    expect(runtime.getMetrics().targetsHit).toBe(1);
  });

  it('MECÂNICA TRACE (TRAJETO GUIADO): percorre marcos sequenciais antes de concluir o alvo', () => {
    const runtime = GameFactory.createFromSpec({
      game: 'TesteTrace',
      targets: 2,
      duration: 60,
      movements: ['right_arm_up'],
      mechanic: 'trace',
    });

    const t0 = 20000;
    runtime.start(t0);
    const target = runtime.getActiveTargets()[0];
    expect(target.mechanic).toBe('trace');
    expect(target.traceWaypoints?.length).toBe(3);

    const wps = target.traceWaypoints!;
    // Marco 1 -> avança para o 2 sem finalizar o alvo ainda
    const lms0 = createMockPoseLandmarks({ 16: { x: wps[0].x, y: wps[0].y, visibility: 0.95 } });
    runtime.update(lms0, t0 + 500);
    runtime.update(lms0, t0 + 520);
    expect(runtime.getMetrics().targetsHit).toBe(0);
    expect(wps[0].reached).toBe(true);

    // Marco 2 -> avança para o 3
    const lms1 = createMockPoseLandmarks({ 16: { x: wps[1].x, y: wps[1].y, visibility: 0.95 } });
    runtime.update(lms1, t0 + 700);
    runtime.update(lms1, t0 + 720);
    expect(runtime.getMetrics().targetsHit).toBe(0);
    expect(wps[1].reached).toBe(true);

    // Marco 3 -> completa o alvo inteiro
    const lms2 = createMockPoseLandmarks({ 16: { x: wps[2].x, y: wps[2].y, visibility: 0.95 } });
    runtime.update(lms2, t0 + 900);
    runtime.update(lms2, t0 + 920);
    expect(runtime.getMetrics().targetsHit).toBe(1);
  });

  it('MECÂNICA GO/NO-GO & DDA: recompensa inibição, pune toque no vermelho e escala DDA', () => {
    const onNoGoInhibited = vi.fn();
    const onNoGoError = vi.fn();

    const runtime = GameFactory.createFromSpec(
      {
        game: 'TesteGoNoGoDDA',
        targets: 6,
        duration: 120,
        movements: ['right_arm_up'],
        mechanic: 'go_nogo',
        enableAdaptiveDifficulty: true,
      },
      [{ onNoGoInhibited, onNoGoError }]
    );

    const t0 = 30000;
    runtime.start(t0);

    // Spawn 0 (GO) -> Hit 1 rápido
    let target = runtime.getActiveTargets()[0];
    expect(target.isNoGo).toBeUndefined();
    const hitGo0 = createMockPoseLandmarks({ 16: { x: target.x, y: target.y, visibility: 0.95 } });
    runtime.update(hitGo0, t0 + 500);
    runtime.update(hitGo0, t0 + 520);

    // Spawn 1 (GO) -> Hit 2 rápido
    target = runtime.getActiveTargets()[0];
    expect(target.isNoGo).toBeUndefined();
    const hitGo1 = createMockPoseLandmarks({ 16: { x: target.x, y: target.y, visibility: 0.95 } });
    runtime.update(hitGo1, t0 + 1050);
    runtime.update(hitGo1, t0 + 1070);

    // Spawn 2 (spawnIndex = 2 => NO-GO!)
    const noGoTarget = runtime.getActiveTargets()[0];
    expect(noGoTarget.isNoGo).toBe(true);
    expect(noGoTarget.expiresAt).toBeDefined();

    // Aguarda expirar sem tocar -> bônus de inibição (+50)
    const neutral = createMockPoseLandmarks({
      16: { x: 0.1, y: 0.9, visibility: 0.95 },
      15: { x: 0.9, y: 0.9, visibility: 0.95 },
    });
    runtime.update(neutral, noGoTarget.expiresAt! + 50);
    expect(onNoGoInhibited).toHaveBeenCalledTimes(1);
    expect(runtime.getMetrics().noGoInhibitions).toBe(1);
    expect(runtime.getMetrics().targetsHit).toBe(2);

    // Spawn 3 (GO) -> 3º acerto rápido sobe DDA para nível +1
    target = runtime.getActiveTargets()[0];
    const hitGo3 = createMockPoseLandmarks({ 16: { x: target.x, y: target.y, visibility: 0.95 } });
    runtime.update(hitGo3, noGoTarget.expiresAt! + 560);
    runtime.update(hitGo3, noGoTarget.expiresAt! + 580);
    expect(runtime.getDdaLevel()).toBe(1);
    expect(runtime.getMetrics().ddaLevel).toBe(1);

    // Próximos spawns 4 (GO) e 5 (NO-GO), então toca no NO-GO para testar falso alarme
    target = runtime.getActiveTargets()[0];
    const hitGo4 = createMockPoseLandmarks({ 16: { x: target.x, y: target.y, visibility: 0.95 } });
    const after3 = noGoTarget.expiresAt! + 580;
    runtime.update(hitGo4, after3 + 500);
    runtime.update(hitGo4, after3 + 520);

    const noGo2 = runtime.getActiveTargets()[0];
    expect(noGo2.isNoGo).toBe(true);
    const touchNoGo = createMockPoseLandmarks({
      16: { x: noGo2.x, y: noGo2.y, visibility: 0.95 },
    });
    runtime.update(touchNoGo, after3 + 1020);
    runtime.update(touchNoGo, after3 + 1040);
    expect(onNoGoError).toHaveBeenCalledTimes(1);
    expect(runtime.getMetrics().noGoErrors).toBe(1);
  });

  it('ALERTA DE TRONCO AO VIVO: dispara onTrunkCompensation após inclinação > 14° sustentada (>= 700ms)', () => {
    const onTrunkCompensation = vi.fn();
    const runtime = GameFactory.createReachStars(3, 60, ['right_arm_up'], [
      { onTrunkCompensation },
    ]);

    const t0 = 40000;
    runtime.start(t0);

    // Tronco inclinado ~25° para direita (ombros deslocados lateralmente dos quadris)
    const tiltedLandmarks = createMockPoseLandmarks({
      11: { x: 0.76, y: 0.35, visibility: 0.95 },
      12: { x: 0.56, y: 0.39, visibility: 0.95 },
      23: { x: 0.57, y: 0.65, visibility: 0.95 },
      24: { x: 0.43, y: 0.65, visibility: 0.95 },
      16: { x: 0.85, y: 0.85, visibility: 0.95 },
      15: { x: 0.85, y: 0.85, visibility: 0.95 },
    });

    runtime.update(tiltedLandmarks, t0 + 100);
    expect(onTrunkCompensation).not.toHaveBeenCalled();

    runtime.update(tiltedLandmarks, t0 + 850);
    expect(onTrunkCompensation).toHaveBeenCalledTimes(1);
    expect(onTrunkCompensation.mock.calls[0][0]).toBeGreaterThan(14);
  });

  it('RESUMO SEM ACERTOS: encerrar sessão com zero toques retorna accuracy=0 e grau C', () => {
    const runtime = GameFactory.createReachStars(5, 60, ['right_arm_up']);
    const t0 = 50000;
    runtime.start(t0);
    const summary = runtime.stop(t0 + 4000);

    expect(summary.completedGoal).toBe(false);
    expect(summary.metrics.targetsHit).toBe(0);
    expect(summary.metrics.totalAttempts).toBe(0);
    expect(summary.metrics.accuracyPercentage).toBe(0);
    expect(summary.performanceGrade).toBe('C');
  });
});
