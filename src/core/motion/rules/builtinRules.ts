import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { MovementEvaluation, MovementRule } from '../types';

/**
 * Funções auxiliares para cálculo de distâncias e visibilidades
 */
function getLandmark(landmarks: NormalizedLandmark[], index: number, minConf = 0.35) {
  const lm = landmarks[index];
  if (!lm || (lm.visibility ?? 1.0) < minConf) return null;
  return lm;
}

/**
 * 1. REGRA: Braço Direito Levantado
 * O punho direito deve estar acima da linha do ombro direito, enquanto o braço esquerdo permanece abaixado.
 */
export const RightArmRaiseRule: MovementRule = {
  id: 'RIGHT_ARM_RAISE',
  name: 'Braço Direito Levantado',
  description: 'Elevação unilateral do braço direito acima da linha do ombro',
  evaluate: (landmarks: NormalizedLandmark[]): MovementEvaluation => {
    const rWrist = getLandmark(landmarks, 16);
    const rShoulder = getLandmark(landmarks, 12);
    const lWrist = getLandmark(landmarks, 15);
    const lShoulder = getLandmark(landmarks, 11);

    if (!rWrist || !rShoulder) {
      return { isMatch: false, confidence: 0, progress: 0 };
    }

    // No sistema MediaPipe: y=0 é o topo e y=1 é a base
    const verticalElevation = rShoulder.y - rWrist.y;
    const isRightRaised = verticalElevation > 0.05;

    // Garante que o braço esquerdo não está também levantado (evita conflito com BOTH_ARMS_RAISE)
    const isLeftRaised = lWrist && lShoulder ? lShoulder.y - lWrist.y > 0.05 : false;

    const isMatch = isRightRaised && !isLeftRaised;
    const progress = Math.min(1.0, Math.max(0, verticalElevation / 0.25));
    const confidence = Math.min(rWrist.visibility ?? 1.0, rShoulder.visibility ?? 1.0);

    return {
      isMatch,
      confidence,
      progress,
      metrics: { verticalElevation, rightWristY: rWrist.y, rightShoulderY: rShoulder.y },
    };
  },
};

/**
 * 2. REGRA: Braço Esquerdo Levantado
 * O punho esquerdo deve estar acima da linha do ombro esquerdo, enquanto o braço direito permanece abaixado.
 */
export const LeftArmRaiseRule: MovementRule = {
  id: 'LEFT_ARM_RAISE',
  name: 'Braço Esquerdo Levantado',
  description: 'Elevação unilateral do braço esquerdo acima da linha do ombro',
  evaluate: (landmarks: NormalizedLandmark[]): MovementEvaluation => {
    const lWrist = getLandmark(landmarks, 15);
    const lShoulder = getLandmark(landmarks, 11);
    const rWrist = getLandmark(landmarks, 16);
    const rShoulder = getLandmark(landmarks, 12);

    if (!lWrist || !lShoulder) {
      return { isMatch: false, confidence: 0, progress: 0 };
    }

    const verticalElevation = lShoulder.y - lWrist.y;
    const isLeftRaised = verticalElevation > 0.05;
    const isRightRaised = rWrist && rShoulder ? rShoulder.y - rWrist.y > 0.05 : false;

    const isMatch = isLeftRaised && !isRightRaised;
    const progress = Math.min(1.0, Math.max(0, verticalElevation / 0.25));
    const confidence = Math.min(lWrist.visibility ?? 1.0, lShoulder.visibility ?? 1.0);

    return {
      isMatch,
      confidence,
      progress,
      metrics: { verticalElevation, leftWristY: lWrist.y, leftShoulderY: lShoulder.y },
    };
  },
};

/**
 * 3. REGRA: Ambos Braços Levantados
 * Ambos os punhos devem estar simultaneamente acima da linha dos respectivos ombros.
 */
export const BothArmsRaiseRule: MovementRule = {
  id: 'BOTH_ARMS_RAISE',
  name: 'Ambos Braços Levantados',
  description: 'Elevação bilateral e simultânea de ambos os braços acima dos ombros',
  evaluate: (landmarks: NormalizedLandmark[]): MovementEvaluation => {
    const rWrist = getLandmark(landmarks, 16);
    const rShoulder = getLandmark(landmarks, 12);
    const lWrist = getLandmark(landmarks, 15);
    const lShoulder = getLandmark(landmarks, 11);

    if (!rWrist || !rShoulder || !lWrist || !lShoulder) {
      return { isMatch: false, confidence: 0, progress: 0 };
    }

    const rElevation = rShoulder.y - rWrist.y;
    const lElevation = lShoulder.y - lWrist.y;

    const isRightRaised = rElevation > 0.05;
    const isLeftRaised = lElevation > 0.05;

    const isMatch = isRightRaised && isLeftRaised;
    const progress = Math.min(1.0, Math.max(0, (rElevation + lElevation) / 0.5));
    const confidence = Math.min(
      rWrist.visibility ?? 1.0,
      rShoulder.visibility ?? 1.0,
      lWrist.visibility ?? 1.0,
      lShoulder.visibility ?? 1.0
    );

    return {
      isMatch,
      confidence,
      progress,
      metrics: { rElevation, lElevation },
    };
  },
};

