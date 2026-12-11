import React, { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  CheckCircle2,
  X,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import { PatientProfileService } from '../../core/patients';
import type { PatientRecord, PatientSex } from '../../core/patients';
import { DashboardService } from '../../core/tracking';
import { useAccessibleModal } from '../common/useAccessibleModal';

export interface PatientManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPatientChanged?: (activePatient: PatientRecord | null) => void;
}

export const PatientManagerModal: React.FC<PatientManagerModalProps> = ({
  isOpen,
  onClose,
  onPatientChanged,
}) => {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const patientService = PatientProfileService.getInstance();

  const [patients, setPatients] = useState<PatientRecord[]>(() => patientService.getPatients());
  const [activeId, setActiveId] = useState<string | null>(() =>
    patientService.getActivePatientId()
  );

  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [sex, setSex] = useState<PatientSex>('unspecified');
  const [condition, setCondition] = useState('AVC - Acidente Vascular Cerebral');
  const [affectedLimb, setAffectedLimb] = useState('Hemicorpo Direito');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPatients(patientService.getPatients());
    setActiveId(patientService.getActivePatientId());
    setFormError(null);
  }, [isOpen, patientService]);

  if (!isOpen) return null;

  const refreshState = () => {
    const nextList = patientService.getPatients();
    const nextActive = patientService.getActivePatient();
    setPatients(nextList);
    setActiveId(nextActive?.id ?? null);
    onPatientChanged?.(nextActive);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setFormError(null);
      patientService.createPatient({
        displayName,
        code: code.trim() || undefined,
        sex,
        condition,
        affectedLimb,
      });
      setDisplayName('');
      setCode('');
      setSex('unspecified');
      refreshState();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Falha ao cadastrar paciente.');
    }
  };

  const handleSelectPatient = (id: string | null) => {
    patientService.setActivePatientId(id);
    refreshState();
  };

  const handleDeletePatient = async (patient: PatientRecord) => {
    const confirmed = window.confirm(
      `Excluir definitivamente o perfil "${patient.displayName}" (${patient.code}) e todas as suas sessões e métricas armazenadas neste navegador (LGPD)?`
    );
    if (!confirmed) return;

    await DashboardService.getInstance().deletePatientData(patient.id);
    patientService.deletePatient(patient.id);
    refreshState();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Gestão de Perfis de Pacientes e Privacidade LGPD"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-3xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl p-6 sm:p-8 relative text-white space-y-6 max-h-[92vh] overflow-y-auto focus:outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar modal de pacientes"
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 transition-colors"
        >
          <X size={18} />
        </button>

        {/* Cabeçalho */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-600/25">
            <Users size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold">Perfis de Pacientes (Isolamento LGPD)</h2>
            <p className="text-xs text-slate-300">
              Separe históricos, laudos e sessões por paciente sem enviar imagens ou dados para servidores externos.
            </p>
          </div>
        </div>

        {/* Nota de Privacidade */}
        <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-100">
          <ShieldCheck size={18} className="text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Recomendação LGPD:</strong> utilize iniciais ou código de prontuário (ex.:{' '}
            <code className="bg-slate-900 px-1.5 py-0.5 rounded text-emerald-300">PAC-1042 • J.S.</code>
            ) para pseudonimizar os registros locais. O vídeo da webcam permanece 100% no dispositivo.
          </p>
        </div>

        {/* Cadastro de Novo Paciente */}
        <form
          onSubmit={handleCreate}
          className="bg-slate-950/70 p-4 rounded-2xl border border-slate-800 space-y-3"
        >
          <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
            <UserPlus size={14} />
            Cadastrar Novo Paciente
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                Nome ou Iniciais do Paciente *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex: João S. (ou Paciente 01)"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                Código / Prontuário (Opcional)
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Automático (ex: PAC-4820)"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                Condição Clínica
              </label>
              <input
                type="text"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                placeholder="Ex: AVC Isquêmico / Parkinson"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                Membro / Segmento Foco
              </label>
              <input
                type="text"
                value={affectedLimb}
                onChange={(e) => setAffectedLimb(e.target.value)}
                placeholder="Ex: Hemicorpo Direito / Bilateral"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                Sexo Biológico (Ref. Normativa)
              </label>
              <select
                value={sex}
                onChange={(e) => setSex(e.target.value as PatientSex)}
                className="w-full sm:w-1/2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-500"
              >
                <option value="unspecified">Não informado</option>
                <option value="male">Masculino</option>
                <option value="female">Feminino</option>
              </select>
            </div>
          </div>

          {formError && (
            <p className="text-xs text-rose-400 font-semibold">{formError}</p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all"
            >
              <UserPlus size={14} />
              <span>Adicionar e Selecionar</span>
            </button>
          </div>
        </form>

        {/* Lista de Pacientes Cadastrados */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Pacientes Cadastrados ({patients.length})
            </h3>

            {activeId && (
              <button
                type="button"
                onClick={() => handleSelectPatient(null)}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
              >
                <UserX size={13} />
                <span>Usar modo sem vínculo de paciente</span>
              </button>
            )}
          </div>

          {patients.length === 0 ? (
            <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800 text-xs text-slate-400">
              Nenhum paciente cadastrado ainda. Você pode criar um perfil acima ou operar no modo livre.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
              {patients.map((patient) => {
                const isSelected = patient.id === activeId;
                return (
                  <div
                    key={patient.id}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-sky-950/50 border-sky-400 ring-1 ring-sky-400/50'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-white truncate">
                            {patient.displayName}
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700 shrink-0">
                            {patient.code}
                          </span>
                          {(patient.sex === 'male' || patient.sex === 'female') && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-300 border border-slate-700 shrink-0">
                              {patient.sex === 'male' ? 'Masc.' : 'Fem.'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-300 mt-0.5 truncate">{patient.condition}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          Foco: {patient.affectedLimb}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeletePatient(patient)}
                        title="Apagar paciente e dados clínicos (LGPD)"
                        aria-label={`Excluir dados de ${patient.displayName}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectPatient(patient.id)}
                      className={`w-full py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                      }`}
                    >
                      {isSelected && <CheckCircle2 size={14} />}
                      <span>{isSelected ? 'Paciente Ativo' : 'Ativar Perfil'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 transition-colors"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
