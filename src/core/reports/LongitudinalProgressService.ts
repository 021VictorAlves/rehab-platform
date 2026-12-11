import type { StoredDashboardSession } from '../tracking/DashboardService';

export interface MatchProgressPoint {
  matchNumber: number;
  id: string;
  date: string;
  time: string;
  gameName: string;
  score: number;
  accuracy: number;
  durationSeconds: number;
  targetsHit: number;
  grade: 'S' | 'A' | 'B' | 'C';
  scoreDeltaFromPrev: number | null;
}

export interface DailyProgressBucket {
  dateKey: string;
  label: string;
  sessionsCount: number;
  avgScore: number;
  bestScore: number;
  totalScore: number;
  avgAccuracy: number;
  totalDurationSeconds: number;
}

export interface WeeklyProgressBucket {
  weekKey: string;
  label: string;
  sessionsCount: number;
  avgScore: number;
  bestScore: number;
  avgAccuracy: number;
  totalMinutes: number;
  scoreDeltaFromPrevWeek: number | null;
}

export interface LongitudinalProgressData {
  totalSessions: number;
  activeDaysCount: number;
  activeWeeksCount: number;
  latestScore: number;
  bestScore: number;
  averageScore: number;
  scoreDeltaFromPrevious: number | null;
  scoreDeltaFromFirst: number | null;
  trend: 'improving' | 'stable' | 'declining' | 'initial';
  trendLabel: string;
  matches: MatchProgressPoint[];
  daily: DailyProgressBucket[];
  weekly: WeeklyProgressBucket[];
}

function toLocalDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toDayLabel(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getMondayStart(timestampMs: number): Date {
  const d = new Date(timestampMs);
  const localMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayOffset = (localMidnight.getDay() + 6) % 7; // Segunda = 0 ... Domingo = 6
  localMidnight.setDate(localMidnight.getDate() - dayOffset);
  return localMidnight;
}

function toWeekBucketMeta(timestampMs: number): { weekKey: string; label: string } {
  const monday = getMondayStart(timestampMs);
  const thursday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  const firstMonday = getMondayStart(firstThursday.getTime());
  const weekNum = 1 + Math.round((monday.getTime() - firstMonday.getTime()) / (7 * 86400000));
  const weekKey = `${thursday.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
  const label = `Sem ${String(monday.getDate()).padStart(2, '0')}/${String(monday.getMonth() + 1).padStart(2, '0')}`;
  return { weekKey, label };
}

export function buildLongitudinalProgress(
  sessions: StoredDashboardSession[],
  currentSession?: Partial<StoredDashboardSession>
): LongitudinalProgressData {
  const combined: StoredDashboardSession[] = [...sessions];

  if (currentSession) {
    const currentTs = currentSession.completedAt ?? Date.now();
    const currentScore = Math.round(currentSession.score ?? 0);
    const alreadyStored = combined.some((s) => {
      if (currentSession.id && s.id === currentSession.id) return true;
      const sameTimeWindow = Math.abs(s.completedAt - currentTs) <= 5000;
      const sameScore = s.score === currentScore;
      const sameName = !currentSession.movementName || s.movementName === currentSession.movementName;
      return sameTimeWindow && sameScore && sameName;
    });

    if (!alreadyStored) {
      combined.push({
        id: currentSession.id ?? `curr_${currentTs}`,
        patientId: currentSession.patientId,
        completedAt: currentTs,
        score: currentScore,
        durationSeconds: Math.max(0, Math.round(currentSession.durationSeconds ?? 0)),
        accuracy: Math.max(0, Math.min(100, Math.round(currentSession.accuracy ?? 0))),
        movementsCount: Math.max(0, Math.round(currentSession.movementsCount ?? 0)),
        starsCollected: Math.max(0, Math.round(currentSession.starsCollected ?? 0)),
        totalTargets: currentSession.totalTargets,
        completedGoal: currentSession.completedGoal,
        movementName: currentSession.movementName || 'Sessão Terapêutica',
        grade: currentSession.grade ?? 'C',
      });
    }
  }

  const asc = [...combined].sort((a, b) => a.completedAt - b.completedAt);
  const totalSessions = asc.length;

  if (totalSessions === 0) {
    return {
      totalSessions: 0,
      activeDaysCount: 0,
      activeWeeksCount: 0,
      latestScore: 0,
      bestScore: 0,
      averageScore: 0,
      scoreDeltaFromPrevious: null,
      scoreDeltaFromFirst: null,
      trend: 'initial',
      trendLabel: 'Sessão inicial (linha de base)',
      matches: [],
      daily: [],
      weekly: [],
    };
  }

  // Partida a partida (últimas 12 em ordem cronológica ascendente)
  const sliceStart = Math.max(0, totalSessions - 12);
  const recentAsc = asc.slice(sliceStart);
  const matches: MatchProgressPoint[] = recentAsc.map((s, idx) => {
    const absIdx = sliceStart + idx;
    const prev = absIdx > 0 ? asc[absIdx - 1] : null;
    const d = new Date(s.completedAt);
    return {
      matchNumber: absIdx + 1,
      id: s.id,
      date: toDayLabel(s.completedAt),
      time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      gameName: s.movementName,
      score: s.score,
      accuracy: s.accuracy,
      durationSeconds: s.durationSeconds,
      targetsHit: s.starsCollected || s.movementsCount,
      grade: s.grade,
      scoreDeltaFromPrev: prev ? s.score - prev.score : null,
    };
  });

  // Dia a dia
  const dayMap = new Map<
    string,
    {
      dateKey: string;
      label: string;
      scores: number[];
      accuracies: number[];
      durationSum: number;
    }
  >();

  for (const s of asc) {
    const dateKey = toLocalDateKey(s.completedAt);
    let bucket = dayMap.get(dateKey);
    if (!bucket) {
      bucket = {
        dateKey,
        label: toDayLabel(s.completedAt),
        scores: [],
        accuracies: [],
        durationSum: 0,
      };
      dayMap.set(dateKey, bucket);
    }
    bucket.scores.push(s.score);
    bucket.accuracies.push(s.accuracy);
    bucket.durationSum += s.durationSeconds;
  }

  const allDaily: DailyProgressBucket[] = Array.from(dayMap.values()).map((b) => {
    const totalScore = b.scores.reduce((acc, v) => acc + v, 0);
    return {
      dateKey: b.dateKey,
      label: b.label,
      sessionsCount: b.scores.length,
      avgScore: Math.round(totalScore / b.scores.length),
      bestScore: Math.max(...b.scores),
      totalScore,
      avgAccuracy: Math.round(b.accuracies.reduce((acc, v) => acc + v, 0) / b.accuracies.length),
      totalDurationSeconds: b.durationSum,
    };
  });
  const daily = allDaily.slice(-10);

  // Semana a semana (Segunda a Domingo ISO)
  const weekMap = new Map<
    string,
    {
      weekKey: string;
      label: string;
      scores: number[];
      accuracies: number[];
      durationSum: number;
    }
  >();

  for (const s of asc) {
    const { weekKey, label } = toWeekBucketMeta(s.completedAt);
    let bucket = weekMap.get(weekKey);
    if (!bucket) {
      bucket = {
        weekKey,
        label,
        scores: [],
        accuracies: [],
        durationSum: 0,
      };
      weekMap.set(weekKey, bucket);
    }
    bucket.scores.push(s.score);
    bucket.accuracies.push(s.accuracy);
    bucket.durationSum += s.durationSeconds;
  }

  const allWeeklyRaw = Array.from(weekMap.values()).map((b) => ({
    weekKey: b.weekKey,
    label: b.label,
    sessionsCount: b.scores.length,
    avgScore: Math.round(b.scores.reduce((acc, v) => acc + v, 0) / b.scores.length),
    bestScore: Math.max(...b.scores),
    avgAccuracy: Math.round(b.accuracies.reduce((acc, v) => acc + v, 0) / b.accuracies.length),
    totalMinutes: Math.round((b.durationSum / 60) * 10) / 10,
  }));

  const allWeekly: WeeklyProgressBucket[] = allWeeklyRaw.map((w, idx) => ({
    ...w,
    scoreDeltaFromPrevWeek: idx > 0 ? w.avgScore - allWeeklyRaw[idx - 1].avgScore : null,
  }));
  const weekly = allWeekly.slice(-6);

  const scoresAll = asc.map((s) => s.score);
  const latestScore = scoresAll[totalSessions - 1];
  const bestScore = Math.max(...scoresAll);
  const averageScore = Math.round(scoresAll.reduce((a, b) => a + b, 0) / totalSessions);
  const scoreDeltaFromPrevious = totalSessions >= 2 ? latestScore - scoresAll[totalSessions - 2] : null;
  const scoreDeltaFromFirst = totalSessions >= 2 ? latestScore - scoresAll[0] : null;

  let trend: LongitudinalProgressData['trend'] = 'initial';
  let trendLabel = 'Sessão inicial (linha de base)';

  if (totalSessions >= 2) {
    const half = Math.max(1, Math.floor(totalSessions / 2));
    const earlyAvg = scoresAll.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const recentAvg = scoresAll.slice(-half).reduce((a, b) => a + b, 0) / half;
    const diff = recentAvg - earlyAvg;
    const rel = earlyAvg > 0 ? diff / earlyAvg : diff >= 5 ? 1 : diff <= -5 ? -1 : 0;

    if (rel >= 0.05) {
      trend = 'improving';
      trendLabel = 'Tendência de melhora';
    } else if (rel <= -0.05) {
      trend = 'declining';
      trendLabel = 'Tendência de queda';
    } else {
      trend = 'stable';
      trendLabel = 'Desempenho estável';
    }
  }

  return {
    totalSessions,
    activeDaysCount: allDaily.length,
    activeWeeksCount: allWeekly.length,
    latestScore,
    bestScore,
    averageScore,
    scoreDeltaFromPrevious,
    scoreDeltaFromFirst,
    trend,
    trendLabel,
    matches,
    daily,
    weekly,
  };
}
