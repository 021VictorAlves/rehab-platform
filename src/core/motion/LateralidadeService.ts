import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { SmoothingProfile } from '../../components/pose/LandmarkFilter';

export interface LateralCalibration {
  /** Indica se o vídeo e os canvas utilizam espelhamento visual (padrão true para webcam frontal) */
  isMirrored: boolean;
  /** Inversão manual/automática dos lados anatômicos (para câmeras cujo driver já espelha o frame bruto) */
  isInverted: boolean;
  /** Margem extra de tolerância em coordenadas normalizadas (0.01 a 0.12) */
  marginTolerance: number;
  /** Índice do punho direito no MediaPipe Pose (padrão 16) */
  rightWristIndex: number;
  /** Índice do punho esquerdo no MediaPipe Pose (padrão 15) */
  leftWristIndex: number;
  /** Cor de destaque visual da mão direita */
  rightHandColor: string;
  /** Cor de destaque visual da mão esquerda */
  leftHandColor: string;
  /** Perfil de suavização One Euro Filter para estabilidade e controle de tremor */
  smoothingProfile: SmoothingProfile;
  /** Confiança mínima exigida para aceitar um ponto de mão/pé em colisões */
  minLandmarkConfidence: number;
  /** Exige estritamente o membro prescrito (DIREITA/ESQUERDA) para pontuar */
  strictLimbEnforcement: boolean;
  /** Indica se a calibração interativa já foi concluída */
  isCalibrated: boolean;
  /** Timestamp da última calibração */
  calibratedAt?: number;
  /** Índice de qualidade ou precisão da calibração (0 a 100%) */
  validationQuality?: number;
}

export interface CalibratedLimbPoint {
  x: number;
  y: number;
  confidence: number;
  side: 'right' | 'left';
  segment: 'upper' | 'lower';
  keyPoints: Array<{ x: number; y: number }>;
  isReliable: boolean;
}

const STORAGE_KEY = 'rehab_lateral_calibration_v2';

export const DEFAULT_LATERAL_CALIBRATION: LateralCalibration = {
  isMirrored: true,
  isInverted: false,
  marginTolerance: 0.028,
  rightWristIndex: 16,
  leftWristIndex: 15,
  rightHandColor: '#f97316', // Laranja Coral vívido
  leftHandColor: '#06b6d4',  // Ciano / Turquesa vívido
  smoothingProfile: 'balanced',
  minLandmarkConfidence: 0.45,
  strictLimbEnforcement: true,
  isCalibrated: false,
  validationQuality: 0,
};

type CalibrationListener = (calibration: LateralCalibration) => void;

/**
 * Serviço Central (Single Source of Truth) de Calibração e Validação de Lateralidade Biomecânica.
 * Garante distinção anatômica rigorosa entre Mão Direita / Mão Esquerda e Pé Direito / Pé Esquerdo
 * para pacientes de AVC, Doença de Parkinson e distúrbios neurofuncionais.
 */
export class LateralidadeService {
  private static instance: LateralidadeService | null = null;
  private currentCalibration: LateralCalibration;
  private listeners: Set<CalibrationListener> = new Set();

  private constructor() {
    this.currentCalibration = this.loadFromStorage();
  }

  public static getInstance(): LateralidadeService {
    if (!LateralidadeService.instance) {
      LateralidadeService.instance = new LateralidadeService();
    }
    return LateralidadeService.instance;
  }

