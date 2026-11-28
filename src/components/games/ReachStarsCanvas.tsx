import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { GameEngine } from '../../core/games/reach-stars';
import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface ReachStarsCanvasProps {
  engine: GameEngine;
  className?: string;
  showHands?: boolean;
}

export interface ReachStarsCanvasHandle {
  renderFrame: (
    landmarks: NormalizedLandmark[],
    width: number,
    height: number,
    poseMeta?: { worldLandmarks?: Landmark[]; rawLandmarks?: NormalizedLandmark[] }
  ) => void;
  getCanvas: () => HTMLCanvasElement | null;
}

export const ReachStarsCanvas = forwardRef<ReachStarsCanvasHandle, ReachStarsCanvasProps>(
  ({ engine, className = '', showHands = true }, ref) => {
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

        // Limpa o canvas para o frame atual
        ctx.clearRect(0, 0, width, height);

        // Atualiza a física e lógica de colisão
        engine.update(landmarks, performance.now(), poseMeta);

        // Renderiza estrelas, partículas, textos e ondas de choque em 60 FPS
        engine.render(ctx, width, height, { showHands });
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

ReachStarsCanvas.displayName = 'ReachStarsCanvas';
