import { useState, useMemo } from 'react';
import {
  Play,
  X,
  Search,
  Target,
  Clock,
  Layers,
  Activity,
  HeartPulse,
} from 'lucide-react';
import { CATALOGO_JOGOS_TERAPEUTICOS } from '../../core/games/catalog';
import type { CatalogGameItem, ClinicalCategory } from '../../core/games/catalog';
import type { GameSpecification } from '../../core/games/engine';

export interface CatalogoJogosModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunchGame: (spec: GameSpecification) => void;
}

export function CatalogoJogosModal({ isOpen, onClose, onLaunchGame }: CatalogoJogosModalProps) {
  const [activeCategory, setActiveCategory] = useState<ClinicalCategory>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const filteredGames = useMemo(() => {
    return CATALOGO_JOGOS_TERAPEUTICOS.filter((item) => {
      const matchesCategory =
        activeCategory === 'ALL' ? true : item.category === activeCategory;
      const matchesSearch =
        searchTerm.trim() === ''
          ? true
          : item.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.subtitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.clinicalIndication.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.tag.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, searchTerm]);

  if (!isOpen) return null;

  const getTargetIcon = (type?: string) => {
    switch (type) {
      case 'soccer':
        return '⚽';
      case 'fruit':
        return '🍎';
      case 'bubble':
        return '🫧';
      case 'star':
        return '⭐';
      case 'gem':
        return '💎';
      case 'butterfly':
        return '🦋';
      default:
        return '🔮';
    }
  };

  const getTagColor = (tag: CatalogGameItem['tag']) => {
    switch (tag) {
      case 'AVC':
        return 'bg-purple-500/20 text-purple-300 border-purple-500/30';
      case 'Parkinson':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
      case 'Projetor':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
      case 'Equilíbrio':
        return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
      case 'Neuroplasticidade':
        return 'bg-rose-500/20 text-rose-300 border-rose-500/30';
      case 'Coordenação':
        return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn">
      <div className="w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 relative text-white space-y-6 max-h-[92vh] overflow-y-auto">
        {/* Botão Fechar */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 transition-colors"
        >
          <X size={18} />
        </button>

        {/* Cabeçalho */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-rose-600 flex items-center justify-center text-white shadow-lg shadow-rose-600/25">
            <HeartPulse size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <span>Catálogo Clínico de Gameterapia</span>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                11 Jogos Prontos
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Protocolos validados para AVC, Parkinson, reabilitação de marcha com projetores e amplitude motora
            </p>
          </div>
        </div>

        {/* Barra de Busca e Filtros de Categoria */}
        <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
          {/* Busca Rápida */}
          <div className="relative w-full sm:w-72">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Buscar por patologia, membro ou jogo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Filtros em Pílulas */}
          <div className="flex flex-wrap gap-1.5 text-xs font-semibold w-full sm:w-auto">
            <button
              onClick={() => setActiveCategory('ALL')}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                activeCategory === 'ALL'
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              Todos (11)
            </button>
            <button
              onClick={() => setActiveCategory('SOCCER_PROJECTOR')}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                activeCategory === 'SOCCER_PROJECTOR'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              ⚽ Futebol & Projetor (3)
            </button>
            <button
              onClick={() => setActiveCategory('AVC_UPPER')}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                activeCategory === 'AVC_UPPER'
                  ? 'bg-purple-500 text-white border-purple-400 font-bold'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              🧠 AVC / Membro Superior (4)
            </button>
            <button
              onClick={() => setActiveCategory('PARKINSON')}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                activeCategory === 'PARKINSON'
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              🌊 Parkinson / Tremores (2)
            </button>
            <button
              onClick={() => setActiveCategory('FINE_MOTOR')}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                activeCategory === 'FINE_MOTOR'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-bold'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              💎 Precisão & Postura (2)
            </button>
          </div>
        </div>

        {/* Grade de Jogos */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[60vh] overflow-y-auto pr-1">
          {filteredGames.map((item) => (
            <div
              key={item.id}
              className="group relative bg-slate-950/80 rounded-2xl border border-slate-800 hover:border-amber-500/50 transition-all p-4 flex flex-col justify-between overflow-hidden shadow-lg hover:shadow-amber-500/10 space-y-3"
            >
              {/* Miniatura do Cenário no Topo */}
              <div className="relative h-28 rounded-xl overflow-hidden bg-slate-900 border border-slate-800/80 flex items-center justify-center">
                {item.spec.backgroundUrl && (
                  <div
                    className="absolute inset-0 bg-cover bg-center opacity-65 group-hover:scale-105 transition-transform duration-500"
                    style={{ backgroundImage: `url(${item.spec.backgroundUrl})` }}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />

                {/* Ícone Grande do Alvo Animado */}
                <div className="relative z-10 text-3xl filter drop-shadow-lg">
                  {getTargetIcon(item.spec.targetType)}
                </div>

                {/* Tag de Patologia / Foco Clínico */}
                <span
                  className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2 py-0.5 rounded-full border backdrop-blur-md z-10 ${getTagColor(
                    item.tag
                  )}`}
                >
                  {item.tag}
                </span>

                {/* Cenário */}
                <span className="absolute bottom-2 left-2.5 text-[10px] font-medium text-slate-300 z-10 flex items-center gap-1">
                  <Layers size={10} className="text-amber-400" />
                  {item.spec.scenarioName || 'Cenário'}
                </span>
              </div>

              {/* Título e Subtítulo */}
              <div>
                <h3 className="font-bold text-sm text-white group-hover:text-amber-300 transition-colors leading-tight">
                  {item.title}
                </h3>
                <span className="text-[11px] text-slate-400 block mt-0.5 leading-snug">
                  {item.subtitle}
                </span>
                <p className="text-[10px] text-slate-400/90 mt-2 line-clamp-2 leading-relaxed bg-slate-900/60 p-2 rounded-lg border border-slate-800/60">
                  {item.clinicalIndication}
                </p>
              </div>

              {/* Informações de Alvos, Tempo e Botão */}
              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-[11px] text-slate-300 font-mono">
                  <span className="flex items-center gap-0.5 text-amber-300">
                    <Target size={11} />
                    {item.spec.targets}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-0.5 text-sky-300">
                    <Clock size={11} />
                    {item.spec.duration}s
                  </span>
                  <span>•</span>
                  <span className="capitalize text-emerald-300">
                    {item.spec.difficulty === 'easy' ? 'fácil' : item.spec.difficulty === 'hard' ? 'difícil' : 'médio'}
                  </span>
                </div>

                <button
                  onClick={() => {
                    onLaunchGame(item.spec);
                    onClose();
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md shadow-orange-500/20 transition-all transform hover:scale-105 active:scale-95"
                >
                  <Play size={11} className="fill-slate-950" />
                  <span>Jogar</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Rodapé com Dica de Rede e Projetores */}
        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Activity size={14} className="text-amber-400" />
            <span>Todos os 11 jogos rodam nativamente a 60 FPS sem exigir GPU dedicada.</span>
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 transition-colors font-semibold"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
