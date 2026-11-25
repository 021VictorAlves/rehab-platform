import React from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import type { GameState } from '../../core/games/reach-stars';

export interface ControlesInferioresJogoProps {
  /** Estado de execução do jogo (PLAYING, PAUSED, etc.) */
  estadoJogo: GameState;
  /** Alterna entre execução e pausa */
  onAlternarExecucao: () => void;
  /** Reinicia a partida e zera as métricas */
  onReiniciar: () => void;
  /** Número de toques registrados com a mão esquerda */
  toquesMaoEsquerda: number;
  /** Número de toques registrados com a mão direita */
  toquesMaoDireita: number;
}

/**
 * Controles de reprodução e contador de toques na base da câmera.
 * Otimizado com React.memo para evitar re-renderizações desnecessárias.
 */
export const ControlesInferioresJogo: React.FC<ControlesInferioresJogoProps> = React.memo(
  function ControlesInferioresJogo({
    estadoJogo,
    onAlternarExecucao,
    onReiniciar,
    toquesMaoEsquerda,
    toquesMaoDireita,
  }) {
    const estaEmExecucao = estadoJogo === 'PLAYING';

    return (
      <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between pointer-events-auto z-20">
        {/* Botões de Ação */}
        <div className="flex items-center gap-2">
          <button
            onClick={onAlternarExecucao}
            className={`px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-xl backdrop-blur-md transition-all ${
              estaEmExecucao
                ? 'bg-amber-600/80 hover:bg-amber-500 text-white border border-amber-400/40'
                : 'bg-emerald-600/90 hover:bg-emerald-500 text-white border border-emerald-400/40'
            }`}
          >
            {estaEmExecucao ? (
              <>
                <Pause size={15} />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Play size={15} />
                <span>Continuar</span>
              </>
            )}
          </button>

          <button
            onClick={onReiniciar}
            className="px-3.5 py-2.5 bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-xl backdrop-blur-md transition-all"
          >
            <RotateCcw size={15} />
            <span>Reiniciar</span>
          </button>
        </div>

        {/* Legenda de Lateralidade dos Toques */}
        <div className="bg-slate-950/80 backdrop-blur-md px-3.5 py-2 rounded-xl border border-slate-800 flex items-center gap-3 text-xs">
          <span className="text-slate-400 text-[11px] font-semibold">Toques Registrados:</span>
          <span className="flex items-center gap-1.5 text-cyan-300 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400" />
            Esquerda ({toquesMaoEsquerda})
          </span>
          <span className="flex items-center gap-1.5 text-orange-300 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-400 shadow-sm shadow-orange-400" />
            Direita ({toquesMaoDireita})
          </span>
        </div>
      </div>
    );
  }
);
