import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../motion/LateralidadeService';
import { CalculateJointAngleUseCase, type Point3DLike } from '../use-cases/CalculateJointAngleUseCase';
import { ExerciseTracker } from './ExerciseTracker';

export interface ReachHeatmapCell {
  row: number;
  col: number;
  hits: number;
  attempts: number;
  totalReactionTimeMs: number;
}

export interface ReachHeatmapGrid {
  rows: 4;
  cols: 4;
  cells: ReachHeatmapCell[];
  totalHits: number;
}

export function createEmptyReachHeatmap(): ReachHeatmapGrid {
  const cells: ReachHeatmapCell[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      cells.push({ row, col, hits: 0, attempts: 0, totalReactionTimeMs: 0 });
    }
  }
  return { rows: 4, cols: 4, cells, totalHits: 0 };
}

export function mergeReachHeatmaps(grids: Array<ReachHeatmapGrid | undefined>): ReachHeatmapGrid {
  const merged = createEmptyReachHeatmap();
  for (const grid of grids) {
    if (!grid || !Array.isArray(grid.cells)) continue;
    for (const cell of grid.cells) {
      if (cell.row < 0 || cell.row >= 4 || cell.col < 0 || cell.col >= 4) continue;
      const target = merged.cells[cell.row * 4 + cell.col];
      target.hits += Math.max(0, cell.hits || 0);
      target.attempts += Math.max(0, cell.attempts || 0);
      target.totalReactionTimeMs += Math.max(0, cell.totalReactionTimeMs || 0);
    }
  }
  merged.totalHits = merged.cells.reduce((acc, c) => acc + c.hits, 0);
  return merged;
}

export interface SessionBiomechanicsSummary {
  hasRealData: boolean;
  samplesCount: number;
  usedWorldLandmarks3D: boolean;
  peakShoulderElevationDeg: number;
  avgShoulderElevationDeg: number;
  rightShoulderPeakDeg: number;
  leftShoulderPeakDeg: number;
  peakKneeFlexionDeg?: number;
  trackedRepetitions: number;
  averageAngularVelocityDegPerSec: number;
  peakAngularVelocityDegPerSec: number;
  smoothnessIndex: number; // 0..100
  pathEfficiencyIndex: number; // 0..100
  tremorStabilityScore: number; // 0..100
  trunkCompensationRate: number; // 0..100 (% de frames ativos com inclinação > 12°)
  maxTrunkTiltDeg: number;
  fatigueResistanceScore: number; // 0..100
  reachHeatmap?: ReachHeatmapGrid;
}

interface ReachTrajectoryState {
  limb: 'right' | 'left' | 'both';
  segment: 'upper' | 'lower';
  rightStart: { x: number; y: number } | null;
  rightPrev: { x: number; y: number } | null;
  rightPathLen: number;
  leftStart: { x: number; y: number } | null;
  leftPrev: { x: number; y: number } | null;
  leftPathLen: number;
  prevSpeedRight: number | null;
  prevSpeedLeft: number | null;
  prevAccSignRight: number;
  prevAccSignLeft: number;
  accSignChanges: number;
  speedSamples: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isVisUsable(lm: NormalizedLandmark | undefined, minConf = 0.45): boolean {
  if (!lm) return false;
  return (lm.visibility ?? 1.0) >= minConf;
}

/**
 * Coletor de Telemetria Biomecânica Real por Sessão.
 * Conecta `CalculateJointAngleUseCase` (3D `worldLandmarks` ou 2D) e `ExerciseTracker`
 * ao runtime dos jogos para substituir estimativas sintéticas no Dashboard e Laudo PDF.
 */
export class BiomechanicsSessionCollector {
  private angleUseCase = new CalculateJointAngleUseCase();
  private rightShoulderTracker: ExerciseTracker;
  private leftShoulderTracker: ExerciseTracker;

  private samplesCount = 0;
  private lastTimestampMs = 0;
  private usedWorldLandmarks3D = false;

