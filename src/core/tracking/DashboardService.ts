import { DatabaseService } from '../database/DatabaseService';
import type { SessionEntity } from '../database/types';
import {
  mergeReachHeatmaps,
  type ReachHeatmapGrid,
  type SessionBiomechanicsSummary,
} from './BiomechanicsSessionCollector';
import { MetricsService } from './MetricsService';

export interface DailyEvolutionData {
  day: string;
  fullDate: string;
  movimentos: number;
  tempoMinutos: number;
  precisao: number;
  estrelas: number;
  sessoes: number;
}

export interface ExerciseDistributionData {
  name: string;
  count: number;
  color: string;
}

export interface AggregatedBiomechanicsSummary {
  hasRealBiomechanics: boolean;
  averageReactionTimeMs: number;
  fastestReactionTimeMs: number;
  maxCombo: number;
  leftHandHits: number;
  rightHandHits: number;
  avgShoulderElevationDeg: number;
  smoothnessIndex: number;
  tremorStabilityScore: number;
  fatigueResistanceScore: number;
  trunkCompensationRate: number;
  reachHeatmap?: ReachHeatmapGrid;
}

export interface StoredDashboardSession {
  id: string;
  patientId?: string;
  completedAt: number;
  score: number;
  durationSeconds: number;
  accuracy: number;
  movementsCount: number;
  starsCollected: number;
  totalTargets?: number;
  completedGoal?: boolean;
  movementName: string;
  grade: 'S' | 'A' | 'B' | 'C';
  averageReactionTimeMs?: number;
  fastestHitMs?: number;
  maxCombo?: number;
  leftLimbHits?: number;
  rightLimbHits?: number;
  biomechanics?: SessionBiomechanicsSummary;
}

export interface DashboardSummaryData {
  totalSessions: number;
  totalMovements: number;
  totalDurationFormatted: string;
  totalDurationSeconds: number;
  averageAccuracy: number;
  sessionsThisWeek: number;
  accuracyDeltaPercentage: number | null;
  clinicalGrade: 'S' | 'A' | 'B' | 'C' | null;
  weeklyEvolution: DailyEvolutionData[];
  exerciseDistribution: ExerciseDistributionData[];
  weeklyGoalPercentage: number;
  aggregatedBiomechanics: AggregatedBiomechanicsSummary;
  recentSessions: Array<{
    id: string;
    date: string;
    time: string;
    type: string;
    movements: number;
    duration: string;
    accuracy: number;
    grade: 'S' | 'A' | 'B' | 'C';
  }>;
}

const DASHBOARD_SESSIONS_STORAGE_KEY = 'rehab_dashboard_sessions_v2';
const LEGACY_DASHBOARD_STORAGE_KEY = 'rehab_dashboard_history_v1';
const DISTRIBUTION_COLORS = ['#f59e0b', '#38bdf8', '#06b6d4', '#8b5cf6', '#10b981', '#ec4899'];

function computeGrade(accuracy: number): 'S' | 'A' | 'B' | 'C' {
  if (accuracy >= 90) return 'S';
  if (accuracy >= 75) return 'A';
  if (accuracy >= 60) return 'B';
  return 'C';
}

function formatTotalDuration(totalDurationSeconds: number): string {
  const secs = Math.max(0, Math.round(totalDurationSeconds));
  if (secs === 0) return '0min';
  if (secs < 60) return `${secs}s`;
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  return hours > 0 ? `${hours}h ${mins}min` : `${mins}min`;
}

function toLocalDayKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function mapEntityToStoredSession(entity: SessionEntity): StoredDashboardSession {
  const accuracy = Math.round(entity.accuracyPercentage ?? 0);
  return {
    id: entity.id,
    patientId: entity.patientId,
    completedAt: entity.completedAt || entity.startedAt || Date.now(),
    score: entity.score ?? 0,
    durationSeconds: Math.max(0, Math.round(entity.durationSeconds ?? 0)),
    accuracy,
    movementsCount: Math.max(0, Math.round(entity.totalRepetitions ?? 0)),
    starsCollected: entity.targetsHit ?? entity.totalRepetitions ?? 0,
    ...(entity.totalTargets !== undefined ? { totalTargets: entity.totalTargets } : {}),
    ...(entity.completedGoal !== undefined ? { completedGoal: entity.completedGoal } : {}),
    movementName: entity.exerciseName || 'Sessão Terapêutica',
    grade: entity.performanceGrade ?? computeGrade(accuracy),
    averageReactionTimeMs: entity.averageReactionTimeMs,
    fastestHitMs: entity.fastestHitMs,
    maxCombo: entity.maxCombo,
    leftLimbHits: entity.leftLimbHits,
    rightLimbHits: entity.rightLimbHits,
    biomechanics: entity.biomechanics,
  };
}

