import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Brain, Play, Sparkles, Layers, Sliders, Image as ImageIcon, HeartPulse, Users, Hand } from 'lucide-react';
import { AiPrescriptionModal } from '../components/ai';
import { AiGameEngineModal, CriadorJogosModal, CatalogoJogosModal } from '../components/games';
import { PatientManagerModal, PrivacyConsentBanner } from '../components/patients';
import { CATALOGO_JOGOS_TERAPEUTICOS } from '../core/games/catalog';
import { PatientProfileService } from '../core/patients';
import type { PatientRecord } from '../core/patients';
import type { GameSpecification } from '../core/games/engine';

export function Home() {
  const navigate = useNavigate();
  const [isAiModalOpen, setIsAiModalOpen] = useState<boolean>(false);
  const [isAiGameModalOpen, setIsAiGameModalOpen] = useState<boolean>(false);
  const [isCriadorModalOpen, setIsCriadorModalOpen] = useState<boolean>(false);
  const [isCatalogoModalOpen, setIsCatalogoModalOpen] = useState<boolean>(false);
  const [isPatientsModalOpen, setIsPatientsModalOpen] = useState<boolean>(false);
  const [activePatient, setActivePatient] = useState<PatientRecord | null>(() =>
    PatientProfileService.getInstance().getActivePatient()
  );

  useEffect(() => {
    return PatientProfileService.getInstance().subscribe(() => {
      setActivePatient(PatientProfileService.getInstance().getActivePatient());
    });
  }, []);

  const handleLaunchDynamicGame = (spec: GameSpecification) => {
    navigate('/game', { state: { dynamicGameSpec: spec } });
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-gradient-to-br from-indigo-50 to-blue-100">
      <div className="max-w-4xl w-full text-center space-y-6 bg-white p-8 sm:p-12 rounded-3xl shadow-xl">
        {/* Barra de Privacidade LGPD */}
        <PrivacyConsentBanner />

        {/* Seletor Rápido do Paciente Ativo */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white px-4 py-3 rounded-2xl border border-slate-800 text-left">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <Users size={18} />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] uppercase tracking-wider font-bold text-slate-400 block leading-none">
                Paciente Ativo (Isolamento Local LGPD)
              </span>
              {activePatient ? (
                <p className="text-sm font-bold text-white truncate mt-1">
                  {activePatient.displayName}{' '}
                  <span className="text-xs font-mono text-sky-300 font-semibold">
                    ({activePatient.code}) • {activePatient.condition}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-slate-300 mt-1">
                  Modo livre sem vínculo — selecione ou cadastre um paciente para separar métricas e laudos.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPatientsModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Users size={14} />
            <span>{activePatient ? 'Trocar / Gerenciar' : 'Gerenciar Pacientes'}</span>
          </button>
        </div>

        <div className="flex justify-center space-x-4 text-blue-600 pt-2">
          <Activity size={48} />
          <Brain size={48} />
        </div>
        <h1 className="text-5xl font-extrabold text-slate-800 tracking-tight">
          Plataforma de Jogos Terapêuticos com IA
        </h1>
        <p className="text-xl text-slate-600 leading-relaxed max-w-2xl mx-auto">
          Recuperação motora inteligente com MediaPipe Pose a 60 FPS e motor dinâmico
          capaz de construir minijogos sob medida através de especificações JSON.
        </p>
        
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-10 text-left">
          <div className="bg-cyan-500/10 p-5 rounded-2xl border border-cyan-500/20">
            <h3 className="font-bold text-base text-cyan-950 mb-1.5 flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-cyan-600" />
              <span>Estúdio de Gameterapia</span>
            </h3>
            <p className="text-slate-600 text-sm">Crie jogos com cenários do oceano, pomar, espaço ou imagens de domínio público.</p>
          </div>
          <div className="bg-amber-500/10 p-5 rounded-2xl border border-amber-500/20">
            <h3 className="font-bold text-base text-amber-900 mb-1.5 flex items-center gap-1.5">
              <span>⭐ Motor de Jogos IA</span>
            </h3>
            <p className="text-slate-600 text-sm">Geração de objetivos, alvos, regras biomecânicas e pontuação a partir de JSON.</p>
          </div>
          <div className="bg-blue-50 p-5 rounded-2xl border border-blue-100">
            <h3 className="font-bold text-base text-blue-900 mb-1.5">Visão Computacional</h3>
            <p className="text-slate-600 text-sm">IA MediaPipe rastreia 33 articulações a 60 FPS direto na webcam.</p>
          </div>
          <div className="bg-purple-50 p-5 rounded-2xl border border-purple-100">
            <h3 className="font-bold text-base text-purple-900 mb-1.5 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-purple-600" />
              <span>Prescrição Clínica IA</span>
            </h3>
            <p className="text-slate-600 text-sm">Geração de exercícios estruturados via JSON com base na condição clínica.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 mt-12">
          {/* Botão de Destaque: Catálogo de Jogos Prontos */}
          <button 
            onClick={() => setIsCatalogoModalOpen(true)}
            className="w-full sm:w-auto px-6 py-4 bg-gradient-to-r from-rose-600 via-pink-600 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-white rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-xl flex items-center justify-center space-x-2 shadow-rose-600/30 ring-2 ring-rose-400/40"
          >
            <HeartPulse size={20} className="text-amber-200" />
            <span>Catálogo de Jogos ({CATALOGO_JOGOS_TERAPEUTICOS.length} Prontos)</span>
          </button>

          {/* Botão: Reabilitação Fina de Mãos & Dedos (21 landmarks estilo Leap Motion) */}
          <button
            onClick={() => navigate('/hand-rehab')}
            className="w-full sm:w-auto px-6 py-4 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-lg flex items-center justify-center space-x-2 shadow-teal-600/25"
          >
            <Hand size={20} className="text-teal-200" />
            <span>Mãos &amp; Dedos (21 pts)</span>
          </button>

          {/* Botão: Criador de Jogos / Estúdio de Gameterapia */}
          <button 
            onClick={() => setIsCriadorModalOpen(true)}
            className="w-full sm:w-auto px-6 py-4 bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-lg flex items-center justify-center space-x-2 shadow-blue-600/25"
          >
            <Sliders size={20} className="text-cyan-300" />
            <span>Criar Novo Jogo</span>
          </button>

          {/* Botão: Motor de Jogos IA (JSON) */}
          <button 
            onClick={() => setIsAiGameModalOpen(true)}
            className="w-full sm:w-auto px-6 py-4 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-lg flex items-center justify-center space-x-2 shadow-amber-500/25"
          >
            <Layers size={20} />
            <span>Motor de Jogos IA (JSON)</span>
          </button>

          <button 
            onClick={() => navigate('/game')}
            className="w-full sm:w-auto px-6 py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-lg flex items-center justify-center space-x-2"
          >
            <Play size={20} />
            <span>Iniciar Reach Stars</span>
          </button>

          <button 
            onClick={() => setIsAiModalOpen(true)}
            className="w-full sm:w-auto px-6 py-4 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-lg flex items-center justify-center space-x-2 shadow-purple-600/20"
          >
            <Sparkles size={20} className="text-amber-300" />
            <span>Prescrever com IA</span>
          </button>

          <button 
            onClick={() => navigate('/dashboard')}
            className="w-full sm:w-auto px-6 py-4 bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-200 rounded-full font-bold text-base transition-all transform hover:scale-105 shadow-md flex items-center justify-center space-x-2"
          >
            <Activity size={20} className="text-blue-600" />
            <span>Dashboard</span>
          </button>
        </div>
      </div>

      {/* Modal de Prescrição com IA */}
      <AiPrescriptionModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
      />

      {/* Modal do Motor de Jogos Dinâmicos por IA (JSON) */}
      <AiGameEngineModal
        isOpen={isAiGameModalOpen}
        onClose={() => setIsAiGameModalOpen(false)}
        onLaunchGame={handleLaunchDynamicGame}
      />

      {/* Modal do Estúdio de Gameterapia e Cenários de Domínio Público */}
      <CriadorJogosModal
        isOpen={isCriadorModalOpen}
        onClose={() => setIsCriadorModalOpen(false)}
        onLaunchGame={handleLaunchDynamicGame}
      />

      {/* Modal do Catálogo Clínico com 11 Jogos Prontos */}
      <CatalogoJogosModal
        isOpen={isCatalogoModalOpen}
        onClose={() => setIsCatalogoModalOpen(false)}
        onLaunchGame={handleLaunchDynamicGame}
      />

      {/* Modal de Perfis de Pacientes (LGPD) */}
      <PatientManagerModal
        isOpen={isPatientsModalOpen}
        onClose={() => setIsPatientsModalOpen(false)}
        onPatientChanged={setActivePatient}
      />
    </div>
  );
}
