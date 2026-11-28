import { useEffect, useRef, useState } from 'react';
import { X, Activity, CheckCircle2, Trash2, RotateCcw, Play } from 'lucide-react';
import { RomCalibrationService } from '../../core/motion';
import type {
  RomCalibrationProfile,
  RomCalibrationSession,
  RomEnvelopeSide,
} from '../../core/motion';
import type { PoseDetectionFrame } from '../pose/types';
import { useAccessibleModal } from '../common/useAccessibleModal';

export interface RomCalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  latestFrame: PoseDetectionFrame | null;
  patientId: string | null;
  onCalibrated: (profile: RomCalibrationProfile | null) => void;
}

const CALIBRATION_DURATION_SEC = 15;

export function RomCalibrationModal({
  isOpen,
  onClose,
  latestFrame,
  patientId,
  onCalibrated,
}: RomCalibrationModalProps) {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const service = RomCalibrationService.getInstance();

  const [existingProfile, setExistingProfile] = useState<RomCalibrationProfile | null>(() =>
    service.getProfile(patientId)
  );
  const [isSampling, setIsSampling] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(CALIBRATION_DURATION_SEC);
  const [liveProgress, setLiveProgress] = useState<{
    right: RomEnvelopeSide | null;
    left: RomEnvelopeSide | null;
  }>({ right: null, left: null });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const sessionRef = useRef<RomCalibrationSession | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    if (isOpen) {
      setExistingProfile(service.getProfile(patientId));
      setStatusMessage(null);
      setIsSampling(false);
      setSecondsLeft(CALIBRATION_DURATION_SEC);
      setLiveProgress({ right: null, left: null });
      sessionRef.current = null;
    }
  }, [isOpen, patientId, service]);

  const finishCalibration = () => {
    const activeSession = sessionRef.current;
    if (!activeSession) {
      setIsSampling(false);
      return;
    }
    const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const saved = activeSession.finalize(elapsedSec);
    sessionRef.current = null;
    setIsSampling(false);

    if (saved) {
      setExistingProfile(saved);
      onCalibrated(saved);
      setStatusMessage(
        'Envelope de amplitude salvo com sucesso! Os próximos alvos respeitarão este limite.'
      );
    } else {
      setStatusMessage(
        'Amostras insuficientes. Mova os braços amplamente dentro do quadro e tente novamente.'
      );
    }
  };

  // Timer regressivo de 15 segundos durante amostragem
  useEffect(() => {
    if (!isOpen || !isSampling) return;

    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const remaining = Math.max(0, CALIBRATION_DURATION_SEC - elapsed);
      setSecondsLeft(remaining);
      if (remaining === 0) {
        window.clearInterval(timer);
        finishCalibration();
      }
    }, 250);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isSampling]);

  // Alimenta amostras em tempo real enquanto calibra
  useEffect(() => {
    if (!isOpen || !isSampling || !latestFrame || !sessionRef.current) return;
    sessionRef.current.sampleFrame(latestFrame.landmarks, latestFrame.worldLandmarks);
    setLiveProgress(sessionRef.current.getLiveProgress());
  }, [isOpen, isSampling, latestFrame]);

  if (!isOpen) return null;

  const handleStart = () => {
    sessionRef.current = service.createCalibrationSession(patientId);
    startedAtRef.current = Date.now();
    setSecondsLeft(CALIBRATION_DURATION_SEC);
    setLiveProgress({ right: null, left: null });
    setStatusMessage(null);
    setIsSampling(true);
  };

  const handleClear = () => {
    sessionRef.current = null;
    setIsSampling(false);
    service.clearProfile(patientId);
    setExistingProfile(null);
    onCalibrated(null);
    setStatusMessage('Calibração de ADM removida. O motor voltou a usar o alcance padrão.');
  };

  const displayRight = isSampling ? liveProgress.right : existingProfile?.right ?? null;
  const displayLeft = isSampling ? liveProgress.left : existingProfile?.left ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Calibração Ativa da Amplitude de Movimento (ADM)"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 relative text-white space-y-5 max-h-[92vh] overflow-y-auto focus:outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar calibração de ADM"
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 transition-colors"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
            <Activity size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold">Calibração Ativa de ADM (15s)</h2>
            <p className="text-xs text-slate-400">
              Mapeia o envelope confortável indolor para personalizar onde estrelas e alvos aparecem.
            </p>
          </div>
        </div>

        {/* Visualização do Envelope 2D Normalizado */}
        <div className="bg-slate-950 rounded-2xl border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300">Envelope Espacial de Alcance</span>
            {isSampling ? (
              <span className="font-mono font-bold text-amber-300 bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 rounded-full">
                Coletando: {secondsLeft}s
              </span>
            ) : existingProfile ? (
              <span className="font-semibold text-emerald-400 flex items-center gap-1">
                <CheckCircle2 size={14} /> Calibrado
              </span>
            ) : (
              <span className="text-slate-500">Não calibrado (padrão)</span>
            )}
          </div>

          <div className="relative h-44 w-full rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="absolute inset-0 grid grid-cols-4 grid-rows-4 opacity-20 pointer-events-none">
              {Array.from({ length: 16 }).map((_, i) => (
                <div key={i} className="border border-slate-600/40" />
              ))}
            </div>

            {displayRight && (
              <div
                className="absolute bg-orange-500/20 border-2 border-orange-400 rounded-lg transition-all duration-150 flex items-end p-1"
                style={{
                  left: `${displayRight.minX * 100}%`,
                  width: `${Math.max(4, (displayRight.maxX - displayRight.minX) * 100)}%`,
                  top: `${displayRight.minY * 100}%`,
                  height: `${Math.max(4, (displayRight.maxY - displayRight.minY) * 100)}%`,
                }}
              >
                <span className="text-[10px] font-bold text-orange-200 bg-slate-950/75 px-1.5 rounded">
                  Dir
                </span>
              </div>
            )}

            {displayLeft && (
              <div
                className="absolute bg-cyan-500/20 border-2 border-cyan-400 rounded-lg transition-all duration-150 flex items-end p-1"
                style={{
                  left: `${displayLeft.minX * 100}%`,
                  width: `${Math.max(4, (displayLeft.maxX - displayLeft.minX) * 100)}%`,
                  top: `${displayLeft.minY * 100}%`,
                  height: `${Math.max(4, (displayLeft.maxY - displayLeft.minY) * 100)}%`,
                }}
              >
                <span className="text-[10px] font-bold text-cyan-200 bg-slate-950/75 px-1.5 rounded">
                  Esq
                </span>
              </div>
            )}

            {!displayRight && !displayLeft && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 text-center px-6">
                Clique em &quot;Iniciar Calibração 15s&quot; e peça ao paciente para alcançar acima, ao lado e ao centro sem dor.
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-900/90 border border-orange-500/30 rounded-xl p-3">
              <span className="text-orange-300 font-bold block">Braço Direito (ADM)</span>
              <span className="text-lg font-black font-mono text-white">
                {displayRight ? `${displayRight.maxShoulderDeg}°` : '--'}
              </span>
              <span className="text-[11px] text-slate-400 block">
                {displayRight ? `${displayRight.samplesCount} amostras` : 'Sem registros'}
              </span>
            </div>
            <div className="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-3">
              <span className="text-cyan-300 font-bold block">Braço Esquerdo (ADM)</span>
              <span className="text-lg font-black font-mono text-white">
                {displayLeft ? `${displayLeft.maxShoulderDeg}°` : '--'}
              </span>
              <span className="text-[11px] text-slate-400 block">
                {displayLeft ? `${displayLeft.samplesCount} amostras` : 'Sem registros'}
              </span>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="text-xs font-semibold px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200">
            {statusMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
          {existingProfile ? (
            <button
              type="button"
              onClick={handleClear}
              className="px-3.5 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Trash2 size={14} />
              <span>Limpar Calibração</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!isSampling ? (
              <button
                type="button"
                onClick={handleStart}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg transition-all"
              >
                {existingProfile ? <RotateCcw size={14} /> : <Play size={14} />}
                <span>
                  {existingProfile ? 'Recalibrar ADM (15s)' : 'Iniciar Calibração 15s'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={finishCalibration}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-lg transition-all"
              >
                <CheckCircle2 size={14} />
                <span>Concluir Agora</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
