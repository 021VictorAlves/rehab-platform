import { GameRuntime } from './GameRuntime';
import { normalizeGameSpecForSingleHandRule } from './rules/singleHandRule';
import {
  AdaptiveQuadrantSpawnStrategy,
  ComboNeuroScoringStrategy,
  LimbAwareMovementRuleStrategy,
  TargetAndTimerCompletionStrategy,
} from './strategies';
import type {
  CompletionStrategy,
  GameObserver,
  GameSpecification,
  MovementRuleStrategy,
  ScoringStrategy,
  TargetSpawnStrategy,
} from './types';

/**
 * Padrão Builder para montagem dinâmica e modular de jogos terapêuticos.
 * Permite configurar estratégias de spawn, regras biomecânicas, pontuação,
 * condições de término e observadores.
 */
export class GameBuilder {
  private spec?: GameSpecification;
  private spawnStrategy?: TargetSpawnStrategy;
  private movementRule?: MovementRuleStrategy;
  private scoringStrategy?: ScoringStrategy;
  private completionStrategy?: CompletionStrategy;
  private observers: GameObserver[] = [];

  /**
   * Define a especificação básica do jogo (JSON gerado pela IA ou predefinido).
   */
  public setSpecification(spec: GameSpecification): this {
    this.spec = { ...spec };
    return this;
  }

  /**
   * Define a estratégia de geração e posicionamento espacial dos alvos.
   */
  public setTargetSpawnStrategy(strategy: TargetSpawnStrategy): this {
    this.spawnStrategy = strategy;
    return this;
  }

  /**
   * Define a estratégia de validação das regras de movimento biomecânico.
   */
  public setMovementRuleStrategy(strategy: MovementRuleStrategy): this {
    this.movementRule = strategy;
    return this;
  }

  /**
   * Define a estratégia de cálculo de pontuação, combos e bônus.
   */
  public setScoringStrategy(strategy: ScoringStrategy): this {
    this.scoringStrategy = strategy;
    return this;
  }

  /**
   * Define a estratégia de conclusão do jogo (metas atingidas, tempo limite).
   */
  public setCompletionStrategy(strategy: CompletionStrategy): this {
    this.completionStrategy = strategy;
    return this;
  }

  /**
   * Adiciona um observador para registrar métricas, efeitos sonoros ou atualizar a UI.
   */
  public addObserver(observer: GameObserver): this {
    this.observers.push(observer);
    return this;
  }

  /**
   * Constrói e valida a instância de GameRuntime com todas as estratégias acopladas.
   */
  public build(): GameRuntime {
    if (!this.spec) {
      throw new Error('GameBuilder: A especificação do jogo (GameSpecification) é obrigatória.');
    }

    // Preserva todos os campos da especificação e garante a regra de mão única
    const normalizedSpec: GameSpecification = normalizeGameSpecForSingleHandRule({
      ...this.spec,
      game: this.spec.game || 'ReachStars',
      targets: Math.max(1, this.spec.targets || 20),
      duration: Math.max(10, this.spec.duration || 300),
      movements:
        this.spec.movements && this.spec.movements.length > 0
          ? this.spec.movements
          : ['right_arm_up'],
      difficulty: this.spec.difficulty || 'medium',
      targetType:
        this.spec.targetType || (this.spec.game === 'ReachStars' ? 'star' : 'orb'),
      margin: this.spec.margin ?? 0.028,
      backgroundOpacity: this.spec.backgroundOpacity ?? 0.85,
      cameraOpacity: this.spec.cameraOpacity ?? 0.75,
    });

    // Aplica Strategies padrão caso não tenham sido customizadas
    const spawnStrategy = this.spawnStrategy ?? new AdaptiveQuadrantSpawnStrategy();
    const movementRule = this.movementRule ?? new LimbAwareMovementRuleStrategy();
    const scoringStrategy = this.scoringStrategy ?? new ComboNeuroScoringStrategy();
    const completionStrategy = this.completionStrategy ?? new TargetAndTimerCompletionStrategy();

    const runtime = new GameRuntime(
      normalizedSpec,
      spawnStrategy,
      movementRule,
      scoringStrategy,
      completionStrategy
    );

    // Registra observadores configurados no builder
    for (const observer of this.observers) {
      runtime.addObserver(observer);
    }

    return runtime;
  }
}
