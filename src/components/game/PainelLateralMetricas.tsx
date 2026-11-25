import React from 'react';
import { Crosshair } from 'lucide-react';

export interface PainelLateralMetricasProps {
  /** Pontuação atual */
  pontuacao: number;
  /** Tempo decorrido em segundos */
  tempoSegundos: number;
  /** Porcentagem de precisão motora (0 a 100%) */
  porcentagemPrecisao: number;
  /** Número de acertos com sucesso */
  acertosComSucesso: number;
  /** Total de tentativas computadas */
  totalTentativas: number;
  /** Tempo médio de alcance e reação em milissegundos */
  tempoMedioReacaoMs: number;
  /** Tempo mais rápido de toque em milissegundos */
  tempoMaisRapidoMs: number;
  /** Toques efetuados com a mão esquerda */
  toquesEsquerda: number;
  /** Toques efetuados com a mão direita */
  toquesDireita: number;
  /** Total de alvos ou estrelas coletadas */
  totalAlvosColetados: number;
  /** Indica se está no modo dinâmico por IA */
  modoDinamicoIA: boolean;
}

/**
 * Painel lateral de métricas da sessão e análise neuromuscular.
 * Otimizado com React.memo para evitar re-renderizações desnecessárias.
 */
export const PainelLateralMetricas: React.FC<PainelLateralMetricasProps> = React.memo(
  function PainelLateralMetricas({
    pontuacao,
    tempoSegundos,
    porcentagemPrecisao,
    acertosComSucesso,
    totalTentativas,
    tempoMedioReacaoMs,
    tempoMaisRapidoMs,
    toquesEsquerda,
    toquesDireita,
    totalAlvosColetados,
    modoDinamicoIA,
  }) {
    // Cálculo seguro de proporção para barra de lateralidade
    const porcentagemEsquerda =
      totalAlvosColetados > 0
        ? (toquesEsquerda / totalAlvosColetados) * 100
        : 50;
    const porcentagemDireita =
      totalAlvosColetados > 0
        ? (toquesDireita / totalAlvosColetados) * 100
        : 50;

    return (
      <div className="space-y-4">
        {/* Card das 3 Métricas Principais */}
        <div className="bg-slate-900/90 backdrop-blur-xl p-5 rounded-3xl border border-slate-800 shadow-2xl space-y-4">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-amber-400" />
            <span>Métricas da Sessão {modoDinamicoIA && '(Motor IA)'}</span>
          </h3>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-slate-950/70 p-3 rounded-2xl border border-amber-500/20 text-center">
              <span className="text-[10px] text-amber-400/90 font-bold uppercase block mb-1">
                Pontos
              </span>
              <span className="text-2xl font-black font-mono text-amber-300">
                {pontuacao}
              </span>
            </div>

            <div className="bg-slate-950/70 p-3 rounded-2xl border border-sky-500/20 text-center">
              <span className="text-[10px] text-sky-400/90 font-bold uppercase block mb-1">
                Tempo
              </span>
              <span className="text-2xl font-black font-mono text-sky-300">
                {Math.round(tempoSegundos)}s
              </span>
            </div>

            <div className="bg-slate-950/70 p-3 rounded-2xl border border-emerald-500/20 text-center">
              <span className="text-[10px] text-emerald-400/90 font-bold uppercase block mb-1">
                Precisão
              </span>
              <span className="text-2xl font-black font-mono text-emerald-300">
                {porcentagemPrecisao}%
              </span>
            </div>
          </div>

          {/* Barra de Taxa de Acertos */}
          <div className="space-y-1.5 bg-slate-950/50 p-3 rounded-2xl border border-slate-800">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-slate-400">Taxa de Acertos:</span>
              <span className="text-emerald-400 font-mono">
                {acertosComSucesso} / {totalTentativas}
              </span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-300"
                style={{ width: `${porcentagemPrecisao}%` }}
              />
            </div>
          </div>

          {/* Estatísticas de Alcance e Reação */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-950/50 p-2.5 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase block">Tempo Médio Alcance</span>
              <span className="text-sm font-bold font-mono text-white">
                {tempoMedioReacaoMs > 0
                  ? `${(tempoMedioReacaoMs / 1000).toFixed(2)}s`
                  : '--'}
              </span>
            </div>
            <div className="bg-slate-950/50 p-2.5 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase block">Melhor Reação</span>
              <span className="text-sm font-bold font-mono text-amber-300">
                {tempoMaisRapidoMs > 0
                  ? `${(tempoMaisRapidoMs / 1000).toFixed(2)}s`
                  : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* Card de Lateralidade Neuromotora */}
        <div className="bg-slate-900/90 backdrop-blur-xl p-5 rounded-3xl border border-slate-800 shadow-2xl space-y-3">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Lateralidade dos Toques</span>
            <span className="text-slate-500 text-[10px]">{totalAlvosColetados} Alvos</span>
          </h3>

          <div className="space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-cyan-400 font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                Mão Esquerda
              </span>
              <span className="font-mono font-bold text-white bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800">
                {toquesEsquerda} toques
              </span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden flex">
              <div
                className="h-full bg-cyan-400 transition-all duration-200"
                style={{ width: `${porcentagemEsquerda}%` }}
              />
              <div
                className="h-full bg-orange-400 transition-all duration-200"
                style={{ width: `${porcentagemDireita}%` }}
              />
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-orange-400 font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-orange-400" />
                Mão Direita
              </span>
              <span className="font-mono font-bold text-white bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800">
                {toquesDireita} toques
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