  private rightShoulderPeakDeg = 0;
  private leftShoulderPeakDeg = 0;
  private shoulderAnglesSum = 0;
  private shoulderAnglesCount = 0;
  private peakKneeFlexionDeg = 0;
  private hasKneeData = false;

  private trunkFrames = 0;
  private trunkCompensationFrames = 0;
  private maxTrunkTiltDeg = 0;
  private currentTrunkTiltDeg = 0;
  private heatmap: ReachHeatmapGrid = createEmptyReachHeatmap();

  private rawHistoryRight: Array<{ x: number; y: number }> = [];
  private rawHistoryLeft: Array<{ x: number; y: number }> = [];
  private tremorJerkSum = 0;
  private tremorSamples = 0;

  private reachState: ReachTrajectoryState = this.createEmptyReach('both', 'upper');
  private pathEfficiencyScores: number[] = [];
  private trajectorySmoothnessScores: number[] = [];
  private hitReactionTimes: number[] = [];

  constructor() {
    this.rightShoulderTracker = new ExerciseTracker({
      exerciseId: 'right_shoulder_elevation',
      exerciseName: 'Elevação Ombro Direito',
      minRomThreshold: 25,
      restThreshold: 15,
      unit: 'DEGREES',
    });
    this.leftShoulderTracker = new ExerciseTracker({
      exerciseId: 'left_shoulder_elevation',
      exerciseName: 'Elevação Ombro Esquerdo',
      minRomThreshold: 25,
      restThreshold: 15,
      unit: 'DEGREES',
    });
  }

  private createEmptyReach(limb: 'right' | 'left' | 'both', segment: 'upper' | 'lower'): ReachTrajectoryState {
    return {
      limb,
      segment,
      rightStart: null,
      rightPrev: null,
      rightPathLen: 0,
      leftStart: null,
      leftPrev: null,
      leftPathLen: 0,
      prevSpeedRight: null,
      prevSpeedLeft: null,
      prevAccSignRight: 0,
      prevAccSignLeft: 0,
      accSignChanges: 0,
      speedSamples: 0,
    };
  }

  public reset(): void {
    this.samplesCount = 0;
    this.lastTimestampMs = 0;
    this.usedWorldLandmarks3D = false;
    this.rightShoulderPeakDeg = 0;
    this.leftShoulderPeakDeg = 0;
    this.shoulderAnglesSum = 0;
    this.shoulderAnglesCount = 0;
    this.peakKneeFlexionDeg = 0;
    this.hasKneeData = false;
    this.trunkFrames = 0;
    this.trunkCompensationFrames = 0;
    this.maxTrunkTiltDeg = 0;
    this.currentTrunkTiltDeg = 0;
    this.heatmap = createEmptyReachHeatmap();
    this.rawHistoryRight = [];
    this.rawHistoryLeft = [];
    this.tremorJerkSum = 0;
    this.tremorSamples = 0;
    this.reachState = this.createEmptyReach('both', 'upper');
    this.pathEfficiencyScores = [];
    this.trajectorySmoothnessScores = [];
    this.hitReactionTimes = [];
    this.rightShoulderTracker.reset();
    this.leftShoulderTracker.reset();
  }

  public onTargetSpawned(limb: 'right' | 'left' | 'both' = 'both', segment: 'upper' | 'lower' = 'upper'): void {
    this.reachState = this.createEmptyReach(limb, segment);
  }

  public getCurrentTrunkTiltDeg(): number {
    return this.currentTrunkTiltDeg;
  }

  private resolveHeatmapCell(pos?: { x: number; y: number }): ReachHeatmapCell | null {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
    const isMirrored = LateralidadeService.getInstance().getCalibration().isMirrored;
    const anatomicalX = isMirrored ? 1 - pos.x : pos.x;
    const col = clamp(Math.floor(anatomicalX * 4), 0, 3);
    const row = clamp(Math.floor(pos.y * 4), 0, 3);
    return this.heatmap.cells[row * 4 + col] ?? null;
  }

