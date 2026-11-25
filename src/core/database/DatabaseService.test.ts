import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseService } from './DatabaseService';
import type { ExerciseEntity, MetricEntity, ScoreEntity, SessionEntity } from './types';

describe('DatabaseService (IndexedDB Persistence)', () => {
  let db: DatabaseService;

  beforeEach(async () => {
    db = DatabaseService.getInstance();
    await db.clearAll();
  });

  describe('Exercícios', () => {
    it('deve salvar, buscar e listar exercícios', async () => {
      const exercise: ExerciseEntity = {
        id: 'ex_1',
        name: 'Elevação de Braço Direito',
        description: 'Treino de amplitude de ombro',
        category: 'UPPER_LIMB',
        targetJoint: 'Ombro',
        minRomThreshold: 80,
        active: true,
        createdAt: Date.now(),
      };

      await db.saveExercise(exercise);
      const retrieved = await db.getExerciseById('ex_1');
      expect(retrieved).not.toBeNull();
      expect(retrieved?.name).toBe('Elevação de Braço Direito');

      const all = await db.getAllExercises();
      expect(all.length).toBe(1);
    });

    it('deve deletar um exercício cadastrado', async () => {
      await db.saveExercise({
        id: 'ex_del',
        name: 'Teste Delete',
        description: 'desc',
        category: 'POSTURE',
        targetJoint: 'Coluna',
        active: true,
        createdAt: Date.now(),
      });

      const deleted = await db.deleteExercise('ex_del');
      expect(deleted).toBe(true);
      const retrieved = await db.getExerciseById('ex_del');
      expect(retrieved).toBeNull();
    });

    it('deve inicializar catálogo padrão de exercícios quando vazio', async () => {
      await db.initDefaultExercises();
      const exercises = await db.getAllExercises();
      expect(exercises.length).toBe(5);
      expect(exercises.some((e) => e.id === 'reach_stars')).toBe(true);
    });
  });

  describe('Sessões', () => {
    it('deve salvar e recuperar sessões de treino com ordenação temporal', async () => {
      const s1: SessionEntity = {
        id: 'sess_1',
        exerciseId: 'reach_stars',
        exerciseName: 'Reach Stars',
        startedAt: 1000,
        completedAt: 2000,
        durationSeconds: 60,
        totalRepetitions: 15,
        accuracyPercentage: 88,
      };

      const s2: SessionEntity = {
        id: 'sess_2',
        exerciseId: 'right_arm_raise',
        exerciseName: 'Elevação Braço',
        startedAt: 3000,
        completedAt: 5000,
        durationSeconds: 120,
        totalRepetitions: 20,
        accuracyPercentage: 92,
      };

      await db.saveSession(s1);
      await db.saveSession(s2);

      const all = await db.getAllSessions();
      expect(all.length).toBe(2);
      expect(all[0].id).toBe('sess_2'); // Mais recente primeiro
    });

    it('deve deletar sessão existente', async () => {
      await db.saveSession({
        id: 'sess_del',
        exerciseId: 'ex_1',
        exerciseName: 'Nome',
        startedAt: 100,
        completedAt: 200,
        durationSeconds: 10,
        totalRepetitions: 5,
      });

      await db.deleteSession('sess_del');
      const retrieved = await db.getSessionById('sess_del');
      expect(retrieved).toBeNull();
    });
  });

  describe('Métricas', () => {
    it('deve salvar métricas individuais e em lote (batch)', async () => {
      const m1: MetricEntity = {
        id: 'met_1',
        sessionId: 'sess_1',
        exerciseId: 'ex_1',
        timestamp: 1500,
        repetitionNumber: 1,
        amplitude: 85,
        averageVelocity: 45,
        peakVelocity: 60,
        smoothnessScore: 92,
        accuracyPercentage: 90,
      };

      const m2: MetricEntity = {
        id: 'met_2',
        sessionId: 'sess_1',
        exerciseId: 'ex_1',
        timestamp: 1600,
        repetitionNumber: 2,
        amplitude: 90,
        averageVelocity: 48,
        peakVelocity: 65,
        smoothnessScore: 95,
        accuracyPercentage: 95,
      };

      await db.saveMetricsBatch([m1, m2]);
      const sessionMetrics = await db.getMetricsBySessionId('sess_1');
      expect(sessionMetrics.length).toBe(2);
      expect(sessionMetrics[1].amplitude).toBe(90);
    });
  });

  describe('Pontuações (Scores)', () => {
    it('deve registrar pontuações e identificar o recorde (high score)', async () => {
      const sc1: ScoreEntity = {
        id: 'sc_1',
        sessionId: 'sess_1',
        gameType: 'REACH_STARS',
        score: 180,
        starsCollected: 12,
        accuracyPercentage: 90,
        averageReactionTimeMs: 1400,
        leftHandHits: 6,
        rightHandHits: 6,
        maxCombo: 5,
        timestamp: 1000,
      };

      const sc2: ScoreEntity = {
        id: 'sc_2',
        sessionId: 'sess_2',
        gameType: 'REACH_STARS',
        score: 340,
        starsCollected: 22,
        accuracyPercentage: 96,
        averageReactionTimeMs: 1100,
        leftHandHits: 10,
        rightHandHits: 12,
        maxCombo: 9,
        timestamp: 2000,
      };

      await db.saveScore(sc1);
      await db.saveScore(sc2);

      const all = await db.getAllScores();
      expect(all.length).toBe(2);

      const highScore = await db.getHighScore('REACH_STARS');
      expect(highScore).toBe(340);
    });
  });

  describe('Exportação e Limpeza Geral', () => {
    it('deve exportar todos os dados e permitir limpar tudo', async () => {
      await db.initDefaultExercises();
      await db.saveSession({
        id: 's_exp',
        exerciseId: 'reach_stars',
        exerciseName: 'Reach Stars',
        startedAt: 1,
        completedAt: 2,
        durationSeconds: 10,
        totalRepetitions: 2,
      });

      const exportData = await db.exportAll();
      expect(exportData.exercises.length).toBe(5);
      expect(exportData.sessions.length).toBe(1);

      await db.clearAll();
      const exercisesAfter = await db.getAllExercises();
      const sessionsAfter = await db.getAllSessions();
      expect(exercisesAfter.length).toBe(0);
      expect(sessionsAfter.length).toBe(0);
    });
  });
});
