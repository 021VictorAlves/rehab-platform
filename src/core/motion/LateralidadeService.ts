import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface LateralCalibration {
  /** Indica se o vídeo e os canvas utilizam espelhamento visual (padrão true para webcam frontal) */
  isMirrored: boolean;
  /** Inversão manual/automática dos lados anatômicos (para câmeras com driver invertido) */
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
  /** Indica se a calibração interativa já foi concluída */
  isCalibrated: boolean;
  /** Timestamp da última calibração */
  calibratedAt?: number;
  /** Índice de qualidade ou precisão da calibração (0 a 100%) */
  validationQuality?: number;
}

const STORAGE_KEY = 'rehab_lateral_calibration_v1';

export const DEFAULT_LATERAL_CALIBRATION: LateralCalibration = {
  isMirrored: true,
  isInverted: false,
  marginTolerance: 0.045,
  rightWristIndex: 16,
  leftWristIndex: 15,
  rightHandColor: '#f97316', // Laranja Coral vívido
  leftHandColor: '#06b6d4',  // Ciano / Turquesa vívido
  isCalibrated: false,
  validationQuality: 0,
};

/**
 * Serviço de Gerenciamento da Calibração e Validação de Lateralidade Biomecânica.
 * Garante distinção anatômica perfeita entre Mão Direita e Mão Esquerda
 * para pacientes de AVC, Doença de Parkinson e distúrbios neurofuncionais.
 */
export class LateralidadeService {
  private static instance: LateralidadeService | null = null;
  private currentCalibration: LateralCalibration;

  private constructor() {
    this.currentCalibration = this.loadFromStorage();
  }

