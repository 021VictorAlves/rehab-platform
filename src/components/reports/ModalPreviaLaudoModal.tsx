import React, { useState } from 'react';
import {
  FileText,
  Download,
  X,
  User,
  Activity,
  CheckCircle2,
} from 'lucide-react';
import type { ClinicalReportData } from '../../core/reports/types';
import { PdfReportService } from '../../core/reports/PdfReportService';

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
  const [formData, setFormData] = useState<ClinicalReportData>(initialData);
  const [isGenerating, setIsGenerating] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Sincroniza se os dados iniciais mudarem
  React.useEffect(() => {
    setFormData(initialData);
    setDownloadSuccess(false);
  }, [initialData]);

  if (!isOpen) return null;

  const handleDownload = () => {
    setIsGenerating(true);
    try {
      PdfReportService.getInstance().downloadReport(formData);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 4000);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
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
                Documento técnico para prontuário com gráficos e embasamento científico
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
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
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-300 flex items-center gap-1.5 text-xs">
                <Activity className="w-4 h-4 text-blue-400" />
                Domínios Biomecânicos Inclusos no Gráfico Radar do PDF:
              </span>
              <span className="text-[10px] text-slate-400">6 Eixos Vetoriais</span>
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
                <span className="text-slate-400">ROM Ombro Estimada:</span>
                <span className="font-mono font-bold text-rose-400">{formData.estimatedShoulderElevationDeg}°</span>
              </div>
            </div>
          </div>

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
                  Diagnóstico / Condição Clínica
                </label>
                <input
                  type="text"
                  value={formData.condition}
                  onChange={(e) => setFormData({ ...formData, condition: e.target.value })}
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
                  Fisioterapeuta & CREFITO
                </label>
                <input
                  type="text"
                  value={formData.therapistCrefito}
                  onChange={(e) => setFormData({ ...formData, therapistCrefito: e.target.value })}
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
