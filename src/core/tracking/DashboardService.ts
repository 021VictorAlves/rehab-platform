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

export interface DashboardSummaryData {
  totalSessions: number;
  totalMovements: number;
  totalDurationFormatted: string;
  totalDurationSeconds: number;
  averageAccuracy: number;
  weeklyEvolution: DailyEvolutionData[];
  exerciseDistribution: ExerciseDistributionData[];
  weeklyGoalPercentage: number;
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

const DASHBOARD_STORAGE_KEY = 'rehab_dashboard_history_v1';

export class DashboardService {
  private static instance: DashboardService | null = null;
  private metricsService: MetricsService;
  private inMemoryData: DashboardSummaryData | null = null;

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

  /**
   * Obtém os dados agregados para o dashboard clínico
   */
  public getDashboardData(): DashboardSummaryData {
    if (this.inMemoryData) {
      return this.inMemoryData;
    }

    const stored = this.loadCustomDashboardData();
    if (stored) {
      this.inMemoryData = stored;
      return stored;
    }

    const seed = this.generateSeedDashboardData();
    this.inMemoryData = seed;
    return seed;
  }

  /**
   * Salva uma nova sessão concluída agregando aos dados do dashboard
   */
  public recordCompletedSession(session: {
    score: number;
    durationSeconds: number;
    accuracy: number;
    movementsCount: number;
    starsCollected?: number;
    movementName?: string;
  }): void {
    const current = this.getDashboardData();

    const todayDate = new Date();
    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const dayShort = dayNames[todayDate.getDay()];
    const dateFormatted = todayDate.toLocaleDateString('pt-BR');
    const timeFormatted = todayDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    // Atualiza evolução diária
    const evolution = [...current.weeklyEvolution];
    const todayIndex = evolution.findIndex((d) => d.day === dayShort);

    if (todayIndex >= 0) {
      evolution[todayIndex] = {
        ...evolution[todayIndex],
        movimentos: evolution[todayIndex].movimentos + session.movementsCount,
        tempoMinutos: Math.round((evolution[todayIndex].tempoMinutos + session.durationSeconds / 60) * 10) / 10,
        precisao: Math.round((evolution[todayIndex].precisao + session.accuracy) / 2),
        estrelas: evolution[todayIndex].estrelas + (session.starsCollected ?? 0),
        sessoes: evolution[todayIndex].sessoes + 1,
      };
    }

    // Avalia o grau de desempenho
    let grade: 'S' | 'A' | 'B' | 'C' = 'B';
    if (session.accuracy >= 90) grade = 'S';
    else if (session.accuracy >= 75) grade = 'A';
    else if (session.accuracy < 60) grade = 'C';

    const newDurationSeconds = current.totalDurationSeconds + session.durationSeconds;
    const hours = Math.floor(newDurationSeconds / 3600);
    const mins = Math.floor((newDurationSeconds % 3600) / 60);
    const durationFormatted = hours > 0 ? `${hours}h ${mins}min` : `${mins}min`;

    const updatedData: DashboardSummaryData = {
      totalSessions: current.totalSessions + 1,
      totalMovements: current.totalMovements + session.movementsCount,
      totalDurationSeconds: newDurationSeconds,
      totalDurationFormatted: durationFormatted,
      averageAccuracy: Math.round((current.averageAccuracy * current.totalSessions + session.accuracy) / (current.totalSessions + 1)),
      weeklyEvolution: evolution,
      exerciseDistribution: current.exerciseDistribution,
      weeklyGoalPercentage: Math.min(100, Math.round(((current.totalSessions + 1) / 10) * 100)),
      recentSessions: [
        {
          id: `sess_${Date.now()}`,
          date: dateFormatted,
          time: timeFormatted,
          type: session.movementName || 'Reach Stars & Exercícios',
          movements: session.movementsCount,
          duration: `${Math.round(session.durationSeconds)}s`,
          accuracy: session.accuracy,
          grade,
        },
        ...current.recentSessions.slice(0, 9),
      ],
    };

    this.saveDashboardData(updatedData);
  }