  public static getInstance(): LateralidadeService {
    if (!LateralidadeService.instance) {
      LateralidadeService.instance = new LateralidadeService();
    }
    return LateralidadeService.instance;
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
   * Salva a calibração no localStorage e na memória
   */
  public saveCalibration(update: Partial<LateralCalibration>): LateralCalibration {
    this.currentCalibration = {
      ...this.currentCalibration,
      ...update,
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.currentCalibration));
      } catch (e) {
        console.warn('[LateralidadeService] Falha ao persistir calibração:', e);
      }
    }

    return { ...this.currentCalibration };
  }

  /**
   * Retorna a calibração lateral ativa
   */
  public getCalibration(): LateralCalibration {
    return { ...this.currentCalibration };
  }

  /**
   * Alterna a inversão dos lados direito e esquerdo (modo espelho manual/automático)
   */
  public toggleInvert(): boolean {
    const novoStatus = !this.currentCalibration.isInverted;
    this.saveCalibration({ isInverted: novoStatus });
    return novoStatus;
  }

  /**
   * Redefine para as configurações clínicas padrões
   */
  public resetCalibration(): LateralCalibration {
    this.currentCalibration = { ...DEFAULT_LATERAL_CALIBRATION };
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    return { ...this.currentCalibration };
  }

  /**
   * Retorna os índices efetivos das articulações manuais e podais considerando inversões
   */
  public getEffectiveIndices(): {
    rightWrist: number;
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
      // Inverte o mapeamento anatômico de lados (modo espelho invertido)
      return {
        rightWrist: 15,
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
   * Avalia a elevação de um braço específico durante a etapa interativa de validação.
   * Retorna se o braço esperado está elevado, a confiança e se o braço oposto foi acionado por engano.
   */
  public evaluateArmElevation(
    landmarks: NormalizedLandmark[],
    expectedSide: 'right' | 'left',
    minConfidence = 0.35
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

    const rValid = rWrist && rShoulder &&
      (rWrist.visibility ?? 1.0) >= minConfidence &&
      (rShoulder.visibility ?? 1.0) >= minConfidence;

    const lValid = lWrist && lShoulder &&
      (lWrist.visibility ?? 1.0) >= minConfidence &&
      (lShoulder.visibility ?? 1.0) >= minConfidence;

    // Elevação: no MediaPipe y=0 é o topo da tela, logo wrist.y < shoulder.y significa mão levantada
    const rElevation = rValid ? rShoulder.y - rWrist.y : 0;
    const lElevation = lValid ? lShoulder.y - lWrist.y : 0;

    const isRightRaised = rValid && rElevation > 0.04;
    const isLeftRaised = lValid && lElevation > 0.04;

    let detectedSide: 'right' | 'left' | 'both' | 'none' = 'none';
    if (isRightRaised && isLeftRaised) detectedSide = 'both';
    else if (isRightRaised) detectedSide = 'right';
    else if (isLeftRaised) detectedSide = 'left';

    const isTargetRaised = expectedSide === 'right' ? isRightRaised : isLeftRaised;
    const isOppositeRaised = expectedSide === 'right' ? isLeftRaised : isRightRaised;

    const currentElevation = expectedSide === 'right' ? rElevation : lElevation;
    // Progresso de 0 a 1 (0.20 de elevação vertical acima do ombro = 100%)
    const elevationProgress = Math.min(1.0, Math.max(0, currentElevation / 0.18));

    const targetWrist = expectedSide === 'right' ? rWrist : lWrist;
    const targetShoulder = expectedSide === 'right' ? rShoulder : lShoulder;
    const confidence = targetWrist && targetShoulder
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
    minConfidence = 0.35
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

    const rValid = rAnkle && (rAnkle.visibility ?? 1.0) >= minConfidence;
    const lValid = lAnkle && (lAnkle.visibility ?? 1.0) >= minConfidence;

    // Em pé, o pé que chuta eleva em relação ao pé de apoio (menor y significa mais alto na tela)
    let rDelta = 0;
    let lDelta = 0;
    if (rValid && lValid) {
      rDelta = lAnkle.y - rAnkle.y; // Se > 0, pé direito está mais alto que o esquerdo
      lDelta = rAnkle.y - lAnkle.y; // Se > 0, pé esquerdo está mais alto que o direito
    }

    const isRightKick = rValid && (rDelta > 0.035 || (rKnee && rAnkle.y < rKnee.y));
    const isLeftKick = lValid && (lDelta > 0.035 || (lKnee && lAnkle.y < lKnee.y));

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
   * Calcula os limites de coordenadas normalizadas (X, Y) para geração de alvos
   * respeitando a orientação do espelho visual, lado prescrito e postura corporal.
   * @param targetLimb Lado prescrito ('right', 'left' ou 'both')
   * @param isLowerLimb Indica se o exercício é para membros inferiores / pés / chute a gol (em pé)
   */
  public getTargetBounds(targetLimb: 'right' | 'left' | 'both', isLowerLimb = false): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } {
    const { isMirrored, isInverted } = this.currentCalibration;
    // Se for membros inferiores (em pé, chute a gol, futebol), alvos surgem no quadrante inferior (y de 0.65 a 0.88)
    // Se for membros superiores (braços, sentado), surgem no quadrante superior (y de 0.12 a 0.48)
    const minY = isLowerLimb ? 0.65 : 0.12;
    const maxY = isLowerLimb ? 0.88 : 0.48;

    // Em modo espelho (Webcam frontal clássica com CSS -scale-x-100):
    // - O lado visual DIREITO do usuário no monitor corresponde à coordenada Canvas X entre 0.15 e 0.48.
    // - O lado visual ESQUERDO do usuário no monitor corresponde à coordenada Canvas X entre 0.52 e 0.85.
    // Se isInverted estiver ativo, os quadrantes são invertidos.
    const effectiveSide = isInverted
      ? targetLimb === 'right' ? 'left' : targetLimb === 'left' ? 'right' : 'both'
      : targetLimb;

    if (effectiveSide === 'right') {
      return isMirrored
        ? { minX: 0.15, maxX: 0.48, minY, maxY } // Mirrored: Canvas X < 0.5 -> Tela Direita (Landmark 28/32 ou 16)
        : { minX: 0.52, maxX: 0.85, minY, maxY }; // Não-espelhado: Canvas X > 0.5 -> Tela Direita
    } else if (effectiveSide === 'left') {
      return isMirrored
        ? { minX: 0.52, maxX: 0.85, minY, maxY } // Mirrored: Canvas X > 0.5 -> Tela Esquerda (Landmark 27/31 ou 15)
        : { minX: 0.15, maxX: 0.48, minY, maxY }; // Não-espelhado: Canvas X < 0.5 -> Tela Esquerda
    } else {
      return { minX: 0.15, maxX: 0.85, minY, maxY };
    }
  }
}
