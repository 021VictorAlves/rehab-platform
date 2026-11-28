import { useCallback, useEffect, useRef, useState } from 'react';
import { PoseService } from './PoseService';
import type { PoseDetectionFrame } from './types';

export interface UsePoseOptions {
  autoInit?: boolean;
  minConfidence?: number;
  throttleStateUpdatesMs?: number; // Permite desacoplar FPS de renderização do React
  emitStateFrames?: boolean; // Define se atualiza estado React detectionFrame (false economiza re-renders)
}

export interface UsePoseReturn {
  isModelLoading: boolean;
  isModelReady: boolean;
  error: string | null;
  detectionFrame: PoseDetectionFrame | null;
  fps: number;
  latencyMs: number;
  processFrame: (video: HTMLVideoElement) => PoseDetectionFrame | null;
  initPoseModel: () => Promise<void>;
  reset: () => void;
  getLatestFrame: () => PoseDetectionFrame | null;
}

export function usePose(options?: UsePoseOptions): UsePoseReturn {
  const { autoInit = true, throttleStateUpdatesMs = 33, emitStateFrames = true } = options ?? {};

  const [isModelLoading, setIsModelLoading] = useState<boolean>(false);
  const [isModelReady, setIsModelReady] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [detectionFrame, setDetectionFrame] = useState<PoseDetectionFrame | null>(null);
  const [fps, setFps] = useState<number>(0);
  const [latencyMs, setLatencyMs] = useState<number>(0);

  const poseServiceRef = useRef<PoseService>(PoseService.getInstance());
  const latestFrameRef = useRef<PoseDetectionFrame | null>(null);
  const frameCountRef = useRef<number>(0);
  const lastFpsTimeRef = useRef<number>(performance.now());
  const lastStateUpdateTimeRef = useRef<number>(0);

  const initPoseModel = useCallback(async () => {
    setIsModelLoading(true);
    setError(null);
    try {
      await poseServiceRef.current.initialize();
      setIsModelReady(true);
      setIsModelLoading(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao carregar modelo MediaPipe Pose.';
      setError(msg);
      setIsModelLoading(false);
      setIsModelReady(false);
    }
  }, []);

  const processFrame = useCallback(
    (video: HTMLVideoElement): PoseDetectionFrame | null => {
      if (!poseServiceRef.current.isReady() || video.readyState < 2) {
        return null;
      }

      const start = performance.now();
      const frame = poseServiceRef.current.detect(video, start);

      if (frame) {
        const elapsed = performance.now() - start;
        latestFrameRef.current = frame;

        // Atualização de FPS e Latência em tempo real
        frameCountRef.current += 1;
        const now = performance.now();
        if (now - lastFpsTimeRef.current >= 1000) {
          const currentFps = Math.round(
            (frameCountRef.current * 1000) / (now - lastFpsTimeRef.current)
          );
          setFps(currentFps);
          setLatencyMs(Math.round(elapsed));
          frameCountRef.current = 0;
          lastFpsTimeRef.current = now;
        }

        // Throttling inteligente das re-renderizações do React para não derrubar a taxa de quadros
        if (emitStateFrames && now - lastStateUpdateTimeRef.current >= throttleStateUpdatesMs) {
          setDetectionFrame(frame);
          lastStateUpdateTimeRef.current = now;
        }
      }

      return frame;
    },
    [emitStateFrames, throttleStateUpdatesMs]
  );

  const reset = useCallback(() => {
    latestFrameRef.current = null;
    setDetectionFrame(null);
  }, []);

  const getLatestFrame = useCallback(() => latestFrameRef.current, []);

  useEffect(() => {
    if (autoInit) {
      initPoseModel();
    }

    return () => {
      latestFrameRef.current = null;
      setDetectionFrame(null);
    };
  }, [autoInit, initPoseModel]);

  return {
    isModelLoading,
    isModelReady,
    error,
    detectionFrame,
    fps,
    latencyMs,
    processFrame,
    initPoseModel,
    reset,
    getLatestFrame,
  };
}
