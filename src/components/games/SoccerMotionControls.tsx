import { useEffect, useState } from 'react';
import { Activity, Gauge, Play, CircleDot } from 'lucide-react';
import type { BallMotionMode, BallSpeed, GameRuntime, SoccerRole } from '../../core/games/engine';

export interface SoccerMotionControlsProps {
  runtime: GameRuntime;
  role: SoccerRole;
  initialMode?: BallMotionMode;
  initialSpeed?: BallSpeed;
  onChange?: (mode: BallMotionMode, speed: BallSpeed) => void;
}

/**
 * Painel modular para o terapeuta alternar entre Bola Parada e Bola em Movimento
 * nos jogos de Futebol Terapêutico (Goleiro ou Chute a Gol).
 */
export function SoccerMotionControls({
  runtime,
  role,
  initialMode = 'static',
  initialSpeed = 'normal',
  onChange,
}: SoccerMotionControlsProps) {
  const [motionMode, setMotionMode] = useState<BallMotionMode>(initialMode);
  const [speed, setSpeed] = useState<BallSpeed>(initialSpeed);

  useEffect(() => {
    setMotionMode(runtime.getBallMotionMode());
    setSpeed(runtime.getBallSpeed());
  }, [runtime]);

  const handleModeChange = (nextMode: BallMotionMode) => {
    setMotionMode(nextMode);
    runtime.setBallMotionMode(nextMode);
    onChange?.(nextMode, speed);
  };

  const handleSpeedChange = (nextSpeed: BallSpeed) => {
    setSpeed(nextSpeed);
    runtime.setBallSpeed(nextSpeed);
    onChange?.(motionMode, nextSpeed);
  };

  return (
    <div className="bg-slate-900/95 backdrop-blur-xl border border-emerald-500/30 rounded-2xl p-4 shadow-xl text-white space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Dinâmica da Bola • Futebol
          </h4>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
          Opção de Teste
        </span>
      </div>

      {/* Modo: Bola Parada vs Bola em Movimento */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => handleModeChange('static')}
          className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all border ${
            motionMode === 'static'
              ? 'bg-emerald-600/30 text-emerald-200 border-emerald-400/70 shadow-sm'
              : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-white'
          }`}
        >
          <CircleDot className="w-3.5 h-3.5" />
          <span>Bola Parada</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('moving')}
          className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all border ${
            motionMode === 'moving'
              ? 'bg-amber-500/25 text-amber-200 border-amber-400/70 shadow-sm'
              : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-white'
          }`}
        >
          <Play className="w-3.5 h-3.5" />
          <span>Bola em Movimento</span>
        </button>
      </div>

      {motionMode === 'moving' && (
        <div className="space-y-2.5 pt-2 border-t border-slate-800 animate-fadeIn">
          <p className="text-[11px] text-emerald-300 bg-emerald-950/50 border border-emerald-500/25 px-3 py-2 rounded-xl leading-snug">
            {role === 'goalkeeper'
              ? '🧤 Modo Goleiro: agarre a bola em trajetória no ar antes que passe!'
              : '⚽ Modo Chute: bola rolando no quadrante com chute parabólico animado ao gol!'}
          </p>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-semibold">
              <Gauge className="w-3.5 h-3.5 text-sky-400" />
              <span>Velocidade da Bola:</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'slow', label: 'Lenta' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'fast', label: 'Rápida' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSpeedChange(opt.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold transition-all border ${
                    speed === opt.id
                      ? 'bg-sky-500/25 text-sky-200 border-sky-400/70'
                      : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
