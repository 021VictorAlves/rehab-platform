import type { NormalizedLandmark, PoseLandmarkerResult } from '@mediapipe/tasks-vision';

export interface Point2D {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface BodyJoint {
  name: string;
  landmarkIndex: number;
  point: NormalizedLandmark;
  side?: 'left' | 'right' | 'center';
  confidence: number;
}

export interface KeyJoints {
  // Cabeça
  nose: BodyJoint | null;
  leftEye: BodyJoint | null;
  rightEye: BodyJoint | null;
  headCenter: Point2D | null;

  // Ombros
  leftShoulder: BodyJoint | null;
  rightShoulder: BodyJoint | null;

  // Cotovelos
  leftElbow: BodyJoint | null;
  rightElbow: BodyJoint | null;

  // Mãos / Punhos
  leftWrist: BodyJoint | null;
  rightWrist: BodyJoint | null;

  // Quadril
  leftHip: BodyJoint | null;
  rightHip: BodyJoint | null;

  // Joelhos
  leftKnee: BodyJoint | null;
  rightKnee: BodyJoint | null;

  // Tornozelos
  leftAnkle: BodyJoint | null;
  rightAnkle: BodyJoint | null;
}

export interface PoseDetectionFrame {
  landmarks: NormalizedLandmark[];
  keyJoints: KeyJoints;
  rawResult: PoseLandmarkerResult;
  timestamp: number;
}

export interface PoseCanvasProps {
  detectionFrame?: PoseDetectionFrame | null;
  width?: number;
  height?: number;
  showSkeleton?: boolean;
  showKeypoints?: boolean;
  showJointLabels?: boolean;
  minConfidence?: number;
  className?: string;
  theme?: 'medical' | 'cyberpunk' | 'minimal';
}

export interface PoseCanvasHandle {
  drawFrame: (frame: PoseDetectionFrame | null, width?: number, height?: number) => void;
  clear: () => void;
}
