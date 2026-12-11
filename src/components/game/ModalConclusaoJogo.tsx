import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  LayoutGrid,
  RotateCcw,
  X,
} from 'lucide-react';
import { formatGameMovementsSummary, type GameCompletionSummary } from '../../core/games/engine';
import { PdfReportService } from '../../core/reports/PdfReportService';
import { ModalPreviaLaudoModal } from '../reports/ModalPreviaLaudoModal';
import { useAccessibleModal } from '../common/useAccessibleModal';

export interface ModalConclusaoJogoProps {
  /** Resumo completo gerado pelo motor de jogo */
  resumo: GameCompletionSummary;
  /** Ação ao clicar em repetir o jogo */
  onRepetirJogo: () => void;
  /** Ação ao clicar em ir para o dashboard */
  onIrParaDashboard: () => void;
  /** Ação opcional para escolher outro jogo no catálogo */
  onTrocarJogo?: () => void;
  /** Ação opcional para retornar à tela inicial */
  onVoltarInicio?: () => void;
  /** Ação opcional para fechar o modal sem navegar */
  onFechar?: () => void;
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) {
    return `0:${String(s).padStart(2, '0')}`;
  }
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

/**
 * Modal exibido ao concluir os objetivos terapêuticos, esgotar o tempo ou encerrar manualmente.
 */