export class DashboardService {
  private static instance: DashboardService | null = null;
  private metricsService: MetricsService;
  private sessions: StoredDashboardSession[] | null = null;
  private cachedSummary: { filterKey: string; summary: DashboardSummaryData } | null = null;

  constructor() {
    this.metricsService = MetricsService.getInstance();
  }

  public static getInstance(): DashboardService {
    if (!DashboardService.instance) {
      DashboardService.instance = new DashboardService();
    }
    return DashboardService.instance;
  }

  public getMetricsService(): MetricsService {
    return this.metricsService;
  }

  private loadStoredSessions(): StoredDashboardSession[] {
    if (this.sessions !== null) {
      return this.sessions;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(DASHBOARD_SESSIONS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.sessions = parsed;
            return parsed;
          }
        }
      }
    } catch {
      // Ignora erro de storage
    }

    this.sessions = [];
    return this.sessions;
  }

  private saveStoredSessions(sessions: StoredDashboardSession[]): void {
    this.sessions = sessions;
    this.cachedSummary = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(DASHBOARD_SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
      }
    } catch {
      // Ignora erro de storage
    }
  }

  /**
   * Obtém os dados reais agregados para o dashboard clínico (opcionalmente filtrados por patientId).
   */
  public getDashboardData(patientId?: string | null): DashboardSummaryData {
    const normalizedFilter = !patientId || patientId === 'ALL' ? 'ALL' : patientId;
    if (this.cachedSummary && this.cachedSummary.filterKey === normalizedFilter) {
      return this.cachedSummary.summary;
    }

    const sessions = this.loadStoredSessions();
    const scoped =
      normalizedFilter === 'ALL'
        ? sessions
        : sessions.filter((s) => s.patientId === normalizedFilter);

    const summary = this.buildSummaryFromSessions(scoped);
    this.cachedSummary = { filterKey: normalizedFilter, summary };
    return summary;
  }

  /**
   * Retorna cópia das sessões armazenadas (filtradas por patientId) ordenadas da mais recente para a mais antiga.
   */
  public getSessions(patientId?: string | null): StoredDashboardSession[] {
    const normalizedFilter = !patientId || patientId === 'ALL' ? 'ALL' : patientId;
    const sessions = this.loadStoredSessions();
    const scoped =
      normalizedFilter === 'ALL'
        ? sessions
        : sessions.filter((s) => s.patientId === normalizedFilter);
    return [...scoped].sort((a, b) => b.completedAt - a.completedAt);
  }

  /**
   * Sincroniza sessões gravadas no IndexedDB para garantir fonte única de verdade
   * entre todos os minijogos (catálogo, futebol, IA, criador e Reach Stars clássico).
   */
  public async syncFromDatabase(patientId?: string | null): Promise<DashboardSummaryData> {
    try {
      const dbSessions = await DatabaseService.getInstance().getAllSessions();
      const current = [...this.loadStoredSessions()];
      const existingIds = new Set(current.map((s) => s.id));
      let added = false;

      for (const entity of dbSessions) {
        if (!entity?.id || existingIds.has(entity.id)) continue;
        current.push(mapEntityToStoredSession(entity));
        existingIds.add(entity.id);
        added = true;
      }

      if (added) {
        current.sort((a, b) => b.completedAt - a.completedAt);
        this.saveStoredSessions(current);
      }
    } catch (err) {
      console.warn('[DashboardService] Falha ao sincronizar sessões com IndexedDB:', err);
    }

    return this.getDashboardData(patientId);
  }

  /**
   * Registra uma nova sessão concluída com deduplicação por id e agregação real.
   */
  public recordCompletedSession(session: {
    id?: string;
    patientId?: string;
    completedAt?: number;
    score: number;
    durationSeconds: number;
    accuracy: number;
    movementsCount: number;
    starsCollected?: number;
    totalTargets?: number;
    completedGoal?: boolean;
    movementName?: string;
    grade?: 'S' | 'A' | 'B' | 'C';
    averageReactionTimeMs?: number;
    fastestHitMs?: number;
    maxCombo?: number;
    leftLimbHits?: number;
    rightLimbHits?: number;
    biomechanics?: SessionBiomechanicsSummary;
  }): void {
    const current = [...this.loadStoredSessions()];
    const completedAt = session.completedAt ?? Date.now();
    const id = session.id ?? `sess_${completedAt}_${Math.random().toString(36).slice(2, 6)}`;

    // Deduplicação estrita: impede gravações duplicadas por re-render ou sync
    if (current.some((s) => s.id === id)) {
      return;
    }

    const entry: StoredDashboardSession = {
      id,
      ...(session.patientId ? { patientId: session.patientId } : {}),
      completedAt,
      score: Math.round(session.score),
      durationSeconds: Math.max(0, Math.round(session.durationSeconds)),
      accuracy: Math.max(0, Math.min(100, Math.round(session.accuracy))),
      movementsCount: Math.max(0, Math.round(session.movementsCount)),
      starsCollected: Math.max(0, Math.round(session.starsCollected ?? 0)),
      ...(session.totalTargets !== undefined ? { totalTargets: session.totalTargets } : {}),
      ...(session.completedGoal !== undefined ? { completedGoal: session.completedGoal } : {}),
      movementName: session.movementName || 'Sessão Terapêutica',
      grade: session.grade ?? computeGrade(session.accuracy),
      averageReactionTimeMs: session.averageReactionTimeMs,
      fastestHitMs: session.fastestHitMs,
      maxCombo: session.maxCombo,
      leftLimbHits: session.leftLimbHits,
      rightLimbHits: session.rightLimbHits,
      biomechanics: session.biomechanics,
    };

    const next = [entry, ...current].sort((a, b) => b.completedAt - a.completedAt);
    this.saveStoredSessions(next);
  }

  /**
   * Remove exclusivamente o histórico e métricas de um paciente específico (LGPD).
   */
  public async deletePatientData(patientId: string): Promise<void> {
    const current = [...this.loadStoredSessions()];
    const remaining = current.filter((s) => s.patientId !== patientId);
    this.saveStoredSessions(remaining);

    try {
      await DatabaseService.getInstance().deleteSessionsByPatientId(patientId);
    } catch (err) {
      console.warn('[DashboardService] Erro ao remover sessões do paciente no IndexedDB:', err);
    }
  }

  /**
   * Apaga o histórico clínico real do Dashboard (sem reinjetar dados fictícios).
   */
  public resetToDefault(): void {
    this.saveStoredSessions([]);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(LEGACY_DASHBOARD_STORAGE_KEY);
      }
    } catch {
      // Ignora erro de storage
    }
  }

  /**
   * Limpeza completa e definitiva (LGPD): remove histórico local e IndexedDB.
   */
  public async clearAllData(): Promise<void> {
    this.resetToDefault();
    this.metricsService.clearSessions();
    try {
      await DatabaseService.getInstance().clearAll();
    } catch (err) {
      console.warn('[DashboardService] Erro ao limpar IndexedDB:', err);
    }
  }

  private buildSummaryFromSessions(sessions: StoredDashboardSession[]): DashboardSummaryData {
    const orderedDesc = [...sessions].sort((a, b) => b.completedAt - a.completedAt);
    const orderedAsc = [...orderedDesc].reverse();

    const totalSessions = orderedDesc.length;
    let totalMovements = 0;
    let totalDurationSeconds = 0;
    let accuracySum = 0;

    for (const s of orderedDesc) {
      totalMovements += s.movementsCount;
      totalDurationSeconds += s.durationSeconds;
      accuracySum += s.accuracy;
    }

    const averageAccuracy = totalSessions > 0 ? Math.round(accuracySum / totalSessions) : 0;
    const clinicalGrade = totalSessions > 0 ? computeGrade(averageAccuracy) : null;

    // Delta real de precisão: compara a metade recente com a metade inicial
    let accuracyDeltaPercentage: number | null = null;
    if (orderedAsc.length >= 2) {
      const half = Math.floor(orderedAsc.length / 2);
      const early = orderedAsc.slice(0, half);
      const recent = orderedAsc.slice(-half);
      const earlyAvg = early.reduce((acc, s) => acc + s.accuracy, 0) / early.length;
      const recentAvg = recent.reduce((acc, s) => acc + s.accuracy, 0) / recent.length;
      accuracyDeltaPercentage = Math.round(recentAvg - earlyAvg);
    }

    // Janela real dos últimos 7 dias (ordem cronológica até hoje)
    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const now = new Date();
    const bucketMap = new Map<
      string,
      {
        day: string;
        fullDate: string;
        movimentos: number;
        durationSec: number;
        accuracySum: number;
        estrelas: number;
        sessoes: number;
      }
    >();
    const dayKeys: string[] = [];

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const key = toLocalDayKey(d.getTime());
      dayKeys.push(key);
      bucketMap.set(key, {
        day: dayNames[d.getDay()],
        fullDate: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        movimentos: 0,
        durationSec: 0,
        accuracySum: 0,
        estrelas: 0,
        sessoes: 0,
      });
    }

    let sessionsThisWeek = 0;
    for (const s of orderedDesc) {
      const key = toLocalDayKey(s.completedAt);
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.movimentos += s.movementsCount;
        bucket.durationSec += s.durationSeconds;
        bucket.accuracySum += s.accuracy;
        bucket.estrelas += s.starsCollected;
        bucket.sessoes += 1;
        sessionsThisWeek += 1;
      }
    }

    const weeklyEvolution: DailyEvolutionData[] = dayKeys.map((key) => {
      const b = bucketMap.get(key)!;
      return {
        day: b.day,
        fullDate: b.fullDate,
        movimentos: b.movimentos,
        tempoMinutos: Math.round((b.durationSec / 60) * 10) / 10,
        precisao: b.sessoes > 0 ? Math.round(b.accuracySum / b.sessoes) : 0,
        estrelas: b.estrelas,
        sessoes: b.sessoes,
      };
    });

    // Distribuição real por exercício/minijogo
    const distCounts = new Map<string, number>();
    for (const s of orderedDesc) {
      const key = s.movementName || 'Sessão Terapêutica';
      distCounts.set(key, (distCounts.get(key) ?? 0) + s.movementsCount);
    }

    const exerciseDistribution: ExerciseDistributionData[] = Array.from(distCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count], idx) => ({
        name,
        count,
        color: DISTRIBUTION_COLORS[idx % DISTRIBUTION_COLORS.length],
      }));

    // Agregação biomecânica real
    let leftHandHits = 0;
    let rightHandHits = 0;
    let maxCombo = 0;
    const reactionSamples: number[] = [];
    const fastestSamples: number[] = [];
    const bioSamples: SessionBiomechanicsSummary[] = [];

    for (const s of orderedDesc) {
      leftHandHits += s.leftLimbHits ?? 0;
      rightHandHits += s.rightLimbHits ?? 0;
      if ((s.maxCombo ?? 0) > maxCombo) maxCombo = s.maxCombo ?? 0;
      if (s.averageReactionTimeMs && s.averageReactionTimeMs > 0) {
        reactionSamples.push(s.averageReactionTimeMs);
      }
      if (s.fastestHitMs && s.fastestHitMs > 0) {
        fastestSamples.push(s.fastestHitMs);
      }
      if (s.biomechanics?.hasRealData) {
        bioSamples.push(s.biomechanics);
      }
    }

    const avgReaction =
      reactionSamples.length > 0
        ? Math.round(reactionSamples.reduce((a, b) => a + b, 0) / reactionSamples.length)
        : 0;
    const fastestReaction = fastestSamples.length > 0 ? Math.min(...fastestSamples) : 0;

    const hasRealBiomechanics = bioSamples.length > 0;
    const avgOf = (picker: (b: SessionBiomechanicsSummary) => number): number =>
      bioSamples.length > 0
        ? Math.round(bioSamples.reduce((acc, b) => acc + picker(b), 0) / bioSamples.length)
        : 0;

    const reachHeatmap = mergeReachHeatmaps(bioSamples.map((b) => b.reachHeatmap));

    const aggregatedBiomechanics: AggregatedBiomechanicsSummary = {
      hasRealBiomechanics,
      averageReactionTimeMs: avgReaction,
      fastestReactionTimeMs: fastestReaction,
      maxCombo,
      leftHandHits,
      rightHandHits,
      avgShoulderElevationDeg: avgOf((b) => b.peakShoulderElevationDeg),
      smoothnessIndex: avgOf((b) => b.smoothnessIndex),
      tremorStabilityScore: avgOf((b) => b.tremorStabilityScore),
      fatigueResistanceScore: avgOf((b) => b.fatigueResistanceScore),
      trunkCompensationRate: avgOf((b) => b.trunkCompensationRate),
      ...(reachHeatmap.totalHits > 0 ? { reachHeatmap } : {}),
    };

    const recentSessions = orderedDesc.slice(0, 12).map((s) => {
      const d = new Date(s.completedAt);
      const mins = Math.floor(s.durationSeconds / 60);
      const remSecs = s.durationSeconds % 60;
      const durationStr = mins > 0 ? `${mins}m ${String(remSecs).padStart(2, '0')}s` : `${remSecs}s`;
      return {
        id: s.id,
        date: d.toLocaleDateString('pt-BR'),
        time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        type: s.movementName,
        movements: s.movementsCount,
        duration: durationStr,
        accuracy: s.accuracy,
        grade: s.grade,
      };
    });

    return {
      totalSessions,
      totalMovements,
      totalDurationFormatted: formatTotalDuration(totalDurationSeconds),
      totalDurationSeconds,
      averageAccuracy,
      sessionsThisWeek,
      accuracyDeltaPercentage,
      clinicalGrade,
      weeklyEvolution,
      exerciseDistribution,
      weeklyGoalPercentage: Math.min(100, Math.round((sessionsThisWeek / 10) * 100)),
      aggregatedBiomechanics,
      recentSessions,
    };
  }
}
