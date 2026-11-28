import { useState } from 'react';
import {
  Sparkles,
  Play,
  RotateCcw,
  CheckCircle2,
  X,
  Code,
  Target,
  ShieldAlert,
  Award,
  Activity,
  Layers,
} from 'lucide-react';
import { GameFactory } from '../../core/games/engine';
import type { GameSpecification } from '../../core/games/engine';
import { useAccessibleModal } from '../common/useAccessibleModal';

interface AiGameEngineModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunchGame: (spec: GameSpecification) => void;
}

const DEFAULT_JSON = JSON.stringify(
  {
    game: 'ReachStars',
    targets: 20,
    duration: 300,
    movements: ['right_arm_up'],
  },
  null,
  2
);

export function AiGameEngineModal({ isOpen, onClose, onLaunchGame }: AiGameEngineModalProps) {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const [jsonInput, setJsonInput] = useState<string>(DEFAULT_JSON);
  const [error, setError] = useState<string | null>(null);
  const [parsedSpec, setParsedSpec] = useState<GameSpecification | null>(() => {
    try {
      return JSON.parse(DEFAULT_JSON);
    } catch {
      return null;
    }
  });

  if (!isOpen) return null;

  const handleValidateAndParse = (text: string) => {
    setJsonInput(text);
    try {
      const parsed = JSON.parse(text);
      if (!parsed.game || !parsed.targets || !parsed.duration || !parsed.movements) {
        throw new Error('O JSON deve conter: game, targets, duration e movements.');
      }
      setParsedSpec(parsed);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON inválido');
      setParsedSpec(null);
    }
  };

  const handleLoadPreset = (type: 'right_arm' | 'left_arm' | 'bilateral' | 'quick_drill' | 'standing_soccer' | 'standing_bilateral') => {
    let preset: GameSpecification;
    switch (type) {
      case 'standing_soccer':
        preset = {
          game: 'Futebol Terapêutico',
          targets: 20,
          duration: 300,
          movements: ['right_foot_kick'],
          targetType: 'soccer',
          posture: 'standing',
          bodySegment: 'lower_limbs',
          scenarioId: 'soccer',
          difficulty: 'medium',
        };
        break;
      case 'standing_bilateral':
        preset = {
          game: 'Futebol Terapêutico Bilateral',
          targets: 24,
          duration: 300,
          movements: ['right_foot_kick', 'left_foot_kick'],
          targetType: 'soccer',
          posture: 'standing',
          bodySegment: 'lower_limbs',
          scenarioId: 'soccer',
          difficulty: 'medium',
        };
        break;
      case 'right_arm':
        preset = {
          game: 'ReachStars',
          targets: 20,
          duration: 300,
          movements: ['right_arm_up'],
          difficulty: 'medium',
        };
        break;
      case 'left_arm':
        preset = {
          game: 'ReachStars',
          targets: 15,
          duration: 240,
          movements: ['left_arm_up'],
          difficulty: 'easy',
        };
        break;
      case 'bilateral':
        preset = {
          game: 'ReachStars',
          targets: 30,
          duration: 360,
          movements: ['right_arm_up', 'left_arm_up'],
          difficulty: 'hard',
        };
        break;
      case 'quick_drill':
        preset = {
          game: 'ReachStars',
          targets: 10,
          duration: 90,
          movements: ['right_arm_up'],
          difficulty: 'easy',
        };
        break;
    }
    const jsonStr = JSON.stringify(preset, null, 2);
    setJsonInput(jsonStr);
    setParsedSpec(preset);
    setError(null);
  };

  const handleLaunch = () => {
    if (!parsedSpec) return;
    try {
      // Valida via GameFactory antes de lançar
      GameFactory.createFromJson(jsonInput);
      onLaunchGame(parsedSpec);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao inicializar o motor');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Motor de Jogos Dinâmicos por IA"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 relative text-white space-y-6 max-h-[90vh] overflow-y-auto focus:outline-none"
      >
        {/* Fechar */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 transition-colors"
        >
          <X size={18} />
        </button>

        {/* Cabeçalho */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-lg shadow-orange-500/20">
            <Layers size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <span>Motor de Jogos Dinâmicos por IA</span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </h2>
            <p className="text-xs text-slate-400">
              Geração de regras, alvos biomecânicos e pontuação através de JSON
            </p>
          </div>
        </div>

        {/* Presets Rápidos */}
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="text-slate-400 py-1">Presets da IA:</span>
          <button
            onClick={() => handleLoadPreset('standing_soccer')}
            className="px-2.5 py-1 bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 border border-emerald-500/30 rounded-lg transition-colors font-semibold"
          >
            ⚽ Futebol & Chute a Gol (Em Pé)
          </button>
          <button
            onClick={() => handleLoadPreset('standing_bilateral')}
            className="px-2.5 py-1 bg-teal-600/30 hover:bg-teal-600/50 text-teal-300 border border-teal-500/30 rounded-lg transition-colors"
          >
            🦵 Pés Alternados (Em Pé)
          </button>
          <button
            onClick={() => handleLoadPreset('right_arm')}
            className="px-2.5 py-1 bg-blue-600/30 hover:bg-blue-600/50 text-blue-300 border border-blue-500/30 rounded-lg transition-colors"
          >
            Braço Direito (20 Alvos)
          </button>
          <button
            onClick={() => handleLoadPreset('left_arm')}
            className="px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/30 rounded-lg transition-colors"
          >
            Braço Esquerdo (15 Alvos)
          </button>
          <button
            onClick={() => handleLoadPreset('bilateral')}
            className="px-2.5 py-1 bg-purple-600/30 hover:bg-purple-600/50 text-purple-300 border border-purple-500/30 rounded-lg transition-colors"
          >
            Bilateral Braços (30 Alvos)
          </button>
          <button
            onClick={() => handleLoadPreset('quick_drill')}
            className="px-2.5 py-1 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 border border-amber-500/30 rounded-lg transition-colors"
          >
            Treino Rápido (90s)
          </button>
        </div>

        {/* Editor de JSON */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span className="flex items-center gap-1.5 font-medium">
              <Code size={14} className="text-amber-400" />
              <span>Especificação JSON de Entrada:</span>
            </span>
            <button
              onClick={() => handleValidateAndParse(DEFAULT_JSON)}
              className="text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
            >
              <RotateCcw size={12} />
              <span>Restaurar Padrão</span>
            </button>
          </div>

          <textarea
            value={jsonInput}
            onChange={(e) => handleValidateAndParse(e.target.value)}
            rows={7}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-mono text-emerald-400 focus:outline-none focus:border-amber-500"
          />

          {error && (
            <div className="flex items-center gap-2 text-xs text-rose-400 bg-rose-500/10 p-2.5 rounded-lg border border-rose-500/20">
              <ShieldAlert size={14} />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Componentes Gerados Dinamicamente pelo Motor */}
        {parsedSpec && (
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Componentes Gerados Dinamicamente pelo Motor:
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* 1. Objetivos */}
              <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60 space-y-1">
                <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <Target size={14} />
                  <span>Objetivos Gerados</span>
                </div>
                <p className="text-slate-300">
                  Coletar <strong className="text-white">{parsedSpec.targets} alvos</strong> em até{' '}
                  <strong className="text-white">{parsedSpec.duration} segundos</strong>.
                </p>
              </div>

              {/* 2. Alvos Adaptativos */}
              <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60 space-y-1">
                <div className="font-semibold text-blue-300 flex items-center gap-1.5">
                  <Activity size={14} />
                  <span>Alvos Biomecânicos</span>
                </div>
                <p className="text-slate-300">
                  Quadrante adaptado para movimentos:{' '}
                  <span className="text-white font-mono">{parsedSpec.movements.join(', ')}</span>.
                </p>
              </div>

              {/* 3. Regras Articulares */}
              <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60 space-y-1">
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  <span>Regras & Validação</span>
                </div>
                <p className="text-slate-300">
                  {parsedSpec.posture === 'standing' || parsedSpec.movements.some((m) => m.includes('foot') || m.includes('kick'))
                    ? `Colisão biomecânica com tornozelos e pés MediaPipe (Chute ${
                        parsedSpec.movements.some((m) => m.includes('right')) ? 'Pé Direito' : 'Pé Esquerdo'
                      }). Alvos calibrados no chão.`
                    : `Colisão com punhos e dedos MediaPipe (${
                        parsedSpec.movements.some((m) => m.includes('right')) ? 'Braço Direito' : 'Braço Esquerdo'
                      }). Alvos calibrados no campo superior.`}
                </p>
              </div>

              {/* 4. Pontuação e Combos */}
              <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60 space-y-1">
                <div className="font-semibold text-purple-300 flex items-center gap-1.5">
                  <Award size={14} />
                  <span>Pontuação & Métricas</span>
                </div>
                <p className="text-slate-300">
                  Combo multiplicador até 2.5x, bônus de tempo de reação e registro pelo Observer.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Ação de Iniciar */}
        <div className="pt-2 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors"
          >
            Cancelar
          </button>
          <button
            disabled={!parsedSpec}
            onClick={handleLaunch}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg shadow-orange-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all transform hover:scale-[1.02]"
          >
            <Play size={14} className="fill-slate-950" />
            <span>Construir & Jogar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
