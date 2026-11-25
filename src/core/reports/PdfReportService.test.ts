import { describe, it, expect } from 'vitest';
import { PdfReportService } from './PdfReportService';
import type { GameCompletionSummary } from '../games/engine';
import type { GameMetrics } from '../games/reach-stars';

describe('PdfReportService & Emissão de Laudo Fisioterapêutico', () => {
  const service = PdfReportService.getInstance();

  it('deve converter GameCompletionSummary em ClinicalReportData com embasamento para AVC', () => {
    const mockSummary: GameCompletionSummary = {
      spec: {
        game: 'Pomar da Natureza: Colheita no Alto (Direito)',
        targets: 20,
        duration: 180,
        movements: ['right_arm_up'],
        difficulty: 'medium',
        scenarioName: 'Pomar Ensolarado',
        description: 'Treino de elevação de ombro e alcance para hemiparesia pós-AVC.',
      },
      completedAt: new Date().toISOString(),
      completedGoal: true,
      performanceGrade: 'A',
      metrics: {
        score: 220,
        targetsHit: 18,
        targetsRemaining: 2,
        totalAttempts: 20,
        accuracyPercentage: 90,
        elapsedSeconds: 120,
        remainingSeconds: 60,
        averageReactionTimeMs: 460,
        fastestHitMs: 310,
        currentCombo: 5,
        maxCombo: 8,
        rightLimbHits: 15,
        leftLimbHits: 3,
      },
    };

    const reportData = service.createFromCompletionSummary(mockSummary, {
      patientName: 'João da Silva',
      condition: 'AVC Isquêmico - Hemiparesia Direita',
      affectedLimb: 'Membro Superior Direito',
    });

    expect(reportData.patientName).toBe('João da Silva');
    expect(reportData.condition).toContain('AVC');
    expect(reportData.totalScore).toBe(220);
    expect(reportData.accuracyPercentage).toBe(90);
    expect(reportData.performanceGrade).toBe('A');

    // Métricas Neurofuncionais Específicas
    expect(reportData.bimanualSymmetryIndex).toBeGreaterThan(0);
    expect(reportData.movementSmoothnessIndex).toBeGreaterThanOrEqual(70);
    expect(reportData.bradykinesiaIndex).toBeGreaterThan(50);
    expect(reportData.tremorStabilityScore).toBeGreaterThan(50);
    expect(reportData.estimatedShoulderElevationDeg).toBeGreaterThanOrEqual(90);
    expect(reportData.clinicalObservations).toContain('parético');
  });

  it('deve converter GameMetrics clássicos em ClinicalReportData', () => {
    const mockMetrics: GameMetrics = {
      score: 150,
      elapsedTimeMs: 90000,
      elapsedSeconds: 90,
      accuracyPercentage: 85,
      totalAttempts: 15,
      successfulHits: 13,
      starsCollected: 13,
      leftHandHits: 6,
      rightHandHits: 7,
      averageReactionTimeMs: 510,
      fastestHitMs: 340,
      maxCombo: 6,
      currentCombo: 2,
    };

    const reportData = service.createFromGameMetrics(mockMetrics, 'Reach Stars Clássico', [
      { id: 'RIGHT_ARM_RAISE', name: 'Elevação Braço D', count: 7 },
      { id: 'LEFT_ARM_RAISE', name: 'Elevação Braço E', count: 6 },
    ]);

    expect(reportData.totalScore).toBe(150);
    expect(reportData.leftHandHits).toBe(6);
    expect(reportData.rightHandHits).toBe(7);
    expect(reportData.bimanualSymmetryIndex).toBeGreaterThanOrEqual(80);
    expect(reportData.movementsList?.length).toBe(2);
  });

  it('deve gerar documento PDF com 2 páginas formatadas e gráficos vetoriais nativos', () => {
    const mockMetrics: GameMetrics = {
      score: 180,
      elapsedTimeMs: 100000,
      elapsedSeconds: 100,
      accuracyPercentage: 88,
      totalAttempts: 18,
      successfulHits: 16,
      starsCollected: 16,
      leftHandHits: 8,
      rightHandHits: 8,
      averageReactionTimeMs: 470,
      fastestHitMs: 290,
      maxCombo: 7,
      currentCombo: 3,
    };

    const reportData = service.createFromGameMetrics(mockMetrics, 'Reach Stars', [], {
      patientName: 'Maria Oliveira',
      condition: 'Doença de Parkinson - Estágio II',
    });

    const doc = service.generateClinicalPdf(reportData);
    expect(doc).toBeDefined();
    expect(doc.getNumberOfPages()).toBe(2);

    const pdfOutput = doc.output('arraybuffer');
    expect(pdfOutput.byteLength).toBeGreaterThan(1000);
  });
});
