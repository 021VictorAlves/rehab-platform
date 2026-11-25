import type {
  GameCompletionSummary,
  GameObserver,
  GameSpecification,
  RuntimeMetrics,
  ScoreResult,
  TargetHitEvent,
} from '../types';

export class MetricsCollectorObserver implements GameObserver {
  private score = 0;
  private targetsHit = 0;
  private totalAttempts = 0;
  private currentCombo = 0;
  private maxCombo = 0;
  private rightLimbHits = 0;
  private leftLimbHits = 0;
  private reactionTimesMs: number[] = [];
  private fastestHitMs = Infinity;
  private startTime = 0;
  private endTime = 0;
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
    this.score = 0;
    this.targetsHit = 0;
    this.totalAttempts = 0;
    this.currentCombo = 0;
    this.maxCombo = 0;
    this.rightLimbHits = 0;
    this.leftLimbHits = 0;
    this.reactionTimesMs = [];
    this.fastestHitMs = Infinity;
  }

  public registerAttempt(): void {
    this.totalAttempts++;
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

  public onGameComplete(): void {
    this.endTime = Date.now();
  }

  public getMetrics(): RuntimeMetrics {
    const elapsedSeconds = this.endTime > 0 
      ? Math.max(1, Math.round((this.endTime - this.startTime) / 1000))
      : Math.max(0, Math.round((Date.now() - this.startTime) / 1000));
    
    const remainingSeconds = Math.max(0, this.durationSeconds - elapsedSeconds);
    const accuracy = this.totalAttempts > 0 
      ? Math.min(100, Math.round((this.targetsHit / this.totalAttempts) * 100))
      : 100;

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
    };
  }

  public getSummary(spec: GameSpecification): GameCompletionSummary {
    const metrics = this.getMetrics();
    const completedGoal = metrics.targetsHit >= spec.targets;

    let performanceGrade: 'S' | 'A' | 'B' | 'C' = 'C';
    if (metrics.accuracyPercentage >= 90 && completedGoal && metrics.averageReactionTimeMs <= 2000) {
      performanceGrade = 'S';
    } else if (metrics.accuracyPercentage >= 80 && completedGoal) {
      performanceGrade = 'A';
    } else if (metrics.accuracyPercentage >= 65 || completedGoal) {
      performanceGrade = 'B';
    }

    return {
      spec,
      completedAt: new Date().toISOString(),
      metrics,
      completedGoal,
      performanceGrade,
    };
  }
}
