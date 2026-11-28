import { describe, it, expect, beforeEach } from 'vitest';
import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { CalculateJointAngleUseCase } from '../use-cases/CalculateJointAngleUseCase';
import {
  BiomechanicsSessionCollector,
  mergeReachHeatmaps,
} from './BiomechanicsSessionCollector';
import { LateralidadeService } from '../motion/LateralidadeService';

function createBaseNormalizedLandmarks(
  overrides: Partial<Record<number, { x: number; y: number; visibility?: number }>> = {}
): NormalizedLandmark[] {
  const lms: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }));

  // Postura neutra padrão (ombros alinhados em y=0.35, quadris em y=0.65)
  lms[11] = { x: 0.6, y: 0.35, z: 0, visibility: 0.95 };
  lms[12] = { x: 0.4, y: 0.35, z: 0, visibility: 0.95 };
  lms[23] = { x: 0.57, y: 0.65, z: 0, visibility: 0.95 };
  lms[24] = { x: 0.43, y: 0.65, z: 0, visibility: 0.95 };
  lms[13] = { x: 0.65, y: 0.48, z: 0, visibility: 0.95 };
  lms[14] = { x: 0.35, y: 0.48, z: 0, visibility: 0.95 };
  lms[15] = { x: 0.67, y: 0.6, z: 0, visibility: 0.95 };
  lms[16] = { x: 0.33, y: 0.6, z: 0, visibility: 0.95 };

  for (const [idxStr, val] of Object.entries(overrides)) {
    const idx = Number(idxStr);
    if (!val) continue;
    lms[idx] = {
      x: val.x,
      y: val.y,
      z: 0,
      visibility: val.visibility ?? 0.95,
    };
  }
  return lms;
}

function createBaseWorldLandmarks(
  overrides: Partial<Record<number, { x: number; y: number; z: number }>> = {}
): Landmark[] {
  const world: Landmark[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 0.9,
  }));
  world[11] = { x: 0.18, y: -0.2, z: 0, visibility: 0.95 };
  world[12] = { x: -0.18, y: -0.2, z: 0, visibility: 0.95 };
  world[23] = { x: 0.14, y: 0.25, z: 0, visibility: 0.95 };
  world[24] = { x: -0.14, y: 0.25, z: 0, visibility: 0.95 };
  world[13] = { x: 0.22, y: 0.05, z: 0, visibility: 0.95 };
  world[14] = { x: -0.22, y: 0.05, z: 0, visibility: 0.95 };
  world[15] = { x: 0.24, y: 0.28, z: 0, visibility: 0.95 };
  world[16] = { x: -0.24, y: 0.28, z: 0, visibility: 0.95 };

  for (const [idxStr, val] of Object.entries(overrides)) {
    const idx = Number(idxStr);
    if (!val) continue;
    world[idx] = { x: val.x, y: val.y, z: val.z, visibility: 0.95 };
  }
  return world;
}

