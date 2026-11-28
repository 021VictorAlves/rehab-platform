export { MotionDetector } from './MotionDetector';
export {
  LateralidadeService,
  DEFAULT_LATERAL_CALIBRATION,
} from './LateralidadeService';
export type { LateralCalibration, CalibratedLimbPoint } from './LateralidadeService';
export { RomCalibrationService } from './RomCalibrationService';
export type {
  RomEnvelopeSide,
  RomCalibrationProfile,
  RomCalibrationSession,
  NormalizedBounds,
} from './RomCalibrationService';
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
