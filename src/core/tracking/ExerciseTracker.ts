import type {
  ExerciseTrackerConfig,
  RealtimeExerciseMetrics,
  RepetitionRecord,
  SessionMetricsSummary,
  SessionRecord,
} from './types';

type MovementPhase = 'REST' | 'CONCENTRIC' | 'PEAK' | 'RETURNING';

export class ExerciseTracker {
  private config: ExerciseTrackerConfig;
  private sessionStartTime: number = 0;
  private sessionEndTime: number = 0;
  private repetitions: RepetitionRecord[] = [];

  // Estado da repetição em andamento
  private phase: MovementPhase = 'REST';
  private repStartTime: number = 0;
  private repBaselineValue: number = 0;
  private repPeakValue: number = 0;
  private repPeakVelocity: number = 0;
  private lastValue: number = 0;
  private lastTimestamp: number = 0;
  private instantVelocity: number = 0;

  // Análise de fluidez e tremor
  private directionChangeCount: number = 0;
  private lastDerivativeSign: number = 0;
  private totalSamplePoints: number = 0;

  private onRepetitionCallback?: (rep: RepetitionRecord) => void;

  constructor(
    config: ExerciseTrackerConfig,
    onRepetition?: (rep: RepetitionRecord) => void
  ) {
    this.config = {
      minRomThreshold: 25,
      restThreshold: 15,
      direction: 'INCREASING',
      unit: 'DEGREES',
      ...config,
    };
    this.onRepetitionCallback = onRepetition;
    this.sessionStartTime = performance.now();
  }

