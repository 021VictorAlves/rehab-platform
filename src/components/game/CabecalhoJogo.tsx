import React from 'react';
import {
  ArrowLeft,
  Sparkles,
  Tag,
  Zap,
  Award,
  Layers,
  ShieldCheck,
  Image as ImageIcon,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Users,
  Activity,
  Hand,
  Sliders,
} from 'lucide-react';
import { formatGameMovementsSummary } from '../../core/games/engine';
import type { GameSpecification } from '../../core/games/engine';
import { CATALOGO_JOGOS_TERAPEUTICOS } from '../../core/games/catalog';
import type { VirtualBackgroundMode } from '../webcam';

export interface CabecalhoJogoProps {
  /** Indica se está em execução com o motor dinâmico gerado por IA */
  modoDinamicoIA: boolean;
  /** Especificação do jogo atual gerado pela IA (se ativo) */
  especificacaoIA: GameSpecification | null;
  /** Carregamento em andamento do modelo de visão */
  carregandoModelo: boolean;
  /** Modelo MediaPipe carregado e pronto para inferência */
  modeloPronto: boolean;
  /** Taxa de quadros por segundo calculada da inferência */
  taxaFps: number;
  /** Latência de processamento em milissegundos */
  latenciaMs: number;
  /** Estado de exibição do esqueleto anatômico sobreposto */
  exibirEsqueleto: boolean;
  /** Alterna visibilidade do esqueleto */
  onAlternarEsqueleto: () => void;
  /** Estado de exibição dos rótulos das articulações */
  exibirRotulos: boolean;
  /** Alterna visibilidade dos rótulos das articulações */
  onAlternarRotulos: () => void;
  /** Abre o modal de criação dinâmica de jogos por IA (JSON) */
  onAbrirModalIA: () => void;
  /** Abre o Estúdio de Gameterapia e Criação de Jogos com Cenários */
  onAbrirEstudioJogos?: () => void;
  /** Abre o Catálogo com 11 Jogos Prontos */
  onAbrirCatalogo?: () => void;
  /** Abre a Calibração e Validação de Lateralidade das Mãos */
  onAbrirValidacaoMaos?: () => void;
  /** Indica se as mãos já foram calibradas */
  maosCalibradas?: boolean;
  /** Abre a Calibração Ativa da Amplitude de Movimento (15s) */
  onAbrirCalibracaoRom?: () => void;
  /** Indica se o perfil de ADM do paciente já está calibrado */
  romCalibrada?: boolean;
  /** Dificuldade Adaptativa (DDA) ativada no motor dinâmico */
  ddaAtivo?: boolean;
  /** Nível DDA atual */
  ddaNivel?: number;
  /** Alterna DDA Auto / Fixo */
  onAlternarDda?: () => void;
  /** Abre o módulo especializado de Reabilitação de Mãos e Dedos (21 pts) */
  onAbrirReabMaos?: () => void;
  /** Modo atual de recorte / fundo virtual da webcam */
  modoFundoVirtual?: VirtualBackgroundMode;
  /** Alterna o modo de fundo virtual (Teams -> Desfoque -> Mesclado -> Câmera) */
  onAlternarModoFundo?: () => void;
  /** Comandos de voz em PT-BR habilitados */
  vozAtiva?: boolean;
  /** Alterna comandos de voz PT-BR */
  onAlternarVoz?: () => void;
  /** Modo Tela Cheia (TV/Projetor) ativo */
  modoTelaCheia?: boolean;
  /** Alterna Tela Cheia */
  onAlternarTelaCheia?: () => void;
  /** Nome/código do paciente ativo (se vinculado) */
  pacienteAtivoNome?: string | null;
  /** Abre o modal de gestão de pacientes */
  onAbrirPacientes?: () => void;
  /** Finaliza a sessão atual e navega para métricas */
  onFinalizarSessao: () => void;
  /** Retorna para a página inicial */
  onVoltarInicio: () => void;
}

/**
 * Componente do Cabeçalho Superior da Arena de Jogo.
 * Otimizado com React.memo para evitar re-renderizações durante a renderização do Canvas a 60 FPS.
 */