export const ModalConclusaoJogo: React.FC<ModalConclusaoJogoProps> = React.memo(
  function ModalConclusaoJogo({
    resumo,
    onRepetirJogo,
    onIrParaDashboard,
    onTrocarJogo,
    onVoltarInicio,
    onFechar,
  }) {
    const [previaLaudoAberta, setPreviaLaudoAberta] = useState(false);
    const dialogRef = useAccessibleModal(!previaLaudoAberta, () => {
      onFechar?.();
    });

    const objetivoAtingido = resumo.completedGoal;
    const tempoEsgotado = !objetivoAtingido && resumo.metrics.remainingSeconds <= 0;
    const semAcertos = resumo.metrics.targetsHit === 0;

    const statusMeta = objetivoAtingido
      ? {
          eyebrow: 'Sessão concluída',
          title: 'Objetivo alcançado',
          badgeBg: 'bg-emerald-500/12 text-emerald-600',
          icon: <CheckCircle2 size={24} />,
        }
      : tempoEsgotado
        ? {
            eyebrow: 'Sessão finalizada',
            title: 'Tempo concluído',
            badgeBg: 'bg-[#0071e3]/10 text-[#0071e3]',
            icon: <Clock size={24} />,
          }
        : {
            eyebrow: 'Encerrada manualmente',
            title: 'Sessão encerrada',
            badgeBg: 'bg-slate-900/[0.06] text-[#424245]',
            icon: <Award size={24} />,
          };

    const reportData = useMemo(
      () => PdfReportService.getInstance().createFromCompletionSummary(resumo),
      [resumo]
    );
    const movementsSummary = formatGameMovementsSummary(resumo.spec);

    const targetTotal = Math.max(1, resumo.spec.targets);
    const progressPct = Math.min(100, Math.round((resumo.metrics.targetsHit / targetTotal) * 100));

    const leftHits = resumo.metrics.leftLimbHits;
    const rightHits = resumo.metrics.rightLimbHits;
    const bilateralTotal = leftHits + rightHits;
    const leftPct = bilateralTotal > 0 ? Math.round((leftHits / bilateralTotal) * 100) : 0;
    const rightPct = bilateralTotal > 0 ? 100 - leftPct : 0;

    const bio = resumo.biomechanics;
    const amplitudeLabel = (() => {
      if (!bio?.hasRealData) return null;
      const ombro = Math.round(bio.peakShoulderElevationDeg);
      const joelho = Math.round(bio.peakKneeFlexionDeg ?? 0);
      if (joelho > 0 && ombro === 0) return `Joelho: ${joelho}°`;
      if (joelho > 0 && ombro > 0) return `Ombro: ${ombro}° • Joelho: ${joelho}°`;
      if (ombro > 0) return `Ombro: ${ombro}°`;
      return null;
    })();

    const trunkStabilityLabel = bio?.hasRealData
      ? `Tronco estável: ${Math.max(0, 100 - Math.round(bio.trunkCompensationRate))}%`
      : null;

    const scoreDeltaPrev = reportData.longitudinal?.scoreDeltaFromPrevious ?? null;
    const scoreDeltaLabel =
      scoreDeltaPrev !== null
        ? `${scoreDeltaPrev >= 0 ? '+' : ''}${scoreDeltaPrev} pts vs partida anterior`
        : null;
    const paceBadgeLabel =
      reportData.normativeBenchmark && resumo.metrics.targetsHit > 0
        ? `Ritmo: ${reportData.normativeBenchmark.bandLabel}`
        : null;
    const hasHighlightChips = Boolean(
      amplitudeLabel ||
        trunkStabilityLabel ||
        resumo.metrics.maxCombo > 1 ||
        resumo.spec.mechanic === 'go_nogo' ||
        scoreDeltaLabel ||
        paceBadgeLabel
    );

    const gradeTone = semAcertos
      ? 'bg-black/[0.05] text-[#6e6e73]'
      : resumo.performanceGrade === 'S'
        ? 'bg-amber-500/15 text-amber-700'
        : resumo.performanceGrade === 'A'
          ? 'bg-emerald-500/15 text-emerald-700'
          : 'bg-[#0071e3]/12 text-[#0071e3]';

    return (
      <>
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-label="Resumo da Sessão Concluída"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onFechar?.();
            }
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white/95 backdrop-blur-2xl text-[#1d1d1f] rounded-[28px] border border-black/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.35)] p-6 sm:p-7 space-y-5 outline-none animate-appleSheetIn"
          >
            {/* Cabeçalho */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl ${statusMeta.badgeBg} flex items-center justify-center shrink-0`}
                >
                  {statusMeta.icon}
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-medium text-[#6e6e73] uppercase tracking-wider block">
                    {statusMeta.eyebrow}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#1d1d1f] leading-tight">
                    {statusMeta.title}
                  </h2>
                  <p className="text-[13px] text-[#6e6e73] mt-0.5 truncate">
                    {resumo.spec.game} • {movementsSummary}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums ${gradeTone}`}
                >
                  {semAcertos ? 'Parcial' : `Grau ${resumo.performanceGrade}`}
                </span>
                {onFechar && (
                  <button
                    type="button"
                    onClick={onFechar}
                    aria-label="Fechar resumo"
                    className="w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center transition-colors"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Progresso da meta */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-[#424245]">Alvos atingidos</span>
                <span className="font-semibold tabular-nums text-[#1d1d1f]">
                  {resumo.metrics.targetsHit} de {resumo.spec.targets} ({progressPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#e8e8ed] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    objetivoAtingido ? 'bg-emerald-500' : 'bg-[#0071e3]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* 4 métricas essenciais */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-[#f5f5f7] rounded-2xl p-3.5">
                <span className="text-[11px] font-medium text-[#6e6e73] block">Pontos</span>
                <span className="text-xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
                  {resumo.metrics.score}
                </span>
              </div>
              <div className="bg-[#f5f5f7] rounded-2xl p-3.5">
                <span className="text-[11px] font-medium text-[#6e6e73] block">Precisão</span>
                <span className="text-xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
                  {resumo.metrics.totalAttempts > 0 ? `${resumo.metrics.accuracyPercentage}%` : '--'}
                </span>
              </div>
              <div className="bg-[#f5f5f7] rounded-2xl p-3.5">
                <span className="text-[11px] font-medium text-[#6e6e73] block">Duração</span>
                <span className="text-xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
                  {formatDuration(resumo.metrics.elapsedSeconds)}
                </span>
              </div>
              <div className="bg-[#f5f5f7] rounded-2xl p-3.5">
                <span className="text-[11px] font-medium text-[#6e6e73] block">Reação</span>
                <span className="text-xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
                  {resumo.metrics.averageReactionTimeMs > 0
                    ? `${(resumo.metrics.averageReactionTimeMs / 1000).toFixed(2).replace('.', ',')} s`
                    : '--'}
                </span>
              </div>
            </div>

            {/* Resumo clínico condicional */}
            {semAcertos ? (
              <div className="bg-[#f5f5f7] rounded-2xl px-4 py-3 text-[13px] text-[#6e6e73]">
                Nenhum alvo foi concluído nesta tentativa. Você pode repetir ou ajustar a calibração.
              </div>
            ) : (
              (bilateralTotal > 0 || hasHighlightChips) && (
                <div className="bg-[#f5f5f7] rounded-2xl p-4 space-y-3">
                  {bilateralTotal > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] font-medium text-[#424245]">
                        <span>Esquerda {leftPct}%</span>
                        <span>Direita {rightPct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#e8e8ed] overflow-hidden flex">
                        <div className="h-full bg-[#0071e3]" style={{ width: `${leftPct}%` }} />
                        <div className="h-full bg-emerald-500" style={{ width: `${rightPct}%` }} />
                      </div>
                    </div>
                  )}

                  {hasHighlightChips && (
                    <div className="flex flex-wrap gap-2">
                      {scoreDeltaLabel && (
                        <span className="text-[12px] font-medium text-[#0071e3] bg-white px-2.5 py-1 rounded-full border border-black/[0.06] tabular-nums">
                          {scoreDeltaLabel}
                        </span>
                      )}
                      {paceBadgeLabel && (
                        <span className="text-[12px] font-medium text-[#424245] bg-white px-2.5 py-1 rounded-full border border-black/[0.06]">
                          {paceBadgeLabel}
                        </span>
                      )}
                      {amplitudeLabel && (
                        <span className="text-[12px] font-medium text-[#424245] bg-white px-2.5 py-1 rounded-full border border-black/[0.06] tabular-nums">
                          {amplitudeLabel}
                        </span>
                      )}
                      {trunkStabilityLabel && (
                        <span className="text-[12px] font-medium text-[#424245] bg-white px-2.5 py-1 rounded-full border border-black/[0.06] tabular-nums">
                          {trunkStabilityLabel}
                        </span>
                      )}
                      {resumo.metrics.maxCombo > 1 && (
                        <span className="text-[12px] font-medium text-[#424245] bg-white px-2.5 py-1 rounded-full border border-black/[0.06] tabular-nums">
                          Sequência máx.: {resumo.metrics.maxCombo}x
                        </span>
                      )}
                      {resumo.spec.mechanic === 'go_nogo' && (
                        <span className="text-[12px] font-medium text-[#424245] bg-white px-2.5 py-1 rounded-full border border-black/[0.06] tabular-nums">
                          Inibições corretas: {resumo.metrics.noGoInhibitions ?? 0}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            )}

            {/* Hierarquia clara de ações */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPreviaLaudoAberta(true)}
                className="w-full py-3.5 px-4 bg-[#0071e3] hover:bg-[#0077ed] text-white font-medium text-[14px] rounded-2xl transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <FileText size={16} />
                <span>Gerar laudo clínico em PDF</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onRepetirJogo}
                  className="bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] font-medium text-[13px] py-3 rounded-2xl transition-colors flex items-center justify-center gap-1.5"
                >
                  <RotateCcw size={15} />
                  <span>Jogar novamente</span>
                </button>

                {onTrocarJogo ? (
                  <button
                    type="button"
                    onClick={onTrocarJogo}
                    className="bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] font-medium text-[13px] py-3 rounded-2xl transition-colors flex items-center justify-center gap-1.5"
                  >
                    <LayoutGrid size={15} />
                    <span>Trocar jogo</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onIrParaDashboard}
                    className="bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] font-medium text-[13px] py-3 rounded-2xl transition-colors flex items-center justify-center gap-1.5"
                  >
                    <BarChart3 size={15} />
                    <span>Ver evolução</span>
                  </button>
                )}
              </div>

              {(onTrocarJogo || onVoltarInicio) && (
                <div className="flex flex-wrap items-center justify-center gap-5 pt-2 border-t border-black/[0.06]">
                  {onTrocarJogo && (
                    <button
                      type="button"
                      onClick={onIrParaDashboard}
                      className="text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors flex items-center gap-1.5 py-1"
                    >
                      <BarChart3 size={14} />
                      <span>Ver evolução no Dashboard</span>
                    </button>
                  )}
                  {onVoltarInicio && (
                    <button
                      type="button"
                      onClick={onVoltarInicio}
                      className="text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors flex items-center gap-1.5 py-1"
                    >
                      <Home size={14} />
                      <span>Voltar ao início</span>
                    </button>
                  )}
                </div>
              )}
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
