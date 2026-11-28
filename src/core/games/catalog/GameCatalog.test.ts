import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { CATALOGO_JOGOS_TERAPEUTICOS } from './gameCatalogData';
import { GameFactory } from '../engine';

describe('Catálogo Clínico de Gameterapia', () => {
  it('deve conter pelo menos 14 jogos terapêuticos pré-configurados', () => {
    expect(CATALOGO_JOGOS_TERAPEUTICOS.length).toBeGreaterThanOrEqual(14);
  });

  it('todos os jogos devem possuir especificação técnica e clínica válida', () => {
    for (const item of CATALOGO_JOGOS_TERAPEUTICOS) {
      expect(item.id).toBeTruthy();
      expect(item.title).toBeTruthy();
      expect(item.clinicalIndication).toBeTruthy();
      expect(item.spec.game).toBeTruthy();
      expect(item.spec.targets).toBeGreaterThan(0);
      expect(item.spec.duration).toBeGreaterThan(0);
      expect(item.spec.movements.length).toBeGreaterThan(0);
      expect(item.spec.targetType).toBeTruthy();
      expect(item.spec.scenarioId).toBeTruthy();
      expect(item.spec.backgroundUrl).toBeTruthy();
    }
  });

  it('todos os jogos do catálogo devem ter um Fundo Virtual exclusivo e o arquivo SVG correspondente em public/backgrounds', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const urls = CATALOGO_JOGOS_TERAPEUTICOS.map((item) => item.spec.backgroundUrl);
    const uniqueUrls = new Set(urls);

    expect(uniqueUrls.size).toBe(CATALOGO_JOGOS_TERAPEUTICOS.length);

    for (const url of urls) {
      expect(url).toBeDefined();
      const relativePath = url!.replace(/^\/+/, '');
      const fullPath = path.join(publicDir, relativePath);
      expect(fs.existsSync(fullPath)).toBe(true);
    }
  });

  it('deve instanciar com sucesso instâncias de GameRuntime para cada jogo do catálogo', () => {
    for (const item of CATALOGO_JOGOS_TERAPEUTICOS) {
      const runtime = GameFactory.createFromSpec(item.spec);
      expect(runtime).toBeDefined();
      expect(runtime.getStatus()).toBe('IDLE');
      expect(runtime.getSpecification().game).toBe(item.spec.game);
      expect(runtime.getSpecification().targetType).toBe(item.spec.targetType);

      // Inicia o motor
      runtime.start();
      expect(runtime.getStatus()).toBe('RUNNING');
      expect(runtime.getActiveTargets().length).toBeGreaterThan(0);
      expect(runtime.getActiveTargets()[0].type).toBe(item.spec.targetType);

      runtime.stop();
      expect(runtime.getStatus()).toBe('COMPLETED');
    }
  });

  it('deve conter jogos dedicados a Futebol & Projetor, AVC e Parkinson', () => {
    const soccerGames = CATALOGO_JOGOS_TERAPEUTICOS.filter((g) => g.category === 'SOCCER_PROJECTOR');
    const avcGames = CATALOGO_JOGOS_TERAPEUTICOS.filter((g) => g.category === 'AVC_UPPER');
    const parkinsonGames = CATALOGO_JOGOS_TERAPEUTICOS.filter((g) => g.category === 'PARKINSON');

    expect(soccerGames.length).toBeGreaterThanOrEqual(2);
    expect(avcGames.length).toBeGreaterThanOrEqual(2);
    expect(parkinsonGames.length).toBeGreaterThanOrEqual(2);
  });

  it('jogos de membro superior devem aplicar regra de mão única sem exigir manter a outra levantada', () => {
    for (const item of CATALOGO_JOGOS_TERAPEUTICOS) {
      const lowered = item.spec.movements.map((m) => m.toLowerCase());
      const hasSide = lowered.some((m) => m.includes('right') || m.includes('left'));
      expect(hasSide && lowered.includes('both_arms_up')).toBe(false);

      if (item.spec.bodySegment !== 'lower_limbs') {
        const runtime = GameFactory.createFromSpec(item.spec);
        expect(runtime.getSpecification().requireOppositeHandRaised).toBe(false);
      }
    }
  });
});
