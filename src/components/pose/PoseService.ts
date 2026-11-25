import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type {
  NormalizedLandmark,
  PoseLandmarkerOptions,
  PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { BodyJoint, KeyJoints, Point2D, PoseDetectionFrame } from './types';

const DEFAULT_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';
const DEFAULT_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export class PoseService {
  private static instance: PoseService | null = null;
  private landmarker: PoseLandmarker | null = null;
  private isInitializing = false;
  private lastProcessedTime = -1;

  public static getInstance(): PoseService {
    if (!PoseService.instance) {
      PoseService.instance = new PoseService();
    }
    return PoseService.instance;
  }

  public isReady(): boolean {
    return this.landmarker !== null;
  }

  public async initialize(options?: {
    wasmPath?: string;
    modelAssetPath?: string;
    delegate?: 'GPU' | 'CPU';
  }): Promise<void> {
    if (this.landmarker) return;
    if (this.isInitializing) return;

    this.isInitializing = true;

    try {
      const wasmPath = options?.wasmPath ?? DEFAULT_WASM_PATH;
      const modelAssetPath = options?.modelAssetPath ?? DEFAULT_MODEL_PATH;

      const vision = await FilesetResolver.forVisionTasks(wasmPath);

      const baseConfig: PoseLandmarkerOptions = {
        baseOptions: {
          modelAssetPath,
          delegate: options?.delegate ?? 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };

      try {
        this.landmarker = await PoseLandmarker.createFromOptions(vision, baseConfig);
      } catch (gpuError) {
        console.warn('Falha na aceleração GPU do MediaPipe. Tentando modo CPU fallback...', gpuError);
        this.landmarker = await PoseLandmarker.createFromOptions(vision, {
          ...baseConfig,
          baseOptions: {
            modelAssetPath,
            delegate: 'CPU',
          },
        });
      }
    } catch (err) {
      console.error('Erro crítico ao inicializar PoseService:', err);
      throw err;
    } finally {
      this.isInitializing = false;
    }
  }

  public detect(video: HTMLVideoElement, timestampMs: number): PoseDetectionFrame | null {
    if (!this.landmarker || video.readyState < 2) {
      return null;
    }

    // Evita processar o mesmo frame repetidamente
    if (video.currentTime === this.lastProcessedTime) {
      return null;
    }
    this.lastProcessedTime = video.currentTime;

    const result: PoseLandmarkerResult = this.landmarker.detectForVideo(video, timestampMs);

    if (!result.landmarks || result.landmarks.length === 0) {
      return null;
    }

    const firstPoseLandmarks = result.landmarks[0];
    const keyJoints = this.extractKeyJoints(firstPoseLandmarks);

    return {
      landmarks: firstPoseLandmarks,
      keyJoints,
      rawResult: result,
      timestamp: timestampMs,
    };
  }

  public extractKeyJoints(landmarks: NormalizedLandmark[], minConfidence = 0.4): KeyJoints {
    const getJoint = (
      index: number,
      name: string,
      side: 'left' | 'right' | 'center'
    ): BodyJoint | null => {
      const point = landmarks[index];
      if (!point) return null;
      const confidence = point.visibility ?? 1.0;
      if (confidence < minConfidence) return null;

      return {
        name,
        landmarkIndex: index,
        point,
        side,
        confidence,
      };
    };

    // Cabeça
    const nose = getJoint(0, 'Nariz', 'center');
    const leftEye = getJoint(2, 'Olho Esquerdo', 'left');
    const rightEye = getJoint(5, 'Olho Direito', 'right');

    let headCenter: Point2D | null = null;
    if (nose) {
      headCenter = { x: nose.point.x, y: nose.point.y, z: nose.point.z };
    } else if (leftEye && rightEye) {
      headCenter = {
        x: (leftEye.point.x + rightEye.point.x) / 2,
        y: (leftEye.point.y + rightEye.point.y) / 2,
      };
    }

    // Ombros
    const leftShoulder = getJoint(11, 'Ombro Esquerdo', 'left');
    const rightShoulder = getJoint(12, 'Ombro Direito', 'right');

    // Cotovelos
    const leftElbow = getJoint(13, 'Cotovelo Esquerdo', 'left');
    const rightElbow = getJoint(14, 'Cotovelo Direito', 'right');

    // Mãos / Punhos
    const leftWrist = getJoint(15, 'Mão / Punho Esquerdo', 'left');
    const rightWrist = getJoint(16, 'Mão / Punho Direito', 'right');

    // Quadril
    const leftHip = getJoint(23, 'Quadril Esquerdo', 'left');
    const rightHip = getJoint(24, 'Quadril Direito', 'right');

    // Joelhos
    const leftKnee = getJoint(25, 'Joelho Esquerdo', 'left');
    const rightKnee = getJoint(26, 'Joelho Direito', 'right');

    // Tornozelos
    const leftAnkle = getJoint(27, 'Tornozelo Esquerdo', 'left');
    const rightAnkle = getJoint(28, 'Tornozelo Direito', 'right');

    return {
      nose,
      leftEye,
      rightEye,
      headCenter,
      leftShoulder,
      rightShoulder,
      leftElbow,
      rightElbow,
      leftWrist,
      rightWrist,
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftAnkle,
      rightAnkle,
    };
  }

  public dispose(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.lastProcessedTime = -1;
    this.isInitializing = false;
  }
}