export const CabecalhoJogo: React.FC<CabecalhoJogoProps> = React.memo(function CabecalhoJogo({
  modoDinamicoIA,
  especificacaoIA,
  carregandoModelo,
  modeloPronto,
  taxaFps,
  latenciaMs,
  exibirEsqueleto,
  onAlternarEsqueleto,
  exibirRotulos,
  onAlternarRotulos,
  onAbrirModalIA,
  onAbrirEstudioJogos,
  onAbrirCatalogo,
  onAbrirValidacaoMaos,
  maosCalibradas,
  onAbrirCalibracaoRom,
  romCalibrada,
  ddaAtivo = false,
  ddaNivel = 0,
  onAlternarDda,
  onAbrirReabMaos,
  modoFundoVirtual = 'virtual',
  onAlternarModoFundo,
  vozAtiva = true,
  onAlternarVoz,
  modoTelaCheia = false,
  onAlternarTelaCheia,
  pacienteAtivoNome,
  onAbrirPacientes,
  onFinalizarSessao,
  onVoltarInicio,
}) {
  const bgModeLabel =
    modoFundoVirtual === 'virtual'
      ? 'Fundo: Teams'
      : modoFundoVirtual === 'blur'
        ? 'Fundo: Desfoque'
        : modoFundoVirtual === 'blend'
          ? 'Fundo: Mesclado'
          : 'Fundo: Câmera';
  return (
    <header className="px-6 py-3 bg-slate-900/90 backdrop-blur-md flex flex-wrap justify-between items-center gap-3 border-b border-slate-800 shadow-xl">
      {/* Navegação e Identificação do Jogo */}
      <div className="flex items-center gap-3">
        <button
          onClick={onVoltarInicio}
          className="flex items-center space-x-2 text-slate-400 hover:text-white transition-colors bg-slate-800/80 hover:bg-slate-700 px-3 py-1.5 rounded-xl border border-slate-700/80 text-sm font-medium"
        >
          <ArrowLeft size={18} />
          <span>Início</span>
        </button>
        <div className="h-5 w-px bg-slate-800 hidden sm:block" />
        <div>
          <h1 className="text-lg font-black tracking-tight flex items-center gap-2 bg-gradient-to-r from-amber-400 via-sky-300 to-indigo-300 bg-clip-text text-transparent">
            {modoDinamicoIA ? (
              <>
                <Layers className="w-5 h-5 text-amber-400" />
                <span>Jogo Dinâmico IA: {especificacaoIA?.game}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5 text-amber-400 fill-amber-400" />
                <span>Minijogo Reach Stars</span>
              </>
            )}
          </h1>
          <p className="text-[11px] text-slate-400 hidden sm:block">
            {modoDinamicoIA
              ? `Alvos: ${especificacaoIA?.targets} | Duração: ${especificacaoIA?.duration}s | Membro: ${formatGameMovementsSummary(especificacaoIA)}`
              : 'Coleta de estrelas guiada por coordenadas manuais com feedback sonoro e visual'}
          </p>
        </div>
      </div>

      {/* Indicadores de Desempenho e Botões de Controle */}
      <div className="flex flex-wrap items-center gap-2">
        {onAbrirPacientes && (
          <button
            onClick={onAbrirPacientes}
            title="Selecionar ou cadastrar paciente ativo (LGPD)"
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
              pacienteAtivoNome
                ? 'bg-sky-600/25 text-sky-200 border-sky-500/40 hover:bg-sky-600/35'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-sky-300" />
            <span className="max-w-[110px] truncate">
              {pacienteAtivoNome || 'Paciente'}
            </span>
          </button>
        )}

        {/* Botão de Validação e Calibração de Lateralidade (Mãos) */}
        {onAbrirValidacaoMaos && (
          <button
            onClick={onAbrirValidacaoMaos}
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all shadow-sm ${
              maosCalibradas
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                : 'bg-orange-500/20 text-orange-300 border-orange-500/40 hover:bg-orange-500/30 animate-pulse'
            }`}
            title="Calibrar e verificar identificação de Mão Direita e Esquerda"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-orange-400" />
            <span>Validar Mãos (D/E)</span>
            <span
              className={`w-2 h-2 rounded-full ${
                maosCalibradas ? 'bg-emerald-400' : 'bg-orange-400'
              }`}
            />
          </button>
        )}

        {/* Botão de Calibração Ativa de ADM (15s) */}
        {onAbrirCalibracaoRom && (
          <button
            onClick={onAbrirCalibracaoRom}
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all shadow-sm ${
              romCalibrada
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            title="Calibrar envelope ativo de Amplitude de Movimento (15s)"
          >
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>ADM (15s)</span>
            <span
              className={`w-2 h-2 rounded-full ${
                romCalibrada ? 'bg-emerald-400' : 'bg-slate-500'
              }`}
            />
          </button>
        )}

        {/* Alternância DDA Auto / Fixo */}
        {modoDinamicoIA && onAlternarDda && (
          <button
            onClick={onAlternarDda}
            title="Alternar Dificuldade Adaptativa em Tempo Real (DDA)"
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
              ddaAtivo
                ? 'bg-cyan-600/25 text-cyan-200 border-cyan-500/40 hover:bg-cyan-600/35'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-cyan-300" />
            <span>
              {ddaAtivo
                ? `DDA: Auto${ddaNivel !== 0 ? ` (${ddaNivel > 0 ? `+${ddaNivel}` : ddaNivel})` : ''}`
                : 'DDA: Fixo'}
            </span>
          </button>
        )}

        {/* Módulo de Reabilitação Fina de Mãos & Dedos (21 pts) */}
        {onAbrirReabMaos && (
          <button
            onClick={onAbrirReabMaos}
            title="Abrir Reabilitação de Mãos e Dedos (21 landmarks estilo Leap Motion)"
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-teal-600/25 text-teal-200 border border-teal-500/40 hover:bg-teal-600/40 transition-all shadow-sm"
          >
            <Hand className="w-3.5 h-3.5 text-teal-300" />
            <span className="hidden md:inline">Mãos (21 pts)</span>
          </button>
        )}

        {/* Botão de Catálogo de Jogos Prontos */}
        {onAbrirCatalogo && (
          <button
            onClick={onAbrirCatalogo}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30 transition-all shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5 text-rose-300" />
            <span>Catálogo ({CATALOGO_JOGOS_TERAPEUTICOS.length} Jogos)</span>
          </button>
        )}

        {/* Botão de Estúdio de Gameterapia e Cenários */}
        {onAbrirEstudioJogos && (
          <button
            onClick={onAbrirEstudioJogos}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-blue-600/30 text-blue-300 border border-blue-500/40 hover:bg-blue-600/50 transition-all shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Estúdio de Jogos</span>
          </button>
        )}

        {/* Botão de configuração de jogo por IA */}
        <button
          onClick={onAbrirModalIA}
          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-all shadow-sm"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Novo Jogo IA (JSON)</span>
        </button>

        {/* Status do modelo de Visão Computacional */}
        {carregandoModelo && (
          <span className="flex items-center gap-2 text-xs bg-amber-500/10 text-amber-300 px-3 py-1.5 rounded-xl border border-amber-500/20 font-medium">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            Carregando IA...
          </span>
        )}

        {modeloPronto && (
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs text-sky-400 bg-sky-950/70 px-3 py-1.5 rounded-xl border border-sky-800/80 font-mono font-bold shadow-sm">
              <Zap className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              {taxaFps} FPS ({latenciaMs}ms)
            </span>
          </div>
        )}

        {/* Alternância do Esqueleto Anatômico */}
        <button
          onClick={onAlternarEsqueleto}
          title="Alternar exibição do esqueleto anatômico"
          className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
            exibirEsqueleto
              ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/40'
              : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Esqueleto</span>
        </button>

        {/* Alternância de Rótulos das Articulações */}
        <button
          onClick={onAlternarRotulos}
          title="Alternar rótulos das articulações"
          className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
            exibirRotulos
              ? 'bg-blue-600/30 text-blue-300 border-blue-500/40'
              : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Rótulos</span>
        </button>

        {/* Seletor 1-Clique do Modo de Fundo Virtual (Teams) */}
        {onAlternarModoFundo && (
          <button
            onClick={onAlternarModoFundo}
            title="Alternar modo do fundo virtual: Teams (recorte de pessoa) / Desfoque / Mesclado / Câmera pura"
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
              modoFundoVirtual === 'virtual'
                ? 'bg-cyan-600/30 text-cyan-300 border-cyan-500/40 hover:bg-cyan-600/40'
                : modoFundoVirtual === 'blur'
                  ? 'bg-purple-600/30 text-purple-300 border-purple-500/40 hover:bg-purple-600/40'
                  : modoFundoVirtual === 'blend'
                    ? 'bg-teal-600/30 text-teal-300 border-teal-500/40 hover:bg-teal-600/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{bgModeLabel}</span>
          </button>
        )}

        {/* Comandos de Voz PT-BR */}
        {onAlternarVoz && (
          <button
            onClick={onAlternarVoz}
            title={vozAtiva ? 'Desativar comandos de voz (PT-BR)' : 'Ativar comandos de voz (PT-BR)'}
            aria-label={vozAtiva ? 'Desativar comandos de voz' : 'Ativar comandos de voz'}
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
              vozAtiva
                ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/35'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            {vozAtiva ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{vozAtiva ? 'Voz: On' : 'Voz: Off'}</span>
          </button>
        )}

        {/* Modo Tela Cheia (TV / Projetor) */}
        {onAlternarTelaCheia && (
          <button
            onClick={onAlternarTelaCheia}
            title="Alternar Modo Paciente (Tela Cheia para TV ou Projetor)"
            aria-label="Alternar modo tela cheia"
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all"
          >
            {modoTelaCheia ? <Minimize2 className="w-3.5 h-3.5 text-amber-300" /> : <Maximize2 className="w-3.5 h-3.5 text-amber-300" />}
            <span className="hidden md:inline">{modoTelaCheia ? 'Sair Tela Cheia' : 'Tela Cheia (TV)'}</span>
          </button>
        )}

        {/* Conclusão antecipada da sessão */}
        <button
          onClick={onFinalizarSessao}
          className="px-4 py-1.5 bg-gradient-to-r from-emerald-600 to-green-500 hover:from-emerald-500 hover:to-green-400 text-white rounded-xl font-bold text-xs tracking-wide transition-all shadow-lg shadow-emerald-900/30 flex items-center gap-1.5"
        >
          <Award size={15} />
          <span>Finalizar</span>
        </button>
      </div>
    </header>
  );
});
