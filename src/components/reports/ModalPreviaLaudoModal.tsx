import React, { useState } from 'react';
import {
  FileText,
  Download,
  X,
  User,
  Activity,
  CheckCircle2,
  TrendingUp,
  Clock,
} from 'lucide-react';
import type { ClinicalReportData } from '../../core/reports/types';
import type { PatientSex } from '../../core/patients/PatientProfileService';
import { PdfReportService } from '../../core/reports/PdfReportService';
import { useAccessibleModal } from '../common/useAccessibleModal';

export interface ModalPreviaLaudoModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportData: ClinicalReportData;
}

export const ModalPreviaLaudoModal: React.FC<ModalPreviaLaudoModalProps> = ({
  isOpen,
  onClose,
  reportData: initialData,
}) => {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const [formData, setFormData] = useState<ClinicalReportData>(() =>
    PdfReportService.getInstance().recalculateBenchmark(initialData)
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [historyTab, setHistoryTab] = useState<'match' | 'daily' | 'weekly'>('match');

  // Sincroniza se os dados iniciais mudarem
  React.useEffect(() => {
    setFormData(PdfReportService.getInstance().recalculateBenchmark(initialData));
    setDownloadSuccess(false);
  }, [initialData]);

  if (!isOpen) return null;

  const handleDownload = async () => {
    setIsGenerating(true);
    try {
      const reportService = PdfReportService.getInstance();
      reportService.saveTherapistProfile({
        therapistName: formData.therapistName,
        therapistCrefito: formData.therapistCrefito,
        clinicName: formData.clinicName,
      });
      await reportService.downloadReport(formData);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 4000);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePatientSexChange = (nextSex: PatientSex) => {
    setFormData((prev) =>
      PdfReportService.getInstance().recalculateBenchmark({
        ...prev,
        patientSex: nextSex,
      })
    );
  };

  const handleConditionChange = (nextCondition: string) => {
    setFormData((prev) =>
      PdfReportService.getInstance().recalculateBenchmark({
        ...prev,
        condition: nextCondition,
      })
    );
  };

  const longitudinal = formData.longitudinal;
  const benchmark = formData.normativeBenchmark;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Prévia do Laudo Clínico Fisioterapêutico"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] focus:outline-none"
      >
        {/* Cabeçalho */}
        <div className="px-6 py-4 bg-slate-800/90 border-b border-slate-700/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Laudo Fisioterapêutico Neurofuncional (PDF)
              </h2>
              <p className="text-xs text-slate-400">
                Documento clínico em 3 páginas A4 com histórico evolutivo e comparativo normativo
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar prévia do laudo"
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com Scroll */}
        <div className="p-6 overflow-y-auto space-y-5 text-left text-xs">
          {/* Card Resumo da Sessão */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Protocolo</span>
              <span className="font-bold text-white truncate block">{formData.gameName}</span>
            </div>
            <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Pontuação</span>
              <span className="font-bold text-amber-400">{formData.totalScore} pts</span>
            </div>
            <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Precisão</span>
              <span className="font-bold text-emerald-400">{formData.accuracyPercentage}%</span>
            </div>
            <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Classificação</span>
              <span className="font-bold text-sky-400">Grau {formData.performanceGrade}</span>
            </div>
          </div>

          {/* Domínios Neurobiomecânicos Calculados */}
          <div className="bg-slate-950/50 p-4 rounded-2xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-slate-300 flex items-center gap-1.5 text-xs">
                <Activity className="w-4 h-4 text-blue-400" />
                Domínios Biomecânicos Inclusos no Gráfico Radar do PDF:
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  formData.isBiomechanicsMeasured
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {formData.isBiomechanicsMeasured
                  ? 'Medição Real (MediaPipe 3D/2D)'
                  : 'Estimativa (Sem telemetria contínua)'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="text-slate-400">Simetria (BSI):</span>
                <span className="font-mono font-bold text-sky-400">{formData.bimanualSymmetryIndex}%</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="text-slate-400">Suavidade (Jerk):</span>
                <span className="font-mono font-bold text-emerald-400">{formData.movementSmoothnessIndex}%</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="text-slate-400">Agilidade (Bradicinesia):</span>
                <span className="font-mono font-bold text-indigo-400">{formData.bradykinesiaIndex}%</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="text-slate-400">Controle de Tremor:</span>
                <span className="font-mono font-bold text-amber-400">{formData.tremorStabilityScore}%</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="text-slate-400">Resist. à Fadiga:</span>
                <span className="font-mono font-bold text-teal-400">{formData.motorFatigueResistance}%</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="text-slate-400">
                  {formData.isBiomechanicsMeasured ? 'ROM Ombro (Medida):' : 'ROM Ombro (Est.):'}
                </span>
                <span className="font-mono font-bold text-rose-400">{formData.estimatedShoulderElevationDeg}°</span>
              </div>
              {formData.isBiomechanicsMeasured && formData.trunkCompensationRate !== undefined && (
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                  <span className="text-slate-400">Compensação Tronco:</span>
                  <span className="font-mono font-bold text-orange-400">{formData.trunkCompensationRate}%</span>
                </div>
              )}
              {formData.isBiomechanicsMeasured && formData.pathEfficiencyIndex !== undefined && (
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                  <span className="text-slate-400">Eficiência Trajeto:</span>
                  <span className="font-mono font-bold text-cyan-400">{formData.pathEfficiencyIndex}%</span>
                </div>
              )}
            </div>
          </div>

          {/* Card de Evolução Longitudinal (Partida a partida / Dia a dia / Semana a semana) */}
          {longitudinal && (
            <div className="bg-slate-950/50 p-4 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-200 flex items-center gap-1.5 text-xs">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  Evolução de Pontuações ({longitudinal.totalSessions}{' '}
                  {longitudinal.totalSessions === 1 ? 'partida' : 'partidas'})
                </span>

                <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setHistoryTab('match')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      historyTab === 'match' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Partida a partida
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTab('daily')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      historyTab === 'daily' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Dia a dia
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTab('weekly')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      historyTab === 'weekly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Semana a semana
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Melhor Pontuação</span>
                  <strong className="text-amber-300 font-mono">{longitudinal.bestScore} pts</strong>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Média Histórica</span>
                  <strong className="text-sky-300 font-mono">{longitudinal.averageScore} pts</strong>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Variação vs Anterior</span>
                  <strong
                    className={`font-mono ${
                      longitudinal.scoreDeltaFromPrevious === null
                        ? 'text-slate-400'
                        : longitudinal.scoreDeltaFromPrevious >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                    }`}
                  >
                    {longitudinal.scoreDeltaFromPrevious === null
                      ? 'Base inicial'
                      : `${longitudinal.scoreDeltaFromPrevious >= 0 ? '+' : ''}${longitudinal.scoreDeltaFromPrevious} pts`}
                  </strong>
                </div>
              </div>

              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {historyTab === 'match' &&
                  longitudinal.matches.slice(-6).map((m) => {
                    const widthPct = Math.min(
                      100,
                      Math.max(8, Math.round((m.score / Math.max(100, longitudinal.bestScore)) * 100))
                    );
                    return (
                      <div
                        key={m.id}
                        className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-300 font-medium truncate">
                            #{m.matchNumber} • {m.date} {m.time} • {m.gameName}
                          </span>
                          <span className="font-mono font-bold text-white shrink-0">
                            {m.score} pts{' '}
                            {m.scoreDeltaFromPrev !== null && (
                              <span
                                className={
                                  m.scoreDeltaFromPrev >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }
                              >
                                ({m.scoreDeltaFromPrev >= 0 ? '+' : ''}
                                {m.scoreDeltaFromPrev})
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${widthPct}%` }} />
                        </div>
                      </div>
                    );
                  })}

                {historyTab === 'daily' &&
                  longitudinal.daily.map((d) => (
                    <div
                      key={d.dateKey}
                      className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between text-[11px]"
                    >
                      <span className="text-slate-300 font-medium">
                        {d.label} ({d.sessionsCount} {d.sessionsCount === 1 ? 'sessão' : 'sessões'})
                      </span>
                      <span className="font-mono text-sky-300 font-bold">
                        Média {d.avgScore} pts • Máx {d.bestScore} • {d.avgAccuracy}%
                      </span>
                    </div>
                  ))}

                {historyTab === 'weekly' &&
                  longitudinal.weekly.map((w) => (
                    <div
                      key={w.weekKey}
                      className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between text-[11px]"
                    >
                      <span className="text-slate-300 font-medium">
                        {w.label} ({w.sessionsCount} {w.sessionsCount === 1 ? 'sessão' : 'sessões'})
                      </span>
                      <span className="font-mono text-emerald-300 font-bold">
                        Média {w.avgScore} pts
                        {w.scoreDeltaFromPrevWeek !== null
                          ? ` (${w.scoreDeltaFromPrevWeek >= 0 ? '+' : ''}${w.scoreDeltaFromPrevWeek})`
                          : ''}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Card de Comparativo Normativo (Saudável • Parkinson • AVC por Sexo) */}
          {benchmark && (
            <div className="bg-slate-950/50 p-4 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-200 flex items-center gap-1.5 text-xs">
                    <Clock className="w-4 h-4 text-sky-400" />
                    Comparativo Normativo por Sexo ({benchmark.sexUsedLabel})
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">{benchmark.protocolContextLabel}</p>
                </div>

                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  {benchmark.bandLabel}
                </span>
              </div>

              {(() => {
                const exp = benchmark.selectedExpectations;
                const maxScale = Math.max(
                  exp.stroke.totalMaxSec,
                  benchmark.patientProjectedTotalSec ?? 0,
                  10
                );
                const rows = [
                  {
                    label: benchmark.isProjected ? 'Paciente (Proj. Meta)' : 'Paciente Atual',
                    totalSec: benchmark.patientProjectedTotalSec ?? 0,
                    text:
                      benchmark.patientSecPerTarget !== null && benchmark.patientProjectedTotalSec !== null
                        ? `${benchmark.patientProjectedTotalSec}s (${benchmark.patientSecPerTarget}s/alvo)`
                        : 'Sem alvos',
                    barColor: 'bg-sky-400',
                  },
                  {
                    label: 'Saudável Esperado',
                    totalSec: exp.healthy.totalTypicalSec,
                    text: `${exp.healthy.totalTypicalSec}s (${exp.healthy.perTargetTypicalSec}s/alvo)`,
                    barColor: 'bg-emerald-500',
                  },
                  {
                    label: 'Parkinson Esperado',
                    totalSec: exp.parkinson.totalTypicalSec,
                    text: `${exp.parkinson.totalTypicalSec}s (${exp.parkinson.perTargetTypicalSec}s/alvo)`,
                    barColor: 'bg-amber-500',
                  },
                  {
                    label: 'Pós-AVC Esperado',
                    totalSec: exp.stroke.totalTypicalSec,
                    text: `${exp.stroke.totalTypicalSec}s (${exp.stroke.perTargetTypicalSec}s/alvo)`,
                    barColor: 'bg-rose-500',
                  },
                ];
                return (
                  <div className="space-y-2">
                    {rows.map((r) => {
                      const pct =
                        r.totalSec > 0 ? Math.min(100, Math.max(4, Math.round((r.totalSec / maxScale) * 100))) : 0;
                      return (
                        <div key={r.label} className="space-y-1 text-[11px]">
                          <div className="flex justify-between text-slate-300">
                            <span>{r.label}</span>
                            <span className="font-mono font-bold text-white">{r.text}</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                            <div className={`h-full rounded-full ${r.barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300">
                  <strong className="text-sky-300 block mb-0.5">Ref. Masculino:</strong>
                  Saudável {benchmark.bySex.male.healthy.totalTypicalSec}s • Parkinson{' '}
                  {benchmark.bySex.male.parkinson.totalTypicalSec}s • AVC{' '}
                  {benchmark.bySex.male.stroke.totalTypicalSec}s
                </div>
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300">
                  <strong className="text-pink-300 block mb-0.5">Ref. Feminino:</strong>
                  Saudável {benchmark.bySex.female.healthy.totalTypicalSec}s • Parkinson{' '}
                  {benchmark.bySex.female.parkinson.totalTypicalSec}s • AVC{' '}
                  {benchmark.bySex.female.stroke.totalTypicalSec}s
                </div>
              </div>

              <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/30 text-[11px] text-sky-100 leading-relaxed">
                <strong className="text-sky-300 block mb-0.5">Guia de Conduta Clínica:</strong>
                {benchmark.clinicalGuidance}
              </div>
            </div>
          )}

          {/* Formulário de Identificação do Paciente */}
          <div className="space-y-3 bg-slate-800/40 p-4 rounded-2xl border border-slate-700/60">
            <h3 className="font-bold text-slate-200 text-xs flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-amber-400" />
              Identificação do Paciente & Diagnóstico:
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                  Nome do Paciente
                </label>
                <input
                  type="text"
                  value={formData.patientName}
                  onChange={(e) => setFormData({ ...formData, patientName: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                  Sexo Biológico (Comparativo Normativo)
                </label>
                <select
                  value={formData.patientSex ?? 'unspecified'}
                  onChange={(e) => handlePatientSexChange(e.target.value as PatientSex)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="unspecified">Não informado (Média M/F)</option>
                  <option value="male">Masculino</option>
                  <option value="female">Feminino</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                  Diagnóstico / Condição Clínica
                </label>
                <input
                  type="text"
                  value={formData.condition}
                  onChange={(e) => handleConditionChange(e.target.value)}
                  placeholder="Ex: AVC Isquêmico / Parkinson Estágio II"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                  Membro / Segmento Alvo
                </label>
                <input
                  type="text"
                  value={formData.affectedLimb}
                  onChange={(e) => setFormData({ ...formData, affectedLimb: e.target.value })}
                  placeholder="Ex: Hemicorpo Direito / Bilateral"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                  Nome do Fisioterapeuta
                </label>
                <input
                  type="text"
                  value={formData.therapistName}
                  onChange={(e) => setFormData({ ...formData, therapistName: e.target.value })}
                  placeholder="Dr(a). Nome Completo"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                  Registro Profissional (CREFITO)
                </label>
                <input
                  type="text"
                  value={formData.therapistCrefito}
                  onChange={(e) => setFormData({ ...formData, therapistCrefito: e.target.value })}
                  placeholder="Ex: CREFITO-3 / 000000-F"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                Observações Clínicas e Parecer Fisioterapêutico (Editável)
              </label>
              <textarea
                rows={2}
                value={formData.clinicalObservations}
                onChange={(e) => setFormData({ ...formData, clinicalObservations: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-slate-200 text-xs focus:outline-none focus:border-blue-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="text-[10px] text-emerald-400 font-semibold block mb-1">
                Conduta Terapêutica Recomendada para Próximas Sessões
              </label>
              <textarea
                rows={2}
                value={formData.recommendedConduct}
                onChange={(e) => setFormData({ ...formData, recommendedConduct: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-emerald-300 text-xs focus:outline-none focus:border-emerald-500 leading-relaxed"
              />
            </div>
          </div>
        </div>

        {/* Rodapé com Ações */}
        <div className="px-6 py-4 bg-slate-800/90 border-t border-slate-700/80 flex items-center justify-between">
          <div className="text-left">
            {downloadSuccess && (
              <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1.5 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Laudo em PDF gerado e baixado com sucesso!
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              Fechar
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={isGenerating}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-600 hover:from-blue-500 hover:to-sky-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 transition-all disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isGenerating ? 'Gerando Laudo...' : 'Baixar Laudo Clínico Oficial (PDF)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
