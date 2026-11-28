import type { SessionBiomechanicsSummary } from '../../tracking/BiomechanicsSessionCollector';

export type GameState = 'IDLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type HandType = 'left_hand' | 'right_hand';

export type TargetLimbMode = 'both' | 'right' | 'left' | 'alternate';

export type StarType = 'standard' | 'golden' | 'bonus';

export interface StarData {
  id: string;
  x: number;          // Coordenada normalizada X (0.0 a 1.0)
  y: number;          // Coordenada normalizada Y (0.0 a 1.0)
  radius: number;     // Raio de colisão normalizado
  points: number;     // Valor em pontos
  spawnTime: number;  // Timestamp de surgimento
  collected: boolean;
  isCollecting?: boolean;
  collectProgress?: number;
  collectedBy?: HandType;
  collectedAt?: number;
  starType: StarType;
  targetLimb?: 'right' | 'left' | 'both';
  pulsePhase: number;
}

export interface HandPoint {
  x: number;
  y: number;
  confidence: number;
  type: HandType;
  landmarkId?: number;
}

export interface HandCoordinates {
  type: HandType;
  wrist: { x: number; y: number; confidence: number };
  index?: { x: number; y: number; confidence: number };
  thumb?: { x: number; y: number; confidence: number };
  pinky?: { x: number; y: number; confidence: number };
  center: { x: number; y: number }; // Centroide da mão/palma
  keyPoints: Array<{ x: number; y: number }>;
  radius: number; // Raio efetivo da mão
  confidence: number;
}

export interface CollisionResult {
  hasCollided: boolean;
  handType?: HandType;
  distance: number;
  touchPoint?: { x: number; y: number };
  collisionThreshold?: number;
  margin?: number;
  proximityPercentage?: number; // 0% (longe) a 100% (em contato)
}

export interface ScoreEvent {
  pointsAdded: number;
  totalScore: number;
  comboCount: number;
  multiplier: number;
  reactionTimeMs: number;
  hand: HandType;
  touchPoint?: { x: number; y: number };
}

export interface GameMetrics {
  score: number;
  elapsedTimeMs: number;
  elapsedSeconds: number;
  accuracyPercentage: number;   // Precisão: (acertos / tentativas) * 100
  totalAttempts: number;
  successfulHits: number;
  starsCollected: number;
  leftHandHits: number;
  rightHandHits: number;
  averageReactionTimeMs: number; // Tempo médio de alcance
  fastestHitMs: number;
  maxCombo: number;
  currentCombo: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  rotation?: number;
  vRot?: number;
}

export interface Shockwave {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  alpha: number;
  scale: number;
  life: number;
  maxLife: number;
}

export interface CollisionConfig {
  margin: number;              // Margem de tolerância adicional (ex: 0.0 a 0.08)
  handRadius: number;          // Raio base da mão (ex: 0.045)
  minConfidence: number;       // Confiança mínima do landmark (ex: 0.4)
  useMultiPoint: boolean;      // Checa múltiplos pontos da mão ou apenas centroide
}

export interface GameEngineConfig {
  gameMode?: 'FREE_PLAY' | 'TIMED' | 'TARGET_COUNT';
  targetLimbMode?: TargetLimbMode; // 'both' | 'right' | 'left' | 'alternate' (bloqueio estrito de lateralidade)
  timeLimitSeconds?: number;     // Para modo TIMED (padrão: 60s)
  targetStarCount?: number;      // Para modo TARGET_COUNT (padrão: 20)
  starRadius?: number;           // Raio normalizado da estrela (padrão: 0.065)
  handRadius?: number;           // Raio de colisão da mão (padrão: 0.032)
  collisionMargin?: number;      // Margem adicional de tolerância de colisão (padrão: 0.028)
  spawnGraceMs?: number;         // Carência mínima após o spawn antes de pontuar (padrão: 450ms)
  hitCooldownMs?: number;        // Intervalo mínimo global entre pontuações consecutivas (padrão: 450ms)
  requiredHitFrames?: number;    // Frames consecutivos necessários dentro do alvo (padrão: 2)
  maxSimultaneousStars?: number; // Estrelas simultâneas na tela (padrão: 1 ou 2)
  minReachX?: number;            // Limite mínimo X da zona de alcance (padrão: 0.15)
  maxReachX?: number;            // Limite máximo X da zona de alcance (padrão: 0.85)
  minReachY?: number;            // Limite mínimo Y da zona de alcance (padrão: 0.15)
  maxReachY?: number;            // Limite máximo Y da zona de alcance (padrão: 0.70)
  enableVisualProximity?: boolean; // Linha de energia/proximidade da mão até a estrela
  soundEnabled?: boolean;        // Efeitos sonoros ativados
  soundVolume?: number;          // Volume do áudio (0.0 a 1.0)
  onScoreEvent?: (event: ScoreEvent) => void;
  onStarCollected?: (star: StarData, hand: HandType) => void;
  onWrongHandAttempt?: (expectedLimb: 'right' | 'left', attemptedHand: HandType) => void;
  onStateChange?: (state: GameState) => void;
  onGameOver?: (summary: GameSummary) => void;
}

export interface GameStateSnapshot {
  state: GameState;
  metrics: GameMetrics;
  activeStars: StarData[];
  particlesCount: number;
  shockwavesCount: number;
  remainingTimeSeconds?: number;
}

export interface GameSummary {
  metrics: GameMetrics;
  completedAt: string;
  durationFormatted: string;
  performanceGrade: 'S' | 'A' | 'B' | 'C';
  biomechanics?: SessionBiomechanicsSummary;
}
