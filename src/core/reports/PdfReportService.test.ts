import { describe, it, expect, beforeEach } from 'vitest';
import { PdfReportService } from './PdfReportService';
import type { GameCompletionSummary } from '../games/engine';
import type { GameMetrics } from '../games/reach-stars';
import { DashboardService, createEmptyReachHeatmap } from '../tracking';
import { PatientProfileService } from '../patients/PatientProfileService';

describe('PdfReportService & Emissão de Laudo Fisioterapêutico', () => {
  const service = PdfReportService.getInstance();

  beforeEach(async () => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    service.clearTherapistProfile();
    PatientProfileService.getInstance().clearAll();
    await DashboardService.getInstance().clearAllData();
  });

  it('não deve preencher CREFITO fictício por padrão e deve persistir perfil informado', () => {
    const mockMetrics: GameMetrics = {
      score: 120,
      elapsedTimeMs: 60000,
      elapsedSeconds: 60,
      accuracyPercentage: 85,
      totalAttempts: 12,
      successfulHits: 10,
      starsCollected: 10,
      leftHandHits: 5,
      rightHandHits: 5,
      averageReactionTimeMs: 450,
      fastestHitMs: 320,
      maxCombo: 4,
      currentCombo: 2,
    };

    const initialReport = service.createFromGameMetrics(mockMetrics);
    expect(initialReport.therapistCrefito).toBe('');
    expect(initialReport.therapistCrefito).not.toContain('184920-F');

    service.saveTherapistProfile({
      therapistName: 'Dra. Carla Mendes',
      therapistCrefito: 'CREFITO-3 / 999999-F',
    });

    const savedReport = service.createFromGameMetrics(mockMetrics);
    expect(savedReport.therapistName).toBe('Dra. Carla Mendes');
    expect(savedReport.therapistCrefito).toBe('CREFITO-3 / 999999-F');
  });

  it('deve priorizar telemetria biomecânica real no createFromCompletionSummary quando disponível', () => {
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
      biomechanics: {
        hasRealData: true,
        samplesCount: 180,
        usedWorldLandmarks3D: true,
        peakShoulderElevationDeg: 132,
        avgShoulderElevationDeg: 94,
        rightShoulderPeakDeg: 132,
        leftShoulderPeakDeg: 45,
        trackedRepetitions: 16,
        averageAngularVelocityDegPerSec: 62.5,
        peakAngularVelocityDegPerSec: 118.4,
        smoothnessIndex: 91,
        pathEfficiencyIndex: 88,
        tremorStabilityScore: 93,
        trunkCompensationRate: 6,
        maxTrunkTiltDeg: 13.4,
        fatigueResistanceScore: 89,
      },
    };

    const reportData = service.createFromCompletionSummary(mockSummary, {
      patientName: 'João da Silva',
      condition: 'AVC Isquêmico - Hemiparesia Direita',
      affectedLimb: 'Membro Superior Direito',
    });

    expect(reportData.isBiomechanicsMeasured).toBe(true);
    expect(reportData.estimatedShoulderElevationDeg).toBe(132);
    expect(reportData.movementSmoothnessIndex).toBe(91);
    expect(reportData.tremorStabilityScore).toBe(93);
    expect(reportData.motorFatigueResistance).toBe(89);
    expect(reportData.trunkCompensationRate).toBe(6);
    expect(reportData.pathEfficiencyIndex).toBe(88);
    expect(reportData.clinicalObservations).toContain('132°');
  });

  it('deve converter dados reais do Dashboard no createFromDashboard sem constantes artificiais', () => {
    const dashboardService = DashboardService.getInstance();
    dashboardService.recordCompletedSession({
      id: 's1',
      score: 200,
      durationSeconds: 90,
      accuracy: 92,
      movementsCount: 14,
      starsCollected: 14,
      movementName: 'Alcance Bilateral',
      averageReactionTimeMs: 610,
      fastestHitMs: 390,
      maxCombo: 9,
      leftLimbHits: 6,
      rightLimbHits: 8,
      biomechanics: {
        hasRealData: true,
        samplesCount: 200,
        usedWorldLandmarks3D: true,
        peakShoulderElevationDeg: 124,
        avgShoulderElevationDeg: 88,
        rightShoulderPeakDeg: 124,
        leftShoulderPeakDeg: 118,
        trackedRepetitions: 14,
        averageAngularVelocityDegPerSec: 55,
        peakAngularVelocityDegPerSec: 98,
        smoothnessIndex: 87,
        pathEfficiencyIndex: 85,
        tremorStabilityScore: 90,
        trunkCompensationRate: 4,
        maxTrunkTiltDeg: 9.2,
        fatigueResistanceScore: 91,
      },
    });

    const dashData = dashboardService.getDashboardData();
    const report = service.createFromDashboard(dashData);

    expect(report.isBiomechanicsMeasured).toBe(true);
    expect(report.averageReactionTimeMs).toBe(610);
    expect(report.fastestReactionTimeMs).toBe(390);
    expect(report.leftHandHits).toBe(6);
    expect(report.rightHandHits).toBe(8);
    expect(report.estimatedShoulderElevationDeg).toBe(124);
    expect(report.movementSmoothnessIndex).toBe(87);
  });

  it('deve gerar documento PDF assíncrono com 3 páginas formatadas e gráficos vetoriais nativos', async () => {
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

    const doc = await service.generateClinicalPdf(reportData);
    expect(doc).toBeDefined();
    expect(doc.getNumberOfPages()).toBe(3);

    const pdfOutput = doc.output('arraybuffer');
    expect(pdfOutput.byteLength).toBeGreaterThan(1000);
  });

  it('deve renderizar PDF com Mapa de Calor Espacial 4x4 quando presente nos dados biomecânicos', async () => {
    const heatmap = createEmptyReachHeatmap();
    heatmap.cells[2].hits = 5;
    heatmap.cells[2].attempts = 6;
    heatmap.cells[2].totalReactionTimeMs = 2400;
    heatmap.cells[7].hits = 3;
    heatmap.cells[7].attempts = 3;
    heatmap.cells[7].totalReactionTimeMs = 1500;
    heatmap.totalHits = 8;

    const mockMetrics: GameMetrics = {
      score: 210,
      elapsedTimeMs: 90000,
      elapsedSeconds: 90,
      accuracyPercentage: 92,
      totalAttempts: 12,
      successfulHits: 11,
      starsCollected: 11,
      leftHandHits: 5,
      rightHandHits: 6,
      averageReactionTimeMs: 490,
      fastestHitMs: 310,
      maxCombo: 6,
      currentCombo: 3,
    };

    const reportData = service.createFromGameMetrics(mockMetrics, 'Constelação Trajeto', [], {
      reachHeatmap: heatmap,
    });

    const doc = await service.generateClinicalPdf(reportData);
    expect(doc.getNumberOfPages()).toBe(3);
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(1200);
  });

  it('deve anexar histórico longitudinal, benchmark por sexo e recalcular ao alterar sexo biológico', () => {
    const dashboardService = DashboardService.getInstance();
    dashboardService.recordCompletedSession({
      id: 'hist_1',
      score: 140,
      durationSeconds: 45,
      accuracy: 80,
      movementsCount: 15,
      starsCollected: 15,
      completedAt: Date.now() - 86400000,
      movementName: 'Reach Stars',
    });

    const summaryReport = service.createFromCompletionSummary(
      {
        spec: {
          game: 'Reach Stars',
          targets: 15,
          duration: 90,
          movements: ['right_arm_up'],
          bodySegment: 'upper_limbs',
          mechanic: 'reach',
        },
        completedAt: new Date().toISOString(),
        completedGoal: true,
        performanceGrade: 'A',
        metrics: {
          score: 195,
          targetsHit: 15,
          targetsRemaining: 0,
          totalAttempts: 17,
          accuracyPercentage: 88,
          elapsedSeconds: 36,
          remainingSeconds: 54,
          averageReactionTimeMs: 520,
          fastestHitMs: 310,
          currentCombo: 4,
          maxCombo: 6,
          rightLimbHits: 15,
          leftLimbHits: 0,
        },
      },
      { patientSex: 'male', condition: 'Doença de Parkinson' }
    );

    expect(summaryReport.longitudinal?.totalSessions).toBe(2);
    expect(summaryReport.longitudinal?.scoreDeltaFromPrevious).toBe(55);
    expect(summaryReport.normativeBenchmark?.referenceSex).toBe('male');
    expect(summaryReport.normativeBenchmark?.bySex.male.healthy.totalTypicalSec).toBeLessThan(
      summaryReport.normativeBenchmark!.bySex.female.healthy.totalTypicalSec
    );

    const recalculated = service.recalculateBenchmark({
      ...summaryReport,
      patientSex: 'female',
    });
    expect(recalculated.normativeBenchmark?.referenceSex).toBe('female');
    expect(recalculated.normativeBenchmark?.sexUsedLabel).toBe('Feminino');
  });
});
