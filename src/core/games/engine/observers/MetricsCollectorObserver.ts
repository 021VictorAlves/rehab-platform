import type { SessionBiomechanicsSummary } from '../../../tracking/BiomechanicsSessionCollector';
import type {
  DynamicTarget,
  GameCompletionSummary,
  GameObserver,
  GameSpecification,
  RuntimeMetrics,
  ScoreResult,
  TargetHitEvent,
  WrongLimbAttemptEvent,
} from '../types';

export class MetricsCollectorObserver implements GameObserver {
  private score = 0;
  private targetsHit = 0;
  private totalAttempts = 0;
  private wrongLimbAttempts = 0;
  private noGoInhibitions = 0;
  private noGoErrors = 0;
  private ddaLevel = 0;
  private currentCombo = 0;
  private maxCombo = 0;
  private rightLimbHits = 0;
  private leftLimbHits = 0;
  private reactionTimesMs: number[] = [];
  private fastestHitMs = Infinity;
  private startTime = 0;
  private endTime = 0;
  private pausedAt = 0;
  private totalPausedMs = 0;
  private targetCount = 20;
  private durationSeconds = 300;

  constructor(targetCount = 20, durationSeconds = 300) {
    this.targetCount = targetCount;
    this.durationSeconds = durationSeconds;
    this.startTime = Date.now();
  }

  public onGameStart(): void {
    this.startTime = Date.now();
    this.endTime = 0;
    this.pausedAt = 0;
    this.totalPausedMs = 0;
    this.score = 0;
    this.targetsHit = 0;
    this.totalAttempts = 0;
    this.wrongLimbAttempts = 0;
    this.noGoInhibitions = 0;
    this.noGoErrors = 0;
    this.ddaLevel = 0;
    this.currentCombo = 0;
    this.maxCombo = 0;
    this.rightLimbHits = 0;
    this.leftLimbHits = 0;
    this.reactionTimesMs = [];
    this.fastestHitMs = Infinity;
  }

  public onGamePause(timestampMs: number = Date.now()): void {
    if (this.pausedAt === 0 && this.endTime === 0) {
      this.pausedAt = timestampMs;
    }
  }

  public onGameResume(timestampMs: number = Date.now()): void {
    if (this.pausedAt > 0) {
      this.totalPausedMs += Math.max(0, timestampMs - this.pausedAt);
      this.pausedAt = 0;
    }
  }

  public registerAttempt(): void {
    this.totalAttempts++;
  }

  public onWrongLimbAttempt(_event: WrongLimbAttemptEvent): void {
    this.wrongLimbAttempts++;
    this.totalAttempts++;
    this.currentCombo = 0;
  }

  public onNoGoError(_target: DynamicTarget, _timestampMs: number): void {
    this.noGoErrors++;
    this.totalAttempts++;
    this.currentCombo = 0;
  }

  public onNoGoInhibited(_target: DynamicTarget, bonusPoints: number, _timestampMs: number): void {
    this.noGoInhibitions++;
    this.score += Math.max(0, bonusPoints);
  }

  public setDdaLevel(level: number): void {
    this.ddaLevel = level;
  }

  public onTargetHit(event: TargetHitEvent, scoreResult: ScoreResult): void {
    this.targetsHit++;
    this.totalAttempts++;
    this.score = scoreResult.totalScore;
    this.currentCombo = scoreResult.comboCount;
    if (this.currentCombo > this.maxCombo) {
      this.maxCombo = this.currentCombo;
    }

    if (event.handType === 'right_hand' || event.handType === 'right_foot' || event.handType?.includes('right')) {
      this.rightLimbHits++;
    } else {
      this.leftLimbHits++;
    }

    if (event.reactionTimeMs > 0) {
      this.reactionTimesMs.push(event.reactionTimeMs);
      if (event.reactionTimeMs < this.fastestHitMs) {
        this.fastestHitMs = event.reactionTimeMs;
      }
    }
  }

  public onScoreUpdated(totalScore: number, _pointsAdded: number, combo: number): void {
    this.score = totalScore;
    this.currentCombo = combo;
    if (this.currentCombo > this.maxCombo) {
      this.maxCombo = this.currentCombo;
    }
  }

  public onGameComplete(summaryOrTimestamp?: GameCompletionSummary | number): void {
    if (this.endTime > 0) return;
    const timestampMs = typeof summaryOrTimestamp === 'number' ? summaryOrTimestamp : Date.now();
    if (this.pausedAt > 0) {
      this.totalPausedMs += Math.max(0, timestampMs - this.pausedAt);
      this.pausedAt = 0;
    }
    this.endTime = timestampMs;
  }

  public getMetrics(now: number = Date.now()): RuntimeMetrics {
    const effectiveEnd =
      this.endTime > 0 ? this.endTime : this.pausedAt > 0 ? this.pausedAt : now;
    const activeElapsedMs = Math.max(0, effectiveEnd - this.startTime - this.totalPausedMs);

    const elapsedSeconds =
      this.endTime > 0
        ? Math.max(1, Math.round(activeElapsedMs / 1000))
        : Math.max(0, Math.round(activeElapsedMs / 1000));

    const remainingSeconds = Math.max(0, this.durationSeconds - elapsedSeconds);
    const accuracy = this.totalAttempts > 0
      ? Math.min(100, Math.round((this.targetsHit / this.totalAttempts) * 100))
      : 0;

    const avgReactionTime = this.reactionTimesMs.length > 0
      ? Math.round(this.reactionTimesMs.reduce((a, b) => a + b, 0) / this.reactionTimesMs.length)
      : 0;

    return {
      score: this.score,
      targetsHit: this.targetsHit,
      targetsRemaining: Math.max(0, this.targetCount - this.targetsHit),
      totalAttempts: this.totalAttempts,
      accuracyPercentage: accuracy,
      elapsedSeconds,
      remainingSeconds,
      averageReactionTimeMs: avgReactionTime,
      fastestHitMs: Number.isFinite(this.fastestHitMs) ? this.fastestHitMs : 0,
      currentCombo: this.currentCombo,
      maxCombo: this.maxCombo,
      rightLimbHits: this.rightLimbHits,
      leftLimbHits: this.leftLimbHits,
      wrongLimbAttempts: this.wrongLimbAttempts,
      ddaLevel: this.ddaLevel,
      noGoInhibitions: this.noGoInhibitions,
      noGoErrors: this.noGoErrors,
    };
  }

  public getSummary(
    spec: GameSpecification,
    biomechanics?: SessionBiomechanicsSummary
  ): GameCompletionSummary {
    const metrics = this.getMetrics();
    const completedGoal = metrics.targetsHit >= spec.targets;

    let performanceGrade: 'S' | 'A' | 'B' | 'C' = 'C';
    if (metrics.targetsHit > 0) {
      if (metrics.accuracyPercentage >= 90 && completedGoal && metrics.averageReactionTimeMs <= 2000) {
        performanceGrade = 'S';
      } else if (metrics.accuracyPercentage >= 80 && completedGoal) {
        performanceGrade = 'A';
      } else if (metrics.accuracyPercentage >= 65 || completedGoal) {
        performanceGrade = 'B';
      }
    }

    return {
      spec,
      completedAt: new Date().toISOString(),
      metrics,
      completedGoal,
      performanceGrade,
      ...(biomechanics ? { biomechanics } : {}),
    };
  }
}
