import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { BUILTIN_MOVEMENT_RULES } from './rules/builtinRules';
import type {
  MotionDetectionSnapshot,
  MotionDetectorOptions,
  MovementRule,
  MovementState,
  MovementStatus,
} from './types';

interface InternalRuleTracker {
  rule: MovementRule;
  state: MovementState;
  consecutiveMatches: number;
  consecutiveIdle: number;
  repetitionCount: number;
  peakProgress: number;
  lastConfidence: number;
  isMatch: boolean;
  lastCompletedTimestamp?: number;
}

export class MotionDetector {
  private rules: Map<string, InternalRuleTracker> = new Map();
  private debounceFrames: number;
  private cooldownFrames: number;
  private minProgressToComplete: number = 0.75;
  private onRepetition?: (movementId: string, count: number, status: MovementStatus) => void;
  private onStateChange?: (movementId: string, fromState: MovementState, toState: MovementState) => void;

  constructor(options?: MotionDetectorOptions) {
    this.debounceFrames = options?.debounceFrames ?? 3;
    this.cooldownFrames = options?.cooldownFrames ?? 4;
    this.onRepetition = options?.onRepetition;
    this.onStateChange = options?.onStateChange;

    // Registra automaticamente as 5 regras padrão
    for (const rule of BUILTIN_MOVEMENT_RULES) {
      this.registerRule(rule);
    }
  }

  public registerRule(rule: MovementRule): void {
    if (this.rules.has(rule.id)) {
      console.warn(`Regra de movimento "${rule.id}" já registrada. Atualizando definição.`);
    }

    this.rules.set(rule.id, {
      rule,
      state: 'IDLE',
      consecutiveMatches: 0,
      consecutiveIdle: 0,
      repetitionCount: 0,
      peakProgress: 0,
      lastConfidence: 0,
      isMatch: false,
    });
  }

  public unregisterRule(ruleId: string): boolean {
    return this.rules.delete(ruleId);
  }

  public getRules(): MovementRule[] {
    return Array.from(this.rules.values()).map((t) => t.rule);
  }

  public getRepetitionCount(ruleId: string): number {
    return this.rules.get(ruleId)?.repetitionCount ?? 0;
  }

  public getStatus(ruleId: string): MovementStatus | undefined {
    const tracker = this.rules.get(ruleId);
    if (!tracker) return undefined;

    return {
      ruleId: tracker.rule.id,
      name: tracker.rule.name,
      state: tracker.state,
      repetitionCount: tracker.repetitionCount,
      progress: tracker.peakProgress,
      confidence: tracker.lastConfidence,
      isMatch: tracker.isMatch,
      lastCompletedTimestamp: tracker.lastCompletedTimestamp,
    };
  }

  public reset(ruleId?: string): void {
    if (ruleId) {
      const tracker = this.rules.get(ruleId);
      if (tracker) {
        tracker.state = 'IDLE';
        tracker.consecutiveMatches = 0;
        tracker.consecutiveIdle = 0;
        tracker.repetitionCount = 0;
        tracker.peakProgress = 0;
        tracker.isMatch = false;
      }
    } else {
      this.rules.forEach((tracker) => {
        tracker.state = 'IDLE';
        tracker.consecutiveMatches = 0;
        tracker.consecutiveIdle = 0;
        tracker.repetitionCount = 0;
        tracker.peakProgress = 0;
        tracker.isMatch = false;
      });
    }
  }

  public update(
    landmarks: NormalizedLandmark[],
    timestampMs: number = performance.now()
  ): MotionDetectionSnapshot {
    let activeMovementId: string | null = null;
    const movementsSnapshot: Record<string, MovementStatus> = {};

    this.rules.forEach((tracker, ruleId) => {
      const evaluation = tracker.rule.evaluate(landmarks);
      tracker.isMatch = evaluation.isMatch;
      tracker.lastConfidence = evaluation.confidence;
      tracker.peakProgress = evaluation.progress;

      const previousState = tracker.state;

      // 1. Processa transições de Debounce e Entrada
      if (tracker.state === 'IDLE') {
        if (evaluation.isMatch) {
          tracker.consecutiveMatches = 1;
          tracker.consecutiveIdle = 0;
          tracker.state = tracker.consecutiveMatches >= this.debounceFrames ? 'ACTIVE' : 'STARTING';
        } else {
          tracker.consecutiveMatches = 0;
        }
      } else if (tracker.state === 'STARTING') {
        if (evaluation.isMatch) {
          tracker.consecutiveMatches += 1;
          if (tracker.consecutiveMatches >= this.debounceFrames) {
            tracker.state = 'ACTIVE';
          }
        } else {
          tracker.consecutiveMatches = 0;
          tracker.state = 'IDLE';
        }
      }

      // 2. Processa Execução Ativa e Conclusão de Repetição
      if (tracker.state === 'ACTIVE') {
        activeMovementId = ruleId;

        if (evaluation.isMatch && evaluation.progress >= this.minProgressToComplete) {
          // Incrementa repetição uma única vez e entra em COOLDOWN
          tracker.repetitionCount += 1;
          tracker.lastCompletedTimestamp = timestampMs;
          tracker.state = 'COOLDOWN';
          tracker.consecutiveIdle = 0;

          const currentStatus: MovementStatus = {
            ruleId: tracker.rule.id,
            name: tracker.rule.name,
            state: tracker.state,
            repetitionCount: tracker.repetitionCount,
            progress: evaluation.progress,
            confidence: evaluation.confidence,
            isMatch: tracker.isMatch,
            lastCompletedTimestamp: timestampMs,
          };

          if (this.onRepetition) {
            this.onRepetition(ruleId, tracker.repetitionCount, currentStatus);
          }
        } else if (!evaluation.isMatch) {
          tracker.consecutiveIdle += 1;
          if (tracker.consecutiveIdle >= 2) {
            tracker.state = 'IDLE';
            tracker.consecutiveMatches = 0;
          }
        }
      } else if (tracker.state === 'COOLDOWN' || tracker.state === 'COMPLETED') {
        // 3. Regra Anti-Múltipla Contagem: Só volta para IDLE quando o paciente relaxar
        if (!evaluation.isMatch) {
          tracker.consecutiveIdle += 1;
          if (tracker.consecutiveIdle >= this.cooldownFrames) {
            tracker.state = 'IDLE';
            tracker.consecutiveMatches = 0;
            tracker.consecutiveIdle = 0;
          }
        } else {
          tracker.consecutiveIdle = 0;
        }
      }

      if (tracker.state !== previousState && this.onStateChange) {
        this.onStateChange(ruleId, previousState, tracker.state);
      }

      movementsSnapshot[ruleId] = {
        ruleId: tracker.rule.id,
        name: tracker.rule.name,
        state: tracker.state,
        repetitionCount: tracker.repetitionCount,
        progress: evaluation.progress,
        confidence: evaluation.confidence,
        isMatch: tracker.isMatch,
        lastCompletedTimestamp: tracker.lastCompletedTimestamp,
      };
    });

    return {
      timestamp: timestampMs,
      activeMovementId,
      movements: movementsSnapshot,
    };
  }
}
