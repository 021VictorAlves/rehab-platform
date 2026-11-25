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

// ==========================================
// CONEXÕES ANATÔMICAS COMPLETAS POR LADO
// ==========================================

// Lado Esquerdo do Corpo (Ciano / Turquesa)
const LEFT_CONNECTIONS: readonly [number, number][] = [
  [11, 13], // Ombro E -> Cotovelo E
  [13, 15], // Cotovelo E -> Punho E
  [15, 17], // Punho E -> Dedo Mínimo E
  [15, 19], // Punho E -> Dedo Indicador E
  [15, 21], // Punho E -> Polegar E
  [17, 19], // Palma Mão E
  [23, 25], // Quadril E -> Joelho E
  [25, 27], // Joelho E -> Tornozelo E
  [27, 29], // Tornozelo E -> Calcanhar E
  [29, 31], // Calcanhar E -> Ponta do Pé E
  [27, 31], // Tornozelo E -> Ponta do Pé E
];

// Lado Direito do Corpo (Laranja / Coral)
const RIGHT_CONNECTIONS: readonly [number, number][] = [
  [12, 14], // Ombro D -> Cotovelo D
  [14, 16], // Cotovelo D -> Punho D
  [16, 18], // Punho D -> Dedo Mínimo D
  [16, 20], // Punho D -> Dedo Indicador D
  [16, 22], // Punho D -> Polegar D
  [18, 20], // Palma Mão D
  [24, 26], // Quadril D -> Joelho D
  [26, 28], // Joelho D -> Tornozelo D
  [28, 30], // Tornozelo D -> Calcanhar D
  [30, 32], // Calcanhar D -> Ponta do Pé D
  [28, 32], // Tornozelo D -> Ponta do Pé D
];

// Tronco, Pélvis e Cabeça (Linha Média / Neutra)
const CENTER_CONNECTIONS: readonly [number, number][] = [
  [11, 12], // Clavícula (Ombro E <-> Ombro D)
  [23, 24], // Pélvis (Quadril E <-> Quadril D)
  [11, 23], // Tronco Esquerdo
  [12, 24], // Tronco Direito
  // Cabeça e Rosto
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
  // Lado Esquerdo
  leftBone: '#06b6d4',          // Ciano vívido
  leftGlow: 'rgba(6, 182, 212, 0.4)',
  leftJoint: '#22d3ee',
  // Lado Direito
  rightBone: '#f97316',         // Laranja Coral vívido
  rightGlow: 'rgba(249, 115, 22, 0.4)',
  rightJoint: '#fb923c',
  // Tronco / Centro
  centerBone: 'rgba(255, 255, 255, 0.75)',
  centerGlow: 'rgba(255, 255, 255, 0.25)',
  centerJoint: '#ffffff',
  headHalo: '#38bdf8',
};

