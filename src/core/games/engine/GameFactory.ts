import { GameBuilder } from './GameBuilder';
import type { GameRuntime } from './GameRuntime';
import {
  AdaptiveQuadrantSpawnStrategy,
  ComboNeuroScoringStrategy,
  LimbAwareMovementRuleStrategy,
  TargetAndTimerCompletionStrategy,
} from './strategies';
import type { GameObserver, GameSpecification } from './types';

/**
 * Padrão Factory para instanciação dinâmica de jogos terapêuticos a partir de especificações JSON da IA.
 * 
 * Exemplo de entrada suportada:
 * ```json
 * {
 *   "game": "ReachStars",
 *   "targets": 20,
 *   "duration": 300,
 *   "movements": [
 *       "right_arm_up"
 *   ]
 * }
 * ```
 */
export class GameFactory {
  /**
   * Constrói uma instância executável de GameRuntime a partir de uma string JSON.
   * Valida o JSON, mapeia objetivos, alvos, regras biomecânicas e pontuação.
   */
  public static createFromJson(
    jsonString: string,
    additionalObservers: GameObserver[] = []
  ): GameRuntime {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonString);
    } catch (error) {
      throw new Error(
        `GameFactory: Falha ao decodificar JSON de especificação do jogo: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('GameFactory: O JSON fornecido deve representar um objeto de especificação.');
    }

    const raw = parsed as Record<string, unknown>;

    // Validação e coerção de campos
    const gameName = typeof raw.game === 'string' && raw.game.trim().length > 0 ? raw.game.trim() : 'ReachStars';
    const targets = typeof raw.targets === 'number' && raw.targets > 0 ? Math.round(raw.targets) : 20;
    const duration = typeof raw.duration === 'number' && raw.duration > 0 ? Math.round(raw.duration) : 300;
    
    let movements: string[] = ['right_arm_up'];
    if (Array.isArray(raw.movements) && raw.movements.length > 0) {
      movements = raw.movements.filter((m): m is string => typeof m === 'string' && m.trim().length > 0);
      if (movements.length === 0) movements = ['right_arm_up'];
    }

    const difficulty = (raw.difficulty === 'easy' || raw.difficulty === 'medium' || raw.difficulty === 'hard')
      ? raw.difficulty
      : 'medium';

    const targetType = typeof raw.targetType === 'string' 
      ? raw.targetType
      : (gameName.toLowerCase().includes('star') ? 'star' : 'orb');

    const margin = typeof raw.margin === 'number' ? raw.margin : 0.04;

    const scenarioId = typeof raw.scenarioId === 'string' ? raw.scenarioId : undefined;
    const scenarioName = typeof raw.scenarioName === 'string' ? raw.scenarioName : undefined;
    const backgroundUrl = typeof raw.backgroundUrl === 'string' ? raw.backgroundUrl : undefined;
    const backgroundOpacity = typeof raw.backgroundOpacity === 'number' ? raw.backgroundOpacity : undefined;
    const cameraOpacity = typeof raw.cameraOpacity === 'number' ? raw.cameraOpacity : undefined;
    const description = typeof raw.description === 'string' ? raw.description : undefined;

    const spec: GameSpecification = {
      game: gameName,
      targets,
      duration,
      movements,
      difficulty,
      targetType,
      margin,
      scenarioId,
      scenarioName,
      backgroundUrl,
      backgroundOpacity,
      cameraOpacity,
      description,
    };

    return GameFactory.createFromSpec(spec, additionalObservers);
  }

  /**
   * Constrói uma instância executável a partir de uma GameSpecification tipada.
   */
  public static createFromSpec(
    spec: GameSpecification,
    additionalObservers: GameObserver[] = []
  ): GameRuntime {
    // 1. Gera Objetivos e Regras baseadas na especificação
    const spawnStrategy = new AdaptiveQuadrantSpawnStrategy();
    const movementRule = new LimbAwareMovementRuleStrategy();
    const scoringStrategy = new ComboNeuroScoringStrategy();
    const completionStrategy = new TargetAndTimerCompletionStrategy();

    // 2. Monta via Builder
    const builder = new GameBuilder()
      .setSpecification(spec)
      .setTargetSpawnStrategy(spawnStrategy)
      .setMovementRuleStrategy(movementRule)
      .setScoringStrategy(scoringStrategy)
      .setCompletionStrategy(completionStrategy);

    // 3. Adiciona observadores fornecidos
    for (const observer of additionalObservers) {
      builder.addObserver(observer);
    }

    return builder.build();
  }

  /**
   * Atalho para criar o jogo padrão "ReachStars" com configurações pré-definidas.
   */
  public static createReachStars(
    targets = 20,
    duration = 300,
    movements: string[] = ['right_arm_up'],
    additionalObservers: GameObserver[] = []
  ): GameRuntime {
    return GameFactory.createFromSpec(
      {
        game: 'ReachStars',
        targets,
        duration,
        movements,
        targetType: 'star',
      },
      additionalObservers
    );
  }
}
