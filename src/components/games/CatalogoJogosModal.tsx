import { useMemo, useState } from 'react';
import { ChevronDown, Play, Search, X } from 'lucide-react';
import { CATALOGO_JOGOS_TERAPEUTICOS } from '../../core/games/catalog';
import type { CatalogGameItem } from '../../core/games/catalog';
import type { BallMotionMode, BallSpeed, GameSpecification } from '../../core/games/engine';
import { sanitizeBackgroundUrl } from '../../core/security';
import { useAccessibleModal } from '../common/useAccessibleModal';

export interface CatalogoJogosModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunchGame: (spec: GameSpecification) => void;
}

type CatalogTab =
  | 'FEATURED'
  | 'AVC_UPPER'
  | 'PARKINSON'
  | 'SOCCER_PROJECTOR'
  | 'POSTURE_PRECISION'
  | 'ALL';

const FEATURED_GAME_IDS = new Set([
  'futebol-goleiro',
  'futebol-chute',
  'pomar-direito',
  'oceano-bolhas',
  'isometria-zen',
  'semaforo-cognitivo',
]);

function formatDurationShort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s >= 60 && s % 60 === 0) {
    return `${s / 60} min`;
  }
  if (s >= 60) {
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}m ${String(rem).padStart(2, '0')}s`;
  }
  return `${s} s`;
}

function getCardBadge(item: CatalogGameItem): string | null {
  switch (item.spec.mechanic) {
    case 'hold':
      return 'Isometria';
    case 'trace':
      return 'Trajeto';
    case 'go_nogo':
      return 'Go / No-Go';
    default:
      return item.spec.bodySegment === 'lower_limbs' ? 'Em pé' : null;
  }
}

export function CatalogoJogosModal({ isOpen, onClose, onLaunchGame }: CatalogoJogosModalProps) {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const [activeTab, setActiveTab] = useState<CatalogTab>('FEATURED');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [soccerMotionMode, setSoccerMotionMode] = useState<BallMotionMode>('static');
  const [soccerBallSpeed, setSoccerBallSpeed] = useState<BallSpeed>('normal');

  const tabCounts = useMemo(() => {
    const counts: Record<CatalogTab, number> = {
      FEATURED: 0,
      AVC_UPPER: 0,
      PARKINSON: 0,
      SOCCER_PROJECTOR: 0,
      POSTURE_PRECISION: 0,
      ALL: CATALOGO_JOGOS_TERAPEUTICOS.length,
    };

    for (const item of CATALOGO_JOGOS_TERAPEUTICOS) {
      if (FEATURED_GAME_IDS.has(item.id)) counts.FEATURED += 1;
      if (item.category === 'AVC_UPPER') counts.AVC_UPPER += 1;
      else if (item.category === 'PARKINSON') counts.PARKINSON += 1;
      else if (item.category === 'SOCCER_PROJECTOR') counts.SOCCER_PROJECTOR += 1;
      else if (item.category === 'FINE_MOTOR' || item.category === 'RELAXATION') {
        counts.POSTURE_PRECISION += 1;
      }
    }

    return counts;
  }, []);

  const filteredGames = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q !== '') {
      return CATALOGO_JOGOS_TERAPEUTICOS.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.clinicalIndication.toLowerCase().includes(q) ||
          item.tag.toLowerCase().includes(q)
      );
    }

    return CATALOGO_JOGOS_TERAPEUTICOS.filter((item) => {
      switch (activeTab) {
        case 'FEATURED':
          return FEATURED_GAME_IDS.has(item.id);
        case 'AVC_UPPER':
          return item.category === 'AVC_UPPER';
        case 'PARKINSON':
          return item.category === 'PARKINSON';
        case 'SOCCER_PROJECTOR':
          return item.category === 'SOCCER_PROJECTOR';
        case 'POSTURE_PRECISION':
          return item.category === 'FINE_MOTOR' || item.category === 'RELAXATION';
        default:
          return true;
      }
    });
  }, [activeTab, searchTerm]);

  if (!isOpen) return null;

  const hasSoccerVisible = filteredGames.some((item) => item.spec.targetType === 'soccer');

  const tabs: Array<{ id: CatalogTab; label: string }> = [
    { id: 'FEATURED', label: `Recomendados (${tabCounts.FEATURED})` },
    { id: 'AVC_UPPER', label: `AVC e Braços (${tabCounts.AVC_UPPER})` },
    { id: 'PARKINSON', label: `Parkinson (${tabCounts.PARKINSON})` },
    { id: 'SOCCER_PROJECTOR', label: `Futebol e Pernas (${tabCounts.SOCCER_PROJECTOR})` },
    { id: 'POSTURE_PRECISION', label: `Postura e Precisão (${tabCounts.POSTURE_PRECISION})` },
    { id: 'ALL', label: `Todos (${tabCounts.ALL})` },
  ];

  const handleLaunchItem = (item: CatalogGameItem) => {
    const specToLaunch =
      item.spec.targetType === 'soccer'
        ? {
            ...item.spec,
            ballMotionMode: soccerMotionMode,
            ballSpeed: soccerBallSpeed,
          }
        : item.spec;
    onLaunchGame(specToLaunch);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Catálogo Clínico de Gameterapia"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-4xl max-h-[90vh] bg-[#f5f5f7] text-[#1d1d1f] rounded-[28px] border border-black/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden outline-none animate-appleSheetIn"
      >
        {/* Cabeçalho fixo minimalista */}
        <div className="bg-white/85 backdrop-blur-xl border-b border-black/[0.06] px-6 py-4 space-y-3.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#1d1d1f]">
                Jogos Corporais
              </h2>
              <span className="text-[12px] font-medium text-[#6e6e73] bg-[#f5f5f7] px-2.5 py-0.5 rounded-full">
                {tabCounts.ALL} protocolos
              </span>
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative w-full sm:w-64">
                <Search
                  size={14}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868b]"
                />
                <input
                  type="text"
                  placeholder="Buscar protocolo..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-8 py-1.5 bg-[#f5f5f7] border border-black/[0.06] rounded-full text-[13px] text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-[#0071e3] focus:bg-white transition-colors"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#86868b] hover:text-[#1d1d1f]"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar catálogo"
                className="w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center transition-colors shrink-0"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Abas segmentadas limpas */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {tabs.map((tab) => {
              const isActive = searchTerm.trim() === '' && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setActiveTab(tab.id);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-[#1d1d1f] text-white'
                      : 'bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#e8e8ed]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista com rolagem */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Controle discreto para Futebol */}
          {hasSoccerVisible && (
            <div className="bg-white rounded-2xl border border-black/[0.06] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-[#424245]">Dinâmica da bola (Futebol)</span>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-[#f5f5f7] p-0.5 rounded-full border border-black/[0.04]">
                  <button
                    type="button"
                    onClick={() => setSoccerMotionMode('static')}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors ${
                      soccerMotionMode === 'static'
                        ? 'bg-white text-[#1d1d1f] shadow-xs'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    Parada
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoccerMotionMode('moving')}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors ${
                      soccerMotionMode === 'moving'
                        ? 'bg-white text-[#1d1d1f] shadow-xs'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    Em movimento
                  </button>
                </div>

                {soccerMotionMode === 'moving' && (
                  <div className="flex items-center gap-1 bg-[#f5f5f7] p-0.5 rounded-full border border-black/[0.04]">
                    {(
                      [
                        { id: 'slow', label: 'Lenta' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'fast', label: 'Rápida' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSoccerBallSpeed(opt.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                          soccerBallSpeed === opt.id
                            ? 'bg-[#0071e3] text-white'
                            : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {filteredGames.length === 0 ? (
            <div className="bg-white rounded-2xl border border-black/[0.06] py-12 px-6 text-center space-y-2">
              <p className="text-[15px] font-medium text-[#1d1d1f]">Nenhum jogo encontrado</p>
              <p className="text-[13px] text-[#6e6e73]">
                Tente buscar por outro termo ou explore todas as categorias.
              </p>
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="mt-2 inline-flex px-4 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[13px] font-medium text-[#0071e3] transition-colors"
              >
                Limpar busca
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredGames.map((item) => {
                const bgUrl = sanitizeBackgroundUrl(item.spec.backgroundUrl);
                const badge = getCardBadge(item);
                const isExpanded = expandedId === item.id;
                const diffLabel =
                  item.spec.difficulty === 'easy'
                    ? 'Fácil'
                    : item.spec.difficulty === 'hard'
                      ? 'Difícil'
                      : 'Médio';

                return (
                  <div
                    key={item.id}
                    className="group bg-white rounded-2xl border border-black/[0.06] hover:border-[#0071e3]/35 hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all overflow-hidden flex flex-col"
                  >
                    {/* Banner compacto */}
                    <div className="relative h-24 bg-[#e8e8ed] overflow-hidden">
                      {bgUrl && (
                        <div
                          className="absolute inset-0 bg-cover bg-center group-hover:scale-[1.03] transition-transform duration-500"
                          style={{ backgroundImage: `url(${bgUrl})` }}
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-black/5 to-transparent" />

                      {badge && (
                        <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-white/85 backdrop-blur-md text-[11px] font-medium text-[#1d1d1f] shadow-xs">
                          {badge}
                        </span>
                      )}
                    </div>

                    {/* Conteúdo essencial */}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[#1d1d1f] leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-[13px] text-[#6e6e73] mt-0.5 line-clamp-1">
                          {item.subtitle}
                        </p>

                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          aria-expanded={isExpanded}
                          className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors"
                        >
                          <span>Indicação clínica</span>
                          <ChevronDown
                            size={13}
                            className={`transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {isExpanded && (
                          <p className="mt-2 text-[12px] text-[#424245] leading-relaxed bg-[#f5f5f7] rounded-xl px-3 py-2 animate-fadeIn">
                            {item.clinicalIndication}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-black/[0.05] flex items-center justify-between gap-2">
                        <span className="text-[12px] text-[#6e6e73] tabular-nums">
                          {item.spec.targets} alvos · {formatDurationShort(item.spec.duration)} ·{' '}
                          {diffLabel}
                        </span>

                        <button
                          type="button"
                          onClick={() => handleLaunchItem(item)}
                          className="px-4 py-1.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-medium flex items-center gap-1.5 transition-colors shrink-0"
                        >
                          <Play size={12} className="fill-white" />
                          <span>Iniciar</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Rodapé limpo */}
        <div className="bg-white/85 backdrop-blur-xl border-t border-black/[0.06] px-6 py-3 flex items-center justify-between gap-3 text-[12px] text-[#6e6e73] shrink-0">
          <div className="flex items-center gap-2.5">
            <span>
              Exibindo {filteredGames.length} de {tabCounts.ALL} protocolos
            </span>
            {activeTab === 'FEATURED' && searchTerm.trim() === '' && (
              <button
                type="button"
                onClick={() => setActiveTab('ALL')}
                className="font-medium text-[#0071e3] hover:underline"
              >
                Ver todos
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-full hover:bg-black/[0.05] text-[#1d1d1f] font-medium transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
