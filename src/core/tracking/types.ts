export interface RepetitionRecord {
  id: string;
  repetitionNumber: number;
  exerciseId: string;
  exerciseName: string;
  startTime: number;        // Timestamp epoch ms de início do movimento
  endTime: number;          // Timestamp epoch ms de retorno ao repouso
  durationMs: number;       // Duração da repetição em milissegundos
  durationSeconds: number;  // Duração em segundos formatada
  baselineValue: number;    // Ponto de partida (graus ou posição neutra)
  peakValue: number;        // Ponto de amplitude máxima atingido
  amplitude: number;        // Amplitude de Movimento (ROM - Range of Motion)
  averageVelocity: number;  // Velocidade média (°/s ou un/s)
  peakVelocity: number;     // Velocidade de pico (°/s ou un/s)
  smoothnessScore: number;  // Índice de fluidez motora (0 a 100, avalia tremor/ataxia)
  completedAt: string;      // Horário legível ISO 8601 (ex: "2026-10-02T21:00:00.000Z")
}

export interface RealtimeExerciseMetrics {
  currentValue: number;
  currentVelocity: number;
  currentPhase: 'REST' | 'ECCENTRIC' | 'CONCENTRIC' | 'PEAK' | 'RETURNING';
  currentRepProgress: number; // 0.0 a 1.0
  repetitionCount: number;
  lastRepetition: RepetitionRecord | null;
  currentAmplitude: number;
  sessionElapsedMs: number;
}

export interface SessionMetricsSummary {
  totalRepetitions: number;
  totalDurationMs: number;
  averageRepDurationMs: number;
  averageAmplitude: number;    // Amplitude média (ROM médio)
  peakAmplitude: number;       // Maior amplitude atingida na sessão
  minAmplitude: number;
  averageVelocity: number;     // Velocidade média global (°/s)
  peakVelocity: number;        // Velocidade máxima registrada
  cadenceRpm: number;          // Cadência (repetições por minuto)
  smoothnessAverage: number;   // Avaliação de fluidez / controle neuromuscular
  fatigueIndex: number;        // Queda percentual de amplitude entre primeiras e últimas reps
}

export interface SessionRecord {
  id: string;
  exerciseId: string;
  exerciseName: string;
  startedAt: number;
  completedAt: number;
  totalDurationMs: number;
  totalRepetitions: number;
  repetitions: RepetitionRecord[];
  summary: SessionMetricsSummary;
  patientNotes?: string;
}

export interface ExerciseTrendSummary {
  exerciseId: string;
  totalSessions: number;
  totalRepetitions: number;
  romProgressionPercentage: number;     // Ganho percentual de amplitude histórico
  velocityProgressionPercentage: number; // Ganho percentual de velocidade (combate à bradicinesia)
  bestRom: number;
  lastSessionDate: string;
}

export interface ExerciseTrackerConfig {
  exerciseId: string;
  exerciseName: string;
  minRomThreshold?: number;     // Amplitude mínima para validar repetição (ex: 35 graus)
  restThreshold?: number;       // Limiar para considerar repouso
  direction?: 'INCREASING' | 'DECREASING'; // Se o exercício aumenta valor (flexão) ou diminui
  unit?: 'DEGREES' | 'PERCENT' | 'METERS';
}
