import { describe, expect, it } from 'vitest';
import type { StoredDashboardSession } from '../tracking/DashboardService';
import { buildLongitudinalProgress } from './LongitudinalProgressService';

function makeSession(
  id: string,
  isoDate: string,
  score: number,
  accuracy = 85
): StoredDashboardSession {
  return {
    id,
    completedAt: new Date(isoDate).getTime(),
    score,
    durationSeconds: 60,
    accuracy,
    movementsCount: 15,
    starsCollected: 15,
    movementName: 'Colheita no Pomar',
    grade: accuracy >= 90 ? 'S' : accuracy >= 75 ? 'A' : 'B',
  };
}

describe('LongitudinalProgressService', () => {
  it('agrega evolução partida a partida, dia a dia e semana a semana com tendência de melhora', () => {
    const sessions: StoredDashboardSession[] = [
      makeSession('s1', '2026-11-23T10:00:00', 100, 72), // Semana 48 - Seg
      makeSession('s2', '2026-11-23T15:00:00', 120, 78), // Semana 48 - Seg
      makeSession('s3', '2026-11-25T10:00:00', 150, 84), // Semana 48 - Qua
      makeSession('s4', '2026-12-01T09:00:00', 190, 90), // Semana 49 - Ter
      makeSession('s5', '2026-12-03T11:00:00', 220, 94), // Semana 49 - Qui
    ];

    const result = buildLongitudinalProgress(sessions);

    expect(result.totalSessions).toBe(5);
    expect(result.activeDaysCount).toBe(4);
    expect(result.activeWeeksCount).toBe(2);
    expect(result.bestScore).toBe(220);
    expect(result.latestScore).toBe(220);
    expect(result.scoreDeltaFromPrevious).toBe(30);
    expect(result.scoreDeltaFromFirst).toBe(120);
    expect(result.trend).toBe('improving');

    // Partida a partida
    expect(result.matches[0].matchNumber).toBe(1);
    expect(result.matches[0].scoreDeltaFromPrev).toBeNull();
    expect(result.matches[1].scoreDeltaFromPrev).toBe(20);
    expect(result.matches[4].matchNumber).toBe(5);

    // Dia a dia (23/11 teve 100 e 120 -> média 110)
    expect(result.daily[0].sessionsCount).toBe(2);
    expect(result.daily[0].avgScore).toBe(110);
    expect(result.daily[0].bestScore).toBe(120);

    // Semana a semana (Sem1 média (100+120+150)/3 = 123; Sem2 média (190+220)/2 = 205 -> +82)
    expect(result.weekly).toHaveLength(2);
    expect(result.weekly[0].avgScore).toBe(123);
    expect(result.weekly[0].scoreDeltaFromPrevWeek).toBeNull();
    expect(result.weekly[1].avgScore).toBe(205);
    expect(result.weekly[1].scoreDeltaFromPrevWeek).toBe(82);
  });

  it('identifica linha de base inicial e queda, evitando duplicação quando sessão atual já foi gravada', () => {
    const base = makeSession('curr_1', '2026-12-07T10:00:00', 160, 80);

    const single = buildLongitudinalProgress([base], {
      id: 'curr_1',
      completedAt: base.completedAt,
      score: 160,
      movementName: 'Colheita no Pomar',
    });
    expect(single.totalSessions).toBe(1);
    expect(single.trend).toBe('initial');

    const decl = buildLongitudinalProgress(
      [
        makeSession('a1', '2026-12-01T10:00:00', 240),
        makeSession('a2', '2026-12-02T10:00:00', 220),
      ],
      {
        completedAt: new Date('2026-12-03T10:00:00').getTime(),
        score: 140,
        movementName: 'Colheita no Pomar',
        durationSeconds: 60,
        accuracy: 70,
        grade: 'B',
      }
    );
    expect(decl.totalSessions).toBe(3);
    expect(decl.trend).toBe('declining');
    expect(decl.scoreDeltaFromPrevious).toBe(-80);
  });
});
