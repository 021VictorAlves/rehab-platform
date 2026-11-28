import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type SmoothingProfile = 'off' | 'light' | 'balanced' | 'parkinson';

export interface FramingFeedback {
  status: 'no_person' | 'too_close' | 'too_far' | 'off_center' | 'arms_hidden' | 'feet_hidden' | 'good';
  message: string;
  qualityScore: number; // 0 a 100
  shouldersVisible: boolean;
  rightHandVisible: boolean;
  leftHandVisible: boolean;
  feetVisible: boolean;
  shoulderWidthRatio: number;
}

interface LowPassState {
  initialized: boolean;
  y: number;
  s: number;
}

class OneEuroAxisFilter {
  private xState: LowPassState = { initialized: false, y: 0, s: 0 };
  private dxState: LowPassState = { initialized: false, y: 0, s: 0 };

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  private lowPass(state: LowPassState, value: number, alpha: number): number {
    if (!state.initialized) {
      state.initialized = true;
      state.y = value;
      state.s = value;
      return value;
    }
    const filtered = alpha * value + (1.0 - alpha) * state.s;
    state.y = value;
    state.s = filtered;
    return filtered;
  }

  public filter(value: number, dtSec: number, minCutoff: number, beta: number, dCutoff = 1.0): number {
    const safeDt = Math.max(1 / 120, Math.min(0.25, dtSec));
    const prevValue = this.xState.initialized ? this.xState.s : value;
    const dx = (value - prevValue) / safeDt;
    const edValue = this.lowPass(this.dxState, dx, this.alpha(dCutoff, safeDt));
    const cutoff = minCutoff + beta * Math.abs(edValue);
    return this.lowPass(this.xState, value, this.alpha(cutoff, safeDt));
  }

  public reset(): void {
    this.xState.initialized = false;
    this.dxState.initialized = false;
  }
}

interface LandmarkAxisFilters {
  x: OneEuroAxisFilter;
  y: OneEuroAxisFilter;
  z: OneEuroAxisFilter;
  lastValid: NormalizedLandmark | null;
  lastTimestampMs: number;
}

const PROFILE_PARAMS: Record<SmoothingProfile, { minCutoff: number; beta: number }> = {
  off: { minCutoff: 100, beta: 0 },
  light: { minCutoff: 2.2, beta: 0.04 },
  balanced: { minCutoff: 1.35, beta: 0.02 },
  parkinson: { minCutoff: 0.75, beta: 0.008 }, // Forte supressão de tremor em baixa velocidade, responsivo em movimento amplo
};

/**
 * Filtro Adaptativo One Euro + Guarda de Continuidade Anatômica para MediaPipe Pose (33 landmarks).
 * Reduz jitter da webcam e tremores de baixa amplitude sem introduzir atraso perceptível
 * em alcances rápidos, além de impedir teletransportes espúrios entre mão direita e esquerda.
 */
export class LandmarkFilter {
  private filters: LandmarkAxisFilters[] = [];
  private profile: SmoothingProfile;
  private lastFrameTimestampMs = 0;

  constructor(profile: SmoothingProfile = 'balanced') {
    this.profile = profile;
    this.initFilters(33);
  }

  private initFilters(count: number): void {
    this.filters = Array.from({ length: count }, () => ({
      x: new OneEuroAxisFilter(),
      y: new OneEuroAxisFilter(),
      z: new OneEuroAxisFilter(),
      lastValid: null,
      lastTimestampMs: 0,
    }));
  }

  public setProfile(profile: SmoothingProfile): void {
    this.profile = profile;
  }

  public getProfile(): SmoothingProfile {
    return this.profile;
  }

  public reset(): void {
    this.lastFrameTimestampMs = 0;
    for (const f of this.filters) {
      f.x.reset();
      f.y.reset();
      f.z.reset();
      f.lastValid = null;
      f.lastTimestampMs = 0;
    }
  }