  public recordTargetAttempt(targetPosition?: { x: number; y: number }): void {
    const cell = this.resolveHeatmapCell(targetPosition);
    if (cell) {
      cell.attempts += 1;
    }
  }

  public recordTargetHit(
    handType: string,
    reactionTimeMs: number,
    targetPosition?: { x: number; y: number }
  ): void {
    if (reactionTimeMs > 0) {
      this.hitReactionTimes.push(reactionTimeMs);
    }

    const cell = this.resolveHeatmapCell(targetPosition);
    if (cell) {
      cell.hits += 1;
      cell.attempts += 1;
      cell.totalReactionTimeMs += Math.max(0, Math.round(reactionTimeMs));
      this.heatmap.totalHits += 1;
    }

    const isLeft = handType.includes('left');
    const start = isLeft ? this.reachState.leftStart : this.reachState.rightStart;
    const end = isLeft ? this.reachState.leftPrev : this.reachState.rightPrev;
    const pathLen = isLeft ? this.reachState.leftPathLen : this.reachState.rightPathLen;

    if (start && end && pathLen > 0.02) {
      const straightDist = Math.hypot(end.x - start.x, end.y - start.y);
      if (straightDist > 0.01) {
        const eff = clamp(Math.round((straightDist / pathLen) * 100), 25, 100);
        this.pathEfficiencyScores.push(eff);
      }
    }

    if (this.reachState.speedSamples >= 3) {
      const inversionRatio = this.reachState.accSignChanges / this.reachState.speedSamples;
      const smooth = clamp(Math.round(100 - inversionRatio * 140), 35, 100);
      this.trajectorySmoothnessScores.push(smooth);
    }

    this.reachState = this.createEmptyReach(this.reachState.limb, this.reachState.segment);
  }

  private getPoint(
    index: number,
    landmarks: NormalizedLandmark[],
    worldLandmarks?: Landmark[]
  ): { pt: Point3DLike; is3D: boolean } | null {
    const norm = landmarks[index];
    if (!isVisUsable(norm, 0.45)) return null;

    const world = worldLandmarks?.[index];
    if (
      world &&
      typeof world.z === 'number' &&
      Number.isFinite(world.x) &&
      Number.isFinite(world.y) &&
      Number.isFinite(world.z)
    ) {
      return { pt: { x: world.x, y: world.y, z: world.z }, is3D: true };
    }

    return { pt: { x: norm.x, y: norm.y }, is3D: false };
  }

  private computeShoulderAngle(
    hipIdx: number,
    shoulderIdx: number,
    elbowIdx: number,
    landmarks: NormalizedLandmark[],
    worldLandmarks?: Landmark[]
  ): number | null {
    const shoulder = this.getPoint(shoulderIdx, landmarks, worldLandmarks);
    const elbow = this.getPoint(elbowIdx, landmarks, worldLandmarks);
    if (!shoulder || !elbow) return null;

    const hip = this.getPoint(hipIdx, landmarks, worldLandmarks);
    if (hip) {
      if (shoulder.is3D && elbow.is3D && hip.is3D) {
        this.usedWorldLandmarks3D = true;
      }
      return clamp(this.angleUseCase.execute(hip.pt, shoulder.pt, elbow.pt), 0, 180);
    }

    // Fallback clínico para pacientes sentados com quadril fora do quadro da câmera:
    // vetor vertical descendente a partir do ombro como eixo de referência gravitacional
    const verticalRef: Point3DLike = {
      x: shoulder.pt.x,
      y: shoulder.pt.y + 0.3,
      ...(typeof shoulder.pt.z === 'number' ? { z: shoulder.pt.z } : {}),
    };
    if (shoulder.is3D && elbow.is3D) {
      this.usedWorldLandmarks3D = true;
    }
    return clamp(this.angleUseCase.execute(verticalRef, shoulder.pt, elbow.pt), 0, 180);
  }