describe('CalculateJointAngleUseCase & BiomechanicsSessionCollector', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('deve calcular ângulo 3D real quando z estiver presente e preservar cálculo 2D caso contrário', () => {
    const useCase = new CalculateJointAngleUseCase();

    // 2D reto = 90°
    expect(useCase.execute({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(90);

    // 3D: vetor apenas em Z (+1) vs apenas em Y (+1) -> 90° mesmo que projeção 2D XY seja colinear
    const angle3D = useCase.execute(
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: -1 }
    );
    expect(angle3D).toBe(90);

    // 3D estendido (180°)
    expect(
      useCase.execute({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
    ).toBe(180);
  });

  it('deve medir elevação real de ombro em 3D (worldLandmarks), eficiência de trajeto e estabilidade', () => {
    const collector = new BiomechanicsSessionCollector();
    const t0 = 10000;

    collector.onTargetSpawned('right', 'upper');

    // Simula trajetória progressiva do punho direito subindo para abdução ~95-110° em 3D
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const progress = i / (steps - 1);
      const wristX = 0.33 - progress * 0.15;
      const wristY = 0.6 - progress * 0.35;

      const norm = createBaseNormalizedLandmarks({
        14: { x: 0.35 - progress * 0.12, y: 0.48 - progress * 0.25 },
        16: { x: wristX, y: wristY },
      });
      // Cotovelo direito (14) alinhado horizontalmente / levemente acima do ombro direito (12) no final
      const world = createBaseWorldLandmarks({
        12: { x: -0.18, y: -0.2, z: 0 },
        24: { x: -0.18, y: 0.25, z: 0 },
        14: {
          x: -0.18 - progress * 0.25,
          y: 0.1 - progress * 0.42,
          z: -progress * 0.1,
        },
      });

      collector.update(norm, world, norm, t0 + i * 33, 'upper');
    }

    collector.recordTargetHit('right_hand', 420);

    const summary = collector.getSummary();
    expect(summary.hasRealData).toBe(true);
    expect(summary.usedWorldLandmarks3D).toBe(true);
    expect(summary.rightShoulderPeakDeg).toBeGreaterThanOrEqual(95);
    expect(summary.peakShoulderElevationDeg).toBeGreaterThanOrEqual(95);
    expect(summary.pathEfficiencyIndex).toBeGreaterThanOrEqual(85);
    expect(summary.trunkCompensationRate).toBe(0);
    expect(summary.tremorStabilityScore).toBeGreaterThanOrEqual(80);
  });

  it('deve detectar compensação lateral de tronco e tremor em rawLandmarks', () => {
    const collector = new BiomechanicsSessionCollector();
    const t0 = 20000;

    for (let i = 0; i < 12; i++) {
      // Tronco inclinado ~25 graus para direita (ombros deslocados em X em relação aos quadris)
      const norm = createBaseNormalizedLandmarks({
        11: { x: 0.75, y: 0.35 },
        12: { x: 0.55, y: 0.39 },
        23: { x: 0.57, y: 0.65 },
        24: { x: 0.43, y: 0.65 },
      });
      // Jitter forte de alta frequência nos rawLandmarks mantendo grossMove < 0.06
      const jitter = i % 2 === 0 ? 0.025 : -0.025;
      const raw = createBaseNormalizedLandmarks({
        11: { x: 0.75, y: 0.35 },
        12: { x: 0.55, y: 0.39 },
        16: { x: 0.35 + jitter, y: 0.45 - jitter },
        15: { x: 0.67 - jitter, y: 0.6 + jitter },
      });

      collector.update(norm, undefined, raw, t0 + i * 40, 'upper');
    }

    const summary = collector.getSummary();
    expect(summary.hasRealData).toBe(true);
    expect(summary.usedWorldLandmarks3D).toBe(false);
    expect(summary.trunkCompensationRate).toBeGreaterThan(80);
    expect(summary.maxTrunkTiltDeg).toBeGreaterThan(12);
    expect(summary.tremorStabilityScore).toBeLessThan(80);
  });

  it('deve medir flexão de joelho em modo de membros inferiores', () => {
    const collector = new BiomechanicsSessionCollector();
    const t0 = 30000;

    for (let i = 0; i < 6; i++) {
      const norm = createBaseNormalizedLandmarks({
        24: { x: 0.43, y: 0.5 },
        26: { x: 0.43, y: 0.68 },
        28: { x: 0.55, y: 0.68 },
      });
      const world = createBaseWorldLandmarks({
        24: { x: -0.14, y: 0, z: 0 },
        26: { x: -0.14, y: 0.4, z: -0.1 },
        28: { x: -0.14, y: 0.4, z: 0.3 }, // flexão de ~90° no joelho
      });
      collector.update(norm, world, norm, t0 + i * 33, 'lower');
    }

    const summary = collector.getSummary();
    expect(summary.peakKneeFlexionDeg).toBeDefined();
    expect(summary.peakKneeFlexionDeg!).toBeGreaterThanOrEqual(60);
  });

  it('deve registrar e consolidar o Mapa de Calor Espacial 4x4 por posição anatômica', () => {
    LateralidadeService.getInstance().resetCalibration(); // isMirrored = true por padrão
    const collector = new BiomechanicsSessionCollector();

    // Em modo espelho (isMirrored=true), x=0.10 => anatômico 0.90 => coluna 3 (Hemicorpo Direito Superior row 0)
    collector.recordTargetHit('right_hand', 520, { x: 0.1, y: 0.12 });
    collector.recordTargetAttempt({ x: 0.1, y: 0.12 });
    // x=0.90 => anatômico 0.10 => coluna 0 (Hemicorpo Esquerdo Inferior row 3)
    collector.recordTargetHit('left_hand', 700, { x: 0.9, y: 0.85 });

    const summary = collector.getSummary();
    expect(summary.reachHeatmap).toBeDefined();
    expect(summary.reachHeatmap?.totalHits).toBe(2);

    const topRightCell = summary.reachHeatmap!.cells[0 * 4 + 3];
    expect(topRightCell.hits).toBe(1);
    expect(topRightCell.attempts).toBe(2);
    expect(topRightCell.totalReactionTimeMs).toBe(520);

    const bottomLeftCell = summary.reachHeatmap!.cells[3 * 4 + 0];
    expect(bottomLeftCell.hits).toBe(1);

    const merged = mergeReachHeatmaps([summary.reachHeatmap, summary.reachHeatmap]);
    expect(merged.totalHits).toBe(4);
    expect(merged.cells[0 * 4 + 3].hits).toBe(2);
  });
});
