import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Star } from './Star';
import { CollisionDetector } from './CollisionDetector';
import { ScoreSystem } from './ScoreSystem';
import { GameEngine } from './GameEngine';
import { SoundManager } from './SoundManager';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

describe('Reach Stars Minigame', () => {
  describe('Star', () => {
    it('deve inicializar com parâmetros corretos', () => {
      const star = new Star(0.5, 0.4, 0.05, 15, 'standard', 1000);
      expect(star.x).toBe(0.5);
      expect(star.y).toBe(0.4);
      expect(star.radius).toBe(0.05);
      expect(star.points).toBe(15);
      expect(star.collected).toBe(false);
      expect(star.spawnTime).toBe(1000);
    });

    it('deve gerar estrela aleatória respeitando limites configurados', () => {
      const star = Star.spawnRandom({
        minX: 0.2,
        maxX: 0.8,
        minY: 0.3,
        maxY: 0.7,
      });

      expect(star.x).toBeGreaterThanOrEqual(0.2);
      expect(star.x).toBeLessThanOrEqual(0.8);
      expect(star.y).toBeGreaterThanOrEqual(0.3);
      expect(star.y).toBeLessThanOrEqual(0.7);
      expect(star.collected).toBe(false);
    });

    it('deve disparar a animação de coleta e progredir até finalizar', () => {
      const star = new Star(0.5, 0.5, 0.05, 20);
      expect(star.isCollecting).toBe(false);

      const points = star.collect('right_hand', 1500);
      expect(points).toBe(20);
      expect(star.collected).toBe(true);
      expect(star.isCollecting).toBe(true);
      expect(star.collectProgress).toBe(0);

      // Atualiza metade do tempo de animação (140ms de 280ms)
      star.update(140);
      expect(star.collectProgress).toBeCloseTo(0.5, 1);
      expect(star.isFinished).toBe(false);

      // Conclui a animação
      star.update(150);
      expect(star.collectProgress).toBe(1.0);
      expect(star.isFinished).toBe(true);
    });

    it('não deve permitir coletar duas vezes a mesma estrela', () => {
      const star = new Star(0.5, 0.5);
      star.collect('left_hand', 1000);
      const secondTry = star.collect('right_hand', 1100);
      expect(secondTry).toBe(0);
    });
  });

  describe('CollisionDetector', () => {
    it('deve extrair coordenadas completas das mãos (punho, dedos e centro)', () => {
      const detector = new CollisionDetector({ handRadius: 0.05, minConfidence: 0.5 });
      const landmarks: NormalizedLandmark[] = Array(33).fill({ x: 0, y: 0, z: 0, visibility: 0 });

      // Mão Direita: Punho (16), Indicador (20), Polegar (22), Mínimo (18)
      landmarks[16] = { x: 0.6, y: 0.5, z: 0, visibility: 0.9 };
      landmarks[20] = { x: 0.65, y: 0.45, z: 0, visibility: 0.9 };
      landmarks[22] = { x: 0.62, y: 0.48, z: 0, visibility: 0.85 };
      landmarks[18] = { x: 0.68, y: 0.52, z: 0, visibility: 0.85 };

      const coords = detector.extractHandCoordinates(landmarks);
      expect(coords.length).toBe(1);
      expect(coords[0].type).toBe('right_hand');
      expect(coords[0].keyPoints.length).toBe(4);
      expect(coords[0].center.x).toBeCloseTo((0.6 + 0.65 + 0.62 + 0.68) / 4, 3);
    });

    it('deve permitir configurar a margem de colisão e influenciar o alcance', () => {
      const detector = new CollisionDetector({ handRadius: 0.04, margin: 0.0 });
      const star = new Star(0.5, 0.5, 0.05);

      // Ponto na distância 0.11 (maior que raio 0.05 + mão 0.04 = 0.09)
      const hand: { x: number; y: number; confidence: number; type: 'right_hand' } = {
        x: 0.61,
        y: 0.5,
        confidence: 0.9,
        type: 'right_hand',
      };

      // Sem margem (limite = 0.09): não deve colidir
      expect(detector.checkPoint(hand, star).hasCollided).toBe(false);

      // Adiciona margem de +0.03 (limite passa a ser 0.09 + 0.03 = 0.12): deve colidir!
      detector.setMargin(0.03);
      expect(detector.getMargin()).toBe(0.03);
      expect(detector.checkPoint(hand, star).hasCollided).toBe(true);
    });

    it('deve calcular porcentagem de proximidade corretamente', () => {
      const detector = new CollisionDetector({ handRadius: 0.05, margin: 0.0 });
      const star = new Star(0.5, 0.5, 0.05);

      // Ponto exatamente sobre a estrela
      const exactHand = { x: 0.5, y: 0.5, confidence: 0.9, type: 'left_hand' as const };
      const resTouch = detector.checkPoint(exactHand, star);
      expect(resTouch.hasCollided).toBe(true);
      expect(resTouch.proximityPercentage).toBe(100);

      // Ponto muito distante
      const farHand = { x: 0.99, y: 0.99, confidence: 0.9, type: 'left_hand' as const };
      const resFar = detector.checkPoint(farHand, star);
      expect(resFar.hasCollided).toBe(false);
      expect(resFar.proximityPercentage).toBe(0);
    });
  });

  describe('SoundManager', () => {
    it('deve gerenciar estado de volume e mute corretamente', () => {
      const sound = new SoundManager({ volume: 0.7, muted: false });
      expect(sound.getVolume()).toBe(0.7);
      expect(sound.isSoundMuted()).toBe(false);

      sound.setMuted(true);
      expect(sound.isSoundMuted()).toBe(true);

      sound.setVolume(0.35);
      expect(sound.getVolume()).toBe(0.35);
    });
  });

  describe('ScoreSystem', () => {
    let scoreSystem: ScoreSystem;

    beforeEach(() => {
      scoreSystem = new ScoreSystem();
      scoreSystem.start(1000);
    });

    it('deve registrar acerto, somar pontos e registrar métricas da mão', () => {
      const star = new Star(0.5, 0.5, 0.05, 10, 'standard', 1000);
      const event = scoreSystem.recordHit(star, 'right_hand', 2000);

      expect(event.pointsAdded).toBeGreaterThanOrEqual(10);
      expect(event.totalScore).toBe(scoreSystem.getScore());
      expect(event.hand).toBe('right_hand');

      const metrics = scoreSystem.getMetrics(2500);
      expect(metrics.score).toBe(event.totalScore);
      expect(metrics.successfulHits).toBe(1);
      expect(metrics.rightHandHits).toBe(1);
      expect(metrics.leftHandHits).toBe(0);
      expect(metrics.accuracyPercentage).toBe(100);
    });

    it('deve computar combo crescente e multiplicador de pontuação', () => {
      const star1 = new Star(0.5, 0.5, 0.05, 10, 'standard', 1000);
      const star2 = new Star(0.6, 0.6, 0.05, 10, 'standard', 2000);
      const star3 = new Star(0.4, 0.4, 0.05, 10, 'standard', 3000);

      scoreSystem.recordHit(star1, 'left_hand', 1500);
      const event2 = scoreSystem.recordHit(star2, 'right_hand', 2500);
      const event3 = scoreSystem.recordHit(star3, 'left_hand', 3500);

      expect(event2.comboCount).toBe(2);
      expect(event3.comboCount).toBe(3);
      expect(event3.multiplier).toBe(1.5);
    });
  });

  describe('GameEngine', () => {
    it('deve gerar ondas de choque e partículas ao detectar colisão', () => {
      const onScoreEvent = vi.fn();
      const engine = new GameEngine({
        collisionMargin: 0.03,
        onScoreEvent,
      });

      engine.start(1000);
      const initialStar = engine.getStars()[0];

      // Mão posicionada na estrela
      const landmarks: NormalizedLandmark[] = Array(33).fill({ x: 0, y: 0, z: 0, visibility: 0 });
      landmarks[16] = { x: initialStar.x, y: initialStar.y, z: 0, visibility: 0.95 };

      // Dentro dos 450ms de carência não deve pontuar antecipadamente
      const preArmSnapshot = engine.update(landmarks, 1050);
      expect(preArmSnapshot.metrics.score).toBe(0);

      // Após 450ms de carência, exige 2 frames consecutivos para confirmar
      const frame1 = engine.update(landmarks, 1460);
      expect(frame1.metrics.score).toBe(0);

      const snapshot = engine.update(landmarks, 1480);

      expect(onScoreEvent).toHaveBeenCalledTimes(1);
      expect(snapshot.metrics.score).toBeGreaterThan(0);
      expect(snapshot.particlesCount).toBeGreaterThan(0);
      expect(snapshot.shockwavesCount).toBeGreaterThan(0);
    });

    it('deve bloquear múltiplas estrelas no mesmo frame, respeitar cooldown pós-acerto e exclusividade de mão', () => {
      const onWrongHandAttempt = vi.fn();
      const onScoreEvent = vi.fn();
      const engine = new GameEngine({
        targetLimbMode: 'left',
        maxSimultaneousStars: 2,
        collisionMargin: 0.025,
        onScoreEvent,
        onWrongHandAttempt,
      });

      engine.start(1000);
      const [starA, starB] = engine.getStars();
      expect(starA.targetLimb).toBe('left');
      expect(starB.targetLimb).toBe('left');

      // Ambas as mãos (esquerda e direita) em cima da starA -> BLOQUEADO por exclusividade estrita!
      const bothHandsOnA: NormalizedLandmark[] = Array(33).fill({ x: 0.95, y: 0.95, z: 0, visibility: 0 });
      bothHandsOnA[15] = { x: starA.x, y: starA.y, z: 0, visibility: 0.95 };
      bothHandsOnA[16] = { x: starA.x + 0.06, y: starA.y, z: 0, visibility: 0.95 };

      engine.update(bothHandsOnA, 1500);
      engine.update(bothHandsOnA, 1520);
      expect(onScoreEvent).not.toHaveBeenCalled();
      expect(onWrongHandAttempt).toHaveBeenCalled();

      // Somente mão esquerda coleta starA após 2 frames válidos
      const onlyLeftOnA: NormalizedLandmark[] = Array(33).fill({ x: 0.1, y: 0.9, z: 0, visibility: 0 });
      onlyLeftOnA[15] = { x: starA.x, y: starA.y, z: 0, visibility: 0.95 };
      onlyLeftOnA[16] = { x: 0.1, y: 0.9, z: 0, visibility: 0.95 };
      engine.update(onlyLeftOnA, 1600);
      engine.update(onlyLeftOnA, 1620);
      expect(onScoreEvent).toHaveBeenCalledTimes(1);

      // Tentativa imediata em starB dentro do cooldown de 450ms (< 2070ms) é bloqueada
      const onlyLeftOnB: NormalizedLandmark[] = Array(33).fill({ x: 0.1, y: 0.9, z: 0, visibility: 0 });
      onlyLeftOnB[15] = { x: starB.x, y: starB.y, z: 0, visibility: 0.95 };
      onlyLeftOnB[16] = { x: 0.1, y: 0.9, z: 0, visibility: 0.95 };
      engine.update(onlyLeftOnB, 1800);
      engine.update(onlyLeftOnB, 1820);
      expect(onScoreEvent).toHaveBeenCalledTimes(1);

      // Somente após o cooldown global (>= 1620 + 450 = 2070ms) coleta starB em 2 frames
      engine.update(onlyLeftOnB, 2100);
      engine.update(onlyLeftOnB, 2120);
      expect(onScoreEvent).toHaveBeenCalledTimes(2);
    });

    it('deve permitir alterar a margem configurável em tempo de execução', () => {
      const engine = new GameEngine({ collisionMargin: 0.02 });
      expect(engine.getCollisionMargin()).toBe(0.02);

      engine.setCollisionMargin(0.06);
      expect(engine.getCollisionMargin()).toBe(0.06);
    });
  });
});