  public update(
    landmarks: NormalizedLandmark[],
    worldLandmarks?: Landmark[],
    rawLandmarks?: NormalizedLandmark[],
    timestampMs: number = Date.now(),
    activeSegment: 'upper' | 'lower' = 'upper'
  ): void {
    if (!landmarks || landmarks.length < 25) return;
    if (this.lastTimestampMs > 0 && timestampMs <= this.lastTimestampMs) return;

    const dtSec =
      this.lastTimestampMs > 0
        ? Math.max(0.005, Math.min(0.25, (timestampMs - this.lastTimestampMs) / 1000))
        : 0.033;
    this.lastTimestampMs = timestampMs;
    this.samplesCount += 1;

    const indices = LateralidadeService.getInstance().getEffectiveIndices();
    const useWorld = worldLandmarks && worldLandmarks.length >= 29 ? worldLandmarks : undefined;

    // 1. Amplitude de elevação de ombros (3D quando disponível + fallback vertical)
    const rShoulderDeg = this.computeShoulderAngle(
      indices.rightHip,
      indices.rightShoulder,
      indices.rightElbow,
      landmarks,
      useWorld
    );
    const lShoulderDeg = this.computeShoulderAngle(
      indices.leftHip,
      indices.leftShoulder,
      indices.leftElbow,
      landmarks,
      useWorld
    );

    if (rShoulderDeg !== null) {
      this.rightShoulderTracker.update(rShoulderDeg, timestampMs);
      if (rShoulderDeg > this.rightShoulderPeakDeg) this.rightShoulderPeakDeg = rShoulderDeg;
      this.shoulderAnglesSum += rShoulderDeg;
      this.shoulderAnglesCount += 1;
    }

    if (lShoulderDeg !== null) {
      this.leftShoulderTracker.update(lShoulderDeg, timestampMs);
      if (lShoulderDeg > this.leftShoulderPeakDeg) this.leftShoulderPeakDeg = lShoulderDeg;
      this.shoulderAnglesSum += lShoulderDeg;
      this.shoulderAnglesCount += 1;
    }

    // 2. Flexão de joelho para treinos de membros inferiores / futebol
    if (activeSegment === 'lower' && landmarks.length >= 30) {
      for (const [hipIdx, kneeIdx, ankleIdx] of [
        [indices.rightHip, indices.rightKnee, indices.rightAnkle],
        [indices.leftHip, indices.leftKnee, indices.leftAnkle],
      ]) {
        const hip = this.getPoint(hipIdx, landmarks, useWorld);
        const knee = this.getPoint(kneeIdx, landmarks, useWorld);
        const ankle = this.getPoint(ankleIdx, landmarks, useWorld);
        if (hip && knee && ankle) {
          const extAngle = this.angleUseCase.execute(hip.pt, knee.pt, ankle.pt);
          const kneeFlexion = clamp(180 - extAngle, 0, 160);
          this.hasKneeData = true;
          if (kneeFlexion > this.peakKneeFlexionDeg) {
            this.peakKneeFlexionDeg = kneeFlexion;
          }
        }
      }
    }

    // 3. Compensação lateral de tronco (ombros 11/12 vs quadris 23/24)
    const lShoulderNorm = landmarks[indices.leftShoulder];
    const rShoulderNorm = landmarks[indices.rightShoulder];
    const lHipNorm = landmarks[indices.leftHip];
    const rHipNorm = landmarks[indices.rightHip];

    this.currentTrunkTiltDeg = 0;
    if (isVisUsable(lShoulderNorm, 0.45) && isVisUsable(rShoulderNorm, 0.45)) {
      if (isVisUsable(lHipNorm, 0.45) && isVisUsable(rHipNorm, 0.45)) {
        const midShoulderX = (lShoulderNorm.x + rShoulderNorm.x) / 2;
        const midShoulderY = (lShoulderNorm.y + rShoulderNorm.y) / 2;
        const midHipX = (lHipNorm.x + rHipNorm.x) / 2;
        const midHipY = (lHipNorm.y + rHipNorm.y) / 2;

        const dx = midShoulderX - midHipX;
        const dy = midHipY - midShoulderY;
        if (Math.abs(dy) > 0.05) {
          const tiltDeg = Math.abs((Math.atan2(dx, Math.abs(dy)) * 180) / Math.PI);
          this.currentTrunkTiltDeg = tiltDeg;
          this.trunkFrames += 1;
          if (tiltDeg > this.maxTrunkTiltDeg) this.maxTrunkTiltDeg = tiltDeg;
          if (tiltDeg > 12) this.trunkCompensationFrames += 1;
        }
      } else {
        const shoulderDx = Math.abs(lShoulderNorm.x - rShoulderNorm.x);
        const shoulderDy = lShoulderNorm.y - rShoulderNorm.y;
        if (shoulderDx > 0.08) {
          const tiltDeg = Math.abs((Math.atan2(shoulderDy, shoulderDx) * 180) / Math.PI);
          this.currentTrunkTiltDeg = tiltDeg;
          this.trunkFrames += 1;
          if (tiltDeg > this.maxTrunkTiltDeg) this.maxTrunkTiltDeg = tiltDeg;
          if (tiltDeg > 12) this.trunkCompensationFrames += 1;
        }
      }
    }

    // 4. Estabilidade de tremor a partir de rawLandmarks (pré One-Euro)
    const rawSource = rawLandmarks && rawLandmarks.length >= 21 ? rawLandmarks : landmarks;
    const shoulderSpan =
      isVisUsable(lShoulderNorm, 0.4) && isVisUsable(rShoulderNorm, 0.4)
        ? Math.max(0.08, Math.hypot(lShoulderNorm.x - rShoulderNorm.x, lShoulderNorm.y - rShoulderNorm.y))
        : 0.25;

    const rRawWrist = rawSource[indices.rightWrist];
    if (isVisUsable(rRawWrist, 0.45)) {
      this.rawHistoryRight.push({ x: rRawWrist.x, y: rRawWrist.y });
      if (this.rawHistoryRight.length > 3) this.rawHistoryRight.shift();
      if (this.rawHistoryRight.length === 3) {
        const [p0, p1, p2] = this.rawHistoryRight;
        const grossMove = Math.hypot(p2.x - p0.x, p2.y - p0.y);
        const secondDiff = Math.hypot(p2.x - 2 * p1.x + p0.x, p2.y - 2 * p1.y + p0.y);
        if (grossMove < 0.06) {
          this.tremorJerkSum += secondDiff / shoulderSpan;
          this.tremorSamples += 1;
        }
      }
    }

    const lRawWrist = rawSource[indices.leftWrist];
    if (isVisUsable(lRawWrist, 0.45)) {
      this.rawHistoryLeft.push({ x: lRawWrist.x, y: lRawWrist.y });
      if (this.rawHistoryLeft.length > 3) this.rawHistoryLeft.shift();
      if (this.rawHistoryLeft.length === 3) {
        const [p0, p1, p2] = this.rawHistoryLeft;
        const grossMove = Math.hypot(p2.x - p0.x, p2.y - p0.y);
        const secondDiff = Math.hypot(p2.x - 2 * p1.x + p0.x, p2.y - 2 * p1.y + p0.y);
        if (grossMove < 0.06) {
          this.tremorJerkSum += secondDiff / shoulderSpan;
          this.tremorSamples += 1;
        }
      }
    }

    // 5. Trajetória de alcance para Path Efficiency e Suavidade de Trajeto
    const rightEndIdx =
      this.reachState.segment === 'lower' ? indices.rightAnkle : indices.rightWrist;
    const leftEndIdx =
      this.reachState.segment === 'lower' ? indices.leftAnkle : indices.leftWrist;

    const rEnd = landmarks[rightEndIdx];
    if (isVisUsable(rEnd, 0.45)) {
      const pt = { x: rEnd.x, y: rEnd.y };
      if (!this.reachState.rightStart) {
        this.reachState.rightStart = pt;
        this.reachState.rightPrev = pt;
      } else if (this.reachState.rightPrev) {
        const step = Math.hypot(pt.x - this.reachState.rightPrev.x, pt.y - this.reachState.rightPrev.y);
        if (step > 0.001 && step < 0.3) {
          this.reachState.rightPathLen += step;
          const speed = step / dtSec;
          if (this.reachState.prevSpeedRight !== null) {
            const dv = speed - this.reachState.prevSpeedRight;
            const sign = Math.abs(dv) > 0.02 ? Math.sign(dv) : 0;
            if (sign !== 0 && this.reachState.prevAccSignRight !== 0 && sign !== this.reachState.prevAccSignRight) {
              this.reachState.accSignChanges += 1;
            }
            if (sign !== 0) this.reachState.prevAccSignRight = sign;
            this.reachState.speedSamples += 1;
          }
          this.reachState.prevSpeedRight = speed;
        }
        this.reachState.rightPrev = pt;
      }
    }

    const lEnd = landmarks[leftEndIdx];
    if (isVisUsable(lEnd, 0.45)) {
      const pt = { x: lEnd.x, y: lEnd.y };
      if (!this.reachState.leftStart) {
        this.reachState.leftStart = pt;
        this.reachState.leftPrev = pt;
      } else if (this.reachState.leftPrev) {
        const step = Math.hypot(pt.x - this.reachState.leftPrev.x, pt.y - this.reachState.leftPrev.y);
        if (step > 0.001 && step < 0.3) {
          this.reachState.leftPathLen += step;
          const speed = step / dtSec;
          if (this.reachState.prevSpeedLeft !== null) {
            const dv = speed - this.reachState.prevSpeedLeft;
            const sign = Math.abs(dv) > 0.02 ? Math.sign(dv) : 0;
            if (sign !== 0 && this.reachState.prevAccSignLeft !== 0 && sign !== this.reachState.prevAccSignLeft) {
              this.reachState.accSignChanges += 1;
            }
            if (sign !== 0) this.reachState.prevAccSignLeft = sign;
            this.reachState.speedSamples += 1;
          }
          this.reachState.prevSpeedLeft = speed;
        }
        this.reachState.leftPrev = pt;
      }
    }
  }

