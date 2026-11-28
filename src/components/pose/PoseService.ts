import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type {
  NormalizedLandmark,
  PoseLandmarkerOptions,
  PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../core/motion/LateralidadeService';
import { LandmarkFilter, analyzeFraming } from './LandmarkFilter';
import type { SmoothingProfile } from './LandmarkFilter';
import type { BodyJoint, KeyJoints, Point2D, PoseDetectionFrame, SegmentationMaskData } from './types';

// Assets locais (offline-first e carregamento instantâneo) com fallback automático para CDN fixada na versão instalada
const LOCAL_WASM_PATH = '/wasm';
const LOCAL_MODEL_PATH = '/models/pose_landmarker_lite.task';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';
const CDN_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export class PoseService {
  private static instance: PoseService | null = null;
  private landmarker: PoseLandmarker | null = null;
  private isInitializing = false;
  private isUpdatingOptions = false;
  private landmarkerSegmentationActive = true;
  private lastProcessedTime = -1;
  private lastTimestampMs = 0;
  private landmarkFilter: LandmarkFilter;
  private activeDelegate: 'GPU' | 'CPU' = 'GPU';
  private isUsingLocalAssets = false;
  private segmentationEnabled = true;
  private maskBuffer: Float32Array | null = null;

  constructor() {
    const calib = LateralidadeService.getInstance().getCalibration();
    this.landmarkFilter = new LandmarkFilter(calib.smoothingProfile ?? 'balanced');

    // Sincroniza automaticamente alterações do perfil de suavização
    LateralidadeService.getInstance().subscribe((updated) => {
      this.landmarkFilter.setProfile(updated.smoothingProfile ?? 'balanced');
    });
  }

  public static getInstance(): PoseService {
    if (!PoseService.instance) {
      PoseService.instance = new PoseService();
    }
    return PoseService.instance;
  }

  public isReady(): boolean {
    return this.landmarker !== null;
  }

  public getRuntimeInfo(): { delegate: 'GPU' | 'CPU'; isLocal: boolean; smoothingProfile: SmoothingProfile } {
    return {
      delegate: this.activeDelegate,
      isLocal: this.isUsingLocalAssets,
      smoothingProfile: this.landmarkFilter.getProfile(),
    };
  }

  public setSmoothingProfile(profile: SmoothingProfile): void {
    this.landmarkFilter.setProfile(profile);
  }

  public setSegmentationEnabled(enabled: boolean): void {
    this.segmentationEnabled = enabled;
    if (!enabled) {
      this.maskBuffer = null;
    }
    void this.syncSegmentationOption();
  }

  private async syncSegmentationOption(): Promise<void> {
    if (!this.landmarker || this.isUpdatingOptions) return;
    const desired = this.segmentationEnabled;
    if (desired === this.landmarkerSegmentationActive) return;

    this.isUpdatingOptions = true;
    try {
      await this.landmarker.setOptions({ outputSegmentationMasks: desired });
      this.landmarkerSegmentationActive = desired;
    } catch (err) {
      console.warn('[PoseService] Falha ao alternar outputSegmentationMasks dinamicamente:', err);
    } finally {
      this.isUpdatingOptions = false;
      if (this.landmarker && this.segmentationEnabled !== this.landmarkerSegmentationActive) {
        void this.syncSegmentationOption();
      }
    }
  }

  public isSegmentationEnabled(): boolean {
    return this.segmentationEnabled;
  }

  public resetFilter(): void {
    this.landmarkFilter.reset();
    this.lastProcessedTime = -1;
    this.lastTimestampMs = 0;
  }

  private async tryCreateLandmarker(
    wasmPath: string,
    modelAssetPath: string,
    preferredDelegate: 'GPU' | 'CPU'
  ): Promise<PoseLandmarker> {
    const vision = await FilesetResolver.forVisionTasks(wasmPath);

    const initialSegmentation = this.segmentationEnabled;
    const buildConfig = (delegate: 'GPU' | 'CPU'): PoseLandmarkerOptions => ({
      baseOptions: {
        modelAssetPath,
        delegate,
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
      outputSegmentationMasks: initialSegmentation,
    });

    try {
      const lm = await PoseLandmarker.createFromOptions(vision, buildConfig(preferredDelegate));
      this.activeDelegate = preferredDelegate;
      this.landmarkerSegmentationActive = initialSegmentation;
      return lm;
    } catch (firstErr) {
      if (preferredDelegate === 'GPU') {
        console.warn('Falha na aceleração GPU do MediaPipe. Tentando fallback CPU...', firstErr);
        const lm = await PoseLandmarker.createFromOptions(vision, buildConfig('CPU'));
        this.activeDelegate = 'CPU';
        this.landmarkerSegmentationActive = initialSegmentation;
        return lm;
      }
      throw firstErr;
    }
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
      const preferredDelegate = options?.delegate ?? 'GPU';

      if (options?.wasmPath || options?.modelAssetPath) {
        this.landmarker = await this.tryCreateLandmarker(
          options.wasmPath ?? LOCAL_WASM_PATH,
          options.modelAssetPath ?? LOCAL_MODEL_PATH,
          preferredDelegate
        );
        this.isUsingLocalAssets = !options.wasmPath?.startsWith('http');
      } else {
        // 1. Tenta carregamento local primeiro (muito mais rápido e 100% offline)
        try {
          this.landmarker = await this.tryCreateLandmarker(
            LOCAL_WASM_PATH,
            LOCAL_MODEL_PATH,
            preferredDelegate
          );
          this.isUsingLocalAssets = true;
        } catch (localErr) {
          console.warn('[PoseService] Assets locais indisponíveis, usando fallback CDN...', localErr);
          this.landmarker = await this.tryCreateLandmarker(
            CDN_WASM_PATH,
            CDN_MODEL_PATH,
            preferredDelegate
          );
          this.isUsingLocalAssets = false;
        }
      }
    } catch (err) {
      console.error('Erro crítico ao inicializar PoseService:', err);
      throw err;
    } finally {
      this.isInitializing = false;
    }

    await this.syncSegmentationOption();
  }

  public detect(
    video: HTMLVideoElement,
    timestampMs: number,
    options?: { computeFraming?: boolean }
  ): PoseDetectionFrame | null {
    if (
      !this.landmarker ||
      this.isUpdatingOptions ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return null;
    }

    // Evita processar o mesmo frame repetidamente
    if (video.currentTime === this.lastProcessedTime) {
      return null;
    }
    this.lastProcessedTime = video.currentTime;

    // Garante monotonicidade estrita exigida pelo MediaPipe detectForVideo
    const safeTimestamp = timestampMs > this.lastTimestampMs ? timestampMs : this.lastTimestampMs + 1;
    this.lastTimestampMs = safeTimestamp;

    const result: PoseLandmarkerResult = this.landmarker.detectForVideo(video, safeTimestamp);

    try {
      if (!result.landmarks || result.landmarks.length === 0) {
        return null;
      }

      // Clona landmarks e worldLandmarks ANTES de result.close() no finally
      const rawLandmarks = result.landmarks[0].map((l) => ({ ...l }));
      const worldLandmarks = result.worldLandmarks?.[0]?.map((l) => ({ ...l }));
      const smoothedLandmarks = this.landmarkFilter.filterLandmarks(rawLandmarks, safeTimestamp);
      const keyJoints = this.extractKeyJoints(smoothedLandmarks);
      const framing = options?.computeFraming ? analyzeFraming(smoothedLandmarks) : undefined;

      let segmentationMask: SegmentationMaskData | null = null;
      if (
        this.segmentationEnabled &&
        result.segmentationMasks &&
        result.segmentationMasks.length > 0
      ) {
        try {
          const mask = result.segmentationMasks[0];
          const rawFloat = mask.getAsFloat32Array();
          if (!this.maskBuffer || this.maskBuffer.length !== rawFloat.length) {
            this.maskBuffer = new Float32Array(rawFloat.length);
          }
          this.maskBuffer.set(rawFloat);
          segmentationMask = {
            data: this.maskBuffer,
            width: mask.width,
            height: mask.height,
          };
        } catch {
          segmentationMask = null;
        }
      }

      return {
        landmarks: smoothedLandmarks,
        rawLandmarks,
        worldLandmarks,
        keyJoints,
        framing,
        segmentationMask,
        rawResult: result,
        timestamp: safeTimestamp,
      };
    } finally {
      result.close();
    }
  }

  public extractKeyJoints(landmarks: NormalizedLandmark[], minConfidence = 0.42): KeyJoints {
    const indices = LateralidadeService.getInstance().getEffectiveIndices();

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

    // Articulações usando índices efetivos calibrados (respeita inversão de lateralidade)
    const leftShoulder = getJoint(indices.leftShoulder, 'Ombro Esquerdo', 'left');
    const rightShoulder = getJoint(indices.rightShoulder, 'Ombro Direito', 'right');

    const leftElbow = getJoint(indices.leftElbow, 'Cotovelo Esquerdo', 'left');
    const rightElbow = getJoint(indices.rightElbow, 'Cotovelo Direito', 'right');

    const leftWrist = getJoint(indices.leftWrist, 'Mão / Punho Esquerdo', 'left');
    const rightWrist = getJoint(indices.rightWrist, 'Mão / Punho Direito', 'right');

    const leftHip = getJoint(indices.leftHip, 'Quadril Esquerdo', 'left');
    const rightHip = getJoint(indices.rightHip, 'Quadril Direito', 'right');

    const leftKnee = getJoint(indices.leftKnee, 'Joelho Esquerdo', 'left');
    const rightKnee = getJoint(indices.rightKnee, 'Joelho Direito', 'right');

    const leftAnkle = getJoint(indices.leftAnkle, 'Tornozelo Esquerdo', 'left');
    const rightAnkle = getJoint(indices.rightAnkle, 'Tornozelo Direito', 'right');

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
    this.landmarkFilter.reset();
    this.maskBuffer = null;
    this.lastProcessedTime = -1;
    this.lastTimestampMs = 0;
    this.isInitializing = false;
  }
}
