export interface AdaptiveDifficultyModifiers {
  level: number;
  radiusMultiplier: number;
  boundsExpansion: number;
  speedMultiplier: number;
}

const MIN_DDA_LEVEL = -2;
const MAX_DDA_LEVEL = 3;
const FAST_HIT_THRESHOLD_MS = 1800;
const SLOW_HIT_THRESHOLD_MS = 4500;

/**
 * Controlador de Dificuldade Adaptativa em Tempo Real (DDA).
 * Ajusta raio do alvo, expansão de alcance e velocidade de forma progressiva e segura:
 * - 3 acertos rápidos consecutivos (< 1800ms) -> sobe 1 nível (+1 até +3)
 * - 2 erros/misses ou alcances lentos (> 4500ms) -> reduz 1 nível (-1 até -2)
 */
export class AdaptiveDifficultyController {
  private level = 0;
  private fastStreak = 0;
  private struggleCount = 0;

  public reset(): void {
    this.level = 0;
    this.fastStreak = 0;
    this.struggleCount = 0;
  }

  public getLevel(): number {
    return this.level;
  }

  public recordHit(reactionTimeMs: number): number {
    if (reactionTimeMs > 0 && reactionTimeMs < FAST_HIT_THRESHOLD_MS) {
      this.fastStreak += 1;
      this.struggleCount = 0;
      if (this.fastStreak >= 3) {
        this.level = Math.min(MAX_DDA_LEVEL, this.level + 1);
        this.fastStreak = 0;
      }
      return this.level;
    }

    if (reactionTimeMs > SLOW_HIT_THRESHOLD_MS) {
      this.fastStreak = 0;
      this.struggleCount += 1;
      if (this.struggleCount >= 2) {
        this.level = Math.max(MIN_DDA_LEVEL, this.level - 1);
        this.struggleCount = 0;
      }
      return this.level;
    }

    this.fastStreak = 0;
    this.struggleCount = Math.max(0, this.struggleCount - 1);
    return this.level;
  }

  public recordErrorOrMiss(): number {
    this.fastStreak = 0;
    this.struggleCount += 1;
    if (this.struggleCount >= 2) {
      this.level = Math.max(MIN_DDA_LEVEL, this.level - 1);
      this.struggleCount = 0;
    }
    return this.level;
  }

  public getModifiers(): AdaptiveDifficultyModifiers {
    const radiusMultiplier =
      this.level >= 0
        ? Math.max(0.76, Number((1 - this.level * 0.08).toFixed(3)))
        : Math.min(1.24, Number((1 + Math.abs(this.level) * 0.1).toFixed(3)));

    const boundsExpansion = Number((this.level * 0.035).toFixed(4));

    const speedMultiplier =
      this.level >= 0
        ? Number((1 + this.level * 0.12).toFixed(3))
        : Math.max(0.72, Number((1 + this.level * 0.14).toFixed(3)));

    return {
      level: this.level,
      radiusMultiplier,
      boundsExpansion,
      speedMultiplier,
    };
  }
}