  public getSummary(): SessionBiomechanicsSummary {
    const rightSummary = this.rightShoulderTracker.finishSession().summary;
    const leftSummary = this.leftShoulderTracker.finishSession().summary;

    const totalReps = rightSummary.totalRepetitions + leftSummary.totalRepetitions;
    const trackerVelocities: number[] = [];
    const trackerPeakVelocities: number[] = [];
    const trackerSmoothness: number[] = [];
    const trackerFatigueDrops: number[] = [];

    if (rightSummary.totalRepetitions > 0) {
      trackerVelocities.push(rightSummary.averageVelocity);
      trackerPeakVelocities.push(rightSummary.peakVelocity);
      trackerSmoothness.push(rightSummary.smoothnessAverage);
      if (rightSummary.totalRepetitions >= 4) trackerFatigueDrops.push(rightSummary.fatigueIndex);
    }
    if (leftSummary.totalRepetitions > 0) {
      trackerVelocities.push(leftSummary.averageVelocity);
      trackerPeakVelocities.push(leftSummary.peakVelocity);
      trackerSmoothness.push(leftSummary.smoothnessAverage);
      if (leftSummary.totalRepetitions >= 4) trackerFatigueDrops.push(leftSummary.fatigueIndex);
    }

    const avgVel =
      trackerVelocities.length > 0
        ? Math.round((trackerVelocities.reduce((a, b) => a + b, 0) / trackerVelocities.length) * 10) / 10
        : 0;
    const peakVel =
      trackerPeakVelocities.length > 0 ? Math.round(Math.max(...trackerPeakVelocities) * 10) / 10 : 0;

    const peakShoulder = Math.max(this.rightShoulderPeakDeg, this.leftShoulderPeakDeg);
    const avgShoulder =
      this.shoulderAnglesCount > 0 ? Math.round(this.shoulderAnglesSum / this.shoulderAnglesCount) : 0;

    // Suavidade: prioriza ExerciseTracker quando houver repetições; complementa com suavidade de trajetória
    const combinedSmoothSources = [...trackerSmoothness, ...this.trajectorySmoothnessScores];
    const smoothnessIndex =
      combinedSmoothSources.length > 0
        ? clamp(
            Math.round(combinedSmoothSources.reduce((a, b) => a + b, 0) / combinedSmoothSources.length),
            35,
            100
          )
        : 80;

    // Eficiência de trajetória
    const pathEfficiencyIndex =
      this.pathEfficiencyScores.length > 0
        ? clamp(
            Math.round(
              this.pathEfficiencyScores.reduce((a, b) => a + b, 0) / this.pathEfficiencyScores.length
            ),
            25,
            100
          )
        : 80;

    // Estabilidade de tremor (rawLandmarks 2ª diferença normalizada)
    const meanTremorJerk = this.tremorSamples > 0 ? this.tremorJerkSum / this.tremorSamples : 0;
    const tremorStabilityScore =
      this.tremorSamples > 0 ? clamp(Math.round(100 - meanTremorJerk * 420), 35, 100) : 85;

    // Compensação de tronco
    const trunkCompensationRate =
      this.trunkFrames > 0 ? Math.round((this.trunkCompensationFrames / this.trunkFrames) * 100) : 0;

    // Resistência à fadiga: queda de amplitude + desaceleração nos acertos tardios
    let fatiguePenalty = 0;
    if (trackerFatigueDrops.length > 0) {
      const avgDrop = trackerFatigueDrops.reduce((a, b) => a + b, 0) / trackerFatigueDrops.length;
      if (avgDrop > 0) fatiguePenalty += avgDrop * 0.6;
    }
    if (this.hitReactionTimes.length >= 4) {
      const half = Math.floor(this.hitReactionTimes.length / 2);
      const firstHalf = this.hitReactionTimes.slice(0, half);
      const secondHalf = this.hitReactionTimes.slice(-half);
      const avgFirst = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
      const avgSecond = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
      if (avgFirst > 0 && avgSecond > avgFirst) {
        const driftPct = ((avgSecond - avgFirst) / avgFirst) * 100;
        fatiguePenalty += Math.min(40, driftPct * 0.5);
      }
    }
    const fatigueResistanceScore = clamp(Math.round(96 - fatiguePenalty), 35, 100);

    const hasHeatmap = this.heatmap.cells.some((c) => c.attempts > 0 || c.hits > 0);
    const clonedHeatmap: ReachHeatmapGrid | undefined = hasHeatmap
      ? {
          rows: 4,
          cols: 4,
          totalHits: this.heatmap.totalHits,
          cells: this.heatmap.cells.map((c) => ({ ...c })),
        }
      : undefined;

    return {
      hasRealData: this.samplesCount >= 5,
      samplesCount: this.samplesCount,
      usedWorldLandmarks3D: this.usedWorldLandmarks3D,
      peakShoulderElevationDeg: Math.round(peakShoulder),
      avgShoulderElevationDeg: avgShoulder,
      rightShoulderPeakDeg: Math.round(this.rightShoulderPeakDeg),
      leftShoulderPeakDeg: Math.round(this.leftShoulderPeakDeg),
      ...(this.hasKneeData ? { peakKneeFlexionDeg: Math.round(this.peakKneeFlexionDeg) } : {}),
      trackedRepetitions: totalReps,
      averageAngularVelocityDegPerSec: avgVel,
      peakAngularVelocityDegPerSec: peakVel,
      smoothnessIndex,
      pathEfficiencyIndex,
      tremorStabilityScore,
      trunkCompensationRate,
      maxTrunkTiltDeg: Math.round(this.maxTrunkTiltDeg * 10) / 10,
      fatigueResistanceScore,
      ...(clonedHeatmap ? { reachHeatmap: clonedHeatmap } : {}),
    };
  }
}
