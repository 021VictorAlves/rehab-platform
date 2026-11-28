import { useState } from 'react';
import {
  Sliders,
  Volume2,
  VolumeX,
  Eye,
  Radio,
  Sparkles,
  Zap,
  Hand,
} from 'lucide-react';
import type { GameEngine, TargetLimbMode } from '../../core/games/reach-stars';

interface ReachStarsControlsProps {
  engine: GameEngine;
  onConfigChange?: () => void;
}

export function ReachStarsControls({ engine, onConfigChange }: ReachStarsControlsProps) {
  const [margin, setMargin] = useState<number>(engine.getCollisionMargin());
  const [targetLimbMode, setTargetLimbMode] = useState<TargetLimbMode>(engine.getTargetLimbMode());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(engine.isSoundEnabled());
  const [volume, setVolume] = useState<number>(engine.getSoundManager().getVolume());
  const [proximityVisual, setProximityVisual] = useState<boolean>(true);
  const [isOpen, setIsOpen] = useState<boolean>(false);

  const handleMarginChange = (val: number) => {
    setMargin(val);
    engine.setCollisionMargin(val);
    onConfigChange?.();
  };

  const handleLimbModeChange = (mode: TargetLimbMode) => {
    setTargetLimbMode(mode);
    engine.setTargetLimbMode(mode);
    onConfigChange?.();
  };

  const handlePresetSelect = (presetMargin: number) => {
    handleMarginChange(presetMargin);
  };

  const handleSoundToggle = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    engine.setSoundEnabled(next);
    onConfigChange?.();
  };

  const handleVolumeChange = (vol: number) => {
    setVolume(vol);
    engine.setSoundVolume(vol);
    onConfigChange?.();
  };

  const handleProximityVisualToggle = () => {
    const next = !proximityVisual;
    setProximityVisual(next);
    engine.setVisualProximity(next);
    onConfigChange?.();
  };

  return (
    <div className="bg-slate-900/95 backdrop-blur-xl border border-slate-800 rounded-2xl p-4 shadow-xl text-white space-y-4">
      {/* Header do Painel */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Ajustes de Colisão & Lateralidade
          </h4>
        </div>
        <button
          onClick={() => setIsOpen((prev) => !prev)}
          className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold transition-colors"
        >
          {isOpen ? 'Ocultar' : 'Ajustar'}
        </button>
      </div>

      {/* Seletor de Membro Alvo (Bloqueio Estrito D/E) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium flex items-center gap-1.5">
            <Hand className="w-3.5 h-3.5 text-orange-400" />
            Mão Permitida (Bloqueio Estrito):
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'both' as TargetLimbMode, label: 'Ambas', activeClass: 'bg-indigo-500/25 text-indigo-300 border-indigo-500/60' },
            { id: 'right' as TargetLimbMode, label: 'Direita', activeClass: 'bg-orange-500/25 text-orange-300 border-orange-500/60' },
            { id: 'left' as TargetLimbMode, label: 'Esquerda', activeClass: 'bg-cyan-500/25 text-cyan-300 border-cyan-500/60' },
            { id: 'alternate' as TargetLimbMode, label: 'Alternado', activeClass: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/60' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleLimbModeChange(opt.id)}
              className={`py-1.5 rounded-lg text-[10px] font-bold transition-all border ${
                targetLimbMode === opt.id
                  ? opt.activeClass
                  : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Margem de Tolerância Configurável */}
      <div className="space-y-2">
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-300 font-medium flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-cyan-400" />
            Margem de Colisão (Tolerância):
          </span>
          <span className="font-mono font-bold text-amber-400 bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800">
            +{Math.round(margin * 100)}%
          </span>
        </div>

        <input
          type="range"
          min="0.00"
          max="0.10"
          step="0.005"
          value={margin}
          onChange={(e) => handleMarginChange(parseFloat(e.target.value))}
          className="w-full accent-amber-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
        />

        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <button
            onClick={() => handlePresetSelect(0.0)}
            className={`py-1 rounded-lg text-[10px] font-bold transition-all border ${
              margin === 0.0
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Desafio (0%)
          </button>
          <button
            onClick={() => handlePresetSelect(0.028)}
            className={`py-1 rounded-lg text-[10px] font-bold transition-all border ${
              Math.abs(margin - 0.028) < 0.005
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Normal (+2.8%)
          </button>
          <button
            onClick={() => handlePresetSelect(0.065)}
            className={`py-1 rounded-lg text-[10px] font-bold transition-all border ${
              Math.abs(margin - 0.065) < 0.005
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Assistido (+6.5%)
          </button>
        </div>
      </div>

      {/* Painel Expandido: Áudio e Efeitos Visuais */}
      {isOpen && (
        <div className="space-y-3 pt-3 border-t border-slate-800 text-xs animate-fadeIn">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-300 font-medium flex items-center gap-1.5">
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                )}
                Feedback Sonoro (Web Audio):
              </span>
              <button
                onClick={handleSoundToggle}
                className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                  soundEnabled
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {soundEnabled ? 'Ativo' : 'Mudo'}
              </button>
            </div>

            {soundEnabled && (
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={volume}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="w-full accent-emerald-400 h-1 bg-slate-800 rounded-lg cursor-pointer"
                />
                <span className="font-mono text-[10px] text-slate-400 w-8 text-right">
                  {Math.round(volume * 100)}%
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-slate-300 font-medium flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              Feixes Visuais de Proximidade:
            </span>
            <button
              onClick={handleProximityVisualToggle}
              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                proximityVisual
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {proximityVisual ? 'Visível' : 'Oculto'}
            </button>
          </div>

          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Ondas de Choque (Shockwaves)
            </span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <Zap className="w-3 h-3" />
              Ativo
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
