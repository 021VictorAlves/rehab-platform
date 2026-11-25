import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExerciseTracker } from './ExerciseTracker';
import { MetricsService } from './MetricsService';

describe('ExerciseTracker & MetricsService - Contador Terapêutico', () => {
  beforeEach(() => {
    MetricsService.getInstance().clearSessions();
  });

  it('1. Deve contar repetição completa e registrar amplitude, duração, horário e velocidade', () => {
    const onRepetition = vi.fn();
    const tracker = new ExerciseTracker(
      {
        exerciseId: 'ELBOW_FLEXION',
        exerciseName: 'Flexão de Cotovelo',
        minRomThreshold: 50,
      },
      onRepetition
    );

    let t = 1000;
    // 1. Posição inicial de repouso (cotovelo estendido a 160°)
    tracker.update(160, t);

    // 2. Movimento concêntrico de flexão (160° -> 130° -> 90° -> 60°) ao longo de 1 segundo
    t += 300;
    tracker.update(130, t);
    t += 300;
    tracker.update(90, t);
    t += 400;
    tracker.update(60, t); // Pico de flexão (amplitude = 160 - 60 = 100 graus)

    // 3. Movimento excêntrico de retorno (60° -> 110° -> 155°) ao longo de 1 segundo
    t += 400;
    tracker.update(110, t);
    t += 600;
    const completedRep = tracker.update(155, t); // Retornou à linha de base (repouso)

    // Asserções dos Requisitos
    expect(completedRep).not.toBeNull();
    if (completedRep) {
      // Repetições contadas
      expect(completedRep.repetitionNumber).toBe(1);

      // Horário registrado
      expect(completedRep.startTime).toBeGreaterThan(0);
      expect(completedRep.endTime).toBe(t);
      expect(completedRep.completedAt).toContain('T'); // Formato ISO 8601

      // Duração registrada
      expect(completedRep.durationMs).toBe(2000); // 3000 - 1000 ms
      expect(completedRep.durationSeconds).toBe(2.0);

      // Amplitude (ROM) registrada
      expect(completedRep.baselineValue).toBe(160);
      expect(completedRep.peakValue).toBe(60);
      expect(completedRep.amplitude).toBe(100);

      // Velocidade do movimento registrada
      expect(completedRep.averageVelocity).toBeGreaterThan(0);
      expect(completedRep.peakVelocity).toBeGreaterThan(0);

      // Escore de fluidez motora
      expect(completedRep.smoothnessScore).toBeGreaterThanOrEqual(10);
      expect(completedRep.smoothnessScore).toBeLessThanOrEqual(100);
    }

    expect(onRepetition).toHaveBeenCalledTimes(1);
  });

  it('2. Não deve computar repetição se a amplitude for insuficiente (menor que o limiar terapêutico)', () => {
    const tracker = new ExerciseTracker({
      exerciseId: 'ELBOW_FLEXION',
      exerciseName: 'Flexão de Cotovelo',
      minRomThreshold: 50,
    });

    let t = 1000;
    tracker.update(160, t);
    t += 200;
    tracker.update(145, t); // Deslocamento de apenas 15 graus (abaixo de 50)
    t += 200;
    const rep = tracker.update(160, t);

    expect(rep).toBeNull();
    expect(tracker.getRepetitions().length).toBe(0);
  });

  it('3. Deve computar resumo de sessão e persistir no MetricsService', () => {
    const tracker = new ExerciseTracker({
      exerciseId: 'SHOULDER_ABDUCTION',
      exerciseName: 'Abdução de Ombro',
      minRomThreshold: 40,
    });

    let t = 0;
    // Rep 1 (ROM: 80 graus, 1.5s)
    tracker.update(10, (t += 100));
    tracker.update(50, (t += 400));
    tracker.update(90, (t += 400));
    tracker.update(50, (t += 400));
    tracker.update(12, (t += 300));

    // Rep 2 (ROM: 75 graus, 1.2s)
    tracker.update(12, (t += 100));
    tracker.update(50, (t += 300));
    tracker.update(87, (t += 300));
    tracker.update(50, (t += 300));
    tracker.update(15, (t += 300));

    const session = tracker.finishSession('Paciente cooperativo sem queixa álgica');

    expect(session.totalRepetitions).toBe(2);
    expect(session.summary.averageAmplitude).toBeGreaterThan(70);
    expect(session.summary.peakAmplitude).toBe(80);
    expect(session.summary.averageVelocity).toBeGreaterThan(0);
    expect(session.patientNotes).toBe('Paciente cooperativo sem queixa álgica');

    // Persistência com MetricsService
    const metricsService = MetricsService.getInstance();
    metricsService.saveSession(session);

    const saved = metricsService.getAllSessions();
    expect(saved.length).toBe(1);
    expect(saved[0].id).toBe(session.id);
    expect(saved[0].totalRepetitions).toBe(2);

    // Exportação para prontuário CSV
    const csv = metricsService.exportToCSV();
    expect(csv).toContain('ID_Sessao,Exercicio,Horario_Conclusao');
    expect(csv).toContain('Abdução de Ombro');
  });

  it('4. Deve computar evolução histórica do paciente (Trend Summary)', () => {
    const service = MetricsService.getInstance();

    const session1 = {
      id: 's1',
      exerciseId: 'ELBOW_FLEXION',
      exerciseName: 'Flexão de Cotovelo',
      startedAt: 1000,
      completedAt: 5000,
      totalDurationMs: 4000,
      totalRepetitions: 5,
      repetitions: [],
      summary: {
        totalRepetitions: 5,
        totalDurationMs: 4000,
        averageRepDurationMs: 800,
        averageAmplitude: 60,
        peakAmplitude: 65,
        minAmplitude: 55,
        averageVelocity: 50,
        peakVelocity: 80,
        cadenceRpm: 15,
        smoothnessAverage: 70,
        fatigueIndex: 10,
      },
    };

    const session2 = {
      id: 's2',
      exerciseId: 'ELBOW_FLEXION',
      exerciseName: 'Flexão de Cotovelo',
      startedAt: 10000,
      completedAt: 15000,
      totalDurationMs: 5000,
      totalRepetitions: 8,
      repetitions: [],
      summary: {
        totalRepetitions: 8,
        totalDurationMs: 5000,
        averageRepDurationMs: 625,
        averageAmplitude: 90, // Evoluiu de 60 para 90 (+50% ROM)
        peakAmplitude: 95,
        minAmplitude: 85,
        averageVelocity: 75, // Velocidade aumentou de 50 para 75 (+50%)
        peakVelocity: 110,
        cadenceRpm: 20,
        smoothnessAverage: 85,
        fatigueIndex: 5,
      },
    };

    service.saveSession(session1);
    service.saveSession(session2);

    const trend = service.getTrendSummary('ELBOW_FLEXION');
    expect(trend).not.toBeNull();
    if (trend) {
      expect(trend.totalSessions).toBe(2);
      expect(trend.totalRepetitions).toBe(13);
      expect(trend.romProgressionPercentage).toBe(50);
      expect(trend.velocityProgressionPercentage).toBe(50);
      expect(trend.bestRom).toBe(95);
    }
  });
});
