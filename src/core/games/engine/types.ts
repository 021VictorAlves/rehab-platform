import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { SessionBiomechanicsSummary } from '../../tracking/BiomechanicsSessionCollector';

export type GameStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED';

export type BallMotionMode = 'static' | 'moving';
export type BallSpeed = 'slow' | 'normal' | 'fast';
export type SoccerRole = 'goalkeeper' | 'kicker';
export type GameMechanic = 'reach' | 'hold' | 'trace' | 'go_nogo';

export interface TraceWaypoint {
  x: number;
  y: number;
  reached: boolean;
}

export interface GameSpecification {
  game: 'ReachStars' | 'TargetTouch' | string;
  targets: number;
  duration: number; // Em segundos
  movements: string[]; // ex: ["right_arm_up", "right_foot_kick"]
  difficulty?: 'easy' | 'medium' | 'hard';
  targetType?: 'star' | 'bubble' | 'orb' | 'fruit' | 'gem' | 'butterfly' | 'soccer' | string;
  margin?: number; // Margem de colisão configurável (ex: 0.028)
  spawnGraceMs?: number; // Tempo mínimo antes de o alvo poder pontuar após surgir
  hitCooldownMs?: number; // Cooldown global entre pontuações consecutivas
  requiredHitFrames?: number; // Frames consecutivos de confirmação dentro do alvo
  posture?: 'standing' | 'sitting' | 'em_pe' | 'sentado' | string;
  bodySegment?: 'upper_limbs' | 'lower_limbs' | 'full_body' | 'bracos' | 'pernas' | 'misto' | string;
  /** Regra automática de código: jogos de membro superior com 1 mão por alvo nunca exigem a outra mão levantada */
  requireOppositeHandRaised?: boolean;
  /** Mecânica terapêutica do alvo ('reach' padrão | 'hold' isometria | 'trace' trajeto | 'go_nogo' cognitivo) */
  mechanic?: GameMechanic;
  /** Tempo de sustentação isométrica em ms (quando mechanic === 'hold') */
  holdDurationMs?: number;
  /** Ativa Dificuldade Adaptativa em Tempo Real (DDA) */
  enableAdaptiveDifficulty?: boolean;
  /** Modo opcional de dinâmica da bola no Futebol Terapêutico ('static' padrão | 'moving' com trajetórias e animações) */
  ballMotionMode?: BallMotionMode;
  /** Velocidade da bola no modo em movimento ('slow' | 'normal' | 'fast') */
  ballSpeed?: BallSpeed;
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
  targetSegment?: 'upper' | 'lower' | 'any';
  wrongHitFlash?: number; // 0.0 a 1.0 para feedback visual de membro incorreto
  armedAt?: number; // Timestamp mínimo em que o alvo passa a aceitar colisão válida
  blockedUntilCleared?: boolean; // Anti-camping: exige saída do membro se surgiu já sobreposto
  hitConfirmFrames?: number; // Frames consecutivos válidos acumulados dentro do alvo
  mechanic?: GameMechanic;
  holdDurationMs?: number;
  holdAccumulatedMs?: number;
  holdProgress?: number; // 0.0 a 1.0
  isNoGo?: boolean;
  expiresAt?: number;
  traceWaypoints?: TraceWaypoint[];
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

export interface WrongLimbAttemptEvent {
  target: DynamicTarget;
  attemptedLimb: 'left_hand' | 'right_hand' | 'left_foot' | 'right_foot' | string;
  expectedLimbLabel: string;
  hitPoint: { x: number; y: number };
  timestamp: number;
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
  wrongLimbAttempts?: number;
  ddaLevel?: number;
  noGoInhibitions?: number;
  noGoErrors?: number;
}

export interface GameCompletionSummary {
  spec: GameSpecification;
  completedAt: string;
  metrics: RuntimeMetrics;
  completedGoal: boolean;
  performanceGrade: 'S' | 'A' | 'B' | 'C';
  biomechanics?: SessionBiomechanicsSummary;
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

export interface SpawnContext {
  landmarks?: NormalizedLandmark[];
  lastHitPoint?: { x: number; y: number } | null;
  avoidLimbs?: Array<{ x: number; y: number }>;
  spawnIndex?: number;
  romBoundsOverride?: { minX: number; maxX: number; minY: number; maxY: number };
  ddaRadiusMultiplier?: number;
  ddaBoundsExpansion?: number;
}

export interface TargetSpawnStrategy {
  spawn(
    spec: GameSpecification,
    existingTargets: DynamicTarget[],
    timestamp: number,
    context?: SpawnContext
  ): DynamicTarget;
}

export interface MovementValidationResult {
  hasHit: boolean;
  hitPoint?: { x: number; y: number };
  distance?: number;
  handType?: 'left_hand' | 'right_hand' | 'left_foot' | 'right_foot' | string;
  isCorrectLimb: boolean;
  wrongLimbHit?: boolean;
  expectedLimbLabel?: string;
}

export interface MovementRuleStrategy {
  validate(
    target: DynamicTarget,
    landmarks: NormalizedLandmark[],
    collisionMargin: number
  ): MovementValidationResult;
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
  onGamePause?(timestampMs: number): void;
  onGameResume?(timestampMs: number): void;
  onTargetSpawned?(target: DynamicTarget): void;
  onTargetHit?(event: TargetHitEvent, scoreResult: ScoreResult): void;
  onWrongLimbAttempt?(event: WrongLimbAttemptEvent): void;
  onScoreUpdated?(totalScore: number, pointsAdded: number, combo: number): void;
  onMetricsUpdated?(metrics: RuntimeMetrics): void;
  onTrunkCompensation?(tiltDeg: number, timestampMs: number): void;
  onNoGoError?(target: DynamicTarget, timestampMs: number): void;
  onNoGoInhibited?(target: DynamicTarget, bonusPoints: number, timestampMs: number): void;
  onGameComplete?(summary: GameCompletionSummary): void;
}