  public subscribe(listener: CalibrationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    const snapshot = this.getCalibration();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn('[LateralidadeService] Erro em listener de calibração:', err);
      }
    }
  }

  /**
   * Carrega a calibração salva no localStorage ou utiliza o padrão clínico seguro
   */
  private loadFromStorage(): LateralCalibration {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_LATERAL_CALIBRATION };
    }

    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_LATERAL_CALIBRATION,
          ...parsed,
        };
      }
    } catch (e) {
      console.warn('[LateralidadeService] Falha ao carregar calibração do localStorage:', e);
    }

    return { ...DEFAULT_LATERAL_CALIBRATION };
  }

  /**
   * Salva a calibração no localStorage, atualiza índices efetivos e notifica assinantes
   */
  public saveCalibration(update: Partial<LateralCalibration>): LateralCalibration {
    const merged: LateralCalibration = {
      ...this.currentCalibration,
      ...update,
    };

    // Mantém rightWristIndex e leftWristIndex coerentes com isInverted
    merged.rightWristIndex = merged.isInverted ? 15 : 16;
    merged.leftWristIndex = merged.isInverted ? 16 : 15;

    this.currentCalibration = merged;

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.currentCalibration));
      } catch (e) {
        console.warn('[LateralidadeService] Falha ao persistir calibração:', e);
      }
    }

    this.notifyListeners();
    return { ...this.currentCalibration };
  }

  /**
   * Retorna uma cópia da calibração lateral ativa
   */
  public getCalibration(): LateralCalibration {
    return { ...this.currentCalibration };
  }

  /**
   * Alterna a inversão dos lados direito e esquerdo (para drivers que espelham o stream bruto)
   */
  public toggleInvert(): boolean {
    const novoStatus = !this.currentCalibration.isInverted;
    this.saveCalibration({ isInverted: novoStatus });
    return novoStatus;
  }

  /**
   * Alterna o espelhamento visual do vídeo e dos overlays em conjunto
   */
  public setMirrored(mirrored: boolean): boolean {
    this.saveCalibration({ isMirrored: mirrored });
    return mirrored;
  }

  /**
   * Redefine para as configurações clínicas padrões
   */
  public resetCalibration(): LateralCalibration {
    this.currentCalibration = { ...DEFAULT_LATERAL_CALIBRATION };
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    this.notifyListeners();
    return { ...this.currentCalibration };
  }

  /**
   * Retorna os índices efetivos das articulações manuais e podais considerando inversões
   */
  public getEffectiveIndices(): {
    rightWrist: number;
    rightElbow: number;
    rightIndex: number;
    rightThumb: number;
    rightPinky: number;
    rightShoulder: number;
    rightHip: number;
    rightKnee: number;
    rightAnkle: number;
    rightHeel: number;
    rightFootIndex: number;
    leftWrist: number;
    leftElbow: number;
    leftIndex: number;
    leftThumb: number;
    leftPinky: number;
    leftShoulder: number;
    leftHip: number;
    leftKnee: number;
    leftAnkle: number;
    leftHeel: number;
    leftFootIndex: number;
  } {
    const inverted = this.currentCalibration.isInverted;

    if (!inverted) {
      return {
        rightWrist: 16,
        rightElbow: 14,
        rightIndex: 20,
        rightThumb: 22,
        rightPinky: 18,
        rightShoulder: 12,
        rightHip: 24,
        rightKnee: 26,
        rightAnkle: 28,
        rightHeel: 30,
        rightFootIndex: 32,
        leftWrist: 15,
        leftElbow: 13,
        leftIndex: 19,
        leftThumb: 21,
        leftPinky: 17,
        leftShoulder: 11,
        leftHip: 23,
        leftKnee: 25,
        leftAnkle: 27,
        leftHeel: 29,
        leftFootIndex: 31,
      };
    } else {
      return {
        rightWrist: 15,
        rightElbow: 13,
        rightIndex: 19,
        rightThumb: 21,
        rightPinky: 17,
        rightShoulder: 11,
        rightHip: 23,
        rightKnee: 25,
        rightAnkle: 27,
        rightHeel: 29,
        rightFootIndex: 31,
        leftWrist: 16,
        leftElbow: 14,
        leftIndex: 20,
        leftThumb: 22,
        leftPinky: 18,
        leftShoulder: 12,
        leftHip: 24,
        leftKnee: 26,
        leftAnkle: 28,
        leftHeel: 30,
        leftFootIndex: 32,
      };
    }
  }

  /**
   * Verifica se um ponto está dentro da área real visível da câmera e acima da confiança mínima.
   */
  private isLandmarkUsable(lm: NormalizedLandmark | undefined, minConfidence: number): lm is NormalizedLandmark {
    if (!lm) return false;
    const vis = lm.visibility ?? 1.0;
    if (vis < minConfidence) return false;
    return lm.x >= 0.0 && lm.x <= 1.0 && lm.y >= 0.0 && lm.y <= 1.0;
  }

  /**
   * Extrai a posição unificada e validada de uma mão (direita ou esquerda) usando os índices calibrados.
   * Inclui proteção contra "mão fantasma" quando uma mão fora de quadro colapsa sobre a outra.
   */
  public getHandPoint(
    landmarks: NormalizedLandmark[],
    side: 'right' | 'left',
    minConfidenceOverride?: number
  ): CalibratedLimbPoint | null {
    if (!landmarks || landmarks.length < 17) return null;

    const minConf = minConfidenceOverride ?? this.currentCalibration.minLandmarkConfidence;
    const idx = this.getEffectiveIndices();

    const wristIdx = side === 'right' ? idx.rightWrist : idx.leftWrist;
    const indexIdx = side === 'right' ? idx.rightIndex : idx.leftIndex;
    const thumbIdx = side === 'right' ? idx.rightThumb : idx.leftThumb;
    const pinkyIdx = side === 'right' ? idx.rightPinky : idx.leftPinky;
    const elbowIdx = side === 'right' ? idx.rightElbow : idx.leftElbow;

    const oppWristIdx = side === 'right' ? idx.leftWrist : idx.rightWrist;
    const oppElbowIdx = side === 'right' ? idx.leftElbow : idx.rightElbow;

    const wrist = landmarks[wristIdx];
    if (!this.isLandmarkUsable(wrist, minConf)) return null;

    // Guarda contra sobreposição de mão fantasma (mão ocluída colando na mão visível)
    const oppWrist = landmarks[oppWristIdx];
    if (oppWrist && (oppWrist.visibility ?? 0) > 0.5) {
      const dist = Math.hypot(wrist.x - oppWrist.x, wrist.y - oppWrist.y);
      if (dist < 0.05) {
        const myScore = (wrist.visibility ?? 0) * 0.7 + (landmarks[elbowIdx]?.visibility ?? 0) * 0.3;
        const oppScore = (oppWrist.visibility ?? 0) * 0.7 + (landmarks[oppElbowIdx]?.visibility ?? 0) * 0.3;
        if (oppScore - myScore > 0.12) {
          return null;
        }
      }
    }

    const keyPoints: Array<{ x: number; y: number }> = [{ x: wrist.x, y: wrist.y }];
    let sumX = wrist.x;
    let sumY = wrist.y;
    let count = 1;

    for (const fingerIdx of [indexIdx, thumbIdx, pinkyIdx]) {
      const pt = landmarks[fingerIdx];
      if (this.isLandmarkUsable(pt, minConf)) {
        // Rejeita dedo anômalo muito longe do punho (> 11% da tela)
        if (Math.hypot(pt.x - wrist.x, pt.y - wrist.y) <= 0.11) {
          keyPoints.push({ x: pt.x, y: pt.y });
          sumX += pt.x;
          sumY += pt.y;
          count++;
        }
      }
    }

    return {
      x: sumX / count,
      y: sumY / count,
      confidence: wrist.visibility ?? 1.0,
      side,
      segment: 'upper',
      keyPoints,
      isReliable: (wrist.visibility ?? 1.0) >= Math.max(minConf, 0.5),
    };
  }

  /**
   * Extrai a posição unificada e validada de um pé (direito ou esquerdo) usando os índices calibrados.
   */
  public getFootPoint(
    landmarks: NormalizedLandmark[],
    side: 'right' | 'left',
    minConfidenceOverride?: number
  ): CalibratedLimbPoint | null {
    if (!landmarks || landmarks.length < 33) return null;

    const minConf = minConfidenceOverride ?? this.currentCalibration.minLandmarkConfidence;
    const idx = this.getEffectiveIndices();

    const ankleIdx = side === 'right' ? idx.rightAnkle : idx.leftAnkle;
    const footIdx = side === 'right' ? idx.rightFootIndex : idx.leftFootIndex;
    const heelIdx = side === 'right' ? idx.rightHeel : idx.leftHeel;

    const ankle = landmarks[ankleIdx];
    if (!this.isLandmarkUsable(ankle, minConf)) return null;

    const keyPoints: Array<{ x: number; y: number }> = [{ x: ankle.x, y: ankle.y }];
    let sumX = ankle.x;
    let sumY = ankle.y;
    let count = 1;

    for (const extraIdx of [footIdx, heelIdx]) {
      const pt = landmarks[extraIdx];
      if (this.isLandmarkUsable(pt, minConf) && Math.hypot(pt.x - ankle.x, pt.y - ankle.y) <= 0.12) {
        keyPoints.push({ x: pt.x, y: pt.y });
        sumX += pt.x;
        sumY += pt.y;
        count++;
      }
    }

    return {
      x: sumX / count,
      y: sumY / count,
      confidence: ankle.visibility ?? 1.0,
      side,
      segment: 'lower',
      keyPoints,
      isReliable: (ankle.visibility ?? 1.0) >= Math.max(minConf, 0.5),
    };
  }

  /**
   * Detecta automaticamente a orientação anatômica dos ombros no frame bruto da câmera.
   * Em uma câmera padrão (sem espelhamento de hardware) com o paciente de frente,
   * o ombro direito (12) aparece com X menor que o ombro esquerdo (11).
   */
  public detectShoulderOrientation(landmarks: NormalizedLandmark[]): {
    isValid: boolean;
    looksHardwareMirrored: boolean;
    shoulderSpan: number;
  } {
    if (!landmarks || landmarks.length < 13) {
      return { isValid: false, looksHardwareMirrored: false, shoulderSpan: 0 };
    }
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    if (!this.isLandmarkUsable(lShoulder, 0.5) || !this.isLandmarkUsable(rShoulder, 0.5)) {
      return { isValid: false, looksHardwareMirrored: false, shoulderSpan: 0 };
    }
    const span = Math.abs(lShoulder.x - rShoulder.x);
    if (span < 0.08) {
      return { isValid: false, looksHardwareMirrored: false, shoulderSpan: span };
    }
    // Se ombro direito bruto (12) está à direita do ombro esquerdo bruto (11), há inversão/espelho de hardware
    return {
      isValid: true,
      looksHardwareMirrored: rShoulder.x > lShoulder.x,
      shoulderSpan: span,
    };
  }

  /**
   * Avalia a elevação de um braço específico durante a etapa interativa de validação.
   * Exige confiança robusta e distingue claramente elevação unilateral vs bilateral.
   */
  public evaluateArmElevation(
    landmarks: NormalizedLandmark[],
    expectedSide: 'right' | 'left',
    minConfidence = 0.45
  ): {
    isTargetRaised: boolean;
    isOppositeRaised: boolean;
    elevationProgress: number; // 0.0 a 1.0
    detectedSide: 'right' | 'left' | 'both' | 'none';
    confidence: number;
    targetWristY?: number;
    targetShoulderY?: number;
  } {
    if (!landmarks || landmarks.length < 21) {
      return {
        isTargetRaised: false,
        isOppositeRaised: false,
        elevationProgress: 0,
        detectedSide: 'none',
        confidence: 0,
      };
    }

    const indices = this.getEffectiveIndices();

    const rWrist = landmarks[indices.rightWrist];
    const rShoulder = landmarks[indices.rightShoulder];
    const lWrist = landmarks[indices.leftWrist];
    const lShoulder = landmarks[indices.leftShoulder];

    const rValid = this.isLandmarkUsable(rWrist, minConfidence) && this.isLandmarkUsable(rShoulder, minConfidence);
    const lValid = this.isLandmarkUsable(lWrist, minConfidence) && this.isLandmarkUsable(lShoulder, minConfidence);

    // Elevação: no MediaPipe y=0 é o topo da tela, logo wrist.y < shoulder.y significa mão levantada
    const rElevation = rValid ? rShoulder.y - rWrist.y : 0;
    const lElevation = lValid ? lShoulder.y - lWrist.y : 0;

    // Limiar claro acima da linha do ombro para evitar falsos positivos com a mão em repouso
    const raiseThreshold = 0.05;
    const isRightRaised = rValid && rElevation > raiseThreshold;
    const isLeftRaised = lValid && lElevation > raiseThreshold;

    let detectedSide: 'right' | 'left' | 'both' | 'none' = 'none';
    if (isRightRaised && isLeftRaised) detectedSide = 'both';
    else if (isRightRaised) detectedSide = 'right';
    else if (isLeftRaised) detectedSide = 'left';

    const isTargetRaised = expectedSide === 'right' ? isRightRaised : isLeftRaised;
    const isOppositeRaised = expectedSide === 'right' ? isLeftRaised : isRightRaised;

    const currentElevation = expectedSide === 'right' ? rElevation : lElevation;
    // Progresso de 0 a 1 (0.18 de elevação vertical acima do ombro = 100%)
    const elevationProgress = Math.min(1.0, Math.max(0, currentElevation / 0.18));

    const targetWrist = expectedSide === 'right' ? rWrist : lWrist;
    const targetShoulder = expectedSide === 'right' ? rShoulder : lShoulder;
    const confidence =
      targetWrist && targetShoulder
        ? Math.min(targetWrist.visibility ?? 1.0, targetShoulder.visibility ?? 1.0)
        : 0;

    return {
      isTargetRaised,
      isOppositeRaised,
      elevationProgress,
      detectedSide,
      confidence,
      targetWristY: targetWrist?.y,
      targetShoulderY: targetShoulder?.y,
    };
  }

  /**
   * Avalia a elevação/chute do pé/perna durante jogos em pé ou futebol terapêutico.
   * Retorna se a perna esperada realizou o chute/elevação e a amplitude motora.
   */
  public evaluateFootKick(
    landmarks: NormalizedLandmark[],
    expectedSide: 'right' | 'left',
    minConfidence = 0.45
  ): {
    isKickDetected: boolean;
    isOppositeKicking: boolean;
    kickAmplitude: number; // 0.0 a 1.0
    detectedSide: 'right' | 'left' | 'both' | 'none';
    confidence: number;
  } {
    if (!landmarks || landmarks.length < 33) {
      return {
        isKickDetected: false,
        isOppositeKicking: false,
        kickAmplitude: 0,
        detectedSide: 'none',
        confidence: 0,
      };
    }

    const indices = this.getEffectiveIndices();

    const rAnkle = landmarks[indices.rightAnkle];
    const rKnee = landmarks[indices.rightKnee];
    const lAnkle = landmarks[indices.leftAnkle];
    const lKnee = landmarks[indices.leftKnee];

    const rValid = this.isLandmarkUsable(rAnkle, minConfidence);
    const lValid = this.isLandmarkUsable(lAnkle, minConfidence);

    // Em pé, o pé que chuta eleva em relação ao pé de apoio (menor y significa mais alto na tela)
    let rDelta = 0;
    let lDelta = 0;
    if (rValid && lValid) {
      rDelta = lAnkle.y - rAnkle.y;
      lDelta = rAnkle.y - lAnkle.y;
    }

    const isRightKick = rValid && (rDelta > 0.035 || (!!rKnee && (rKnee.visibility ?? 0) >= minConfidence && rAnkle.y < rKnee.y));
    const isLeftKick = lValid && (lDelta > 0.035 || (!!lKnee && (lKnee.visibility ?? 0) >= minConfidence && lAnkle.y < lKnee.y));

    let detectedSide: 'right' | 'left' | 'both' | 'none' = 'none';
    if (isRightKick && isLeftKick) detectedSide = 'both';
    else if (isRightKick) detectedSide = 'right';
    else if (isLeftKick) detectedSide = 'left';

    const isKickDetected = expectedSide === 'right' ? isRightKick : isLeftKick;
    const isOppositeKicking = expectedSide === 'right' ? isLeftKick : isRightKick;
    const currentDelta = expectedSide === 'right' ? Math.max(0, rDelta) : Math.max(0, lDelta);
    const kickAmplitude = Math.min(1.0, currentDelta / 0.15);

    const targetAnkle = expectedSide === 'right' ? rAnkle : lAnkle;
    const confidence = targetAnkle ? targetAnkle.visibility ?? 1.0 : 0;

    return {
      isKickDetected,
      isOppositeKicking,
      kickAmplitude,
      detectedSide,
      confidence,
    };
  }

  /**
   * Calcula os limites de coordenadas normalizadas (X, Y) no espaço bruto do MediaPipe
   * para geração de alvos, mantendo alinhamento exato com o membro anatômico prescrito.
   *
   * Como `<video>` e os `<canvas>` de overlay compartilham o MESMO espelhamento CSS (`isMirrored`),
   * o lado no espaço bruto do MediaPipe depende exclusivamente de `isInverted`:
   * - Padrão (`isInverted = false`): Lado anatômico DIREITO (landmark 16/28) vive em X ∈ [0.15, 0.45];
   *   Lado anatômico ESQUERDO (landmark 15/27) vive em X ∈ [0.55, 0.85].
   *   (Quando `isMirrored = true`, o CSS espelha ambos para o lado direito/esquerdo do monitor).
   * - Invertido (`isInverted = true`): Inverte os quadrantes acompanhando o swap dos landmarks.
   */
  public getTargetBounds(targetLimb: 'right' | 'left' | 'both', isLowerLimb = false): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } {
    const { isInverted } = this.currentCalibration;
    const minY = isLowerLimb ? 0.65 : 0.14;
    const maxY = isLowerLimb ? 0.88 : 0.48;

    const effectiveSide = isInverted
      ? targetLimb === 'right'
        ? 'left'
        : targetLimb === 'left'
          ? 'right'
          : 'both'
      : targetLimb;

    if (effectiveSide === 'right') {
      return { minX: 0.15, maxX: 0.42, minY, maxY };
    } else if (effectiveSide === 'left') {
      return { minX: 0.58, maxX: 0.85, minY, maxY };
    } else {
      return { minX: 0.15, maxX: 0.85, minY, maxY };
    }
  }

  /**
   * Calcula a zona de spawn usando a linha média real dos ombros do paciente
   * quando visíveis, garantindo afastamento mínimo de 0.08 da linha média e
   * largura útil mínima de 0.16 dentro de [0.12, 0.88].
   */
  public getBodyRelativeTargetBounds(
    targetLimb: 'right' | 'left' | 'both',
    isLowerLimb = false,
    landmarks?: NormalizedLandmark[]
  ): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } {
    const fallback = this.getTargetBounds(targetLimb, isLowerLimb);
    if (!landmarks || landmarks.length < 13 || targetLimb === 'both') {
      return fallback;
    }

    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    if (!this.isLandmarkUsable(lShoulder, 0.45) || !this.isLandmarkUsable(rShoulder, 0.45)) {
      return fallback;
    }

    const rawMidX = (rShoulder.x + lShoulder.x) / 2;
    const midX = Math.max(0.36, Math.min(0.64, rawMidX));
    const { isInverted } = this.currentCalibration;

    const effectiveSide = isInverted
      ? targetLimb === 'right'
        ? 'left'
        : 'right'
      : targetLimb;

    if (effectiveSide === 'right') {
      const maxX = Math.max(0.28, midX - 0.08);
      const minX = Math.max(0.12, Math.min(maxX - 0.16, midX - 0.35));
      return { minX, maxX, minY: fallback.minY, maxY: fallback.maxY };
    }

    const minX = Math.min(0.72, midX + 0.08);
    const maxX = Math.min(0.88, Math.max(minX + 0.16, midX + 0.35));
    return { minX, maxX, minY: fallback.minY, maxY: fallback.maxY };
  }
}