/**
 * 4. REGRA: Abrir Braços (Abdução Horizontal / T-Pose)
 * Braços afastados horizontalmente na altura dos ombros.
 */
export const OpenArmsRule: MovementRule = {
  id: 'OPEN_ARMS',
  name: 'Abrir Braços',
  description: 'Abdução horizontal bilateral dos braços em cruz (extensão lateral)',
  evaluate: (landmarks: NormalizedLandmark[]): MovementEvaluation => {
    const lShoulder = getLandmark(landmarks, 11);
    const rShoulder = getLandmark(landmarks, 12);
    const lWrist = getLandmark(landmarks, 15);
    const rWrist = getLandmark(landmarks, 16);

    if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
      return { isMatch: false, confidence: 0, progress: 0 };
    }

    // Largura de referência dos ombros do paciente
    const shoulderSpan = Math.abs(lShoulder.x - rShoulder.x);
    if (shoulderSpan < 0.05) return { isMatch: false, confidence: 0, progress: 0 };

    // Envergadura dos punhos
    const wristSpan = Math.abs(lWrist.x - rWrist.x);
    const spanRatio = wristSpan / shoulderSpan;

    // Altura relativa em relação aos ombros (deve estar na faixa horizontal do peito/ombro)
    const lHeightDiff = Math.abs(lWrist.y - lShoulder.y);
    const rHeightDiff = Math.abs(rWrist.y - rShoulder.y);
    const isHeightValid = lHeightDiff < 0.22 && rHeightDiff < 0.22;

    const isMatch = spanRatio >= 1.8 && isHeightValid;
    const progress = Math.min(1.0, Math.max(0, (spanRatio - 1.0) / 1.0));
    const confidence = Math.min(
      lShoulder.visibility ?? 1.0,
      rShoulder.visibility ?? 1.0,
      lWrist.visibility ?? 1.0,
      rWrist.visibility ?? 1.0
    );

    return {
      isMatch,
      confidence,
      progress,
      metrics: { spanRatio, wristSpan, shoulderSpan },
    };
  },
};

/**
 * 5. REGRA: Fechar Braços (Adução Frontal)
 * Mãos aproximadas em frente ao peito.
 */
export const CloseArmsRule: MovementRule = {
  id: 'CLOSE_ARMS',
  name: 'Fechar Braços',
  description: 'Adução frontal aproximando ambas as mãos na frente do tronco/peito',
  evaluate: (landmarks: NormalizedLandmark[]): MovementEvaluation => {
    const lShoulder = getLandmark(landmarks, 11);
    const rShoulder = getLandmark(landmarks, 12);
    const lWrist = getLandmark(landmarks, 15);
    const rWrist = getLandmark(landmarks, 16);
    const lHip = getLandmark(landmarks, 23);
    const rHip = getLandmark(landmarks, 24);

    if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
      return { isMatch: false, confidence: 0, progress: 0 };
    }

    const shoulderSpan = Math.abs(lShoulder.x - rShoulder.x);
    if (shoulderSpan < 0.05) return { isMatch: false, confidence: 0, progress: 0 };

    const wristSpan = Math.abs(lWrist.x - rWrist.x);
    const spanRatio = wristSpan / shoulderSpan;

    // As mãos devem estar na altura do tronco (abaixo dos ombros e acima do quadril)
    const avgShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const avgHipY = lHip && rHip ? (lHip.y + rHip.y) / 2 : avgShoulderY + 0.5;

    const avgWristY = (lWrist.y + rWrist.y) / 2;
    const isAtChestLevel = avgWristY >= avgShoulderY - 0.05 && avgWristY <= avgHipY + 0.1;

    // Punhos próximos um do outro (< 0.7x a largura dos ombros)
    const isMatch = spanRatio <= 0.7 && isAtChestLevel;
    const progress = Math.min(1.0, Math.max(0, (1.2 - spanRatio) / 0.8));
    const confidence = Math.min(
      lShoulder.visibility ?? 1.0,
      rShoulder.visibility ?? 1.0,
      lWrist.visibility ?? 1.0,
      rWrist.visibility ?? 1.0
    );

    return {
      isMatch,
      confidence,
      progress,
      metrics: { spanRatio, wristSpan, shoulderSpan },
    };
  },
};

export const BUILTIN_MOVEMENT_RULES: MovementRule[] = [
  RightArmRaiseRule,
  LeftArmRaiseRule,
  BothArmsRaiseRule,
  OpenArmsRule,
  CloseArmsRule,
];
