import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Hand,
  HeartPulse,
  Layers,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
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
  const [showMoreTools, setShowMoreTools] = useState<boolean>(false);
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
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col">
      {/* Barra superior minimalista */}
      <header className="sticky top-0 z-30 bg-white/75 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#0071e3] text-white flex items-center justify-center shadow-xs">
              <Activity size={15} />
            </div>
            <span className="text-[15px] font-semibold tracking-[-0.015em] text-[#1d1d1f]">
              Rehab
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setIsPatientsModalOpen(true)}
              className="bg-black/[0.04] hover:bg-black/[0.07] rounded-full px-3 py-1.5 text-[13px] font-medium flex items-center gap-2 transition-colors max-w-[180px] sm:max-w-[240px]"
            >
              {activePatient ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="truncate">{activePatient.displayName}</span>
                </>
              ) : (
                <>
                  <Users size={14} className="text-[#6e6e73] shrink-0" />
                  <span>Paciente</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-black/[0.04] px-3 py-1.5 rounded-full transition-colors flex items-center gap-1.5"
            >
              <BarChart3 size={14} />
              <span>Evolução</span>
            </button>
          </div>
        </div>
      </header>

      {/* Área principal focada */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 py-10 sm:py-16 flex flex-col justify-center space-y-8">
        <PrivacyConsentBanner />

        <div className="text-center space-y-3">
          <p className="text-xs font-medium text-[#6e6e73] tracking-wide">
            Gameterapia Clínica • 100% Local
          </p>
          <h1 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#1d1d1f]">
            Escolha como iniciar a sessão.
          </h1>
          <p className="text-[16px] sm:text-[17px] text-[#6e6e73] max-w-lg mx-auto leading-relaxed">
            Exercícios motores guiados pela câmera do dispositivo, sem sensores adicionais.
          </p>
        </div>

        {/* Dois caminhos principais */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
          <button
            type="button"
            onClick={() => setIsCatalogoModalOpen(true)}
            className="group bg-white rounded-[26px] p-6 sm:p-7 border border-black/[0.06] shadow-[0_2px_16px_rgba(0,0,0,0.04)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between min-h-[210px] text-left cursor-pointer"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center">
                  <HeartPulse size={22} />
                </div>
                <span className="text-[11px] font-medium text-[#6e6e73] bg-[#f5f5f7] px-2.5 py-1 rounded-full">
                  {CATALOGO_JOGOS_TERAPEUTICOS.length} protocolos
                </span>
              </div>

              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">
                  Jogos Corporais
                </h2>
                <p className="text-[14px] text-[#6e6e73] mt-1.5 leading-relaxed">
                  Ombros, pernas, equilíbrio e postura com calibração automática.
                </p>
              </div>
            </div>

            <span className="text-[14px] font-medium text-[#0071e3] flex items-center gap-1 group-hover:gap-2 transition-all pt-5">
              <span>Abrir catálogo</span>
              <ArrowRight size={15} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/hand-rehab')}
            className="group bg-white rounded-[26px] p-6 sm:p-7 border border-black/[0.06] shadow-[0_2px_16px_rgba(0,0,0,0.04)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between min-h-[210px] text-left cursor-pointer"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                  <Hand size={22} />
                </div>
                <span className="text-[11px] font-medium text-[#6e6e73] bg-[#f5f5f7] px-2.5 py-1 rounded-full">
                  21 pontos
                </span>
              </div>

              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">
                  Mãos e Dedos
                </h2>
                <p className="text-[14px] text-[#6e6e73] mt-1.5 leading-relaxed">
                  Pinça, abertura palmar, oposição dos dedos e piano interativo.
                </p>
              </div>
            </div>

            <span className="text-[14px] font-medium text-emerald-600 flex items-center gap-1 group-hover:gap-2 transition-all pt-5">
              <span>Iniciar módulo</span>
              <ArrowRight size={15} />
            </span>
          </button>
        </div>

        {/* Barra discreta de utilidades essenciais e revelação progressiva */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsCriadorModalOpen(true)}
              className="px-4 py-2 rounded-full bg-white hover:bg-white/90 border border-black/[0.06] text-[13px] font-medium text-[#1d1d1f] shadow-[0_1px_6px_rgba(0,0,0,0.03)] transition-colors flex items-center gap-1.5"
            >
              <Sliders size={14} className="text-[#0071e3]" />
              <span>Criar jogo</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-4 py-2 rounded-full bg-white hover:bg-white/90 border border-black/[0.06] text-[13px] font-medium text-[#1d1d1f] shadow-[0_1px_6px_rgba(0,0,0,0.03)] transition-colors flex items-center gap-1.5"
            >
              <BarChart3 size={14} className="text-[#0071e3]" />
              <span>Evolução e laudos</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMoreTools((prev) => !prev)}
              aria-expanded={showMoreTools}
              className="px-4 py-2 rounded-full bg-black/[0.04] hover:bg-black/[0.07] text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors flex items-center gap-1.5"
            >
              <span>Mais opções</span>
              <ChevronDown
                size={14}
                className={`transition-transform duration-200 ${showMoreTools ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {showMoreTools && (
            <div className="max-w-lg mx-auto w-full bg-white rounded-2xl border border-black/[0.06] shadow-[0_4px_20px_rgba(0,0,0,0.05)] divide-y divide-black/[0.05] overflow-hidden animate-fadeIn">
              <button
                type="button"
                onClick={() => navigate('/game')}
                className="w-full px-4 py-3.5 hover:bg-[#f5f5f7]/70 transition-colors flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#f5f5f7] text-[#1d1d1f] flex items-center justify-center shrink-0">
                    <Activity size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#1d1d1f]">
                      Modo Clássico (Reach Stars)
                    </p>
                    <p className="text-[12px] text-[#6e6e73] truncate">
                      Partida rápida de alcance com estrelas.
                    </p>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#86868b] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setIsAiModalOpen(true)}
                className="w-full px-4 py-3.5 hover:bg-[#f5f5f7]/70 transition-colors flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center shrink-0">
                    <Sparkles size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#1d1d1f]">
                      Prescrição com IA
                    </p>
                    <p className="text-[12px] text-[#6e6e73] truncate">
                      Gerar plano de exercícios estruturado.
                    </p>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#86868b] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setIsAiGameModalOpen(true)}
                className="w-full px-4 py-3.5 hover:bg-[#f5f5f7]/70 transition-colors flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                    <Layers size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#1d1d1f]">
                      Editor JSON Avançado
                    </p>
                    <p className="text-[12px] text-[#6e6e73] truncate">
                      Carregar ou editar especificações personalizadas.
                    </p>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#86868b] shrink-0" />
              </button>
            </div>
          )}
        </div>
      </main>

      <footer className="py-5 text-center text-[12px] text-[#86868b]">
        RehabPlatform • Execução local no navegador
      </footer>

      {/* Modais preservados */}
      <AiPrescriptionModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
      />

      <AiGameEngineModal
        isOpen={isAiGameModalOpen}
        onClose={() => setIsAiGameModalOpen(false)}
        onLaunchGame={handleLaunchDynamicGame}
      />

      <CriadorJogosModal
        isOpen={isCriadorModalOpen}
        onClose={() => setIsCriadorModalOpen(false)}
        onLaunchGame={handleLaunchDynamicGame}
      />

      <CatalogoJogosModal
        isOpen={isCatalogoModalOpen}
        onClose={() => setIsCatalogoModalOpen(false)}
        onLaunchGame={handleLaunchDynamicGame}
      />

      <PatientManagerModal
        isOpen={isPatientsModalOpen}
        onClose={() => setIsPatientsModalOpen(false)}
        onPatientChanged={setActivePatient}
      />
    </div>
  );
}
