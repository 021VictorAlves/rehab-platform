import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../core/motion/LateralidadeService';
import type {
  BodyJoint,
  PoseCanvasHandle,
  PoseCanvasProps,
  PoseDetectionFrame,
} from './types';

// Conexões centrais (Tronco, Pélvis e Cabeça — independentes de inversão)
const CENTER_CONNECTIONS: readonly [number, number][] = [
  [11, 12], // Clavícula
  [23, 24], // Pélvis
  [11, 23], // Tronco E
  [12, 24], // Tronco D
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 7],
  [0, 4],
  [4, 5],
  [5, 6],
  [6, 8],
  [9, 10],
];

// Paleta de Cores Otimizada para Reabilitação Biomecânica
const SKELETON_COLORS = {
  // Lado Esquerdo (Ciano / Turquesa)
  leftBone: '#06b6d4',
  leftGlow: 'rgba(6, 182, 212, 0.35)',
  leftJoint: '#22d3ee',
  // Lado Direito (Laranja / Coral)
  rightBone: '#f97316',
  rightGlow: 'rgba(249, 115, 22, 0.35)',
  rightJoint: '#fb923c',
  // Tronco / Centro
  centerBone: 'rgba(255, 255, 255, 0.72)',
  centerGlow: 'rgba(255, 255, 255, 0.2)',
  centerJoint: '#ffffff',
  headHalo: '#38bdf8',
};

