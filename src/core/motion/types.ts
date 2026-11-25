import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type StandardMovementId =
  | 'RIGHT_ARM_RAISE'
  | 'LEFT_ARM_RAISE'
  | 'BOTH_ARMS_RAISE'
  | 'OPEN_ARMS'
  | 'CLOSE_ARMS';

export type MovementState =
  | 'IDLE'        // Paciente em repouso
  | 'STARTING'    // Debounce: detectado, aguardando confirmação de estabilidade
  | 'ACTIVE'      // Postura confirmada e em execução
  | 'COMPLETED'   // Pico atingido e repetição registrada
  | 'COOLDOWN';   // Aguardando retorno à posição neutra para destravar nova contagem

export interface MovementEvaluation {
  isMatch: boolean;
  confidence: number;
  progress: number; // 0.0 a 1.0 (percentual de execução do movimento)
  metrics?: Record<string, number>;
}

export interface MovementRule {
  id: string;
  name: string;
  description: string;
  minConfidence?: number;
  evaluate: (landmarks: NormalizedLandmark[]) => MovementEvaluation;
}

export interface MovementStatus {
  ruleId: string;
  name: string;
  state: MovementState;
  repetitionCount: number;
  progress: number;
  confidence: number;
  isMatch: boolean;
  lastCompletedTimestamp?: number;
}

export interface MotionDetectorOptions {
  debounceFrames?: number; // Quadros consecutivos para confirmar início (padrão: 3)
  cooldownFrames?: number; // Quadros de repouso para permitir nova contagem (padrão: 4)
  minConfidence?: number;  // Confiança mínima dos landmarks (padrão: 0.4)
  onRepetition?: (movementId: string, count: number, status: MovementStatus) => void;
  onStateChange?: (movementId: string, fromState: MovementState, toState: MovementState) => void;
}

export interface MotionDetectionSnapshot {
  timestamp: number;
  activeMovementId: string | null;
  movements: Record<string, MovementStatus>;
}
