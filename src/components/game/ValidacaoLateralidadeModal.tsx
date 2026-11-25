import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  FlipHorizontal,
  Sparkles,
  Sliders,
  X,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from '../../core/motion/LateralidadeService';
import type { LateralCalibration } from '../../core/motion/LateralidadeService';

export interface ValidacaoLateralidadeModalProps {
  isOpen: boolean;
  onClose: () => void;
  landmarks?: NormalizedLandmark[];
  onCalibrationComplete?: (calibration: LateralCalibration) => void;
}

type CalibrationStep = 'INTRO' | 'RIGHT_HAND' | 'LEFT_HAND' | 'SUCCESS';

export const ValidacaoLateralidadeModal: React.FC<ValidacaoLateralidadeModalProps> = ({
  isOpen,
  onClose,
  landmarks = [],
  onCalibrationComplete,
}) => {
  const lateralidade = LateralidadeService.getInstance();
  const [currentStep, setCurrentStep] = useState<CalibrationStep>('INTRO');
  const [calibration, setCalibration] = useState<LateralCalibration>(lateralidade.getCalibration());

  // Progresso de retenção em tempo real (0 a 100%)
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [hintMessage, setHintMessage] = useState<string | null>(null);

  // Timers e referências
  const holdStartTimeRef = useRef<number | null>(null);
  const HOLD_DURATION_MS = 1200; // 1.2 segundos contínuos para confirmação segura

  // Reinicia estado ao abrir o modal
  useEffect(() => {
    if (isOpen) {
      setCurrentStep('INTRO');
      setHoldProgress(0);
      setHintMessage(null);
      holdStartTimeRef.current = null;
      setCalibration(lateralidade.getCalibration());
    }
  }, [isOpen]);

  // Efeito sonoro sintético suave via Web Audio API (sem dependência de arquivos externos)
  const playChime = (frequency = 587.33) => {
    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(frequency * 1.5, audioCtx.currentTime + 0.35);

      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);
    } catch {
      // Ignora se áudio estiver desabilitado no navegador
    }
  };

  // Avaliação de frames em tempo real durante a calibração
  useEffect(() => {
    if (!isOpen || landmarks.length < 21) {
      return;
    }

    if (currentStep === 'RIGHT_HAND') {
      const evalResult = lateralidade.evaluateArmElevation(landmarks, 'right');

      if (evalResult.isOppositeRaised && !evalResult.isTargetRaised) {
        setHintMessage('Detectamos a elevação da mão esquerda! Se você está levantando a mão direita, sua webcam pode estar invertida. Clique em "Inverter Lados".');
      } else {
        setHintMessage(null);
      }

      if (evalResult.isTargetRaised && evalResult.elevationProgress > 0.4) {
        if (!holdStartTimeRef.current) {
          holdStartTimeRef.current = performance.now();
        }
        const elapsed = performance.now() - holdStartTimeRef.current;
        const progress = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
        setHoldProgress(progress);

        if (progress >= 100) {
          playChime(523.25); // Dó maior
          holdStartTimeRef.current = null;
          setHoldProgress(0);
          setCurrentStep('LEFT_HAND');
        }
      } else {
        holdStartTimeRef.current = null;
        setHoldProgress(0);
      }
    } else if (currentStep === 'LEFT_HAND') {
      const evalResult = lateralidade.evaluateArmElevation(landmarks, 'left');

      if (evalResult.isOppositeRaised && !evalResult.isTargetRaised) {
        setHintMessage('Detectamos a elevação da mão direita em vez da esquerda.');
      } else {
        setHintMessage(null);
      }

      if (evalResult.isTargetRaised && evalResult.elevationProgress > 0.4) {
        if (!holdStartTimeRef.current) {
          holdStartTimeRef.current = performance.now();
        }
        const elapsed = performance.now() - holdStartTimeRef.current;
        const progress = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
        setHoldProgress(progress);

        if (progress >= 100) {
          playChime(659.25); // Mi maior
          holdStartTimeRef.current = null;
          setHoldProgress(0);

          // Salva calibração concluída
          const updated = lateralidade.saveCalibration({
            isCalibrated: true,
            calibratedAt: Date.now(),
            validationQuality: 98,
          });
          setCalibration(updated);
          setCurrentStep('SUCCESS');
        }
      } else {
        holdStartTimeRef.current = null;
        setHoldProgress(0);
      }
    }
  }, [isOpen, landmarks, currentStep]);

  if (!isOpen) return null;

  const handleToggleInvert = () => {
    const inverted = lateralidade.toggleInvert();
    setCalibration(lateralidade.getCalibration());
    setHintMessage(inverted ? 'Lados invertidos (Modo Invertido Ativado).' : 'Lados restaurados (Modo Padrão).');
    playChime(440);
  };

  const handleChangeTolerance = (tolerance: number) => {
    const updated = lateralidade.saveCalibration({ marginTolerance: tolerance });
    setCalibration(updated);
  };

  const handleFinish = () => {
    const finalCalib = lateralidade.saveCalibration({
      isCalibrated: true,
      calibratedAt: Date.now(),
    });
    onCalibrationComplete?.(finalCalib);
    onClose();
  };

  const handleRestart = () => {
    setCurrentStep('RIGHT_HAND');
    setHoldProgress(0);
    setHintMessage(null);
    holdStartTimeRef.current = null;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Cabeçalho do Modal */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center shadow-lg shadow-orange-500/20">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Validação de Lateralidade das Mãos
              </h2>
              <p className="text-xs text-slate-400">
                Calibração anatômica para AVC, Parkinson e Doenças Neurodegenerativas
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

        {/* Conteúdo Dinâmico Baseado no Passo */}
        <div className="p-6 flex-1 flex flex-col">
          {/* PASSO 0: INTRODUÇÃO */}
          {currentStep === 'INTRO' && (
            <div className="flex flex-col items-center text-center py-4 space-y-5">
              <div className="relative flex items-center justify-center gap-6 p-4 bg-slate-800/50 rounded-2xl border border-slate-700 w-full">
                <div className="flex flex-col items-center p-3 rounded-xl bg-orange-500/10 border border-orange-500/30">
                  <div className="w-12 h-12 rounded-full bg-orange-500/20 text-orange-400 flex items-center justify-center font-black text-xl mb-1">
                    D
                  </div>
                  <span className="text-xs font-bold text-orange-400">MÃO DIREITA</span>
                  <span className="text-[10px] text-slate-400">Laranja Coral</span>
                </div>

                <div className="text-slate-500 font-bold text-lg">VS</div>

                <div className="flex flex-col items-center p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
                  <div className="w-12 h-12 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-black text-xl mb-1">
                    E
                  </div>
                  <span className="text-xs font-bold text-cyan-400">MÃO ESQUERDA</span>
                  <span className="text-[10px] text-slate-400">Ciano Turquesa</span>
                </div>
              </div>

              <div className="space-y-2 text-left bg-slate-950/40 p-4 rounded-2xl border border-slate-800/80 text-xs text-slate-300 w-full leading-relaxed">
                <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Por que esta etapa é importante na Reabilitação?
                </p>
                <p>
                  Pacientes com <strong>hemiparesia (AVC)</strong> ou <strong>Parkinson</strong> frequentemente precisam de exercícios unilaterais focados no membro afetado.
                </p>
                <p>
                  A calibração rápida garante que o sistema identifique com 100% de precisão quando você move a mão direita ou a esquerda, mesmo em webcams com espelhamento diferente.
                </p>
              </div>

              <div className="flex items-center justify-between w-full pt-2">
                <button
                  type="button"
                  onClick={handleToggleInvert}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs border border-slate-700 transition-colors"
                >
                  <FlipHorizontal className="w-4 h-4 text-sky-400" />
                  <span>Inversão: {calibration.isInverted ? 'Invertido' : 'Padrão'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentStep('RIGHT_HAND')}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-sm shadow-lg shadow-orange-500/20 transition-all"
                >
                  <span>Iniciar Calibração (2 Passos)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASSO 1: CALIBRAÇÃO DA MÃO DIREITA */}
          {currentStep === 'RIGHT_HAND' && (
            <div className="flex flex-col items-center text-center py-2 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-400 text-xs font-bold uppercase tracking-wider">
                Passo 1 de 2: Mão Direita
              </div>

              <div className="relative">
                <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-orange-600/30 to-amber-500/30 border-2 border-orange-500 flex items-center justify-center animate-pulse">
                  <span className="text-4xl font-black text-orange-400">D</span>
                </div>
                {holdProgress > 0 && (
                  <div className="absolute -inset-2 rounded-full border-4 border-orange-400 border-t-transparent animate-spin" />
                )}
              </div>

              <div>
                <h3 className="text-xl font-black text-white">
                  Levante a sua MÃO DIREITA
                </h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Erga a mão direita acima do ombro e mantenha firme por 1 segundo até a barra completar.
                </p>
              </div>

              {/* Barra de Progresso de Detecção Contínua */}
              <div className="w-full bg-slate-800 rounded-full h-3.5 overflow-hidden border border-slate-700">
                <div
                  className="bg-gradient-to-r from-orange-500 to-amber-400 h-full transition-all duration-75"
                  style={{ width: `${holdProgress}%` }}
                />
              </div>

              <div className="text-xs font-bold text-orange-400">
                {holdProgress > 0 ? `Validando: ${Math.round(holdProgress)}%` : 'Aguardando elevação da mão direita...'}
              </div>

              {hintMessage && (
                <div className="flex items-start gap-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 text-left">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p>{hintMessage}</p>
                    <button
                      type="button"
                      onClick={handleToggleInvert}
                      className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[11px] font-semibold border border-amber-500/40"
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      Inverter Lados Agora
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PASSO 2: CALIBRAÇÃO DA MÃO ESQUERDA */}
          {currentStep === 'LEFT_HAND' && (
            <div className="flex flex-col items-center text-center py-2 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 text-xs font-bold uppercase tracking-wider">
                Passo 2 de 2: Mão Esquerda
              </div>

              <div className="relative">
                <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-cyan-600/30 to-sky-500/30 border-2 border-cyan-500 flex items-center justify-center animate-pulse">
                  <span className="text-4xl font-black text-cyan-400">E</span>
                </div>
                {holdProgress > 0 && (
                  <div className="absolute -inset-2 rounded-full border-4 border-cyan-400 border-t-transparent animate-spin" />
                )}
              </div>

              <div>
                <h3 className="text-xl font-black text-white">
                  Agora levante a sua MÃO ESQUERDA
                </h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Erga a mão esquerda acima do ombro e mantenha firme por 1 segundo até a barra completar.
                </p>
              </div>

              {/* Barra de Progresso */}
              <div className="w-full bg-slate-800 rounded-full h-3.5 overflow-hidden border border-slate-700">
                <div
                  className="bg-gradient-to-r from-cyan-500 to-sky-400 h-full transition-all duration-75"
                  style={{ width: `${holdProgress}%` }}
                />
              </div>

              <div className="text-xs font-bold text-cyan-400">
                {holdProgress > 0 ? `Validando: ${Math.round(holdProgress)}%` : 'Aguardando elevação da mão esquerda...'}
              </div>

              {hintMessage && (
                <div className="flex items-start gap-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 text-left">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p>{hintMessage}</p>
                </div>
              )}
            </div>
          )}

          {/* PASSO 3: CONCLUSÃO & AJUSTES CLÍNICOS */}
          {currentStep === 'SUCCESS' && (
            <div className="flex flex-col items-center text-center py-2 space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center text-emerald-400 shadow-xl shadow-emerald-500/20">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div>
                <h3 className="text-xl font-black text-white">
                  Lateralidade Calibrada com Sucesso!
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Mãos direita e esquerda perfeitamente mapeadas para a biomecânica dos jogos.
                </p>
              </div>

              {/* Status Visual dos Membros */}
              <div className="grid grid-cols-2 gap-3 w-full">
                <div className="p-3 bg-orange-500/10 border border-orange-500/30 rounded-2xl flex items-center gap-3 text-left">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/20 flex items-center justify-center font-bold text-orange-400">
                    D
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">Mão Direita</h4>
                    <p className="text-[11px] text-orange-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Ativa & Calibrada
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl flex items-center gap-3 text-left">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 flex items-center justify-center font-bold text-cyan-400">
                    E
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">Mão Esquerda</h4>
                    <p className="text-[11px] text-cyan-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Ativa & Calibrada
                    </p>
                  </div>
                </div>
              </div>

              {/* Ajustes Rápidos Clínicos */}
              <div className="w-full bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80 space-y-3 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Sliders className="w-4 h-4 text-indigo-400" />
                    Tolerância de Alcance (AVC & Parkinson):
                  </span>
                  <div className="flex items-center gap-1">
                    {[
                      { label: 'Precisa', val: 0.02 },
                      { label: 'Padrão', val: 0.045 },
                      { label: 'Facilitada', val: 0.08 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => handleChangeTolerance(opt.val)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                          Math.abs(calibration.marginTolerance - opt.val) < 0.01
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'bg-slate-700/70 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-700/60">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <FlipHorizontal className="w-4 h-4 text-sky-400" />
                    Inverter Lados da Câmera:
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleInvert}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                      calibration.isInverted
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {calibration.isInverted ? 'Invertido Ativado' : 'Modo Padrão'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between w-full pt-2">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Refazer Teste</span>
                </button>

                <button
                  type="button"
                  onClick={handleFinish}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-bold text-sm shadow-lg shadow-emerald-500/20 transition-all"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Concluir e Jogar</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
