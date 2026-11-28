import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  FlipHorizontal,
  Sliders,
  X,
  RotateCcw,
  ShieldCheck,
  Camera,
  Sun,
  Moon,
  Gauge,
  Activity,
  Ban,
  Check,
  SkipForward,
} from 'lucide-react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../core/motion/LateralidadeService';
import type { LateralCalibration } from '../../core/motion/LateralidadeService';
import { PoseCanvas, analyzeFraming } from '../pose';
import type { PoseCanvasHandle, PoseDetectionFrame, SmoothingProfile } from '../pose';
import { useWebcam } from '../webcam';
import type { WebcamQualityPreset } from '../webcam';
import { LimbAwareMovementRuleStrategy } from '../../core/games/engine/strategies';
import type { DynamicTarget } from '../../core/games/engine/types';
import { useAccessibleModal } from '../common/useAccessibleModal';

export interface ValidacaoLateralidadeModalProps {
  isOpen: boolean;
  onClose: () => void;
  landmarks?: NormalizedLandmark[];
  detectionFrame?: PoseDetectionFrame | null;
  onCalibrationComplete?: (calibration: LateralCalibration) => void;
}

type CalibrationStep = 'DIAGNOSTIC' | 'RIGHT_HAND' | 'LEFT_HAND' | 'LIVE_TEST' | 'SUCCESS';