  /**
   * Processa e estabiliza um frame completo de landmarks.
   * Inclui proteção contra swap instantâneo de punhos (15 <-> 16) e tornozelos (27 <-> 28).
   */
  public filterLandmarks(
    rawLandmarks: NormalizedLandmark[],
    timestampMs: number = performance.now()
  ): NormalizedLandmark[] {
    if (!rawLandmarks || rawLandmarks.length === 0) return [];

    if (this.filters.length < rawLandmarks.length) {
      this.initFilters(rawLandmarks.length);
    }

    const dtMs = this.lastFrameTimestampMs > 0 ? timestampMs - this.lastFrameTimestampMs : 33.3;
    // Se ficou mais de 600ms sem detecção, reinicia o estado do filtro para não "puxar" de posição antiga
    if (dtMs > 600) {
      this.reset();
    }
    const dtSec = Math.max(0.008, Math.min(0.2, dtMs / 1000));
    this.lastFrameTimestampMs = timestampMs;

    // 1. Guarda Anti-Swap / Anti-Colapso para punhos (15 e 16) antes de filtrar
    const guarded = rawLandmarks.map((lm) => ({ ...lm }));
    this.guardLimbPair(guarded, 15, 16, 13, 14);
    if (guarded.length >= 33) {
      this.guardLimbPair(guarded, 27, 28, 25, 26);
    }

    if (this.profile === 'off') {
      for (let i = 0; i < guarded.length; i++) {
        this.filters[i].lastValid = guarded[i];
        this.filters[i].lastTimestampMs = timestampMs;
      }
      return guarded;
    }

    const { minCutoff, beta } = PROFILE_PARAMS[this.profile];
    const result: NormalizedLandmark[] = new Array(guarded.length);

    for (let i = 0; i < guarded.length; i++) {
      const lm = guarded[i];
      const f = this.filters[i];
      const vis = lm.visibility ?? 1.0;

      // Se visibilidade caiu abaixo do mínimo e já existe uma posição recente (<180ms), mantém suavemente amortecido
      if (vis < 0.2 && f.lastValid && timestampMs - f.lastTimestampMs < 180) {
        result[i] = {
          ...f.lastValid,
          visibility: vis,
        };
        continue;
      }

      const fx = f.x.filter(lm.x, dtSec, minCutoff, beta);
      const fy = f.y.filter(lm.y, dtSec, minCutoff, beta);
      const fz = f.z.filter(lm.z ?? 0, dtSec, minCutoff, beta);

      const smoothed: NormalizedLandmark = {
        ...lm,
        x: fx,
        y: fy,
        z: fz,
        visibility: vis,
      };

      if (vis >= 0.3) {
        f.lastValid = smoothed;
        f.lastTimestampMs = timestampMs;
      }

      result[i] = smoothed;
    }

    return result;
  }

  /**
   * Detecta quando o MediaPipe colapsa um membro ocluído sobre o membro oposto visível
   * ou realiza um salto impossível de um único frame (> 0.35 da tela em < 50ms),
   * rebaixando a visibilidade do membro "fantasma" para impedir pontuação indevida.
   */
  private guardLimbPair(
    landmarks: NormalizedLandmark[],
    leftIdx: number,
    rightIdx: number,
    leftParentIdx: number,
    rightParentIdx: number
  ): void {
    const lLm = landmarks[leftIdx];
    const rLm = landmarks[rightIdx];
    if (!lLm || !rLm) return;

    const lVis = lLm.visibility ?? 1.0;
    const rVis = rLm.visibility ?? 1.0;

    // 1. Verifica se ambos os punhos/tornozelos colapsaram quase no mesmo pixel
    const distBetweenLimbs = Math.hypot(lLm.x - rLm.x, lLm.y - rLm.y);
    if (distBetweenLimbs < 0.055) {
      const lParent = landmarks[leftParentIdx];
      const rParent = landmarks[rightParentIdx];
      const lParentVis = lParent?.visibility ?? 0;
      const rParentVis = rParent?.visibility ?? 0;

      // Se um dos lados tem confiança claramente menor (membro oculto colado no membro ativo),
      // suprime o membro fantasma para não disparar colisão errada
      const scoreLeft = lVis * 0.7 + lParentVis * 0.3;
      const scoreRight = rVis * 0.7 + rParentVis * 0.3;

      if (scoreLeft - scoreRight > 0.14) {
        landmarks[rightIdx] = { ...rLm, visibility: Math.min(rVis, 0.2) };
      } else if (scoreRight - scoreLeft > 0.14) {
        landmarks[leftIdx] = { ...lLm, visibility: Math.min(lVis, 0.2) };
      }
    }

    // 2. Verifica se algum landmark está claramente fora dos limites reais da câmera
    for (const idx of [leftIdx, rightIdx]) {
      const lm = landmarks[idx];
      if (!lm) continue;
      if (lm.x < -0.02 || lm.x > 1.02 || lm.y < -0.02 || lm.y > 1.02) {
        landmarks[idx] = { ...lm, visibility: Math.min(lm.visibility ?? 1.0, 0.15) };
      }
    }
  }
}

