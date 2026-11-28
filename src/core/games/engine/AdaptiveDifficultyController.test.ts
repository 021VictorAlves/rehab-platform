import { describe, it, expect } from 'vitest';
import { AdaptiveDifficultyController } from './AdaptiveDifficultyController';

describe('AdaptiveDifficultyController (DDA em Tempo Real)', () => {
  it('deve aumentar o nível após 3 acertos rápidos consecutivos (< 1800ms) até o teto +3', () => {
    const dda = new AdaptiveDifficultyController();
    expect(dda.getLevel()).toBe(0);

    dda.recordHit(1100);
    dda.recordHit(1200);
    expect(dda.getLevel()).toBe(0);

    dda.recordHit(950);
    expect(dda.getLevel()).toBe(1);
    expect(dda.getModifiers().radiusMultiplier).toBeLessThan(1);
    expect(dda.getModifiers().boundsExpansion).toBeGreaterThan(0);

    // Sobe até +2 e +3, sem ultrapassar +3
    for (let i = 0; i < 9; i++) {
      dda.recordHit(1000);
    }
    expect(dda.getLevel()).toBe(3);
  });

  it('deve reduzir o nível após 2 erros/alcances lentos (> 4500ms) até o piso -2', () => {
    const dda = new AdaptiveDifficultyController();

    dda.recordErrorOrMiss();
    expect(dda.getLevel()).toBe(0);
    dda.recordErrorOrMiss();
    expect(dda.getLevel()).toBe(-1);

    const mods = dda.getModifiers();
    expect(mods.radiusMultiplier).toBeGreaterThan(1);
    expect(mods.boundsExpansion).toBeLessThan(0);

    dda.recordHit(5200);
    dda.recordHit(5400);
    expect(dda.getLevel()).toBe(-2);

    // Não ultrapassa -2
    dda.recordErrorOrMiss();
    dda.recordErrorOrMiss();
    expect(dda.getLevel()).toBe(-2);

    dda.reset();
    expect(dda.getLevel()).toBe(0);
  });
});
