import type { GameSpecification } from '../games/engine/types';
import type { SessionBiomechanicsSummary } from '../tracking/BiomechanicsSessionCollector';

export interface ExerciseEntity {
  id: string;
  name: string;
  description: string;
  category: 'UPPER_LIMB' | 'POSTURE' | 'GAMIFIED' | 'FULL_BODY';
  targetJoint: string;
  minRomThreshold?: number;
  active: boolean;
  createdAt: number;
  gameSpec?: GameSpecification;
}

export interface SessionEntity {
  id: string;
  exerciseId: string;
  exerciseName: string;
  startedAt: number;
  completedAt: number;
  durationSeconds: number;
  totalRepetitions: number;
  accuracyPercentage?: number;
  score?: number;
  targetsHit?: number;
  totalTargets?: number;
  completedGoal?: boolean;
  leftLimbHits?: number;
  rightLimbHits?: number;
  averageReactionTimeMs?: number;
  fastestHitMs?: number;
  maxCombo?: number;
  performanceGrade?: 'S' | 'A' | 'B' | 'C';
  biomechanics?: SessionBiomechanicsSummary;
  notes?: string;
  patientId?: string;
  syncStatus?: 'SYNCED' | 'LOCAL';
}

export interface MetricEntity {
  id: string;
  sessionId: string;
  exerciseId: string;
  timestamp: number;
  repetitionNumber: number;
  amplitude: number;           // Graus ou unidade
  averageVelocity: number;     // °/s
  peakVelocity: number;        // °/s
  smoothnessScore: number;     // 0 a 100
  accuracyPercentage: number;  // 0 a 100
}

export interface ScoreEntity {
  id: string;
  sessionId?: string;
  gameType: 'REACH_STARS' | 'EXERCISE_SESSION';
  score: number;
  starsCollected: number;
  accuracyPercentage: number;
  averageReactionTimeMs: number;
  fastestHitMs?: number;
  leftHandHits: number;
  rightHandHits: number;
  maxCombo: number;
  timestamp: number;
}

export type StoreName = 'exercises' | 'sessions' | 'metrics' | 'scores';

export interface DatabaseExportData {
  version: number;
  exportedAt: string;
  exercises: ExerciseEntity[];
  sessions: SessionEntity[];
  metrics: MetricEntity[];
  scores: ScoreEntity[];
}
