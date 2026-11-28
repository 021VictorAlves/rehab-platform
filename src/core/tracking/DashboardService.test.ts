import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseService } from '../database/DatabaseService';
import { DashboardService } from './DashboardService';

describe('DashboardService (Dados Reais + Fonte Única)', () => {
  let service: DashboardService;

  beforeEach(async () => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    service = DashboardService.getInstance();
    await service.clearAllData();
  });

  it('deve iniciar limpo com 0 sessões e sem dados fictícios', () => {
    const data = service.getDashboardData();
    expect(data.totalSessions).toBe(0);
    expect(data.totalMovements).toBe(0);
    expect(data.averageAccuracy).toBe(0);
    expect(data.clinicalGrade).toBeNull();
    expect(data.weeklyEvolution.length).toBe(7);
    expect(data.exerciseDistribution.length).toBe(0);
    expect(data.recentSessions.length).toBe(0);
  });

  it('deve registrar sessões reais, calcular média diária ponderada e distribuir por exercício', () => {
    service.recordCompletedSession({
      id: 'sess_real_1',
      score: 150,
      durationSeconds: 120,
      accuracy: 94,
      movementsCount: 25,
      starsCollected: 15,
      movementName: 'Pomar da Natureza',
      leftLimbHits: 10,
      rightLimbHits: 15,
      averageReactionTimeMs: 420,
      fastestHitMs: 280,
      maxCombo: 7,
    });

    service.recordCompletedSession({
      id: 'sess_real_2',
      score: 100,
      durationSeconds: 60,
      accuracy: 74,
      movementsCount: 15,
      starsCollected: 15,
      movementName: 'Futebol Terapêutico',
      leftLimbHits: 7,
      rightLimbHits: 8,
      averageReactionTimeMs: 520,
      fastestHitMs: 360,
      maxCombo: 4,
    });

    // Deduplicação por ID: não deve somar duas vezes
    service.recordCompletedSession({
      id: 'sess_real_1',
      score: 999,
      durationSeconds: 999,
      accuracy: 10,
      movementsCount: 999,
    });

    const updated = service.getDashboardData();
    expect(updated.totalSessions).toBe(2);
    expect(updated.totalMovements).toBe(40);
    expect(updated.averageAccuracy).toBe(84); // (94 + 74) / 2
    expect(updated.clinicalGrade).toBe('A');
    expect(updated.exerciseDistribution.length).toBe(2);
    expect(updated.exerciseDistribution[0].name).toBe('Pomar da Natureza');
    expect(updated.exerciseDistribution[0].count).toBe(25);
    expect(updated.aggregatedBiomechanics.leftHandHits).toBe(17);
    expect(updated.aggregatedBiomechanics.rightHandHits).toBe(23);
    expect(updated.aggregatedBiomechanics.fastestReactionTimeMs).toBe(280);
  });

  it('deve sincronizar sessões do IndexedDB sem duplicar registros', async () => {
    const db = DatabaseService.getInstance();
    await db.saveSession({
      id: 'db_only_sess',
      exerciseId: 'soccer-kick',
      exerciseName: 'Futebol: Chute ao Gol',
      startedAt: Date.now() - 60000,
      completedAt: Date.now(),
      durationSeconds: 60,
      totalRepetitions: 12,
      accuracyPercentage: 92,
      score: 180,
      targetsHit: 12,
      performanceGrade: 'S',
      syncStatus: 'LOCAL',
    });

    const synced = await service.syncFromDatabase();
    expect(synced.totalSessions).toBe(1);
    expect(synced.totalMovements).toBe(12);
    expect(synced.recentSessions[0].type).toBe('Futebol: Chute ao Gol');

    // Nova sincronização mantém 1 sessão
    const syncedAgain = await service.syncFromDatabase();
    expect(syncedAgain.totalSessions).toBe(1);
  });

  it('deve limpar o histórico para 0 sessões com resetToDefault sem reinjetar seed falso', () => {
    service.recordCompletedSession({
      score: 50,
      durationSeconds: 30,
      accuracy: 70,
      movementsCount: 10,
    });

    service.resetToDefault();
    const data = service.getDashboardData();
    expect(data.totalSessions).toBe(0);
    expect(data.totalMovements).toBe(0);
  });

  it('deve isolar histórico por patientId e apagar dados de um único paciente sem afetar outros', async () => {
    const db = DatabaseService.getInstance();
    await db.saveSession({
      id: 'pat1_sess',
      patientId: 'pat_1',
      exerciseId: 'reach_stars',
      exerciseName: 'Pomar Direito',
      startedAt: Date.now() - 40000,
      completedAt: Date.now(),
      durationSeconds: 40,
      totalRepetitions: 10,
      accuracyPercentage: 90,
      syncStatus: 'LOCAL',
    });
    await db.saveSession({
      id: 'pat2_sess',
      patientId: 'pat_2',
      exerciseId: 'soccer',
      exerciseName: 'Futebol Esquerdo',
      startedAt: Date.now() - 30000,
      completedAt: Date.now(),
      durationSeconds: 30,
      totalRepetitions: 8,
      accuracyPercentage: 80,
      syncStatus: 'LOCAL',
    });

    await service.syncFromDatabase('ALL');

    const pat1Data = service.getDashboardData('pat_1');
    expect(pat1Data.totalSessions).toBe(1);
    expect(pat1Data.totalMovements).toBe(10);
    expect(pat1Data.recentSessions[0].type).toBe('Pomar Direito');

    const pat2Data = service.getDashboardData('pat_2');
    expect(pat2Data.totalSessions).toBe(1);
    expect(pat2Data.totalMovements).toBe(8);

    // Apaga apenas pat_1 (LGPD)
    await service.deletePatientData('pat_1');

    expect(service.getDashboardData('pat_1').totalSessions).toBe(0);
    expect(service.getDashboardData('pat_2').totalSessions).toBe(1);
    expect((await db.getAllSessions()).length).toBe(1);
  });
});
