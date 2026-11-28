import { describe, it, expect } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  analyzeHandLandmarks,
  HandExerciseTracker,
  HAND_LANDMARK_INDEX,
} from './HandGestureAnalyzer';

function createHandLandmarks(opts?: {
  scale?: number;
  open?: boolean;
  pinch?: boolean;
  opposedToTip?: 8 | 12 | 16 | 20;
  pinkyMcpYOffset?: number;
}): NormalizedLandmark[] {
  const s = opts?.scale ?? 0.14;
  const open = opts?.open ?? true;

  const lms: NormalizedLandmark[] = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  // Wrist [0] e MCPs [5, 9, 17]
  lms[HAND_LANDMARK_INDEX.WRIST] = { x: 0.5, y: 0.7, z: 0, visibility: 1 };
  lms[HAND_LANDMARK_INDEX.INDEX_MCP] = { x: 0.44, y: 0.7 - s * 0.95, z: 0, visibility: 1 };
  lms[HAND_LANDMARK_INDEX.MIDDLE_MCP] = { x: 0.5, y: 0.7 - s, z: 0, visibility: 1 };
  lms[HAND_LANDMARK_INDEX.PINKY_MCP] = {
    x: 0.58,
    y: 0.7 - s * 0.9 + (opts?.pinkyMcpYOffset ?? 0),
    z: 0,
    visibility: 1,
  };

  // Pontas dos dedos: estendidas (~1.9 * scale do punho) vs fechadas (~0.85 * scale)
  const tipDist = open ? s * 1.92 : s * 0.85;
  lms[HAND_LANDMARK_INDEX.INDEX_TIP] = { x: 0.43, y: 0.7 - tipDist, z: 0, visibility: 1 };
  lms[HAND_LANDMARK_INDEX.MIDDLE_TIP] = { x: 0.5, y: 0.7 - tipDist * 1.05, z: 0, visibility: 1 };
  lms[HAND_LANDMARK_INDEX.RING_TIP] = { x: 0.55, y: 0.7 - tipDist, z: 0, visibility: 1 };
  lms[HAND_LANDMARK_INDEX.PINKY_TIP] = { x: 0.6, y: 0.7 - tipDist * 0.92, z: 0, visibility: 1 };

  // Polegar longe (mão aberta relaxada) ou tocando dedo-alvo
  if (opts?.opposedToTip) {
    const target = lms[opts.opposedToTip];
    lms[HAND_LANDMARK_INDEX.THUMB_TIP] = {
      x: target.x + s * 0.05,
      y: target.y + s * 0.05,
      z: 0,
      visibility: 1,
    };
  } else if (opts?.pinch) {
    const idxTip = lms[HAND_LANDMARK_INDEX.INDEX_TIP];
    lms[HAND_LANDMARK_INDEX.THUMB_TIP] = {
      x: idxTip.x + s * 0.04,
      y: idxTip.y + s * 0.04,
      z: 0,
      visibility: 1,
    };
  } else {
    lms[HAND_LANDMARK_INDEX.THUMB_TIP] = {
      x: 0.34,
      y: 0.7 - s * 1.15,
      z: 0,
      visibility: 1,
    };
  }

  return lms;
}

