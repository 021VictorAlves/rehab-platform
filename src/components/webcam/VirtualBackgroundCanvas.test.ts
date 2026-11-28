import { describe, it, expect } from 'vitest';
import { buildSoftAlphaMask } from './VirtualBackgroundCanvas';

describe('VirtualBackgroundCanvas - buildSoftAlphaMask', () => {
  it('deve converter fundo (0.0 -> alpha 0), pessoa (1.0 -> alpha 255) e transição smoothstep (0.5)', () => {
    const source = new Float32Array([0.0, 0.5, 1.0]);
    const rgba = new Uint8ClampedArray(source.length * 4);

    const alphaOut = buildSoftAlphaMask(source, null, rgba, 0.25);

    expect(alphaOut.length).toBe(3);

    // Fundo 0.0 -> 0
    expect(alphaOut[0]).toBe(0);
    expect(rgba[0]).toBe(255);
    expect(rgba[1]).toBe(255);
    expect(rgba[2]).toBe(255);
    expect(rgba[3]).toBe(0);

    // Transição em 0.5: rawT = (0.5 - 0.30) / 0.42 ≈ 0.47619 -> smooth ≈ 0.4643
    expect(alphaOut[1]).toBeGreaterThan(0.35);
    expect(alphaOut[1]).toBeLessThan(0.6);
    expect(rgba[7]).toBe(Math.round(alphaOut[1] * 255));

    // Pessoa 1.0 -> 255
    expect(alphaOut[2]).toBe(1);
    expect(rgba[8]).toBe(255);
    expect(rgba[9]).toBe(255);
    expect(rgba[10]).toBe(255);
    expect(rgba[11]).toBe(255);
  });

  it('deve aplicar suavização temporal anti-cintilação quando prevAlpha compatível é fornecido', () => {
    const source = new Float32Array([0.0, 1.0]);
    const prevAlpha = new Float32Array([1.0, 0.0]);
    const rgba = new Uint8ClampedArray(source.length * 4);

    // temporalSmooth = 0.25 -> alpha[0] = 0.75 * 0 + 0.25 * 1.0 = 0.25; alpha[1] = 0.75 * 1 + 0.25 * 0 = 0.75
    const alphaOut = buildSoftAlphaMask(source, prevAlpha, rgba, 0.25);

    expect(alphaOut[0]).toBeCloseTo(0.25, 4);
    expect(alphaOut[1]).toBeCloseTo(0.75, 4);
    expect(rgba[3]).toBe(Math.round(0.25 * 255));
    expect(rgba[7]).toBe(Math.round(0.75 * 255));
  });

  it('deve lidar com segurança quando prevAlpha ou targetRgba tiverem tamanhos incompatíveis', () => {
    const source = new Float32Array([0.0, 1.0, 1.0]);
    const mismatchedPrev = new Float32Array([0.5]); // tamanho 1 != 3
    const smallRgba = new Uint8ClampedArray(8); // comporta apenas 2 pixels

    expect(() => buildSoftAlphaMask(source, mismatchedPrev, smallRgba, 0.25)).not.toThrow();

    const alphaOut = buildSoftAlphaMask(source, mismatchedPrev, smallRgba, 0.25);
    expect(alphaOut.length).toBe(3);
    // Deve ignorar prevAlpha incompatível e gravar os 2 pixels que cabem em smallRgba
    expect(smallRgba[3]).toBe(0);
    expect(smallRgba[7]).toBe(255);
  });
});
