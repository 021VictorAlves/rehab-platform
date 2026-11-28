import type { HandType, GameMetrics, ScoreEvent } from './types';
import type { Star } from './Star';

export class ScoreSystem {
  private score: number = 0;
  private totalAttempts: number = 0;
  private successfulHits: number = 0;
  private starsCollected: number = 0;
  private leftHandHits: number = 0;
  private rightHandHits: number = 0;

  private currentCombo: number = 0;
  private maxCombo: number = 0;
  private lastHitTime: number = 0;
  private comboTimeoutMs: number = 4000; // 4 segundos para manter o combo ativo

  private reactionTimes: number[] = [];
  private fastestHitMs: number = Infinity;

  private gameStartTime: number = 0;
  private gameEndTime: number = 0;
  private pausedAt: number = 0;
  private totalPausedMs: number = 0;

  constructor() {
    this.reset();
  }

  public start(startTime = performance.now()): void {
    this.gameStartTime = startTime;
    this.pausedAt = 0;
    this.totalPausedMs = 0;
  }

  public pause(now = performance.now()): void {
    if (this.pausedAt === 0 && this.gameEndTime === 0) {
      this.pausedAt = now;
    }
  }

  public resume(now = performance.now()): void {
    if (this.pausedAt > 0) {
      this.totalPausedMs += Math.max(0, now - this.pausedAt);
      this.pausedAt = 0;
    }
  }

  public reset(startTime = performance.now()): void {
    this.score = 0;
    this.totalAttempts = 0;
    this.successfulHits = 0;
    this.starsCollected = 0;
    this.leftHandHits = 0;
    this.rightHandHits = 0;
    this.currentCombo = 0;
    this.maxCombo = 0;
    this.lastHitTime = 0;
    this.reactionTimes = [];
    this.fastestHitMs = Infinity;
    this.gameStartTime = startTime;
    this.gameEndTime = 0;
    this.pausedAt = 0;
    this.totalPausedMs = 0;
  }

  /**
   * Registra o toque bem-sucedido na estrela, computando pontuação com combo e tempo de alcance
   */
  public recordHit(
    star: Star,
    hand: HandType,
    hitTime: number = performance.now()
  ): ScoreEvent {
    this.totalAttempts += 1;
    this.successfulHits += 1;
    this.starsCollected += 1;

    if (hand === 'left_hand') {
      this.leftHandHits += 1;
    } else {
      this.rightHandHits += 1;
    }

    // 1. Atualização do Combo
    if (this.lastHitTime > 0 && hitTime - this.lastHitTime <= this.comboTimeoutMs) {
      this.currentCombo += 1;
    } else {
      this.currentCombo = 1;
    }
    this.lastHitTime = hitTime;

    if (this.currentCombo > this.maxCombo) {
      this.maxCombo = this.currentCombo;
    }

    // 2. Multiplicador de Combo Terapêutico
    let multiplier = 1.0;
    if (this.currentCombo >= 10) multiplier = 2.5;
    else if (this.currentCombo >= 6) multiplier = 2.0;
    else if (this.currentCombo >= 3) multiplier = 1.5;

    // 3. Tempo de Alcance / Reação (surgimento da estrela até o toque)
    const reactionTimeMs = Math.max(100, Math.round(hitTime - star.spawnTime));
    this.reactionTimes.push(reactionTimeMs);
    if (reactionTimeMs < this.fastestHitMs) {
      this.fastestHitMs = reactionTimeMs;
    }

    // 4. Bônus de Velocidade Motora (reação rápida estimula reflexos neurológicos)
    let speedBonus = 0;
    if (reactionTimeMs <= 1500) speedBonus = 10;
    else if (reactionTimeMs <= 2500) speedBonus = 5;

    // Cálculo final de pontos da estrela
    const pointsAdded = Math.round(star.points * multiplier + speedBonus);
    this.score += pointsAdded;

    return {
      pointsAdded,
      totalScore: this.score,
      comboCount: this.currentCombo,
      multiplier,
      reactionTimeMs,
      hand,
    };
  }

  /**
   * Registra uma tentativa de alcance frustrada (quando a mão tenta alcançar mas falha)
   */
  public recordMiss(): void {
    this.totalAttempts += 1;
    this.currentCombo = 0; // Quebra o combo
  }

  public getScore(): number {
    return this.score;
  }

  public getAccuracy(): number {
    if (this.totalAttempts === 0) return 100;
    return Math.round((this.successfulHits / this.totalAttempts) * 1000) / 10;
  }

  public getMetrics(currentTime = performance.now()): GameMetrics {
    const effectiveEnd =
      this.gameEndTime > 0
        ? this.gameEndTime
        : this.pausedAt > 0
          ? this.pausedAt
          : currentTime;
    const elapsedMs = Math.max(0, Math.round(effectiveEnd - this.gameStartTime - this.totalPausedMs));
    const elapsedSeconds = Math.round((elapsedMs / 1000) * 10) / 10;

    const totalReaction = this.reactionTimes.reduce((acc, t) => acc + t, 0);
    const averageReactionTimeMs =
      this.reactionTimes.length > 0 ? Math.round(totalReaction / this.reactionTimes.length) : 0;

    return {
      score: this.score,
      elapsedTimeMs: elapsedMs,
      elapsedSeconds,
      accuracyPercentage: this.getAccuracy(),
      totalAttempts: this.totalAttempts,
      successfulHits: this.successfulHits,
      starsCollected: this.starsCollected,
      leftHandHits: this.leftHandHits,
      rightHandHits: this.rightHandHits,
      averageReactionTimeMs,
      fastestHitMs: this.fastestHitMs === Infinity ? 0 : this.fastestHitMs,
      maxCombo: this.maxCombo,
      currentCombo: this.currentCombo,
    };
  }

  public finish(endTime = performance.now()): void {
    if (this.pausedAt > 0) {
      this.totalPausedMs += Math.max(0, endTime - this.pausedAt);
      this.pausedAt = 0;
    }
    this.gameEndTime = endTime;
  }
}