export const PoseCanvas = forwardRef<PoseCanvasHandle, PoseCanvasProps>(function PoseCanvas(
  {
    detectionFrame,
    width,
    height,
    mirrored,
    showSkeleton = true,
    showKeypoints = true,
    showJointLabels = false,
    minConfidence = 0.42,
    className = '',
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Renderização em batch ultra-otimizada (< 1ms) 100% sincronizada com LateralidadeService
  const renderFrameToContext = useCallback(
    (frame: PoseDetectionFrame | null, targetWidth?: number, targetHeight?: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) return;

      const w = targetWidth || width || canvas.width || 640;
      const h = targetHeight || height || canvas.height || 480;

      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);

      if (!frame || !frame.landmarks || frame.landmarks.length === 0) {
        return;
      }

      const landmarks: NormalizedLandmark[] = frame.landmarks;
      const keyJoints = frame.keyJoints;

      const lateralidade = LateralidadeService.getInstance();
      const calib = lateralidade.getCalibration();
      const idx = lateralidade.getEffectiveIndices();
      const isMirrored = mirrored ?? calib.isMirrored;

      // Conexões dinâmicas respeitando a calibração de inversão anatômica!
      const leftConnections: readonly [number, number][] = [
        [idx.leftShoulder, idx.leftElbow],
        [idx.leftElbow, idx.leftWrist],
        [idx.leftWrist, idx.leftPinky],
        [idx.leftWrist, idx.leftIndex],
        [idx.leftWrist, idx.leftThumb],
        [idx.leftPinky, idx.leftIndex],
        [idx.leftHip, idx.leftKnee],
        [idx.leftKnee, idx.leftAnkle],
        [idx.leftAnkle, idx.leftHeel],
        [idx.leftHeel, idx.leftFootIndex],
        [idx.leftAnkle, idx.leftFootIndex],
      ];

      const rightConnections: readonly [number, number][] = [
        [idx.rightShoulder, idx.rightElbow],
        [idx.rightElbow, idx.rightWrist],
        [idx.rightWrist, idx.rightPinky],
        [idx.rightWrist, idx.rightIndex],
        [idx.rightWrist, idx.rightThumb],
        [idx.rightPinky, idx.rightIndex],
        [idx.rightHip, idx.rightKnee],
        [idx.rightKnee, idx.rightAnkle],
        [idx.rightAnkle, idx.rightHeel],
        [idx.rightHeel, idx.rightFootIndex],
        [idx.rightAnkle, idx.rightFootIndex],
      ];

      // ----------------------------------------------------
      // 1. DESENHO DAS LINHAS DO ESQUELETO (BATCHED DRAW CALLS)
      // ----------------------------------------------------
      if (showSkeleton) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const drawConnections = (
          connections: readonly [number, number][],
          strokeColor: string,
          glowColor: string,
          lineWidth: number,
          blur: number
        ) => {
          ctx.lineWidth = lineWidth;
          ctx.strokeStyle = strokeColor;
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = blur;
          ctx.beginPath();
          for (let i = 0; i < connections.length; i++) {
            const [sIdx, eIdx] = connections[i];
            const start = landmarks[sIdx];
            const end = landmarks[eIdx];
            if (
              start &&
              end &&
              (start.visibility ?? 1.0) >= minConfidence &&
              (end.visibility ?? 1.0) >= minConfidence
            ) {
              ctx.moveTo(start.x * w, start.y * h);
              ctx.lineTo(end.x * w, end.y * h);
            }
          }
          ctx.stroke();
        };

        // 1.1 LADO ESQUERDO CALIBRADO (Ciano)
        drawConnections(leftConnections, SKELETON_COLORS.leftBone, SKELETON_COLORS.leftGlow, 4, 6);
        // 1.2 LADO DIREITO CALIBRADO (Laranja)
        drawConnections(rightConnections, SKELETON_COLORS.rightBone, SKELETON_COLORS.rightGlow, 4, 6);
        // 1.3 LINHA MÉDIA / TRONCO / CABEÇA
        drawConnections(CENTER_CONNECTIONS, SKELETON_COLORS.centerBone, SKELETON_COLORS.centerGlow, 3, 3);

        ctx.shadowBlur = 0;
      }

      // ----------------------------------------------------
      // 2. DESENHO DOS PONTOS SECUNDÁRIOS DO CORPO
      // ----------------------------------------------------
      if (showKeypoints) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        for (let i = 0; i < landmarks.length; i++) {
          const lm = landmarks[i];
          if (!lm || (lm.visibility ?? 1.0) < minConfidence) continue;
          const px = lm.x * w;
          const py = lm.y * h;
          ctx.moveTo(px + 2.5, py);
          ctx.arc(px, py, 2.5, 0, 2 * Math.PI);
        }
        ctx.fill();
      }

      // ----------------------------------------------------
      // 3. ARTICULAÇÕES PRINCIPAIS DESTACADAS COM DIFERENCIAÇÃO LATERAL
      // ----------------------------------------------------
      const drawJoint = (
        joint: BodyJoint | null,
        fillColor: string,
        strokeColor: string,
        glowColor: string,
        label: string,
        radius = 7
      ) => {
        if (!joint || joint.confidence < minConfidence) return;

        const px = joint.point.x * w;
        const py = joint.point.y * h;

        ctx.beginPath();
        ctx.arc(px, py, radius * 2.0, 0, 2 * Math.PI);
        ctx.fillStyle = glowColor;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, py, radius, 0, 2 * Math.PI);
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = strokeColor;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, radius * 0.35, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        if (showJointLabels) {
          ctx.save();
          ctx.translate(px, py);
          if (isMirrored) ctx.scale(-1, 1); // Desfaz espelhamento CSS apenas quando ativo
          ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
          ctx.shadowBlur = 4;
          ctx.fillText(label, radius + 6, 4);
          ctx.restore();
        }
      };

      // 3.1 Cabeça
      if (keyJoints.headCenter) {
        const hx = keyJoints.headCenter.x * w;
        const hy = keyJoints.headCenter.y * h;
        ctx.beginPath();
        ctx.arc(hx, hy, 18, 0, 2 * Math.PI);
        ctx.strokeStyle = SKELETON_COLORS.headHalo;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      drawJoint(keyJoints.nose, '#06b6d4', '#ffffff', 'rgba(6, 182, 212, 0.25)', 'Cabeça', 5.5);

      // 3.2 LADO ESQUERDO CALIBRADO (Ciano)
      const lColor = SKELETON_COLORS.leftJoint;
      const lGlow = SKELETON_COLORS.leftGlow;

      drawJoint(keyJoints.leftShoulder, lColor, '#ffffff', lGlow, 'Ombro E', 7);
      drawJoint(keyJoints.leftElbow, lColor, '#ffffff', lGlow, 'Cotovelo E', 7);
      drawJoint(keyJoints.leftWrist, '#38bdf8', '#ffffff', lGlow, 'Mão E', 8.5);
      drawJoint(keyJoints.leftHip, lColor, '#ffffff', lGlow, 'Quadril E', 7);
      drawJoint(keyJoints.leftKnee, lColor, '#ffffff', lGlow, 'Joelho E', 7);
      drawJoint(keyJoints.leftAnkle, lColor, '#ffffff', lGlow, 'Tornozelo E', 7);

      // 3.3 LADO DIREITO CALIBRADO (Laranja)
      const rColor = SKELETON_COLORS.rightJoint;
      const rGlow = SKELETON_COLORS.rightGlow;

      drawJoint(keyJoints.rightShoulder, rColor, '#ffffff', rGlow, 'Ombro D', 7);
      drawJoint(keyJoints.rightElbow, rColor, '#ffffff', rGlow, 'Cotovelo D', 7);
      drawJoint(keyJoints.rightWrist, '#fb7185', '#ffffff', rGlow, 'Mão D', 8.5);
      drawJoint(keyJoints.rightHip, rColor, '#ffffff', rGlow, 'Quadril D', 7);
      drawJoint(keyJoints.rightKnee, rColor, '#ffffff', rGlow, 'Joelho D', 7);
      drawJoint(keyJoints.rightAnkle, rColor, '#ffffff', rGlow, 'Tornozelo D', 7);

      // ----------------------------------------------------
      // 4. INDICADORES DE LATERALIDADE UNIFICADOS NAS MÃOS
      // ----------------------------------------------------
      const drawLimbBadge = (
        pt: { x: number; y: number } | null,
        sigla: 'D' | 'E',
        nomeExtenso: string,
        corBase: string,
        corBrilho: string,
        offsetY: number
      ) => {
        if (!pt) return;

        const px = pt.x * w;
        const py = pt.y * h;

        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 22, 0, 2 * Math.PI);
        ctx.fillStyle = corBrilho;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, py, 13, 0, 2 * Math.PI);
        ctx.strokeStyle = corBase;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        // Badge legível respeitando exatamente o estado isMirrored do overlay
        ctx.translate(px, py + offsetY);
        if (isMirrored) ctx.scale(-1, 1);

        const badgeW = 96;
        const badgeH = 20;
        ctx.fillStyle = corBase;
        ctx.beginPath();
        ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 6);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
        ctx.shadowBlur = 3;
        ctx.fillText(`${sigla} • ${nomeExtenso}`, 0, 0);

        ctx.restore();
      };

      const rightHand = lateralidade.getHandPoint(landmarks, 'right', minConfidence);
      const leftHand = lateralidade.getHandPoint(landmarks, 'left', minConfidence);

      drawLimbBadge(rightHand, 'D', 'MÃO DIREITA', '#f97316', 'rgba(249, 115, 22, 0.35)', -26);
      drawLimbBadge(leftHand, 'E', 'MÃO ESQUERDA', '#06b6d4', 'rgba(6, 182, 212, 0.35)', -26);

      // ----------------------------------------------------
      // 5. INDICADORES DE LATERALIDADE UNIFICADOS NOS PÉS
      // ----------------------------------------------------
      if (landmarks.length >= 33) {
        const rightFoot = lateralidade.getFootPoint(landmarks, 'right', minConfidence);
        const leftFoot = lateralidade.getFootPoint(landmarks, 'left', minConfidence);

        drawLimbBadge(rightFoot, 'D', 'PÉ DIREITO', '#f97316', 'rgba(249, 115, 22, 0.35)', 24);
        drawLimbBadge(leftFoot, 'E', 'PÉ ESQUERDO', '#06b6d4', 'rgba(6, 182, 212, 0.35)', 24);
      }
    },
    [height, minConfidence, mirrored, showJointLabels, showKeypoints, showSkeleton, width]
  );

  useImperativeHandle(
    ref,
    () => ({
      drawFrame: (frame: PoseDetectionFrame | null, targetW?: number, targetH?: number) => {
        renderFrameToContext(frame, targetW, targetH);
      },
      clear: () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      },
    }),
    [renderFrameToContext]
  );

  useEffect(() => {
    if (detectionFrame !== undefined) {
      renderFrameToContext(detectionFrame);
    }
  }, [detectionFrame, renderFrameToContext]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${className}`}
    />
  );
});
