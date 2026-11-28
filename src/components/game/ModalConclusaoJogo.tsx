import React, { useMemo, useState } from 'react';
import { Award, FileText, RotateCcw, BarChart3 } from 'lucide-react';
import { formatGameMovementsSummary, type GameCompletionSummary } from '../../core/games/engine';
import { PdfReportService } from '../../core/reports/PdfReportService';
import { ModalPreviaLaudoModal } from '../reports/ModalPreviaLaudoModal';

export interface ModalConclusaoJogoProps {
  /** Resumo completo gerado pelo motor de jogo */
  resumo: GameCompletionSummary;
  /** Ação ao clicar em repetir o jogo */
  onRepetirJogo: () => void;
  /** Ação ao clicar em ir para o dashboard */
  onIrParaDashboard: () => void;
}

/**
 * Modal exibido ao concluir com sucesso os objetivos terapêuticos ou término de tempo.
 * Otimizado com React.memo para montagem limpa e sem renderizações extras.
 */
export const ModalConclusaoJogo: React.FC<ModalConclusaoJogoProps> = React.memo(
  function ModalConclusaoJogo({ resumo, onRepetirJogo, onIrParaDashboard }) {
    const objetivoAtingido = resumo.completedGoal;
    const [previaLaudoAberta, setPreviaLaudoAberta] = useState(false);

    const reportData = useMemo(
      () => PdfReportService.getInstance().createFromCompletionSummary(resumo),
      [resumo]
    );
    const movementsSummary = formatGameMovementsSummary(resumo.spec);

    return (
      <>
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-label="Resumo da Sessão Concluída"
        >
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 text-center text-white space-y-6">
            {/* Emblema de Conquista */}
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-400 to-orange-500 mx-auto flex items-center justify-center shadow-lg shadow-orange-500/25">
              <Award size={36} className="text-slate-950" />
            </div>

            <div>
              <span className="text-xs uppercase font-bold tracking-widest text-amber-400 block mb-1">
                Sessão Concluída!
              </span>
              <h2 className="text-2xl font-black">
                {objetivoAtingido ? 'Objetivo Terapêutico Atingido!' : 'Tempo Esgotado'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Jogo: {resumo.spec.game} ({movementsSummary})
              </p>
            </div>

            {/* Grade de Métricas da Sessão */}
            <div className="grid grid-cols-2 gap-3 text-left">
              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Pontuação</span>
                <span className="text-xl font-bold font-mono text-amber-300">
                  {resumo.metrics.score}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Classificação</span>
                <span className="text-xl font-bold font-mono text-emerald-400">
                  Grau {resumo.performanceGrade}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Alvos Atingidos</span>
                <span className="text-xl font-bold font-mono text-white">
                  {resumo.metrics.targetsHit} / {resumo.spec.targets}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Precisão</span>
                <span className="text-xl font-bold font-mono text-emerald-300">
                  {resumo.metrics.accuracyPercentage}%
                </span>
              </div>
            </div>

            {/* Botão em Destaque: Gerar Laudo Fisioterapêutico Oficial (PDF) */}
            <button
              type="button"
              onClick={() => setPreviaLaudoAberta(true)}
              className="w-full py-3.5 px-4 bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-600 hover:from-blue-500 hover:to-sky-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 transform hover:scale-[1.02]"
            >
              <FileText size={16} className="text-cyan-300" />
              <span>Gerar Laudo Clínico em PDF</span>
              <span className="text-[9px] bg-blue-950/60 px-1.5 py-0.5 rounded text-cyan-300 font-mono">
                A4 • Gráficos
              </span>
            </button>

            {/* Botões Secundários de Ação */}
            <div className="flex gap-2">
              <button
                onClick={onRepetirJogo}
                className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5"
              >
                <RotateCcw size={14} />
                <span>Repetir Jogo</span>
              </button>
              <button
                onClick={onIrParaDashboard}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl transition-all border border-slate-700 flex items-center justify-center gap-1.5"
              >
                <BarChart3 size={14} />
                <span>Ver Dashboard</span>
              </button>
            </div>
          </div>
        </div>

        {/* Modal de Prévia e Personalização do Laudo Fisioterapêutico */}
        <ModalPreviaLaudoModal
          isOpen={previaLaudoAberta}
          onClose={() => setPreviaLaudoAberta(false)}
          reportData={reportData}
        />
      </>
    );
  }
);
