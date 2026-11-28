import { describe, it, expect, beforeEach } from 'vitest';
import {
  sanitizeBackgroundUrl,
  sanitizeCsvCell,
  validateAndCompressBackgroundFile,
} from './mediaValidation';
import { MetricsService } from '../tracking/MetricsService';

describe('Segurança: Validação de Fundos, Uploads e CSV Injection', () => {
  beforeEach(() => {
    MetricsService.getInstance().clearSessions();
  });

  it('sanitizeBackgroundUrl deve aceitar caminhos seguros e bloquear XSS / HTTP inseguro / CSS injection', () => {
    expect(sanitizeBackgroundUrl('/backgrounds/ocean-reef.svg')).toBe('/backgrounds/ocean-reef.svg');
    expect(sanitizeBackgroundUrl('https://cdn.example.org/bg.jpg')).toBe(
      'https://cdn.example.org/bg.jpg'
    );
    expect(sanitizeBackgroundUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );

    // Bloqueios de segurança
    expect(sanitizeBackgroundUrl('http://insecure.example.com/bg.jpg')).toBeUndefined();
    expect(sanitizeBackgroundUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeBackgroundUrl('/backgrounds/../../etc/passwd')).toBeUndefined();
    expect(sanitizeBackgroundUrl('https://example.com/a.jpg);background:red')).toBeUndefined();

    const evilSvgB64 = Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8').toString('base64');
    expect(sanitizeBackgroundUrl(`data:image/svg+xml;base64,${evilSvgB64}`)).toBeUndefined();
  });

  it('validateAndCompressBackgroundFile deve validar MIME, tamanho e rejeitar SVG malicioso', async () => {
    const badMime = new File(['abc'], 'doc.txt', { type: 'text/plain' });
    await expect(validateAndCompressBackgroundFile(badMime)).rejects.toThrow();

    const evilSvg = new File(['<svg onload="alert(1)"><rect/></svg>'], 'evil.svg', {
      type: 'image/svg+xml',
    });
    await expect(validateAndCompressBackgroundFile(evilSvg)).rejects.toThrow();

    const cleanSvg = new File(['<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>'], 'ok.svg', {
      type: 'image/svg+xml',
    });
    const encoded = await validateAndCompressBackgroundFile(cleanSvg);
    expect(encoded.startsWith('data:image/svg+xml;base64,')).toBe(true);
  });

  it('sanitizeCsvCell e MetricsService.exportToCSV devem neutralizar fórmulas perigosas', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"');
    expect(sanitizeCsvCell('@HYPERLINK("x")')).toBe('"\'@HYPERLINK(""x"")"');
    expect(sanitizeCsvCell('Elevação "Ombro" D')).toBe('"Elevação ""Ombro"" D"');
    expect(sanitizeCsvCell(95)).toBe('95');

    MetricsService.getInstance().saveSession({
      id: 'sess_csv_sec',
      exerciseId: 'ex_1',
      exerciseName: '=MALICIOUS()',
      startedAt: 1000,
      completedAt: 2000,
      totalDurationMs: 1000,
      totalRepetitions: 1,
      repetitions: [
        {
          id: 'rep_1',
          repetitionNumber: 1,
          exerciseId: 'ex_1',
          exerciseName: '=MALICIOUS()',
          startTime: 1000,
          endTime: 2000,
          durationMs: 1000,
          durationSeconds: 1,
          baselineValue: 10,
          peakValue: 90,
          amplitude: 80,
          averageVelocity: 40,
          peakVelocity: 60,
          smoothnessScore: 95,
          completedAt: '2026-11-28T12:00:00.000Z',
        },
      ],
      summary: {
        totalRepetitions: 1,
        totalDurationMs: 1000,
        averageRepDurationMs: 1000,
        averageAmplitude: 80,
        peakAmplitude: 80,
        minAmplitude: 80,
        averageVelocity: 40,
        peakVelocity: 60,
        cadenceRpm: 60,
        smoothnessAverage: 95,
        fatigueIndex: 0,
      },
    });

    const csv = MetricsService.getInstance().exportToCSV();
    expect(csv).toContain('"\'=MALICIOUS()"');
  });
});
