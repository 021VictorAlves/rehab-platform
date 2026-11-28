import { GameBuilder } from './GameBuilder';
import type { GameRuntime } from './GameRuntime';
import {
  AdaptiveQuadrantSpawnStrategy,
  ComboNeuroScoringStrategy,
  LimbAwareMovementRuleStrategy,
  TargetAndTimerCompletionStrategy,
} from './strategies';
import { normalizeGameSpecForSingleHandRule } from './rules/singleHandRule';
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

    const margin = typeof raw.margin === 'number' ? raw.margin : 0.028;
    const spawnGraceMs = typeof raw.spawnGraceMs === 'number' ? raw.spawnGraceMs : undefined;
    const hitCooldownMs = typeof raw.hitCooldownMs === 'number' ? raw.hitCooldownMs : undefined;
    const requiredHitFrames =
      typeof raw.requiredHitFrames === 'number' ? raw.requiredHitFrames : undefined;
    const posture = typeof raw.posture === 'string' ? raw.posture : undefined;
    const bodySegment = typeof raw.bodySegment === 'string' ? raw.bodySegment : undefined;
    const mechanic =
      raw.mechanic === 'reach' ||
      raw.mechanic === 'hold' ||
      raw.mechanic === 'trace' ||
      raw.mechanic === 'go_nogo'
        ? raw.mechanic
        : undefined;
    const holdDurationMs =
      typeof raw.holdDurationMs === 'number' && raw.holdDurationMs > 0
        ? Math.round(raw.holdDurationMs)
        : undefined;
    const enableAdaptiveDifficulty =
      typeof raw.enableAdaptiveDifficulty === 'boolean'
        ? raw.enableAdaptiveDifficulty
        : undefined;
    const ballMotionMode =
      raw.ballMotionMode === 'moving' || raw.ballMotionMode === 'static'
        ? raw.ballMotionMode
        : undefined;
    const ballSpeed =
      raw.ballSpeed === 'slow' || raw.ballSpeed === 'normal' || raw.ballSpeed === 'fast'
        ? raw.ballSpeed
        : undefined;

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
      spawnGraceMs,
      hitCooldownMs,
      requiredHitFrames,
      posture,
      bodySegment,
      mechanic,
      holdDurationMs,
      enableAdaptiveDifficulty,
      ballMotionMode,
      ballSpeed,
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
    const normalizedSpec = normalizeGameSpecForSingleHandRule(spec);

    // 1. Gera Objetivos e Regras baseadas na especificação normalizada
    const spawnStrategy = new AdaptiveQuadrantSpawnStrategy();
    const movementRule = new LimbAwareMovementRuleStrategy();
    const scoringStrategy = new ComboNeuroScoringStrategy();
    const completionStrategy = new TargetAndTimerCompletionStrategy();

    // 2. Monta via Builder
    const builder = new GameBuilder()
      .setSpecification(normalizedSpec)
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