  private loadCustomDashboardData(): DashboardSummaryData | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(DASHBOARD_STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      }
    } catch {
      // Ignora erro de storage
    }
    return null;
  }

  public saveDashboardData(data: DashboardSummaryData): void {
    this.inMemoryData = data;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(DASHBOARD_STORAGE_KEY, JSON.stringify(data));
      }
    } catch {
      // Ignora erro de storage
    }
  }

  public resetToDefault(): void {
    const seed = this.generateSeedDashboardData();
    this.saveDashboardData(seed);
  }

  /**
   * Dados clínicos padrão de evolução semanal para demonstração imediata de alta qualidade
   */
  private generateSeedDashboardData(): DashboardSummaryData {
    const weeklyEvolution: DailyEvolutionData[] = [
      { day: 'Seg', fullDate: '28/09', movimentos: 35, tempoMinutos: 12.5, precisao: 78, estrelas: 18, sessoes: 2 },
      { day: 'Ter', fullDate: '29/09', movimentos: 42, tempoMinutos: 15.0, precisao: 82, estrelas: 24, sessoes: 2 },
      { day: 'Qua', fullDate: '30/09', movimentos: 50, tempoMinutos: 18.2, precisao: 85, estrelas: 30, sessoes: 3 },
      { day: 'Qui', fullDate: '01/10', movimentos: 58, tempoMinutos: 20.4, precisao: 89, estrelas: 36, sessoes: 3 },
      { day: 'Sex', fullDate: '02/10', movimentos: 65, tempoMinutos: 22.0, precisao: 93, estrelas: 42, sessoes: 3 },
      { day: 'Sáb', fullDate: '03/10', movimentos: 74, tempoMinutos: 25.5, precisao: 95, estrelas: 48, sessoes: 4 },
      { day: 'Dom', fullDate: '04/10', movimentos: 45, tempoMinutos: 16.0, precisao: 92, estrelas: 28, sessoes: 2 },
    ];

    const exerciseDistribution: ExerciseDistributionData[] = [
      { name: 'Reach Stars (Mãos)', count: 226, color: '#f59e0b' },
      { name: 'Braço D. Levantado', count: 94, color: '#38bdf8' },
      { name: 'Braço E. Levantado', count: 86, color: '#06b6d4' },
      { name: 'Abrir / Fechar Braços', count: 68, color: '#8b5cf6' },
      { name: 'Ambos Braços', count: 52, color: '#10b981' },
    ];

    return {
      totalSessions: 19,
      totalMovements: 526,
      totalDurationSeconds: 7776, // ~2h 09min
      totalDurationFormatted: '2h 10min',
      averageAccuracy: 88,
      weeklyEvolution,
      exerciseDistribution,
      weeklyGoalPercentage: 85,
      recentSessions: [
        {
          id: 'sess_1',
          date: 'Hoje',
          time: '20:45',
          type: 'Reach Stars & Alcance',
          movements: 74,
          duration: '12m 30s',
          accuracy: 95,
          grade: 'S',
        },
        {
          id: 'sess_2',
          date: 'Ontem',
          time: '18:20',
          type: 'Reconhecimento Postural',
          movements: 65,
          duration: '11m 15s',
          accuracy: 93,
          grade: 'S',
        },
        {
          id: 'sess_3',
          date: '01/10',
          time: '15:10',
          type: 'Alcance + Flexão Cotovelo',
          movements: 58,
          duration: '10m 00s',
          accuracy: 89,
          grade: 'A',
        },
        {
          id: 'sess_4',
          date: '30/09',
          time: '09:30',
          type: 'Reach Stars Livre',
          movements: 50,
          duration: '09m 40s',
          accuracy: 85,
          grade: 'A',
        },
        {
          id: 'sess_5',
          date: '29/09',
          time: '16:00',
          type: 'Exercício Biomecânico',
          movements: 42,
          duration: '08m 15s',
          accuracy: 82,
          grade: 'B',
        },
      ],
    };
  }
}
