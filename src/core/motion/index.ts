export { MotionDetector } from './MotionDetector';
export {
  LateralidadeService,
  DEFAULT_LATERAL_CALIBRATION,
} from './LateralidadeService';
export type { LateralCalibration } from './LateralidadeService';
export {
  BUILTIN_MOVEMENT_RULES,
  RightArmRaiseRule,
  LeftArmRaiseRule,
  BothArmsRaiseRule,
  OpenArmsRule,
  CloseArmsRule,
} from './rules/builtinRules';
export type {
  StandardMovementId,
  MovementState,
  MovementEvaluation,
  MovementRule,
  MovementStatus,
  MotionDetectorOptions,
  MotionDetectionSnapshot,
} from './types';
