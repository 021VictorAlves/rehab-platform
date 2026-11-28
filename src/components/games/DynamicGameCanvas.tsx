import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { GameRuntime } from '../../core/games/engine';

export interface DynamicGameCanvasProps {
  runtime: GameRuntime;
  className?: string;
}

export interface DynamicGameCanvasHandle {
  renderFrame: (
    landmarks: NormalizedLandmark[],
    width: number,
    height: number,
    poseMeta?: { worldLandmarks?: Landmark[]; rawLandmarks?: NormalizedLandmark[] }
  ) => void;
  getCanvas: () => HTMLCanvasElement | null;
}

export const DynamicGameCanvas = forwardRef<DynamicGameCanvasHandle, DynamicGameCanvasProps>(
  ({ runtime, className = '' }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useImperativeHandle(ref, () => ({
      renderFrame: (
        landmarks: NormalizedLandmark[],
        width: number,
        height: number,
        poseMeta?: { worldLandmarks?: Landmark[]; rawLandmarks?: NormalizedLandmark[] }
      ) => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, width, height);

        // Atualiza a física e regras dinâmicas no mesmo relógio (Date.now) usado no spawn
        runtime.update(landmarks, Date.now(), poseMeta);

        // Renderiza alvos, partículas e efeitos a 60 FPS
        runtime.render(ctx, width, height);
      },
      getCanvas: () => canvasRef.current,
    }));

    return (
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${className}`}
      />
    );
  }
);

DynamicGameCanvas.displayName = 'DynamicGameCanvas';