describe('HandGestureAnalyzer & HandExerciseTracker (21 landmarks)', () => {
  it('deve medir abertura global da mão e pinça invariante à escala', () => {
    const openNear = analyzeHandLandmarks(createHandLandmarks({ scale: 0.18, open: true }), 'Right', false);
    const openFar = analyzeHandLandmarks(createHandLandmarks({ scale: 0.09, open: true }), 'Right', false);
    const closed = analyzeHandLandmarks(createHandLandmarks({ scale: 0.14, open: false }), 'Right', false);
    const pinched = analyzeHandLandmarks(createHandLandmarks({ scale: 0.14, pinch: true }), 'Right', false);

    expect(openNear?.opennessPct).toBeGreaterThanOrEqual(85);
    expect(openFar?.opennessPct).toBeGreaterThanOrEqual(85);
    expect(closed?.opennessPct).toBeLessThanOrEqual(15);
    expect(pinched?.pinchStrengthPct).toBeGreaterThanOrEqual(90);
    expect(openNear?.pinchStrengthPct).toBeLessThanOrEqual(30);
    expect(openNear?.side).toBe('right');
  });

  it('deve detectar oposição do polegar aos 4 dedos e ângulo de prono-supinação', () => {
    const oppIdx = analyzeHandLandmarks(createHandLandmarks({ opposedToTip: 8 }))!;
    const oppMid = analyzeHandLandmarks(createHandLandmarks({ opposedToTip: 12 }))!;
    const oppRing = analyzeHandLandmarks(createHandLandmarks({ opposedToTip: 16 }))!;
    const oppPinky = analyzeHandLandmarks(createHandLandmarks({ opposedToTip: 20, pinkyMcpYOffset: 0.08 }))!;

    expect(oppIdx.opposedFinger).toBe(0);
    expect(oppMid.opposedFinger).toBe(1);
    expect(oppRing.opposedFinger).toBe(2);
    expect(oppPinky.opposedFinger).toBe(3);
    expect(oppPinky.wristRollDeg).toBeGreaterThan(20);
  });

  it('deve contar repetições com histerese nos modos Pinça, Abrir/Fechar e Piano de Dedos', () => {
    // 1. Modo Pinça
    const pinchTracker = new HandExerciseTracker('pinch', 2, 1000);
    const openFrame = analyzeHandLandmarks(createHandLandmarks({ open: true }))!;
    const pinchFrame = analyzeHandLandmarks(createHandLandmarks({ pinch: true }))!;

    expect(pinchTracker.update(pinchFrame, 1200).repCompleted).toBe(true);
    // Segurar pinça fechada não pode pontuar novamente
    expect(pinchTracker.update(pinchFrame, 1300).repCompleted).toBe(false);
    // Reabrir arma nova repetição
    expect(pinchTracker.update(openFrame, 1500).repCompleted).toBe(false);
    const secondPinch = pinchTracker.update(pinchFrame, 1700);
    expect(secondPinch.repCompleted).toBe(true);
    expect(secondPinch.completedGoal).toBe(true);

    // 2. Modo Abrir e Fechar Mão
    const openCloseTracker = new HandExerciseTracker('open_close', 1, 2000);
    const closedFrame = analyzeHandLandmarks(createHandLandmarks({ open: false }))!;
    openCloseTracker.update(openFrame, 2100);
    const cycleDone = openCloseTracker.update(closedFrame, 2400);
    expect(cycleDone.repCompleted).toBe(true);
    expect(cycleDone.completedGoal).toBe(true);

    // 3. Modo Piano (Indicador -> Médio)
    const pianoTracker = new HandExerciseTracker('finger_piano', 2, 3000);
    const f0 = analyzeHandLandmarks(createHandLandmarks({ opposedToTip: 8 }))!;
    const f1 = analyzeHandLandmarks(createHandLandmarks({ opposedToTip: 12 }))!;

    // Erro ao tocar médio antes do indicador
    const errRes = pianoTracker.update(f1, 3100);
    expect(errRes.wrongFingerError).toBe(true);

    // Solta, toca Indicador (0), solta, toca Médio (1)
    pianoTracker.update(openFrame, 3200);
    const note0 = pianoTracker.update(f0, 3350);
    expect(note0.repCompleted).toBe(true);
    expect(note0.pianoNoteIndex).toBe(0);

    pianoTracker.update(openFrame, 3450);
    const note1 = pianoTracker.update(f1, 3600);
    expect(note1.repCompleted).toBe(true);
    expect(note1.pianoNoteIndex).toBe(1);
    expect(note1.completedGoal).toBe(true);
    expect(pianoTracker.getSummary().accuracyPercentage).toBe(67);
  });
});