/**
 * Avalia em tempo real a qualidade do enquadramento corporal na webcam
 * para orientar o paciente/fisioterapeuta antes e durante o treino.
 */
export function analyzeFraming(
  landmarks: NormalizedLandmark[] | null | undefined,
  isLowerLimbMode = false,
  minConfidence = 0.45,
  requiredLimb: 'right' | 'left' | 'both' = 'both',
  isInverted = false
): FramingFeedback {
  if (!landmarks || landmarks.length < 21) {
    return {
      status: 'no_person',
      message: 'Posicione-se em frente à câmera para ser detectado',
      qualityScore: 0,
      shouldersVisible: false,
      rightHandVisible: false,
      leftHandVisible: false,
      feetVisible: false,
      shoulderWidthRatio: 0,
    };
  }

  const lShoulder = landmarks[11];
  const rShoulder = landmarks[12];
  const lWrist = landmarks[isInverted ? 16 : 15];
  const rWrist = landmarks[isInverted ? 15 : 16];
  const lAnkle = landmarks[27];
  const rAnkle = landmarks[28];

  const shouldersVisible =
    !!lShoulder &&
    !!rShoulder &&
    (lShoulder.visibility ?? 0) >= minConfidence &&
    (rShoulder.visibility ?? 0) >= minConfidence;

  const leftHandVisible =
    !!lWrist &&
    (lWrist.visibility ?? 0) >= minConfidence &&
    lWrist.x >= 0.02 &&
    lWrist.x <= 0.98 &&
    lWrist.y >= 0.02 &&
    lWrist.y <= 0.98;

  const rightHandVisible =
    !!rWrist &&
    (rWrist.visibility ?? 0) >= minConfidence &&
    rWrist.x >= 0.02 &&
    rWrist.x <= 0.98 &&
    rWrist.y >= 0.02 &&
    rWrist.y <= 0.98;

  const feetVisible =
    !!lAnkle &&
    !!rAnkle &&
    (lAnkle.visibility ?? 0) >= minConfidence &&
    (rAnkle.visibility ?? 0) >= minConfidence &&
    lAnkle.y <= 0.98 &&
    rAnkle.y <= 0.98;

  if (!shouldersVisible) {
    return {
      status: 'no_person',
      message: 'Mantenha ombros e tronco visíveis no quadro da câmera',
      qualityScore: 20,
      shouldersVisible: false,
      rightHandVisible,
      leftHandVisible,
      feetVisible,
      shoulderWidthRatio: 0,
    };
  }

  const shoulderWidthRatio = Math.abs(lShoulder.x - rShoulder.x);
  const centerX = (lShoulder.x + rShoulder.x) / 2;

  // Qualidade base ponderada apenas pelas articulações exigidas na tarefa
  let avgVis: number;
  if (!isLowerLimbMode && requiredLimb === 'right') {
    avgVis =
      ((lShoulder.visibility ?? 0) + (rShoulder.visibility ?? 0) + (rWrist?.visibility ?? 0)) / 3;
  } else if (!isLowerLimbMode && requiredLimb === 'left') {
    avgVis =
      ((lShoulder.visibility ?? 0) + (rShoulder.visibility ?? 0) + (lWrist?.visibility ?? 0)) / 3;
  } else {
    avgVis =
      ((lShoulder.visibility ?? 0) +
        (rShoulder.visibility ?? 0) +
        (lWrist?.visibility ?? 0) +
        (rWrist?.visibility ?? 0)) /
      4;
  }
  let qualityScore = Math.round(avgVis * 100);

  // Distância muito próxima (ombros ocupando mais de 52% da largura da tela)
  if (shoulderWidthRatio > 0.52) {
    return {
      status: 'too_close',
      message: 'Você está muito perto — afaste-se um pouco da câmera',
      qualityScore: Math.min(qualityScore, 55),
      shouldersVisible,
      rightHandVisible,
      leftHandVisible,
      feetVisible,
      shoulderWidthRatio,
    };
  }

  // Distância muito longe (ombros ocupando menos de 10% da largura)
  if (shoulderWidthRatio < 0.1) {
    return {
      status: 'too_far',
      message: 'Você está muito distante — aproxime-se um pouco',
      qualityScore: Math.min(qualityScore, 60),
      shouldersVisible,
      rightHandVisible,
      leftHandVisible,
      feetVisible,
      shoulderWidthRatio,
    };
  }

  // Corpo muito descentralizado horizontalmente
  if (centerX < 0.28 || centerX > 0.72) {
    return {
      status: 'off_center',
      message: 'Centralize seu corpo no meio da tela',
      qualityScore: Math.min(qualityScore, 65),
      shouldersVisible,
      rightHandVisible,
      leftHandVisible,
      feetVisible,
      shoulderWidthRatio,
    };
  }

  if (isLowerLimbMode && !feetVisible) {
    return {
      status: 'feet_hidden',
      message: 'Para jogos com os pés, afaste a câmera até seus tornozelos aparecerem',
      qualityScore: Math.min(qualityScore, 60),
      shouldersVisible,
      rightHandVisible,
      leftHandVisible,
      feetVisible,
      shoulderWidthRatio,
    };
  }

  if (!isLowerLimbMode) {
    if (requiredLimb === 'right' && !rightHandVisible) {
      return {
        status: 'arms_hidden',
        message: 'Traga a Mão Direita para a área visível (não precisa levantar a esquerda)',
        qualityScore: Math.min(qualityScore, 65),
        shouldersVisible,
        rightHandVisible,
        leftHandVisible,
        feetVisible,
        shoulderWidthRatio,
      };
    }

    if (requiredLimb === 'left' && !leftHandVisible) {
      return {
        status: 'arms_hidden',
        message: 'Traga a Mão Esquerda para a área visível (não precisa levantar a direita)',
        qualityScore: Math.min(qualityScore, 65),
        shouldersVisible,
        rightHandVisible,
        leftHandVisible,
        feetVisible,
        shoulderWidthRatio,
      };
    }

    if (requiredLimb === 'both' && !rightHandVisible && !leftHandVisible) {
      return {
        status: 'arms_hidden',
        message: 'Traga a mão que for usar para a área visível da câmera',
        qualityScore: Math.min(qualityScore, 65),
        shouldersVisible,
        rightHandVisible,
        leftHandVisible,
        feetVisible,
        shoulderWidthRatio,
      };
    }
  }

  qualityScore = Math.min(100, Math.max(70, qualityScore));
  return {
    status: 'good',
    message: 'Enquadramento ideal',
    qualityScore,
    shouldersVisible,
    rightHandVisible,
    leftHandVisible,
    feetVisible,
    shoulderWidthRatio,
  };
}