export const PoseCanvas = forwardRef<PoseCanvasHandle, PoseCanvasProps>(function PoseCanvas(
  {
    detectionFrame,
    width,
    height,
    showSkeleton = true,
    showKeypoints = true,
    showJointLabels = false,
    minConfidence = 0.35,
    className = '',
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Função interna de renderização ultra-otimizada em batch (executa em < 1ms)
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

      // ----------------------------------------------------
      // 1. DESENHO DAS LINHAS DO ESQUELETO (BATCHED DRAW CALLS)
      // ----------------------------------------------------
      if (showSkeleton) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // 1.1 LADO ESQUERDO (Batch 1: 1 único beginPath e stroke para todos os ossos esquerdos)
        ctx.lineWidth = 4;
        ctx.strokeStyle = SKELETON_COLORS.leftBone;
        ctx.shadowColor = SKELETON_COLORS.leftGlow;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        for (let i = 0; i < LEFT_CONNECTIONS.length; i++) {
          const [sIdx, eIdx] = LEFT_CONNECTIONS[i];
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

        // 1.2 LADO DIREITO (Batch 2: 1 único beginPath e stroke para todos os ossos direitos)
        ctx.lineWidth = 4;
        ctx.strokeStyle = SKELETON_COLORS.rightBone;
        ctx.shadowColor = SKELETON_COLORS.rightGlow;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        for (let i = 0; i < RIGHT_CONNECTIONS.length; i++) {
          const [sIdx, eIdx] = RIGHT_CONNECTIONS[i];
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

        // 1.3 LINHA MÉDIA / TRONCO / CABEÇA (Batch 3)
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = SKELETON_COLORS.centerBone;
        ctx.shadowColor = SKELETON_COLORS.centerGlow;
        ctx.shadowBlur = 4;
        ctx.beginPath();
        for (let i = 0; i < CENTER_CONNECTIONS.length; i++) {
          const [sIdx, eIdx] = CENTER_CONNECTIONS[i];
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

        // Limpa sombra para não impactar performance dos nós
        ctx.shadowBlur = 0;
      }

      // ----------------------------------------------------
      // 2. DESENHO DOS PONTOS SECUNDÁRIOS DO CORPO
      // ----------------------------------------------------
      if (showKeypoints) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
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
        radius = 7.5
      ) => {
        if (!joint || joint.confidence < minConfidence) return;

        const px = joint.point.x * w;
        const py = joint.point.y * h;

        // Aura de Brilho
        ctx.beginPath();
        ctx.arc(px, py, radius * 2.2, 0, 2 * Math.PI);
        ctx.fillStyle = glowColor;
        ctx.fill();

        // Anel Externo de Contraste
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, 2 * Math.PI);
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = strokeColor;
        ctx.stroke();

        // Ponto Central Branco
        ctx.beginPath();
        ctx.arc(px, py, radius * 0.35, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        // Rótulo de texto anatômico desespelhado para leitura correta
        if (showJointLabels) {
          ctx.save();
          ctx.translate(px, py);
          ctx.scale(-1, 1); // Desfaz a inversão horizontal do CSS overlay
          ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
          ctx.shadowBlur = 4;
          ctx.fillText(label, -(radius + 4), 4);
          ctx.restore();
        }
      };

      // 3.1 Cabeça (Aura especial)
      if (keyJoints.headCenter) {
        const hx = keyJoints.headCenter.x * w;
        const hy = keyJoints.headCenter.y * h;
        ctx.beginPath();
        ctx.arc(hx, hy, 20, 0, 2 * Math.PI);
        ctx.strokeStyle = SKELETON_COLORS.headHalo;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      drawJoint(
        keyJoints.nose,
        '#06b6d4',
        '#ffffff',
        'rgba(6, 182, 212, 0.3)',
        'Cabeça',
        6.5
      );

      // 3.2 LADO ESQUERDO (Ciano / Turquesa)
      const lColor = SKELETON_COLORS.leftJoint;
      const lGlow = SKELETON_COLORS.leftGlow;

      drawJoint(keyJoints.leftShoulder, lColor, '#ffffff', lGlow, 'Ombro E', 8);
      drawJoint(keyJoints.leftElbow, lColor, '#ffffff', lGlow, 'Cotovelo E', 8);
      drawJoint(keyJoints.leftWrist, '#38bdf8', '#ffffff', lGlow, 'Mão E', 9.5);
      drawJoint(keyJoints.leftHip, lColor, '#ffffff', lGlow, 'Quadril E', 8);
      drawJoint(keyJoints.leftKnee, lColor, '#ffffff', lGlow, 'Joelho E', 8);
      drawJoint(keyJoints.leftAnkle, lColor, '#ffffff', lGlow, 'Tornozelo E', 8);

      // 3.3 LADO DIREITO (Laranja / Coral)
      const rColor = SKELETON_COLORS.rightJoint;
      const rGlow = SKELETON_COLORS.rightGlow;

      drawJoint(keyJoints.rightShoulder, rColor, '#ffffff', rGlow, 'Ombro D', 8);
      drawJoint(keyJoints.rightElbow, rColor, '#ffffff', rGlow, 'Cotovelo D', 8);
      drawJoint(keyJoints.rightWrist, '#fb7185', '#ffffff', rGlow, 'Mão D', 9.5);
      drawJoint(keyJoints.rightHip, rColor, '#ffffff', rGlow, 'Quadril D', 8);
      drawJoint(keyJoints.rightKnee, rColor, '#ffffff', rGlow, 'Joelho D', 8);
      drawJoint(keyJoints.rightAnkle, rColor, '#ffffff', rGlow, 'Tornozelo D', 8);

      // ----------------------------------------------------
      // 4. INDICADORES DE LATERALIDADE DESTACADOS NAS MÃOS (AVC & PARKINSON)
      // ----------------------------------------------------
      const lateralidade = LateralidadeService.getInstance();
      const indices = lateralidade.getEffectiveIndices();

      const drawHandBadge = (
        wristLm: NormalizedLandmark | null | undefined,
        indexLm: NormalizedLandmark | null | undefined,
        sigla: 'D' | 'E',
        nomeExtenso: 'MÃO DIREITA' | 'MÃO ESQUERDA',
        corBase: string,
        corBrilho: string
      ) => {
        if (!wristLm || (wristLm.visibility ?? 1.0) < minConfidence) return;

        const wx = indexLm && (indexLm.visibility ?? 1.0) >= minConfidence ? (wristLm.x + indexLm.x) / 2 : wristLm.x;
        const wy = indexLm && (indexLm.visibility ?? 1.0) >= minConfidence ? (wristLm.y + indexLm.y) / 2 : wristLm.y;
        const px = wx * w;
        const py = wy * h;

        // Aura pulsante em torno da mão
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 24, 0, 2 * Math.PI);
        ctx.fillStyle = corBrilho;
        ctx.fill();

        // Anel de mira e centro
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, 2 * Math.PI);
        ctx.strokeStyle = corBase;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, 5, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        // Badge flutuante desespelhado para máxima legibilidade
        ctx.translate(px, py - 26);
        ctx.scale(-1, 1); // Desfaz espelhamento do CSS overlay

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
        ctx.shadowBlur = 4;
        ctx.fillText(`${sigla} • ${nomeExtenso}`, 0, 0);

        ctx.restore();
      };

      // Desenha crachás visuais nas mãos direita e esquerda calibradas
      drawHandBadge(
        landmarks[indices.rightWrist],
        landmarks[indices.rightIndex],
        'D',
        'MÃO DIREITA',
        '#f97316',
        'rgba(249, 115, 22, 0.35)'
      );
      drawHandBadge(
        landmarks[indices.leftWrist],
        landmarks[indices.leftIndex],
        'E',
        'MÃO ESQUERDA',
        '#06b6d4',
        'rgba(6, 182, 212, 0.35)'
      );

      // ----------------------------------------------------
      // 5. INDICADORES DE LATERALIDADE DESTACADOS NOS PÉS (JOGOS EM PÉ & FUTEBOL)
      // ----------------------------------------------------
      const drawFootBadge = (
        ankleLm: NormalizedLandmark | null | undefined,
        footLm: NormalizedLandmark | null | undefined,
        sigla: 'D' | 'E',
        nomeExtenso: 'PÉ DIREITO' | 'PÉ ESQUERDO',
        corBase: string,
        corBrilho: string
      ) => {
        if (!ankleLm || (ankleLm.visibility ?? 1.0) < minConfidence) return;

        const fx = footLm && (footLm.visibility ?? 1.0) >= minConfidence ? (ankleLm.x + footLm.x) / 2 : ankleLm.x;
        const fy = footLm && (footLm.visibility ?? 1.0) >= minConfidence ? (ankleLm.y + footLm.y) / 2 : ankleLm.y;
        const px = fx * w;
        const py = fy * h;

        // Aura pulsante no pé
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 26, 0, 2 * Math.PI);
        ctx.fillStyle = corBrilho;
        ctx.fill();

        // Anel de mira e colisão para chute
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, 2 * Math.PI);
        ctx.strokeStyle = corBase;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, 5, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        // Badge flutuante desespelhado para máxima legibilidade
        ctx.translate(px, py + 24);
        ctx.scale(-1, 1);

        const badgeW = 94;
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
        ctx.shadowBlur = 4;
        ctx.fillText(`${sigla} • ${nomeExtenso}`, 0, 0);

        ctx.restore();
      };

      if (landmarks.length >= 33) {
        drawFootBadge(
          landmarks[indices.rightAnkle],
          landmarks[indices.rightFootIndex],
          'D',
          'PÉ DIREITO',
          '#f97316',
          'rgba(249, 115, 22, 0.35)'
        );
        drawFootBadge(
          landmarks[indices.leftAnkle],
          landmarks[indices.leftFootIndex],
          'E',
          'PÉ ESQUERDO',
          '#06b6d4',
          'rgba(6, 182, 212, 0.35)'
        );
      }
    },
    [height, minConfidence, showJointLabels, showKeypoints, showSkeleton, width]
  );

  // Expõe a API imperativa de alta velocidade via ref para 60 FPS diretos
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

  // Renderização declarativa quando o detectionFrame for passado via prop
  useEffect(() => {
    if (detectionFrame !== undefined) {
      renderFrameToContext(detectionFrame);
    }
  }, [detectionFrame, renderFrameToContext]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full pointer-events-none ${className}`}
    />
  );
});
