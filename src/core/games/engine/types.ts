import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type GameStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED';

export interface GameSpecification {
  game: 'ReachStars' | 'TargetTouch' | string;
  targets: number;
  duration: number; // Em segundos
  movements: string[]; // ex: ["right_arm_up", "right_foot_kick"]
  difficulty?: 'easy' | 'medium' | 'hard';
  targetType?: 'star' | 'bubble' | 'orb' | 'fruit' | 'gem' | 'butterfly' | 'soccer' | string;
  margin?: number; // Margem de colisão configurável (ex: 0.04)
  posture?: 'standing' | 'sitting' | 'em_pe' | 'sentado' | string;
  bodySegment?: 'upper_limbs' | 'lower_limbs' | 'full_body' | 'bracos' | 'pernas' | 'misto' | string;
  // Propriedades de Gameterapia, Cenários e Imagens de Fundo
  scenarioId?: 'ocean' | 'forest' | 'space' | 'sunset' | 'crystals' | 'soccer' | 'custom' | string;
  scenarioName?: string;
  backgroundUrl?: string; // Caminho da imagem local (/backgrounds/...) ou Data URL
  backgroundOpacity?: number; // 0.0 a 1.0
  cameraOpacity?: number; // 0.2 a 1.0 (para mesclar visão do paciente com o cenário)
  description?: string;
}

export interface DynamicTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
  type: string;
  points: number;
  spawnTime: number;
  active: boolean;
  pulsePhase: number;
  targetLimb?: 'right' | 'left' | 'both';
  customData?: Record<string, unknown>;
}

export interface TargetHitEvent {
  target: DynamicTarget;
  hitPoint: { x: number; y: number };
  handType: 'left_hand' | 'right_hand' | 'left_foot' | 'right_foot' | string;
  timestamp: number;
  reactionTimeMs: number;
  isCorrectLimb: boolean;
}

export interface ScoreResult {
  pointsAdded: number;
  totalScore: number;
  comboCount: number;
  multiplier: number;
}

export interface RuntimeMetrics {
  score: number;
  targetsHit: number;
  targetsRemaining: number;
  totalAttempts: number;
  accuracyPercentage: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  averageReactionTimeMs: number;
  fastestHitMs: number;
  currentCombo: number;
  maxCombo: number;
  rightLimbHits: number;
  leftLimbHits: number;
}

export interface GameCompletionSummary {
  spec: GameSpecification;
  completedAt: string;
  metrics: RuntimeMetrics;
  completedGoal: boolean;
  performanceGrade: 'S' | 'A' | 'B' | 'C';
}

export interface RuntimeStateSnapshot {
  status: GameStatus;
  metrics: RuntimeMetrics;
  activeTargets: DynamicTarget[];
  particlesCount: number;
}

// ==========================================
// INTERFACES DO PADRÃO STRATEGY
// ==========================================

export interface TargetSpawnStrategy {
  spawn(spec: GameSpecification, existingTargets: DynamicTarget[], timestamp: number): DynamicTarget;
}

export interface MovementRuleStrategy {
  validate(
    target: DynamicTarget,
    landmarks: NormalizedLandmark[],
    collisionMargin: number
  ): { hasHit: boolean; hitPoint?: { x: number; y: number }; handType?: 'left_hand' | 'right_hand' | 'left_foot' | 'right_foot' | string; isCorrectLimb: boolean };
}

export interface ScoringStrategy {
  calculate(
    event: TargetHitEvent,
    currentScore: number,
    currentCombo: number,
    lastHitTime: number
  ): ScoreResult;
}

export interface CompletionStrategy {
  isCompleted(
    metrics: RuntimeMetrics,
    spec: GameSpecification
  ): { completed: boolean; goalAchieved: boolean };
}

// ==========================================
// INTERFACES DO PADRÃO OBSERVER
// ==========================================

export interface GameObserver {
  onGameStart?(state: RuntimeStateSnapshot): void;
  onTargetSpawned?(target: DynamicTarget): void;
  onTargetHit?(event: TargetHitEvent, scoreResult: ScoreResult): void;
  onScoreUpdated?(totalScore: number, pointsAdded: number, combo: number): void;
  onMetricsUpdated?(metrics: RuntimeMetrics): void;
  onGameComplete?(summary: GameCompletionSummary): void;
}