  public setConfig(newConfig: Partial<ExerciseTrackerConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  public reset(): void {
    this.repetitions = [];
    this.phase = 'REST';
    this.repStartTime = 0;
    this.repBaselineValue = 0;
    this.repPeakValue = 0;
    this.repPeakVelocity = 0;
    this.directionChangeCount = 0;
    this.totalSamplePoints = 0;
    this.lastTimestamp = 0;
    this.lastValue = 0;
    this.sessionStartTime = performance.now();
  }

  public update(
    currentValue: number,
    timestampMs: number = performance.now()
  ): RepetitionRecord | null {
    if (this.lastTimestamp === 0) {
      this.lastTimestamp = timestampMs;
      this.lastValue = currentValue;
      this.repBaselineValue = currentValue;
      this.repPeakValue = currentValue;
      return null;
    }

    const dt = (timestampMs - this.lastTimestamp) / 1000;
    if (dt <= 0) return null;

    // Velocidade instantânea v = |d(valor) / dt|
    const dVal = currentValue - this.lastValue;
    this.instantVelocity = Math.abs(dVal / dt);

    // Contagem de inversões de direção para métrica de fluidez motora
    const currentSign = Math.sign(dVal);
    if (currentSign !== 0 && this.lastDerivativeSign !== 0 && currentSign !== this.lastDerivativeSign) {
      this.directionChangeCount += 1;
    }
    if (currentSign !== 0) {
      this.lastDerivativeSign = currentSign;
    }

    const minRom = this.config.minRomThreshold ?? 25;
    let completedRepetition: RepetitionRecord | null = null;

    switch (this.phase) {
      case 'REST': {
        const displacement = Math.abs(currentValue - this.repBaselineValue);

        // Se o membro se deslocou além do limiar de repouso, inicia fase concêntrica
        if (displacement >= minRom * 0.2) {
          this.phase = 'CONCENTRIC';
          this.repStartTime = this.lastTimestamp;
          this.repPeakValue = currentValue;
          this.repPeakVelocity = this.instantVelocity;
          this.directionChangeCount = 0;
          this.totalSamplePoints = 1;
        } else {
          // Atualiza baseline lentamente para compensar pequenas acomodações posturais
          this.repBaselineValue = currentValue;
        }
        break;
      }

      case 'CONCENTRIC': {
        this.totalSamplePoints += 1;
        if (this.instantVelocity > this.repPeakVelocity) {
          this.repPeakVelocity = this.instantVelocity;
        }

        const currentAmplitude = Math.abs(currentValue - this.repBaselineValue);
        const peakAmplitude = Math.abs(this.repPeakValue - this.repBaselineValue);

        if (currentAmplitude > peakAmplitude) {
          this.repPeakValue = currentValue;
        }

        // Se atingiu a amplitude mínima e o movimento inverteu de sentido (início do retorno)
        const trajectorySign = Math.sign(this.repPeakValue - this.repBaselineValue);
        const currentMovementSign = Math.sign(dVal);

        if (peakAmplitude >= minRom && trajectorySign !== 0 && currentMovementSign === -trajectorySign) {
          this.phase = 'RETURNING';
        }
        break;
      }

      case 'RETURNING': {
        this.totalSamplePoints += 1;
        if (this.instantVelocity > this.repPeakVelocity) {
          this.repPeakVelocity = this.instantVelocity;
        }

        const currentDistanceToBase = Math.abs(currentValue - this.repBaselineValue);
        const restThreshold = this.config.restThreshold ?? minRom * 0.35;

        // Se retornou à vizinhança da posição de repouso, conclui a repetição
        if (currentDistanceToBase <= restThreshold) {
          const repDurationMs = Math.max(200, Math.round(timestampMs - this.repStartTime));
          const repDurationSeconds = Math.round((repDurationMs / 1000) * 100) / 100;
          const amplitude = Math.round(Math.abs(this.repPeakValue - this.repBaselineValue) * 10) / 10;

          const totalTrajectory = amplitude * 2;
          const averageVelocity =
            repDurationSeconds > 0
              ? Math.round((totalTrajectory / repDurationSeconds) * 10) / 10
              : 0;

          const tremorRatio = this.totalSamplePoints > 0 ? this.directionChangeCount / this.totalSamplePoints : 0;
          const smoothnessScore = Math.max(10, Math.min(100, Math.round(100 - tremorRatio * 200)));

          const repNumber = this.repetitions.length + 1;
          const record: RepetitionRecord = {
            id: `rep_${Date.now()}_${repNumber}`,
            repetitionNumber: repNumber,
            exerciseId: this.config.exerciseId,
            exerciseName: this.config.exerciseName,
            startTime: Math.round(this.repStartTime),
            endTime: Math.round(timestampMs),
            durationMs: repDurationMs,
            durationSeconds: repDurationSeconds,
            baselineValue: Math.round(this.repBaselineValue * 10) / 10,
            peakValue: Math.round(this.repPeakValue * 10) / 10,
            amplitude,
            averageVelocity,
            peakVelocity: Math.round(this.repPeakVelocity * 10) / 10,
            smoothnessScore,
            completedAt: new Date(timestampMs).toISOString(),
          };

          this.repetitions.push(record);
          completedRepetition = record;

          if (this.onRepetitionCallback) {
            this.onRepetitionCallback(record);
          }

          // Reseta para novo repouso
          this.phase = 'REST';
          this.repBaselineValue = currentValue;
          this.repPeakValue = currentValue;
          this.directionChangeCount = 0;
          this.totalSamplePoints = 0;
        }
        break;
      }
    }

    this.lastValue = currentValue;
    this.lastTimestamp = timestampMs;

    return completedRepetition;
  }

  public getCurrentMetrics(): RealtimeExerciseMetrics {
    const now = performance.now();
    const currentAmplitude = Math.abs(this.lastValue - this.repBaselineValue);
    const minRom = this.config.minRomThreshold ?? 25;
    const progress = Math.min(1.0, currentAmplitude / minRom);

    return {
      currentValue: Math.round(this.lastValue * 10) / 10,
      currentVelocity: Math.round(this.instantVelocity * 10) / 10,
      currentPhase: this.phase,
      currentRepProgress: Math.round(progress * 100) / 100,
      repetitionCount: this.repetitions.length,
      lastRepetition: this.repetitions[this.repetitions.length - 1] ?? null,
      currentAmplitude: Math.round(currentAmplitude * 10) / 10,
      sessionElapsedMs: Math.round(now - this.sessionStartTime),
    };
  }

  public getRepetitions(): RepetitionRecord[] {
    return [...this.repetitions];
  }

  public finishSession(patientNotes?: string): SessionRecord {
    this.sessionEndTime = performance.now();
    const totalDurationMs = Math.round(this.sessionEndTime - this.sessionStartTime);
    const count = this.repetitions.length;

    let totalAmplitude = 0;
    let peakAmplitude = 0;
    let minAmplitude = count > 0 ? Infinity : 0;
    let totalVelocity = 0;
    let peakVelocity = 0;
    let totalRepDuration = 0;
    let totalSmoothness = 0;

    for (const r of this.repetitions) {
      totalAmplitude += r.amplitude;
      if (r.amplitude > peakAmplitude) peakAmplitude = r.amplitude;
      if (r.amplitude < minAmplitude) minAmplitude = r.amplitude;

      totalVelocity += r.averageVelocity;
      if (r.peakVelocity > peakVelocity) peakVelocity = r.peakVelocity;

      totalRepDuration += r.durationMs;
      totalSmoothness += r.smoothnessScore;
    }

    const averageAmplitude = count > 0 ? Math.round((totalAmplitude / count) * 10) / 10 : 0;
    const averageVelocity = count > 0 ? Math.round((totalVelocity / count) * 10) / 10 : 0;
    const averageRepDurationMs = count > 0 ? Math.round(totalRepDuration / count) : 0;
    const smoothnessAverage = count > 0 ? Math.round(totalSmoothness / count) : 100;

    const minutes = totalDurationMs / 60000;
    const cadenceRpm = minutes > 0 ? Math.round((count / minutes) * 10) / 10 : 0;

    let fatigueIndex = 0;
    if (count >= 4) {
      const firstChunk = this.repetitions.slice(0, 2);
      const lastChunk = this.repetitions.slice(-2);
      const avgFirst = firstChunk.reduce((s, r) => s + r.amplitude, 0) / firstChunk.length;
      const avgLast = lastChunk.reduce((s, r) => s + r.amplitude, 0) / lastChunk.length;
      if (avgFirst > 0) {
        fatigueIndex = Math.round(((avgFirst - avgLast) / avgFirst) * 100);
      }
    }

    const summary: SessionMetricsSummary = {
      totalRepetitions: count,
      totalDurationMs,
      averageRepDurationMs,
      averageAmplitude,
      peakAmplitude,
      minAmplitude: count > 0 ? minAmplitude : 0,
      averageVelocity,
      peakVelocity,
      cadenceRpm,
      smoothnessAverage,
      fatigueIndex,
    };

    return {
      id: `session_${Date.now()}`,
      exerciseId: this.config.exerciseId,
      exerciseName: this.config.exerciseName,
      startedAt: Math.round(this.sessionStartTime),
      completedAt: Math.round(this.sessionEndTime),
      totalDurationMs,
      totalRepetitions: count,
      repetitions: [...this.repetitions],
      summary,
      patientNotes,
    };
  }
}