export const ValidacaoLateralidadeModal: React.FC<ValidacaoLateralidadeModalProps> = ({
  isOpen,
  onClose,
  landmarks = [],
  detectionFrame = null,
  onCalibrationComplete,
}) => {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const lateralidade = LateralidadeService.getInstance();
  const {
    stream,
    isStreaming,
    devices,
    selectedDeviceId,
    switchCamera,
    isMirrored,
    toggleMirrored,
    qualityPreset,
    setQualityPreset,
    diagnostics,
    startStream,
  } = useWebcam();

  const [currentStep, setCurrentStep] = useState<CalibrationStep>('DIAGNOSTIC');
  const [calibration, setCalibration] = useState<LateralCalibration>(() => lateralidade.getCalibration());

  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [showInvertSuggestion, setShowInvertSuggestion] = useState<boolean>(false);

  // Estado do Passo 3: Teste Interativo Real de Bloqueio Estrito (Alvo Direita + Alvo Esquerda)
  const [testRightPassed, setTestRightPassed] = useState<boolean>(false);
  const [testLeftPassed, setTestLeftPassed] = useState<boolean>(false);
  const [testBlockFeedback, setTestBlockFeedback] = useState<string | null>(null);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewPoseCanvasRef = useRef<PoseCanvasHandle | null>(null);
  const testOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const holdStartTimeRef = useRef<number | null>(null);
  const oppositeStartTimeRef = useRef<number | null>(null);
  const qualitySamplesRef = useRef<number[]>([]);
  const testRuleRef = useRef<LimbAwareMovementRuleStrategy>(new LimbAwareMovementRuleStrategy(0.45));
  const lastBlockMsgTimeRef = useRef<number>(0);

  const HOLD_DURATION_MS = 1000;

  const activeLandmarks = detectionFrame?.landmarks ?? landmarks;

  // Diagnóstico de enquadramento e orientação dos ombros em tempo real
  const framing = useMemo(() => analyzeFraming(activeLandmarks, false, 0.42), [activeLandmarks]);
  const shoulderOrientation = useMemo(
    () => lateralidade.detectShoulderOrientation(activeLandmarks),
    [activeLandmarks, lateralidade]
  );

  // Reinicia estados ao abrir o modal
  useEffect(() => {
    if (isOpen) {
      setCurrentStep('DIAGNOSTIC');
      setHoldProgress(0);
      setHintMessage(null);
      setShowInvertSuggestion(false);
      setTestRightPassed(false);
      setTestLeftPassed(false);
      setTestBlockFeedback(null);
      holdStartTimeRef.current = null;
      oppositeStartTimeRef.current = null;
      qualitySamplesRef.current = [];
      setCalibration(lateralidade.getCalibration());
    }
  }, [isOpen, lateralidade]);

  // Vincula o stream ativo da webcam ao vídeo de preview dentro do modal
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!isOpen || !video) return;

    if (stream) {
      video.srcObject = stream;
      video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [isOpen, stream]);

  // Desenha o esqueleto ao vivo no preview do modal
  useEffect(() => {
    if (!isOpen || !previewPoseCanvasRef.current) return;
    const video = previewVideoRef.current;
    const w = video?.videoWidth || 640;
    const h = video?.videoHeight || 480;
    previewPoseCanvasRef.current.drawFrame(detectionFrame, w, h);
  }, [isOpen, detectionFrame, calibration.isInverted, isMirrored]);

  const playTone = (freq = 587.33, endFreq?: number, duration = 0.25) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(endFreq ?? freq * 1.4, ctx.currentTime + duration);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Silencioso caso áudio bloqueado
    }
  };

  // Alvos fixos de teste real do Passo 3 (calculados via LateralidadeService)
  const liveTestTargets = useMemo(() => {
    const rBounds = lateralidade.getTargetBounds('right', false);
    const lBounds = lateralidade.getTargetBounds('left', false);
    const now = Date.now();

    const rightTarget: DynamicTarget = {
      id: 'calib_test_right',
      x: (rBounds.minX + rBounds.maxX) / 2,
      y: 0.32,
      radius: 0.085,
      type: 'star',
      points: 10,
      spawnTime: now,
      active: !testRightPassed,
      pulsePhase: 0,
      targetLimb: 'right',
      targetSegment: 'upper',
    };

    const leftTarget: DynamicTarget = {
      id: 'calib_test_left',
      x: (lBounds.minX + lBounds.maxX) / 2,
      y: 0.32,
      radius: 0.085,
      type: 'star',
      points: 10,
      spawnTime: now,
      active: !testLeftPassed,
      pulsePhase: 0,
      targetLimb: 'left',
      targetSegment: 'upper',
    };

    return { rightTarget, leftTarget };
  }, [lateralidade, calibration.isInverted, testRightPassed, testLeftPassed]);

  // Renderização dos alvos de teste interativo no Passo 3
  useEffect(() => {
    const canvas = testOverlayCanvasRef.current;
    if (!isOpen || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const video = previewVideoRef.current;
    const w = video?.videoWidth || 640;
    const h = video?.videoHeight || 480;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);

    if (currentStep !== 'LIVE_TEST') return;

    const drawTarget = (t: DynamicTarget, passed: boolean, label: string, color: string) => {
      const px = t.x * w;
      const py = t.y * h;
      const r = t.radius * Math.min(w, h);

      ctx.save();
      ctx.translate(px, py);

      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.fillStyle = passed ? 'rgba(16, 185, 129, 0.3)' : `${color}33`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = passed ? '#10b981' : color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      if (isMirrored) ctx.scale(-1, 1);
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(passed ? '✓ OK' : label, 0, 0);
      ctx.restore();
    };

    drawTarget(liveTestTargets.rightTarget, testRightPassed, 'DIREITA', '#f97316');
    drawTarget(liveTestTargets.leftTarget, testLeftPassed, 'ESQUERDA', '#06b6d4');
  }, [isOpen, currentStep, liveTestTargets, testRightPassed, testLeftPassed, isMirrored, activeLandmarks]);

  // Loop de avaliação dos passos de calibração (Mão Direita, Mão Esquerda, Teste Real)
  useEffect(() => {
    if (!isOpen || activeLandmarks.length < 21) return;

    if (framing.qualityScore > 0) {
      qualitySamplesRef.current.push(framing.qualityScore);
      if (qualitySamplesRef.current.length > 30) qualitySamplesRef.current.shift();
    }

    if (currentStep === 'RIGHT_HAND' || currentStep === 'LEFT_HAND') {
      const expected: 'right' | 'left' = currentStep === 'RIGHT_HAND' ? 'right' : 'left';
      const evalResult = lateralidade.evaluateArmElevation(activeLandmarks, expected, 0.45);

      if (evalResult.detectedSide === 'both') {
        setHintMessage(
          expected === 'right'
            ? 'Abaixe a mão esquerda! Levante APENAS a sua Mão Direita.'
            : 'Abaixe a mão direita! Levante APENAS a sua Mão Esquerda.'
        );
        setShowInvertSuggestion(false);
        holdStartTimeRef.current = null;
        oppositeStartTimeRef.current = null;
        setHoldProgress(0);
        return;
      }

      if (evalResult.isOppositeRaised && !evalResult.isTargetRaised) {
        if (!oppositeStartTimeRef.current) oppositeStartTimeRef.current = performance.now();
        const oppElapsed = performance.now() - oppositeStartTimeRef.current;

        setHintMessage(
          expected === 'right'
            ? 'Detectamos a MÃO ESQUERDA levantada! Se você está levantando a sua mão direita real, clique abaixo para inverter os lados.'
            : 'Detectamos a MÃO DIREITA levantada em vez da esquerda.'
        );
        if (oppElapsed > 600) {
          setShowInvertSuggestion(true);
        }
        holdStartTimeRef.current = null;
        setHoldProgress(0);
        return;
      }

      oppositeStartTimeRef.current = null;
      setShowInvertSuggestion(false);
      setHintMessage(null);

      if (evalResult.isTargetRaised && evalResult.elevationProgress > 0.35) {
        if (!holdStartTimeRef.current) {
          holdStartTimeRef.current = performance.now();
        }
        const elapsed = performance.now() - holdStartTimeRef.current;
        const progress = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
        setHoldProgress(progress);

        if (progress >= 100) {
          playTone(expected === 'right' ? 523.25 : 659.25);
          holdStartTimeRef.current = null;
          setHoldProgress(0);
          setHintMessage(null);
          setCurrentStep(expected === 'right' ? 'LEFT_HAND' : 'LIVE_TEST');
        }
      } else {
        holdStartTimeRef.current = null;
        setHoldProgress(0);
      }
    } else if (currentStep === 'LIVE_TEST') {
      const rule = testRuleRef.current;
      const now = performance.now();

      if (!testRightPassed) {
        const resR = rule.validate(liveTestTargets.rightTarget, activeLandmarks, calibration.marginTolerance);
        if (resR.hasHit && resR.isCorrectLimb) {
          playTone(587.33, 880);
          setTestRightPassed(true);
          setTestBlockFeedback(null);
        } else if (resR.wrongLimbHit && now - lastBlockMsgTimeRef.current > 700) {
          lastBlockMsgTimeRef.current = now;
          playTone(210, 150, 0.16);
          setTestBlockFeedback('✓ Bloqueio ativo! A Mão Esquerda foi impedida de pontuar no alvo DIREITA.');
        }
      }

      if (!testLeftPassed) {
        const resL = rule.validate(liveTestTargets.leftTarget, activeLandmarks, calibration.marginTolerance);
        if (resL.hasHit && resL.isCorrectLimb) {
          playTone(659.25, 987.77);
          setTestLeftPassed(true);
          setTestBlockFeedback(null);
        } else if (resL.wrongLimbHit && now - lastBlockMsgTimeRef.current > 700) {
          lastBlockMsgTimeRef.current = now;
          playTone(210, 150, 0.16);
          setTestBlockFeedback('✓ Bloqueio ativo! A Mão Direita foi impedida de pontuar no alvo ESQUERDA.');
        }
      }
    }
  }, [
    isOpen,
    activeLandmarks,
    currentStep,
    framing.qualityScore,
    lateralidade,
    liveTestTargets,
    testRightPassed,
    testLeftPassed,
    calibration.marginTolerance,
  ]);

  // Avança automaticamente para SUCCESS quando ambos os alvos do teste real forem aprovados
  useEffect(() => {
    if (currentStep === 'LIVE_TEST' && testRightPassed && testLeftPassed) {
      const avgQuality =
        qualitySamplesRef.current.length > 0
          ? Math.round(
              qualitySamplesRef.current.reduce((a, b) => a + b, 0) / qualitySamplesRef.current.length
            )
          : 92;

      const updated = lateralidade.saveCalibration({
        isCalibrated: true,
        calibratedAt: Date.now(),
        validationQuality: Math.max(70, Math.min(100, avgQuality)),
      });
      setCalibration(updated);
      setCurrentStep('SUCCESS');
    }
  }, [currentStep, testRightPassed, testLeftPassed, lateralidade]);

  if (!isOpen) return null;

  const handleToggleInvert = () => {
    const inverted = lateralidade.toggleInvert();
    setCalibration(lateralidade.getCalibration());
    setShowInvertSuggestion(false);
    oppositeStartTimeRef.current = null;
    holdStartTimeRef.current = null;
    setHoldProgress(0);
    setHintMessage(
      inverted
        ? 'Lados anatômicos invertidos! Agora observe os crachás D/E no vídeo.'
        : 'Lados anatômicos restaurados para o padrão.'
    );
    playTone(440, 520, 0.18);
  };

  const handleChangeTolerance = (tolerance: number) => {
    const updated = lateralidade.saveCalibration({ marginTolerance: tolerance });
    setCalibration(updated);
  };

  const handleChangeSmoothing = (profile: SmoothingProfile) => {
    const updated = lateralidade.saveCalibration({ smoothingProfile: profile });
    setCalibration(updated);
  };

  const handleFinish = () => {
    const avgQuality =
      qualitySamplesRef.current.length > 0
        ? Math.round(
            qualitySamplesRef.current.reduce((a, b) => a + b, 0) / qualitySamplesRef.current.length
          )
        : Math.max(85, framing.qualityScore);

    const finalCalib = lateralidade.saveCalibration({
      isCalibrated: true,
      calibratedAt: Date.now(),
      validationQuality: Math.max(70, Math.min(100, avgQuality)),
    });
    onCalibrationComplete?.(finalCalib);
    onClose();
  };

  const handleRestart = () => {
    setCurrentStep('RIGHT_HAND');
    setHoldProgress(0);
    setHintMessage(null);
    setShowInvertSuggestion(false);
    setTestRightPassed(false);
    setTestLeftPassed(false);
    setTestBlockFeedback(null);
    holdStartTimeRef.current = null;
  };

  const mirrorClass = isMirrored ? '-scale-x-100' : 'scale-x-100';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Central de Calibração da Webcam e Lateralidade"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative w-full max-w-5xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] focus:outline-none"
      >
        {/* Cabeçalho */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center shadow-lg shadow-orange-500/20">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                Central de Calibração da Webcam & Lateralidade (D / E)
              </h2>
              <p className="text-xs text-slate-400">
                Visualização ao vivo, alinhamento anatômico rigoroso e otimização para AVC & Parkinson
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo em 2 Colunas: Preview Ao Vivo (Esquerda) + Assistente (Direita) */}
        <div className="p-5 flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* COLUNA ESQUERDA: PREVIEW AO VIVO DA WEBCAM + ESQUELETO */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-700/80 shadow-inner">
              {isStreaming ? (
                <>
                  <video
                    ref={previewVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${mirrorClass}`}
                  />
                  <div className={`absolute inset-0 pointer-events-none ${mirrorClass}`}>
                    <PoseCanvas
                      ref={previewPoseCanvasRef}
                      mirrored={isMirrored}
                      showSkeleton={true}
                      showKeypoints={true}
                      showJointLabels={false}
                      minConfidence={0.42}
                    />
                    <canvas
                      ref={testOverlayCanvasRef}
                      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                    />
                  </div>

                  {/* Guias Laterais (Monitor Esquerda / Direita) */}
                  <div className="absolute top-3 left-3 right-3 flex justify-between pointer-events-none">
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold backdrop-blur-sm">
                      E • MÃO ESQUERDA (Ciano)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-orange-950/80 border border-orange-500/40 text-orange-300 text-[11px] font-bold backdrop-blur-sm">
                      D • MÃO DIREITA (Laranja)
                    </span>
                  </div>
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                  <Camera className="w-10 h-10 text-slate-500 mb-3" />
                  <p className="text-sm text-slate-300 font-semibold mb-3">
                    Ative a câmera para visualizar a calibração em tempo real
                  </p>
                  <button
                    type="button"
                    onClick={() => startStream()}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"
                  >
                    Ativar Câmera Agora
                  </button>
                </div>
              )}
            </div>

            {/* Barra de Diagnóstico em Tempo Real */}
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              {/* Iluminação */}
              <div className="p-2.5 rounded-xl bg-slate-800/70 border border-slate-700/70 flex items-center gap-2">
                {diagnostics.lightingStatus === 'dark' ? (
                  <Moon className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Sun
                    className={`w-4 h-4 shrink-0 ${
                      diagnostics.lightingStatus === 'good'
                        ? 'text-emerald-400'
                        : diagnostics.lightingStatus === 'overexposed'
                          ? 'text-rose-400'
                          : 'text-slate-400'
                    }`}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Iluminação</div>
                  <div className="font-semibold text-white truncate">
                    {diagnostics.lightingStatus === 'good'
                      ? 'Ideal'
                      : diagnostics.lightingStatus === 'dark'
                        ? 'Pouca luz'
                        : diagnostics.lightingStatus === 'overexposed'
                          ? 'Muito forte'
                          : 'Medindo...'}
                  </div>
                </div>
              </div>

              {/* Enquadramento */}
              <div className="p-2.5 rounded-xl bg-slate-800/70 border border-slate-700/70 flex items-center gap-2">
                <Activity
                  className={`w-4 h-4 shrink-0 ${
                    framing.status === 'good' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Enquadramento</div>
                  <div className="font-semibold text-white truncate" title={framing.message}>
                    {framing.status === 'good'
                      ? `Ideal (${framing.qualityScore}%)`
                      : framing.status === 'too_close'
                        ? 'Muito perto'
                        : framing.status === 'too_far'
                          ? 'Muito longe'
                          : framing.status === 'off_center'
                            ? 'Descentralizado'
                            : 'Ajuste posição'}
                  </div>
                </div>
              </div>

              {/* Detecção das Mãos */}
              <div className="p-2.5 rounded-xl bg-slate-800/70 border border-slate-700/70 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Mãos Visíveis</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                        framing.rightHandVisible
                          ? 'bg-orange-500/25 text-orange-300 border border-orange-500/40'
                          : 'bg-slate-700 text-slate-400'
                      }`}
                    >
                      D
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                        framing.leftHandVisible
                          ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40'
                          : 'bg-slate-700 text-slate-400'
                      }`}
                    >
                      E
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {diagnostics.actualWidth > 0 ? `${diagnostics.actualWidth}x${diagnostics.actualHeight}` : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* COLUNA DIREITA: PASSOS DO ASSISTENTE E CONTROLES DA WEBCAM */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-slate-950/50 rounded-2xl border border-slate-800 p-4">
            {/* PASSO 0: DIAGNÓSTICO & CONFIGURAÇÕES DA WEBCAM */}
            {currentStep === 'DIAGNOSTIC' && (
              <div className="space-y-4 flex-1 flex flex-col justify-between">
                <div className="space-y-3">
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <Camera className="w-4 h-4 text-sky-400" />
                    1. Otimização & Alinhamento da Câmera
                  </h3>

                  {/* Seletor de Câmera */}
                  {devices.length > 1 && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-400">Dispositivo de Vídeo</label>
                      <select
                        value={selectedDeviceId || ''}
                        onChange={(e) => switchCamera(e.target.value)}
                        className="w-full bg-slate-800 text-slate-200 text-xs font-medium py-2 px-3 rounded-xl border border-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {devices.map((d, i) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label || `Câmera ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Qualidade / Desempenho */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5 text-emerald-400" />
                      Desempenho / Resolução da Webcam
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'low', label: '360p Leve' },
                          { id: 'balanced', label: '480p Ótimo' },
                          { id: 'hd', label: '720p HD' },
                        ] as Array<{ id: WebcamQualityPreset; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQualityPreset(opt.id)}
                          className={`py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                            qualityPreset === opt.id
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                              : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Filtro de Estabilização (One Euro Filter) */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-indigo-400" />
                      Estabilização de Tremor (One Euro Filter)
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'off', label: 'Off' },
                          { id: 'light', label: 'Suave' },
                          { id: 'balanced', label: 'Padrão' },
                          { id: 'parkinson', label: 'Parkinson' },
                        ] as Array<{ id: SmoothingProfile; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChangeSmoothing(opt.id)}
                          className={`py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                            calibration.smoothingProfile === opt.id
                              ? 'bg-indigo-500/25 text-indigo-300 border-indigo-500/50'
                              : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Espelhamento e Inversão Anatômica */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={toggleMirrored}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        isMirrored
                          ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      {isMirrored ? 'Espelho: Sim' : 'Espelho: Não'}
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleInvert}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        calibration.isInverted
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {calibration.isInverted ? 'Lados: Invertido' : 'Lados: Padrão'}
                    </button>
                  </div>

                  {shoulderOrientation.isValid &&
                    shoulderOrientation.looksHardwareMirrored !== calibration.isInverted && (
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                        <span>
                          Detectamos que o driver desta webcam pode estar invertendo os ombros. Teste abaixo ou clique em <strong>Inverter Lados</strong>.
                        </span>
                      </div>
                    )}
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentStep('RIGHT_HAND')}
                  className="w-full mt-4 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-sm shadow-lg shadow-orange-500/20 transition-all"
                >
                  <span>Iniciar Validação das Mãos</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* PASSO 1: MÃO DIREITA */}
            {currentStep === 'RIGHT_HAND' && (
              <div className="flex flex-col items-center text-center justify-between flex-1 py-2 space-y-4">
                <div className="space-y-3 w-full">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-400 text-xs font-bold uppercase">
                    Passo 1 de 3: Mão Direita
                  </div>

                  <div className="relative mx-auto w-20 h-20">
                    <div className="w-20 h-20 rounded-full bg-orange-500/20 border-2 border-orange-500 flex items-center justify-center">
                      <span className="text-3xl font-black text-orange-400">D</span>
                    </div>
                    {holdProgress > 0 && (
                      <div className="absolute -inset-1.5 rounded-full border-4 border-orange-400 border-t-transparent animate-spin" />
                    )}
                  </div>

                  <h3 className="text-lg font-black text-white">Levante APENAS a MÃO DIREITA</h3>
                  <p className="text-xs text-slate-400">
                    Olhe o vídeo ao lado: o crachá <strong className="text-orange-400">D • MÃO DIREITA</strong> deve acompanhar sua mão direita acima do ombro.
                  </p>

                  <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden border border-slate-700">
                    <div
                      className="bg-gradient-to-r from-orange-500 to-amber-400 h-full transition-all duration-75"
                      style={{ width: `${holdProgress}%` }}
                    />
                  </div>

                  <div className="text-xs font-bold text-orange-400">
                    {holdProgress > 0 ? `Confirmando: ${Math.round(holdProgress)}%` : 'Aguardando elevação...'}
                  </div>

                  {hintMessage && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 text-left space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <p>{hintMessage}</p>
                      </div>
                      {showInvertSuggestion && (
                        <button
                          type="button"
                          onClick={handleToggleInvert}
                          className="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                        >
                          <FlipHorizontal className="w-3.5 h-3.5" />
                          Corrigir Automaticamente (Inverter Lados)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between w-full pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCurrentStep('DIAGNOSTIC')}
                    className="text-xs text-slate-400 hover:text-white font-semibold"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentStep('LEFT_HAND')}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-amber-300 font-semibold"
                    title="Use se o paciente possuir limitação motora grave neste lado"
                  >
                    <span>Pular (Hemiparesia)</span>
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* PASSO 2: MÃO ESQUERDA */}
            {currentStep === 'LEFT_HAND' && (
              <div className="flex flex-col items-center text-center justify-between flex-1 py-2 space-y-4">
                <div className="space-y-3 w-full">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 text-xs font-bold uppercase">
                    Passo 2 de 3: Mão Esquerda
                  </div>

                  <div className="relative mx-auto w-20 h-20">
                    <div className="w-20 h-20 rounded-full bg-cyan-500/20 border-2 border-cyan-500 flex items-center justify-center">
                      <span className="text-3xl font-black text-cyan-400">E</span>
                    </div>
                    {holdProgress > 0 && (
                      <div className="absolute -inset-1.5 rounded-full border-4 border-cyan-400 border-t-transparent animate-spin" />
                    )}
                  </div>

                  <h3 className="text-lg font-black text-white">Agora levante APENAS a MÃO ESQUERDA</h3>
                  <p className="text-xs text-slate-400">
                    Mantenha a mão direita abaixada e erga a mão esquerda com o crachá <strong className="text-cyan-400">E • MÃO ESQUERDA</strong>.
                  </p>

                  <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden border border-slate-700">
                    <div
                      className="bg-gradient-to-r from-cyan-500 to-sky-400 h-full transition-all duration-75"
                      style={{ width: `${holdProgress}%` }}
                    />
                  </div>

                  <div className="text-xs font-bold text-cyan-400">
                    {holdProgress > 0 ? `Confirmando: ${Math.round(holdProgress)}%` : 'Aguardando elevação...'}
                  </div>

                  {hintMessage && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 text-left space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <p>{hintMessage}</p>
                      </div>
                      {showInvertSuggestion && (
                        <button
                          type="button"
                          onClick={handleToggleInvert}
                          className="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                        >
                          <FlipHorizontal className="w-3.5 h-3.5" />
                          Inverter Lados Agora
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between w-full pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCurrentStep('RIGHT_HAND')}
                    className="text-xs text-slate-400 hover:text-white font-semibold"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentStep('LIVE_TEST')}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-300 font-semibold"
                  >
                    <span>Pular (Hemiparesia)</span>
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* PASSO 3: PROVA REAL DE BLOQUEIO ESTRITO AO VIVO */}
            {currentStep === 'LIVE_TEST' && (
              <div className="flex flex-col justify-between flex-1 space-y-4">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-bold uppercase">
                    Passo 3 de 3: Prova Real de Alvo
                  </div>
                  <h3 className="text-base font-black text-white">
                    Toque cada alvo com a mão correspondente
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Experimente tocar o alvo <strong className="text-orange-400">DIREITA</strong> com a mão direita e o alvo <strong className="text-cyan-400">ESQUERDA</strong> com a mão esquerda. Tocar com a mão errada será bloqueado!
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div
                      className={`p-3 rounded-xl border text-center transition-all ${
                        testRightPassed
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-orange-500/10 border-orange-500/30 text-orange-300'
                      }`}
                    >
                      <div className="text-xs font-black flex items-center justify-center gap-1">
                        {testRightPassed && <Check className="w-4 h-4" />}
                        Alvo DIREITA
                      </div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        {testRightPassed ? 'Validado!' : 'Use a Mão Direita'}
                      </div>
                    </div>

                    <div
                      className={`p-3 rounded-xl border text-center transition-all ${
                        testLeftPassed
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                      }`}
                    >
                      <div className="text-xs font-black flex items-center justify-center gap-1">
                        {testLeftPassed && <Check className="w-4 h-4" />}
                        Alvo ESQUERDA
                      </div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        {testLeftPassed ? 'Validado!' : 'Use a Mão Esquerda'}
                      </div>
                    </div>
                  </div>

                  {testBlockFeedback && (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                      <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{testBlockFeedback}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleToggleInvert}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                  >
                    <FlipHorizontal className="w-3.5 h-3.5 text-sky-400" />
                    Inverter Lados
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentStep('SUCCESS')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                  >
                    Confirmar Agora
                  </button>
                </div>
              </div>
            )}

            {/* PASSO 4: CONCLUSÃO & AJUSTES FINOS */}
            {currentStep === 'SUCCESS' && (
              <div className="flex flex-col justify-between flex-1 space-y-4">
                <div className="space-y-3 text-center">
                  <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center text-emerald-400">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <h3 className="text-lg font-black text-white">Webcam & Lateralidade Calibradas!</h3>
                  <p className="text-xs text-slate-400">
                    Bloqueio estrito ativo: alvos <strong className="text-orange-400">DIREITA</strong> só pontuam com a mão/pé direito e alvos <strong className="text-cyan-400">ESQUERDA</strong> só com o lado esquerdo.
                  </p>

                  <div className="w-full bg-slate-800/60 p-3.5 rounded-2xl border border-slate-700/80 space-y-3 text-left">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                        Tolerância de Alcance:
                      </span>
                      <div className="flex items-center gap-1">
                        {[
                          { label: 'Precisa', val: 0.015 },
                          { label: 'Padrão', val: 0.028 },
                          { label: 'Facilitada', val: 0.065 },
                        ].map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => handleChangeTolerance(opt.val)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                              Math.abs(calibration.marginTolerance - opt.val) < 0.01
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-700/70 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-700/60 text-xs">
                      <span className="text-slate-400">Qualidade da Calibração:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {calibration.validationQuality || framing.qualityScore || 92}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Refazer
                  </button>
                  <button
                    type="button"
                    onClick={handleFinish}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-bold text-sm shadow-lg"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Concluir e Jogar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
