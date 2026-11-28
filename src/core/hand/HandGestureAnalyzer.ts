import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type HandRehabMode = 'pinch' | 'open_close' | 'finger_piano';
export type FingerIndex = 0 | 1 | 2 | 3;

export const HAND_LANDMARK_INDEX = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_TIP: 12,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_TIP: 20,
} as const;

export const FINGER_OPPOSITION_LABELS = ['Indicador', 'Médio', 'Anelar', 'Mínimo'] as const;

export interface HandKinematicFrame {
  side: 'right' | 'left';
  palmScale: number;
  pinchDistanceNorm: number;
  pinchStrengthPct: number; // 0..100
  opennessPct: number; // 0..100
  fingerOppositionNorm: [number, number, number, number];
  opposedFinger: FingerIndex | null;
  wristRollDeg: number; // -180..+180
}

export interface HandExerciseStepResult {
  repCompleted: boolean;
  wrongFingerError: boolean;
  pianoNoteIndex?: FingerIndex;
  completedGoal: boolean;
  repsCompleted: number;
  targetReps: number;
  targetFingerIndex: FingerIndex;
  phaseHint: string;
}

export interface HandExerciseSummary {
  mode: HandRehabMode;
  repsCompleted: number;
  targetReps: number;
  attempts: number;
  errors: number;
  accuracyPercentage: number;
  averageReactionTimeMs: number;
  score: number;
  peakOpennessPct: number;
  peakPinchStrengthPct: number;
  maxWristRollRangeDeg: number;
  grade: 'S' | 'A' | 'B' | 'C';
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function dist2D(a: NormalizedLandmark | undefined, b: NormalizedLandmark | undefined): number {
  if (!a || !b) return 0;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalizeHandSide(rawCategoryName: string, isMirrored: boolean): 'right' | 'left' {
  const isRawRight = rawCategoryName.toLowerCase().includes('right');
  if (isMirrored) {
    return isRawRight ? 'left' : 'right';
  }
  return isRawRight ? 'right' : 'left';
}

/**
 * Extrai métricas cinemáticas invariantes à distância da câmera a partir dos 21 landmarks MediaPipe HandLandmarker.
 */
export function analyzeHandLandmarks(
  landmarks: NormalizedLandmark[],
  rawHandedness = 'Right',
  isMirrored = true
): HandKinematicFrame | null {
  if (!landmarks || landmarks.length < 21) {
    return null;
  }

  const wrist = landmarks[HAND_LANDMARK_INDEX.WRIST];
  const middleMcp = landmarks[HAND_LANDMARK_INDEX.MIDDLE_MCP];
  const palmScale = Math.max(0.03, dist2D(wrist, middleMcp));

  const thumbTip = landmarks[HAND_LANDMARK_INDEX.THUMB_TIP];
  const indexTip = landmarks[HAND_LANDMARK_INDEX.INDEX_TIP];
  const middleTip = landmarks[HAND_LANDMARK_INDEX.MIDDLE_TIP];
  const ringTip = landmarks[HAND_LANDMARK_INDEX.RING_TIP];
  const pinkyTip = landmarks[HAND_LANDMARK_INDEX.PINKY_TIP];

  // 1. Pinça Polegar-Indicador normalizada pelo tamanho da palma
  const pinchDistanceNorm = dist2D(thumbTip, indexTip) / palmScale;
  const pinchStrengthPct = Math.round(clamp((1 - (pinchDistanceNorm - 0.2) / 0.85) * 100, 0, 100));

  // 2. Abertura Global da Mão (extensão média dos 4 dedos longos até o punho)
  const tipWristAvgNorm =
    (dist2D(indexTip, wrist) +
      dist2D(middleTip, wrist) +
      dist2D(ringTip, wrist) +
      dist2D(pinkyTip, wrist)) /
    (4 * palmScale);
  const opennessPct = Math.round(clamp(((tipWristAvgNorm - 0.85) / (1.95 - 0.85)) * 100, 0, 100));

  // 3. Oposição de 4 Dedos (Polegar [4] tocando [8, 12, 16, 20])
  const oppositionTuple: [number, number, number, number] = [
    dist2D(thumbTip, indexTip) / palmScale,
    dist2D(thumbTip, middleTip) / palmScale,
    dist2D(thumbTip, ringTip) / palmScale,
    dist2D(thumbTip, pinkyTip) / palmScale,
  ];

  let bestFinger: FingerIndex = 0;
  let bestDist = oppositionTuple[0];
  for (let i = 1; i < 4; i++) {
    if (oppositionTuple[i] < bestDist) {
      bestDist = oppositionTuple[i];
      bestFinger = i as FingerIndex;
    }
  }
  const opposedFinger: FingerIndex | null = bestDist < 0.38 ? bestFinger : null;

  // 4. Rotação / Prono-Supinação do Punho (eixo MCP Indicador [5] -> MCP Mínimo [17])
  const indexMcp = landmarks[HAND_LANDMARK_INDEX.INDEX_MCP];
  const pinkyMcp = landmarks[HAND_LANDMARK_INDEX.PINKY_MCP];
  const wristRollDeg =
    Math.round(((Math.atan2(pinkyMcp.y - indexMcp.y, pinkyMcp.x - indexMcp.x) * 180) / Math.PI) * 10) /
    10;

  return {
    side: normalizeHandSide(rawHandedness, isMirrored),
    palmScale,
    pinchDistanceNorm: Math.round(pinchDistanceNorm * 1000) / 1000,
    pinchStrengthPct,
    opennessPct,
    fingerOppositionNorm: oppositionTuple,
    opposedFinger,
    wristRollDeg,
  };
}

/**
 * Rastreador clínico de repetições para exercícios finos de mão com histerese anti-repique.
 */
export class HandExerciseTracker {
  private mode: HandRehabMode;
  private targetReps: number;
  private repsCompleted = 0;
  private attempts = 0;
  private errors = 0;
  private score = 0;
  private peakOpennessPct = 0;
  private peakPinchStrengthPct = 0;
  private minWristRollDeg = Infinity;
  private maxWristRollDeg = -Infinity;
  private reactionTimesMs: number[] = [];
  private targetArmedAtMs = 0;

  // Estados de histerese por modo
  private pinchReady = true;
  private openClosePhase: 'WAIT_OPEN' | 'WAIT_CLOSE' = 'WAIT_OPEN';
  private pianoLatchReleased = true;
  private targetFingerIndex: FingerIndex = 0;

  constructor(mode: HandRehabMode = 'pinch', targetReps = 12, startTimeMs = Date.now()) {
    this.mode = mode;
    this.targetReps = Math.max(1, targetReps);
    this.targetArmedAtMs = startTimeMs;
  }

  public reset(mode?: HandRehabMode, targetReps?: number, startTimeMs = Date.now()): void {
    if (mode) this.mode = mode;
    if (typeof targetReps === 'number' && targetReps > 0) this.targetReps = Math.round(targetReps);
    this.repsCompleted = 0;
    this.attempts = 0;
    this.errors = 0;
    this.score = 0;
    this.peakOpennessPct = 0;
    this.peakPinchStrengthPct = 0;
    this.minWristRollDeg = Infinity;
    this.maxWristRollDeg = -Infinity;
    this.reactionTimesMs = [];
    this.targetArmedAtMs = startTimeMs;
    this.pinchReady = true;
    this.openClosePhase = 'WAIT_OPEN';
    this.pianoLatchReleased = true;
    this.targetFingerIndex = 0;
  }

  public getTargetFingerIndex(): FingerIndex {
    return this.targetFingerIndex;
  }

  public update(frame: HandKinematicFrame, timestampMs = Date.now()): HandExerciseStepResult {
    if (frame.opennessPct > this.peakOpennessPct) this.peakOpennessPct = frame.opennessPct;
    if (frame.pinchStrengthPct > this.peakPinchStrengthPct) {
      this.peakPinchStrengthPct = frame.pinchStrengthPct;
    }
    if (frame.wristRollDeg < this.minWristRollDeg) this.minWristRollDeg = frame.wristRollDeg;
    if (frame.wristRollDeg > this.maxWristRollDeg) this.maxWristRollDeg = frame.wristRollDeg;

    if (this.repsCompleted >= this.targetReps) {
      return {
        repCompleted: false,
        wrongFingerError: false,
        completedGoal: true,
        repsCompleted: this.repsCompleted,
        targetReps: this.targetReps,
        targetFingerIndex: this.targetFingerIndex,
        phaseHint: 'Meta concluída!',
      };
    }

    let repCompleted = false;
    let wrongFingerError = false;
    let pianoNoteIndex: FingerIndex | undefined;
    let phaseHint = '';

    if (this.mode === 'pinch') {
      if (!this.pinchReady && frame.pinchStrengthPct < 38) {
        this.pinchReady = true;
      }
      if (this.pinchReady && frame.pinchStrengthPct >= 75) {
        this.pinchReady = false;
        repCompleted = true;
        pianoNoteIndex = 0;
        phaseHint = 'Pinça registrada! Abra os dedos';
      } else {
        phaseHint = this.pinchReady
          ? 'Aproxime polegar e indicador (pinça)'
          : 'Afaste os dedos para a próxima pinça';
      }
    } else if (this.mode === 'open_close') {
      if (this.openClosePhase === 'WAIT_OPEN') {
        if (frame.opennessPct >= 75) {
          this.openClosePhase = 'WAIT_CLOSE';
          phaseHint = 'Mão aberta! Agora feche completamente';
        } else {
          phaseHint = 'Abra bem os dedos (extensão máxima)';
        }
      } else {
        if (frame.opennessPct <= 32) {
          this.openClosePhase = 'WAIT_OPEN';
          repCompleted = true;
          pianoNoteIndex = 2;
          phaseHint = 'Ciclo completo! Reabra a mão';
        } else {
          phaseHint = 'Feche a mão suavemente até formar o punho';
        }
      }
    } else {
      // finger_piano: oposição sequencial Polegar -> [Indicador, Médio, Anelar, Mínimo]
      if (frame.opposedFinger === null) {
        this.pianoLatchReleased = true;
      } else if (this.pianoLatchReleased) {
        if (frame.opposedFinger === this.targetFingerIndex) {
          this.pianoLatchReleased = false;
          repCompleted = true;
          pianoNoteIndex = this.targetFingerIndex;
          this.targetFingerIndex = ((this.targetFingerIndex + 1) % 4) as FingerIndex;
        } else {
          this.pianoLatchReleased = false;
          wrongFingerError = true;
          this.errors += 1;
          this.attempts += 1;
        }
      }
      phaseHint = `Toque o polegar no dedo ${FINGER_OPPOSITION_LABELS[this.targetFingerIndex]}`;
    }

    if (repCompleted) {
      this.repsCompleted += 1;
      this.attempts += 1;
      this.score += 100;
      const rt = Math.max(80, timestampMs - this.targetArmedAtMs);
      this.reactionTimesMs.push(rt);
      this.targetArmedAtMs = timestampMs;
    }

    return {
      repCompleted,
      wrongFingerError,
      ...(pianoNoteIndex !== undefined ? { pianoNoteIndex } : {}),
      completedGoal: this.repsCompleted >= this.targetReps,
      repsCompleted: this.repsCompleted,
      targetReps: this.targetReps,
      targetFingerIndex: this.targetFingerIndex,
      phaseHint,
    };
  }

  public getSummary(): HandExerciseSummary {
    const accuracyPercentage =
      this.attempts > 0
        ? Math.min(100, Math.round((this.repsCompleted / this.attempts) * 100))
        : 100;

    const averageReactionTimeMs =
      this.reactionTimesMs.length > 0
        ? Math.round(
            this.reactionTimesMs.reduce((a, b) => a + b, 0) / this.reactionTimesMs.length
          )
        : 0;

    const rollRange =
      Number.isFinite(this.maxWristRollDeg) && Number.isFinite(this.minWristRollDeg)
        ? Math.round(Math.max(0, this.maxWristRollDeg - this.minWristRollDeg))
        : 0;

    const completedGoal = this.repsCompleted >= this.targetReps;
    let grade: 'S' | 'A' | 'B' | 'C' = 'C';
    if (accuracyPercentage >= 90 && completedGoal) grade = 'S';
    else if (accuracyPercentage >= 80 && completedGoal) grade = 'A';
    else if (accuracyPercentage >= 65 || completedGoal) grade = 'B';

    return {
      mode: this.mode,
      repsCompleted: this.repsCompleted,
      targetReps: this.targetReps,
      attempts: this.attempts,
      errors: this.errors,
      accuracyPercentage,
      averageReactionTimeMs,
      score: this.score,
      peakOpennessPct: this.peakOpennessPct,
      peakPinchStrengthPct: this.peakPinchStrengthPct,
      maxWristRollRangeDeg: rollRange,
      grade,
    };
  }
}
