import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { SegmentationMaskData } from '../pose';

export type VirtualBackgroundMode = 'virtual' | 'blur' | 'blend' | 'off';

export interface VirtualBackgroundCanvasProps {
  backgroundUrl?: string;
  mode: VirtualBackgroundMode;
  mirrored?: boolean;
  className?: string;
}

export interface VirtualBackgroundCanvasHandle {
  renderFrame: (
    video: HTMLVideoElement,
    mask: SegmentationMaskData | null | undefined,
    width: number,
    height: number
  ) => void;
  clear: () => void;
}

/**
 * Converte a máscara de confiança Float32Array [0..1] do MediaPipe em canal alfa suavizado RGBA,
 * aplicando suavização de bordas (smoothstep) e estabilização temporal anti-cintilação.
 */
export function buildSoftAlphaMask(
  source: Float32Array,
  prevAlpha: Float32Array | null,
  targetRgba: Uint8ClampedArray,
  temporalSmooth = 0.25,
  outAlpha?: Float32Array
): Float32Array {
  const safeMax = Math.min(source.length, Math.floor(targetRgba.length / 4));
  const hasMatchingPrev = prevAlpha !== null && prevAlpha.length === source.length;
  const nextAlpha =
    outAlpha && outAlpha.length === source.length ? outAlpha : new Float32Array(source.length);

  const clampedSmooth = Math.max(0, Math.min(0.95, temporalSmooth));

  for (let i = 0; i < safeMax; i++) {
    const v = source[i];
    const rawT = (v - 0.3) / 0.42;
    const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
    const smooth = t * t * (3 - 2 * t);
    const alpha = hasMatchingPrev
      ? (1 - clampedSmooth) * smooth + clampedSmooth * prevAlpha[i]
      : smooth;

    nextAlpha[i] = alpha;

    const rgbaIdx = i * 4;
    targetRgba[rgbaIdx] = 255;
    targetRgba[rgbaIdx + 1] = 255;
    targetRgba[rgbaIdx + 2] = 255;
    targetRgba[rgbaIdx + 3] = Math.round(alpha * 255);
  }

  return nextAlpha;
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  unmirror: boolean
): void {
  const iw = img.naturalWidth || w;
  const ih = img.naturalHeight || h;
  if (iw <= 0 || ih <= 0) return;

  const scale = Math.max(w / iw, h / ih);
  const drawW = iw * scale;
  const drawH = ih * scale;
  const offsetX = (w - drawW) / 2;
  const offsetY = (h - drawH) / 2;

  ctx.save();
  if (unmirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

/**
 * Renderizador de Fundo Virtual em Tempo Real estilo Microsoft Teams.
 * Substitui ou desfoca o ambiente real atrás do paciente utilizando a máscara de segmentação
 * do MediaPipe Pose, preservando alinhamento pixel-a-pixel com o esqueleto e alvos dos jogos.
 */
export const VirtualBackgroundCanvas = forwardRef<
  VirtualBackgroundCanvasHandle,
  VirtualBackgroundCanvasProps
>(function VirtualBackgroundCanvas({ backgroundUrl, mode, mirrored = true, className = '' }, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);

  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskImageDataRef = useRef<ImageData | null>(null);
  const personCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const blurCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevAlphaRef = useRef<Float32Array | null>(null);
  const currAlphaRef = useRef<Float32Array | null>(null);

  // Pré-carrega e mantém em cache a imagem/SVG temática de fundo
  useEffect(() => {
    if (!backgroundUrl) {
      bgImgRef.current = null;
      loadedUrlRef.current = null;
      return;
    }
    if (loadedUrlRef.current === backgroundUrl && bgImgRef.current) {
      return;
    }

    let isCancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!isCancelled) {
        bgImgRef.current = img;
        loadedUrlRef.current = backgroundUrl;
      }
    };
    img.onerror = () => {
      if (!isCancelled) {
        bgImgRef.current = null;
        loadedUrlRef.current = null;
      }
    };
    img.src = backgroundUrl;

    return () => {
      isCancelled = true;
    };
  }, [backgroundUrl]);

  // Limpa o canvas quando o modo passa para 'off' ou 'blend'
  useEffect(() => {
    if (mode === 'off' || mode === 'blend') {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }, [mode]);

  useImperativeHandle(
    ref,
    () => ({
      clear: () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        prevAlphaRef.current = null;
      },
      renderFrame: (
        video: HTMLVideoElement,
        mask: SegmentationMaskData | null | undefined,
        width: number,
        height: number
      ) => {
        const canvas = canvasRef.current;
        if (!canvas || width <= 0 || height <= 0) return;

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const ctx = canvas.getContext('2d', { alpha: true });
        if (!ctx) return;

        if (mode === 'off' || mode === 'blend') {
          ctx.clearRect(0, 0, width, height);
          return;
        }

        const preparePersonCutout = (segMask: SegmentationMaskData): HTMLCanvasElement | null => {
          if (typeof document === 'undefined') return null;

          if (!maskCanvasRef.current) {
            maskCanvasRef.current = document.createElement('canvas');
          }
          const maskCanvas = maskCanvasRef.current;
          if (maskCanvas.width !== segMask.width || maskCanvas.height !== segMask.height) {
            maskCanvas.width = segMask.width;
            maskCanvas.height = segMask.height;
            maskImageDataRef.current = null;
            prevAlphaRef.current = null;
          }

          const maskCtx = maskCanvas.getContext('2d');
          if (!maskCtx) return null;

          if (
            !maskImageDataRef.current ||
            maskImageDataRef.current.width !== segMask.width ||
            maskImageDataRef.current.height !== segMask.height
          ) {
            maskImageDataRef.current = maskCtx.createImageData(segMask.width, segMask.height);
          }

          const imageData = maskImageDataRef.current;
          if (!currAlphaRef.current || currAlphaRef.current.length !== segMask.data.length) {
            currAlphaRef.current = new Float32Array(segMask.data.length);
          }

          const nextAlpha = buildSoftAlphaMask(
            segMask.data,
            prevAlphaRef.current,
            imageData.data,
            0.25,
            currAlphaRef.current
          );
          // Alterna buffers para suavização temporal no próximo frame sem alocações
          const prevBuf = prevAlphaRef.current;
          prevAlphaRef.current = nextAlpha;
          currAlphaRef.current = prevBuf;

          maskCtx.putImageData(imageData, 0, 0);

          if (!personCanvasRef.current) {
            personCanvasRef.current = document.createElement('canvas');
          }
          const personCanvas = personCanvasRef.current;
          if (personCanvas.width !== width || personCanvas.height !== height) {
            personCanvas.width = width;
            personCanvas.height = height;
          }

          const personCtx = personCanvas.getContext('2d');
          if (!personCtx) return null;

          personCtx.globalCompositeOperation = 'copy';
          personCtx.drawImage(video, 0, 0, width, height);
          personCtx.globalCompositeOperation = 'destination-in';
          personCtx.imageSmoothingEnabled = true;
          personCtx.imageSmoothingQuality = 'high';
          personCtx.drawImage(maskCanvas, 0, 0, width, height);
          personCtx.globalCompositeOperation = 'source-over';

          return personCanvas;
        };

        ctx.clearRect(0, 0, width, height);

        if (mode === 'virtual') {
          const bgImg = bgImgRef.current;
          if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
            drawImageCover(ctx, bgImg, width, height, Boolean(mirrored));
          } else {
            const grad = ctx.createLinearGradient(0, 0, 0, height);
            grad.addColorStop(0, '#0f172a');
            grad.addColorStop(1, '#1e293b');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);
          }

          if (mask && mask.width > 0 && mask.height > 0 && mask.data.length > 0) {
            const personCanvas = preparePersonCutout(mask);
            if (personCanvas) {
              ctx.globalCompositeOperation = 'source-over';
              ctx.drawImage(personCanvas, 0, 0, width, height);
              return;
            }
          }

          // Transição suave antes da primeira máscara ficar pronta
          ctx.save();
          ctx.globalAlpha = 0.78;
          ctx.drawImage(video, 0, 0, width, height);
          ctx.restore();
        } else if (mode === 'blur') {
          // Desfoque via downscale offscreen (10-15x mais rápido em notebooks básicos e celulares)
          const blurW = 160;
          const blurH = Math.max(90, Math.round(blurW * (height / width)));
          if (typeof document !== 'undefined') {
            if (!blurCanvasRef.current) {
              blurCanvasRef.current = document.createElement('canvas');
            }
            const blurCanvas = blurCanvasRef.current;
            if (blurCanvas.width !== blurW || blurCanvas.height !== blurH) {
              blurCanvas.width = blurW;
              blurCanvas.height = blurH;
            }
            const blurCtx = blurCanvas.getContext('2d');
            if (blurCtx) {
              blurCtx.save();
              if ('filter' in blurCtx) {
                blurCtx.filter = 'blur(4px)';
              }
              blurCtx.drawImage(video, 0, 0, blurW, blurH);
              blurCtx.restore();

              ctx.save();
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(blurCanvas, 0, 0, width, height);
              ctx.restore();
            } else {
              ctx.drawImage(video, 0, 0, width, height);
            }
          } else {
            ctx.save();
            ctx.filter = 'blur(12px)';
            ctx.drawImage(video, 0, 0, width, height);
            ctx.restore();
          }

          if (mask && mask.width > 0 && mask.height > 0 && mask.data.length > 0) {
            const personCanvas = preparePersonCutout(mask);
            if (personCanvas) {
              ctx.globalCompositeOperation = 'source-over';
              ctx.drawImage(personCanvas, 0, 0, width, height);
            }
          }
        }
      },
    }),
    [mirrored, mode]
  );

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${className}`}
    />
  );
});
