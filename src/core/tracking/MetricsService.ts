import { sanitizeCsvCell } from '../security/mediaValidation';
import type { ExerciseTrendSummary, SessionRecord } from './types';

const STORAGE_KEY = 'rehab_platform_sessions_v1';

export class MetricsService {
  private static instance: MetricsService | null = null;
  private inMemorySessions: SessionRecord[] = [];

  public static getInstance(): MetricsService {
    if (!MetricsService.instance) {
      MetricsService.instance = new MetricsService();
    }
    return MetricsService.instance;
  }

  public saveSession(session: SessionRecord): void {
    // 1. Atualiza memória interna
    this.inMemorySessions = [session, ...this.inMemorySessions.filter((s) => s.id !== session.id)];

    // 2. Persiste em LocalStorage se disponível (Navegador)
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.inMemorySessions));
      }
    } catch (err) {
      console.warn('Falha ao persistir em LocalStorage:', err);
    }
  }

  public getAllSessions(): SessionRecord[] {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SessionRecord[];
          this.inMemorySessions = parsed;
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Falha ao ler LocalStorage:', err);
    }

    return [...this.inMemorySessions];
  }

  public getSessionById(id: string): SessionRecord | null {
    const sessions = this.getAllSessions();
    return sessions.find((s) => s.id === id) ?? null;
  }

  public getSessionsByExercise(exerciseId: string): SessionRecord[] {
    const sessions = this.getAllSessions();
    return sessions.filter((s) => s.exerciseId === exerciseId);
  }

  public clearSessions(): void {
    this.inMemorySessions = [];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (err) {
      console.warn('Falha ao limpar LocalStorage:', err);
    }
  }

  public getTrendSummary(exerciseId: string): ExerciseTrendSummary | null {
    const sessions = this.getSessionsByExercise(exerciseId);
    if (sessions.length === 0) return null;

    // Da mais antiga para a mais recente
    const chronological = [...sessions].reverse();
    const firstSession = chronological[0];
    const latestSession = chronological[chronological.length - 1];

    let totalReps = 0;
    let bestRom = 0;

    for (const s of sessions) {
      totalReps += s.totalRepetitions;
      if (s.summary.peakAmplitude > bestRom) {
        bestRom = s.summary.peakAmplitude;
      }
    }

    const initialRom = firstSession.summary.averageAmplitude;
    const currentRom = latestSession.summary.averageAmplitude;
    const romProgressionPercentage =
      initialRom > 0 ? Math.round(((currentRom - initialRom) / initialRom) * 100) : 0;

    const initialVel = firstSession.summary.averageVelocity;
    const currentVel = latestSession.summary.averageVelocity;
    const velocityProgressionPercentage =
      initialVel > 0 ? Math.round(((currentVel - initialVel) / initialVel) * 100) : 0;

    return {
      exerciseId,
      totalSessions: sessions.length,
      totalRepetitions: totalReps,
      romProgressionPercentage,
      velocityProgressionPercentage,
      bestRom,
      lastSessionDate: new Date(latestSession.completedAt).toLocaleDateString('pt-BR'),
    };
  }

  public exportToCSV(): string {
    const sessions = this.getAllSessions();
    const headers = [
      'ID_Sessao',
      'Exercicio',
      'Horario_Conclusao',
      'Numero_Repeticao',
      'Duracao_Segundos',
      'Amplitude_Graus',
      'Velocidade_Media_Graus_Por_Seg',
      'Velocidade_Pico_Graus_Por_Seg',
      'Fluidez_Motora_Score',
    ];

    const rows: string[] = [headers.join(',')];

    for (const session of sessions) {
      for (const rep of session.repetitions) {
        rows.push(
          [
            sanitizeCsvCell(session.id),
            sanitizeCsvCell(rep.exerciseName),
            sanitizeCsvCell(rep.completedAt),
            sanitizeCsvCell(rep.repetitionNumber),
            sanitizeCsvCell(rep.durationSeconds),
            sanitizeCsvCell(rep.amplitude),
            sanitizeCsvCell(rep.averageVelocity),
            sanitizeCsvCell(rep.peakVelocity),
            sanitizeCsvCell(rep.smoothnessScore),
          ].join(',')
        );
      }
    }

    return rows.join('\n');
  }

  public exportToJSON(): string {
    return JSON.stringify(this.getAllSessions(), null, 2);
  }
}
