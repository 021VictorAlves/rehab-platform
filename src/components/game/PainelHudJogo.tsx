import React from 'react';
import { Star as StarIcon, Sparkles, Timer, Crosshair, Layers } from 'lucide-react';
import type { GameSpecification } from '../../core/games/engine';

export interface PainelHudJogoProps {
  /** Pontuação acumulada na sessão atual */
  pontuacao: number;
  /** Multiplicador de combo atual */
  multiplicadorCombo: number;
  /** Contagem sequencial de acertos no combo */
  contagemCombo: number;
  /** Tempo total decorrido em segundos */
  tempoSegundos: number;
  /** Taxa de precisão motora (0 a 100%) */
  porcentagemPrecisao: number;
  /** Modo dinâmico por IA ativo */
  modoDinamicoIA: boolean;
  /** Especificação do jogo em execução */
  especificacaoIA: GameSpecification | null;
  /** Alvos atingidos até o momento */
  alvosAtingidos: number;
}

/**
 * Componente do Painel de Informações Rápidas (HUD) sobreposto à câmera.
 * Otimizado com React.memo para evitar re-renderizações desnecessárias.
 */
export const PainelHudJogo: React.FC<PainelHudJogoProps> = React.memo(function PainelHudJogo({
  pontuacao,
  multiplicadorCombo,
  contagemCombo,
  tempoSegundos,
  porcentagemPrecisao,
  modoDinamicoIA,
  especificacaoIA,
  alvosAtingidos,
}) {
  return (
    <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none z-20">
      {/* Placar e Bônus de Combo */}
      <div className="flex items-center gap-3">
        <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-amber-500/40 shadow-xl flex items-center gap-3">
          <StarIcon className="w-6 h-6 text-amber-400 fill-amber-400 animate-pulse" />
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block leading-none">
              Pontos
            </span>
            <span className="text-2xl font-black font-mono text-amber-300 leading-none">
              {pontuacao}
            </span>
          </div>
        </div>

        {contagemCombo > 1 && (
          <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 px-3 py-1.5 rounded-xl font-black text-xs uppercase tracking-wider shadow-lg animate-bounce flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 fill-slate-950" />
            <span>x{multiplicadorCombo} Combo ({contagemCombo})</span>
          </div>
        )}
      </div>

      {/* Indicadores de Meta, Tempo e Precisão */}
      <div className="flex items-center gap-3">
        {modoDinamicoIA && especificacaoIA && (
          <div className="bg-slate-950/85 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-amber-500/40 shadow-xl flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-mono font-bold text-amber-300">
              Alvos: {alvosAtingidos}/{especificacaoIA.targets}
            </span>
          </div>
        )}

        <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-slate-700/80 shadow-xl flex items-center gap-2.5">
          <Timer className="w-5 h-5 text-sky-400" />
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block leading-none">
              Tempo
            </span>
            <span className="text-xl font-bold font-mono text-slate-100 leading-none">
              {tempoSegundos.toFixed(1)}s
            </span>
          </div>
        </div>

        <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-slate-700/80 shadow-xl flex items-center gap-2.5">
          <Crosshair className="w-5 h-5 text-emerald-400" />
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block leading-none">
              Precisão
            </span>
            <span className="text-xl font-bold font-mono text-emerald-400 leading-none">
              {porcentagemPrecisao}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
