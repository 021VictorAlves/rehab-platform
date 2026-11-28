import React from 'react';
import { Star as StarIcon, Sparkles, Timer, Crosshair, Layers, AlertTriangle, Hand, Footprints, Sliders } from 'lucide-react';
import { getSingleHandScreenInstruction } from '../../core/games/engine';
import type { GameMechanic, GameSpecification } from '../../core/games/engine';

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
  /** Lado exigido para o alvo ativo no momento */
  membroAlvoAtual?: 'right' | 'left' | 'both' | null;
  /** Segmento corporal exigido para o alvo ativo */
  segmentoAlvoAtual?: 'upper' | 'lower';
  /** Alerta temporário quando o paciente tenta usar o membro incorreto */
  alertaMembroIncorreto?: string | null;
  /** Alerta de enquadramento da câmera (se o paciente sair do quadro) */
  alertaEnquadramento?: string | null;
  /** Alerta suave ao detectar inclinação/compensação sustentada de tronco */
  alertaPostura?: string | null;
  /** Nível atual do DDA (se ativo) */
  ddaNivel?: number | null;
  /** Mecânica ativa do exercício */
  mecanicaAtiva?: GameMechanic;
}

/**
 * Componente do Painel de Informações Rápidas (HUD) sobreposto à câmera.
 * Inclui indicador claro do membro obrigatório (Direita/Esquerda) e alerta instantâneo de bloqueio.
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
  membroAlvoAtual,
  segmentoAlvoAtual = 'upper',
  alertaMembroIncorreto,
  alertaEnquadramento,
  alertaPostura,
  ddaNivel,
}) {
  const instrucaoMembro = getSingleHandScreenInstruction(membroAlvoAtual, segmentoAlvoAtual);

  return (
    <div className="absolute top-14 left-4 right-4 flex flex-col gap-2 pointer-events-none z-20">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {/* Placar e Bônus de Combo */}
        <div className="flex items-center gap-3">
          <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-amber-500/40 shadow-xl flex items-center gap-3">
            <StarIcon className="w-6 h-6 text-amber-400 fill-amber-400 animate-pulse" />
            <div>
              <span className="text-[11px] text-slate-300 font-bold uppercase tracking-wider block leading-none">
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

        {/* Indicador Central do Membro Obrigatório */}
        {instrucaoMembro && (
          <div
            role="status"
            aria-live="polite"
            className={`px-4 py-2 rounded-2xl border-2 shadow-xl backdrop-blur-md flex items-center gap-2 font-black text-xs sm:text-sm uppercase tracking-wider ${
              membroAlvoAtual === 'right'
                ? 'bg-orange-600/95 border-orange-200 text-white shadow-orange-500/30'
                : 'bg-cyan-700/95 border-cyan-200 text-white shadow-cyan-500/30'
            }`}
          >
            {segmentoAlvoAtual === 'lower' ? (
              <Footprints className="w-4 h-4 shrink-0" />
            ) : (
              <Hand className="w-4 h-4 shrink-0" />
            )}
            <div className="flex flex-col leading-tight">
              <span>{instrucaoMembro.primary}</span>
              {instrucaoMembro.secondary && (
                <span className="text-[11px] font-semibold normal-case tracking-normal opacity-95">
                  {instrucaoMembro.secondary}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Indicadores de Meta, Tempo e Precisão */}
        <div className="flex items-center gap-3">
          {modoDinamicoIA && especificacaoIA && (
            <div className="bg-slate-950/85 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-amber-500/40 shadow-xl flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-mono font-bold text-amber-300">
                Alvos: {alvosAtingidos}/{especificacaoIA.targets}
              </span>
              {typeof ddaNivel === 'number' && ddaNivel !== 0 && (
                <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">
                  <Sliders className="w-2.5 h-2.5" />
                  DDA {ddaNivel > 0 ? `+${ddaNivel}` : ddaNivel}
                </span>
              )}
            </div>
          )}

          <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-slate-700/80 shadow-xl flex items-center gap-2.5">
            <Timer className="w-5 h-5 text-sky-400" />
            <div>
              <span className="text-[11px] text-slate-300 font-bold uppercase tracking-wider block leading-none">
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
              <span className="text-[11px] text-slate-300 font-bold uppercase tracking-wider block leading-none">
                Precisão
              </span>
              <span className="text-xl font-bold font-mono text-emerald-400 leading-none">
                {porcentagemPrecisao}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Alerta Vermelho de Bloqueio de Membro Incorreto */}
      {alertaMembroIncorreto && (
        <div
          role="alert"
          aria-live="assertive"
          className="self-center px-4 py-2 rounded-xl bg-rose-600/95 border border-rose-300 text-white text-xs sm:text-sm font-bold shadow-2xl flex items-center gap-2 animate-bounce"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{alertaMembroIncorreto}</span>
        </div>
      )}

      {/* Alerta Suave de Compensação Postural do Tronco */}
      {!alertaMembroIncorreto && alertaPostura && (
        <div
          role="status"
          aria-live="polite"
          className="self-center px-4 py-2 rounded-xl bg-sky-950/90 border border-sky-400/60 text-sky-100 text-xs sm:text-sm font-bold shadow-xl backdrop-blur-md flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-sky-300 shrink-0" />
          <span>{alertaPostura}</span>
        </div>
      )}

      {/* Alerta Sutil de Enquadramento da Câmera */}
      {!alertaMembroIncorreto && !alertaPostura && alertaEnquadramento && (
        <div
          role="status"
          aria-live="polite"
          className="self-center px-3.5 py-1.5 rounded-xl bg-amber-950/90 border border-amber-500/50 text-amber-100 text-xs font-semibold backdrop-blur-md flex items-center gap-1.5"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{alertaEnquadramento}</span>
        </div>
      )}
    </div>
  );
});
