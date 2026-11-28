import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandLandmarkerOptions, HandLandmarkerResult } from '@mediapipe/tasks-vision';

const LOCAL_WASM_PATH = '/wasm';
const LOCAL_HAND_MODEL_PATH = '/models/hand_landmarker.task';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';
const CDN_HAND_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const HAND_CONNECTIONS = HandLandmarker.HAND_CONNECTIONS;

/**
 * Serviço singleton MediaPipe HandLandmarker (21 pontos por mão) para reabilitação fina.
 * Prioriza WASM e modelo locais (offline-first) com fallback automático para CDN oficial.
 */
export class HandService {
  private static instance: HandService | null = null;
  private landmarker: HandLandmarker | null = null;
  private isInitializing = false;
  private lastTimestampMs = 0;
  private activeDelegate: 'GPU' | 'CPU' = 'GPU';
  private isUsingLocalAssets = false;

  public static getInstance(): HandService {
    if (!HandService.instance) {
      HandService.instance = new HandService();
    }
    return HandService.instance;
  }

  public isInitialized(): boolean {
    return this.landmarker !== null;
  }

  public getRuntimeInfo(): { delegate: 'GPU' | 'CPU'; isLocal: boolean } {
    return {
      delegate: this.activeDelegate,
      isLocal: this.isUsingLocalAssets,
    };
  }

  private async hasLocalModel(): Promise<boolean> {
    if (typeof fetch === 'undefined') return false;
    try {
      const res = await fetch(LOCAL_HAND_MODEL_PATH, { method: 'HEAD' });
      if (!res.ok) return false;
      const contentType = res.headers.get('content-type') || '';
      return !contentType.includes('text/html');
    } catch {
      return false;
    }
  }

  private async createWithDelegate(
    wasmPath: string,
    modelAssetPath: string,
    preferredDelegate: 'GPU' | 'CPU'
  ): Promise<HandLandmarker> {
    const vision = await FilesetResolver.forVisionTasks(wasmPath);

    const buildOpts = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
      baseOptions: { modelAssetPath, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });

    try {
      const inst = await HandLandmarker.createFromOptions(vision, buildOpts(preferredDelegate));
      this.activeDelegate = preferredDelegate;
      return inst;
    } catch (gpuErr) {
      if (preferredDelegate === 'GPU') {
        console.warn('[HandService] Fallback GPU -> CPU:', gpuErr);
        const inst = await HandLandmarker.createFromOptions(vision, buildOpts('CPU'));
        this.activeDelegate = 'CPU';
        return inst;
      }
      throw gpuErr;
    }
  }

  public async initialize(): Promise<void> {
    if (this.landmarker || this.isInitializing) return;
    this.isInitializing = true;

    try {
      const localModelAvailable = await this.hasLocalModel();
      const modelUrl = localModelAvailable ? LOCAL_HAND_MODEL_PATH : CDN_HAND_MODEL_PATH;

      try {
        this.landmarker = await this.createWithDelegate(LOCAL_WASM_PATH, modelUrl, 'GPU');
        this.isUsingLocalAssets = localModelAvailable;
      } catch (localErr) {
        console.warn('[HandService] Fallback para CDN MediaPipe Hands:', localErr);
        this.landmarker = await this.createWithDelegate(CDN_WASM_PATH, CDN_HAND_MODEL_PATH, 'GPU');
        this.isUsingLocalAssets = false;
      }
    } finally {
      this.isInitializing = false;
    }
  }

  public detectForVideo(video: HTMLVideoElement, timestampMs?: number): HandLandmarkerResult | null {
    if (!this.landmarker || !video || video.readyState < 2 || video.videoWidth <= 0) {
      return null;
    }

    const now = timestampMs ?? performance.now();
    const monotonicTs = Math.max(this.lastTimestampMs + 1, Math.round(now));
    this.lastTimestampMs = monotonicTs;

    try {
      return this.landmarker.detectForVideo(video, monotonicTs);
    } catch {
      return null;
    }
  }

  public dispose(): void {
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // ignora erro no encerramento
      }
      this.landmarker = null;
    }
    this.lastTimestampMs = 0;
  }
}
