import { describe, it, expect, beforeEach } from 'vitest';
import { DashboardService } from './DashboardService';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(() => {
    service = DashboardService.getInstance();
    service.resetToDefault();
  });

  it('deve ser um singleton e retornar dados válidos de evolução semanal', () => {
    const data = service.getDashboardData();
    expect(data.totalSessions).toBeGreaterThan(0);
    expect(data.totalMovements).toBeGreaterThan(0);
    expect(data.averageAccuracy).toBeGreaterThan(0);
    expect(data.weeklyEvolution.length).toBe(7);
    expect(data.exerciseDistribution.length).toBeGreaterThan(0);
  });

  it('deve registrar uma nova sessão e atualizar os totais e histórico recente', () => {
    const initial = service.getDashboardData();
    const initialSessions = initial.totalSessions;
    const initialMovements = initial.totalMovements;

    service.recordCompletedSession({
      score: 150,
      durationSeconds: 120,
      accuracy: 94,
      movementsCount: 25,
      starsCollected: 15,
      movementName: 'Reach Stars Treino',
    });

    const updated = service.getDashboardData();
    expect(updated.totalSessions).toBe(initialSessions + 1);
    expect(updated.totalMovements).toBe(initialMovements + 25);
    expect(updated.recentSessions[0].movements).toBe(25);
    expect(updated.recentSessions[0].accuracy).toBe(94);
    expect(updated.recentSessions[0].grade).toBe('S');
  });

  it('deve restaurar dados padrão com resetToDefault', () => {
    service.recordCompletedSession({
      score: 50,
      durationSeconds: 30,
      accuracy: 70,
      movementsCount: 10,
    });

    service.resetToDefault();
    const data = service.getDashboardData();
    expect(data.totalSessions).toBe(19);
  });
});
