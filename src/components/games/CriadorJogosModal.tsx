import { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Play,
  X,
  Upload,
  FolderOpen,
  Target,
  Clock,
  Activity,
  Layers,
  Save,
  Trash2,
  Sliders,
  CheckCircle2,
  Footprints,
  Smartphone,
} from 'lucide-react';
import type { GameSpecification } from '../../core/games/engine';
import { DatabaseService } from '../../core/database';
import type { ExerciseEntity } from '../../core/database/types';

export interface CriadorJogosModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunchGame: (spec: GameSpecification) => void;
}

interface ScenarioPreset {
  id: string;
  name: string;
  subtitle: string;
  backgroundUrl: string;
  targetType: 'bubble' | 'fruit' | 'star' | 'gem' | 'orb' | 'butterfly' | 'soccer' | string;
  targetLabel: string;
  defaultMovements: string[];
  themeColor: string;
  description: string;
}

const PRESET_SCENARIOS: ScenarioPreset[] = [
  {
    id: 'soccer',
    name: 'Futebol Terapêutico',
    subtitle: 'Chute a Gol ou Defesa',
    backgroundUrl: '/backgrounds/soccer.svg',
    targetType: 'soccer',
    targetLabel: 'Bola de Futebol',
    defaultMovements: ['right_arm_up'],
    themeColor: 'from-emerald-600 to-teal-700',
    description: 'Estilo projetor e Leap Motion. Paciente pode defender bolas com as mãos ou chutar com os pés.',
  },
  {
    id: 'ocean',
    name: 'Fundo do Mar',
    subtitle: 'Coleta de Bolhas e Pérolas',
    backgroundUrl: '/backgrounds/ocean.svg',
    targetType: 'bubble',
    targetLabel: 'Bolhas Marinhas',
    defaultMovements: ['right_arm_up'],
    themeColor: 'from-cyan-500 to-blue-600',
    description: 'Ambiente subaquático calmo. Estimula movimentos fluidos, amplos e controle respiratório.',
  },
  {
    id: 'forest',
    name: 'Pomar da Natureza',
    subtitle: 'Colheita de Frutas / Maçãs',
    backgroundUrl: '/backgrounds/forest.svg',
    targetType: 'fruit',
    targetLabel: 'Maçãs Vermelhas',
    defaultMovements: ['right_arm_up'],
    themeColor: 'from-emerald-500 to-green-600',
    description: 'Pomar ensolarado. Estimula elevação funcional dos braços simulando colheita em árvore.',
  },
  {
    id: 'space',
    name: 'Odisséia Cósmica',
    subtitle: 'Alcance das Estrelas',
    backgroundUrl: '/backgrounds/space.svg',
    targetType: 'star',
    targetLabel: 'Estrelas Douradas',
    defaultMovements: ['right_arm_up'],
    themeColor: 'from-indigo-500 to-purple-600',
    description: 'Espaço profundo com nebulosas. Estimula foco, velocidade de reação motora e alcance tridimensional.',
  },
  {
    id: 'crystals',
    name: 'Caverna dos Cristais',
    subtitle: 'Coleta de Gemas Preciosas',
    backgroundUrl: '/backgrounds/crystals.svg',
    targetType: 'gem',
    targetLabel: 'Gemas e Cristais',
    defaultMovements: ['right_arm_up'],
    themeColor: 'from-purple-500 to-pink-600',
    description: 'Caverna iluminada por ametistas. Estimula precisão de toque, propriocepção e estabilidade proximal.',
  },
  {
    id: 'sunset',
    name: 'Céu Zen / Pôr do Sol',
    subtitle: 'Orbes de Energia Serena',
    backgroundUrl: '/backgrounds/sunset.svg',
    targetType: 'orb',
    targetLabel: 'Orbes Zen',
    defaultMovements: ['both_arms_up'],
    themeColor: 'from-amber-500 to-rose-600',
    description: 'Cenário crepuscular com montanhas. Estimula amplitude bilateral e redução do estresse motor.',
  },
  {
    id: 'butterfly',
    name: 'Jardim das Borboletas',
    subtitle: 'Toque nas Borboletas',
    backgroundUrl: '/backgrounds/forest.svg',
    targetType: 'butterfly',
    targetLabel: 'Borboletas Mágicas',
    defaultMovements: ['left_arm_up'],
    themeColor: 'from-rose-500 to-orange-500',
    description: 'Jardim botânico vivo. Estimula dissociação de cinturas e alcance dinâmico suave.',
  },
];

/**
 * Modal do Estúdio de Gameterapia.
 * Permite que fisioterapeutas e profissionais de saúde criem jogos terapêuticos
 * personalizados com cenários de domínio público ou imagens próprias da pasta do projeto.
 */
export function CriadorJogosModal({ isOpen, onClose, onLaunchGame }: CriadorJogosModalProps) {
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('ocean');
  const [gameTitle, setGameTitle] = useState<string>('Aventura Submarina');
  const [targetType, setTargetType] = useState<string>('bubble');
  const [posture, setPosture] = useState<'seated' | 'standing'>('seated');
  const [membroAfetado, setMembroAfetado] = useState<'direito' | 'esquerdo' | 'ambos'>('direito');
  const [targetsCount, setTargetsCount] = useState<number>(20);
  const [durationSeconds, setDurationSeconds] = useState<number>(180);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');

  // Configuração de Imagem de Fundo (Cenário)
  const [backgroundUrl, setBackgroundUrl] = useState<string>('/backgrounds/ocean.svg');
  const [cameraOpacity, setCameraOpacity] = useState<number>(0.75); // Opacidade da câmera para mesclar
  const [backgroundOpacity, setBackgroundOpacity] = useState<number>(0.85);

  // Upload local ou caminho manual
  const [customImagePath, setCustomImagePath] = useState<string>('');
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Biblioteca de Jogos Salvos pelo Terapeuta
  const [savedGames, setSavedGames] = useState<ExerciseEntity[]>([]);
  const [activeTab, setActiveTab] = useState<'create' | 'library'>('create');

  // Carrega jogos salvos no IndexedDB
  useEffect(() => {
    if (isOpen) {
      loadSavedGames();
    }
  }, [isOpen]);

  const loadSavedGames = async () => {
    try {
      const db = DatabaseService.getInstance();
      const exercises = await db.getAllExercises();
      const customGames = exercises.filter((e) => e.category === 'GAMIFIED' && e.gameSpec);
      setSavedGames(customGames);
    } catch (err) {
      console.warn('Erro ao carregar jogos salvos:', err);
    }
  };

  if (!isOpen) return null;

  // Ao selecionar um Preset de Cenário
  const handleSelectPreset = (preset: ScenarioPreset) => {
    setSelectedScenarioId(preset.id);
    setIsCustomMode(false);
    setBackgroundUrl(preset.backgroundUrl);
    setTargetType(preset.targetType);
    setGameTitle(`${preset.name} (${preset.subtitle})`);

    // Se selecionar futebol, ajusta a postura para em pé automaticamente
    if (preset.id === 'soccer') {
      setPosture('standing');
    }
  };

  // Alterna a postura entre sentado (braços/mãos) e em pé (pés/chute a gol/celular)
  const handlePostureChange = (newPosture: 'seated' | 'standing') => {
    setPosture(newPosture);
    if (newPosture === 'standing') {
      const soccerPreset = PRESET_SCENARIOS.find((p) => p.id === 'soccer') || PRESET_SCENARIOS[0];
      setSelectedScenarioId(soccerPreset.id);
      setIsCustomMode(false);
      setBackgroundUrl(soccerPreset.backgroundUrl);
      setTargetType('soccer');
      setGameTitle('Futebol Terapêutico (Chute a Gol)');
    } else {
      const oceanPreset = PRESET_SCENARIOS.find((p) => p.id === 'ocean') || PRESET_SCENARIOS[1];
      setSelectedScenarioId(oceanPreset.id);
      setIsCustomMode(false);
      setBackgroundUrl(oceanPreset.backgroundUrl);
      setTargetType(oceanPreset.targetType);
      setGameTitle(`${oceanPreset.name} (${oceanPreset.subtitle})`);
    }
  };

  // Upload direto de imagem do computador do terapeuta
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setBackgroundUrl(result);
      setIsCustomMode(true);
      setSelectedScenarioId('custom');
      setGameTitle(`Jogo Personalizado: ${file.name.replace(/\.[^/.]+$/, '')}`);
    };
    reader.readAsDataURL(file);
  };

  // Caminho inserido manualmente da pasta public/backgrounds/
  const handleApplyCustomPath = () => {
    if (customImagePath.trim()) {
      let path = customImagePath.trim();
      if (!path.startsWith('/') && !path.startsWith('http')) {
        path = `/backgrounds/${path}`;
      }
      setBackgroundUrl(path);
      setIsCustomMode(true);
      setSelectedScenarioId('custom');
    }
  };

  // Movimentos calculados a partir da postura e lateralidade selecionadas
  const getMovements = (): string[] => {
    if (posture === 'standing') {
      if (membroAfetado === 'direito') return ['right_foot_kick'];
      if (membroAfetado === 'esquerdo') return ['left_foot_kick'];
      return ['right_foot_kick', 'left_foot_kick'];
    }
    if (membroAfetado === 'direito') return ['right_arm_up'];
    if (membroAfetado === 'esquerdo') return ['left_arm_up'];
    return ['right_arm_up', 'left_arm_up', 'both_arms_up'];
  };

  // Monta a especificação completa do jogo
  const buildSpecification = (): GameSpecification => {
    const isStanding = posture === 'standing';
    return {
      game: gameTitle || (isStanding ? 'Futebol Terapêutico' : 'Jogo Terapêutico'),
      targets: targetsCount,
      duration: durationSeconds,
      movements: getMovements(),
      difficulty,
      targetType,
      posture: isStanding ? 'standing' : 'sitting',
      bodySegment: isStanding ? 'lower_limbs' : 'upper_limbs',
      scenarioId: selectedScenarioId,
      scenarioName: isCustomMode ? 'Cenário Personalizado' : PRESET_SCENARIOS.find((p) => p.id === selectedScenarioId)?.name,
      backgroundUrl,
      backgroundOpacity,
      cameraOpacity,
      description: isStanding
        ? `Jogo em pé para membros inferiores e chutes a gol com pés, estimulando ${
            membroAfetado === 'direito' ? 'Pé Direito' : membroAfetado === 'esquerdo' ? 'Pé Esquerdo' : 'Chutes Bilaterais Alternados'
          }. Otimizado para câmera do celular e visão computacional leve.`
        : `Jogo criado pelo terapeuta com alvo do tipo ${targetType} e foco em ${
            membroAfetado === 'direito' ? 'Braço Direito' : membroAfetado === 'esquerdo' ? 'Braço Esquerdo' : 'Bilateral'
          }.`,
    };
  };

  // Iniciar jogo imediatamente
  const handleLaunch = () => {
    const spec = buildSpecification();
    onLaunchGame(spec);
    onClose();
  };

  // Salvar jogo no IndexedDB e Iniciar
  const handleSaveAndLaunch = async () => {
    const spec = buildSpecification();
    try {
      const db = DatabaseService.getInstance();
      const targetJoint = posture === 'standing'
        ? (membroAfetado === 'ambos' ? 'Membros Inferiores (Pés Bilateral)' : membroAfetado === 'direito' ? 'Tornozelo/Pé Direito (Chute D)' : 'Tornozelo/Pé Esquerdo (Chute E)')
        : (membroAfetado === 'ambos' ? 'Bilateral' : membroAfetado === 'direito' ? 'Ombro/Punho Direito' : 'Ombro/Punho Esquerdo');

      await db.saveExercise({
        id: `game_custom_${Date.now()}`,
        name: spec.game,
        description: spec.description || 'Jogo criado no Estúdio de Gameterapia',
        category: 'GAMIFIED',
        targetJoint,
        active: true,
        createdAt: Date.now(),
        gameSpec: spec,
      });
      await loadSavedGames();
    } catch (err) {
      console.warn('Erro ao salvar jogo no banco de dados:', err);
    }
    onLaunchGame(spec);
    onClose();
  };

  // Deletar jogo salvo
  const handleDeleteSavedGame = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const db = DatabaseService.getInstance();
      await db.deleteExercise(id);
      await loadSavedGames();
    } catch (err) {
      console.warn('Erro ao deletar jogo:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 relative text-white space-y-6 max-h-[92vh] overflow-y-auto">
        {/* Botão Fechar */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 transition-colors"
        >
          <X size={18} />
        </button>

        {/* Cabeçalho */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25">
            <Sliders size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <span>Estúdio de Gameterapia & Criação de Jogos</span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </h2>
            <p className="text-xs text-slate-400">
              Personalize cenários com imagens de domínio público e alvos biomecânicos adaptados ao paciente
            </p>
          </div>
        </div>

        {/* Abas: Criar Novo Jogo vs. Meus Jogos Salvos */}
        <div className="flex border-b border-slate-800 gap-4 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('create')}
            className={`pb-2.5 px-1 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'create'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Layers size={14} />
            <span>Criar / Configurar Jogo</span>
          </button>
          <button
            onClick={() => setActiveTab('library')}
            className={`pb-2.5 px-1 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'library'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <FolderOpen size={14} />
            <span>Jogos Salvos do Terapeuta ({savedGames.length})</span>
          </button>
        </div>

        {/* CONTEÚDO DA ABA 1: CRIAR JOGO */}
        {activeTab === 'create' && (
          <div className="space-y-6">
            {/* 1. Escolha do Cenário de Gameterapia */}
            <div className="space-y-3">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300 block">
                1. Escolha o Cenário & Tema Terapêutico:
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {PRESET_SCENARIOS.map((preset) => {
                  const isSelected = selectedScenarioId === preset.id && !isCustomMode;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => handleSelectPreset(preset)}
                      className={`relative overflow-hidden rounded-2xl p-3 text-left border transition-all transform hover:scale-[1.02] flex flex-col justify-between h-28 ${
                        isSelected
                          ? 'border-blue-400 bg-blue-950/40 ring-2 ring-blue-500/50 shadow-lg shadow-blue-500/20'
                          : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/60'
                      }`}
                    >
                      {/* Miniatura do Cenário de Fundo */}
                      <div
                        className="absolute inset-0 opacity-30 bg-cover bg-center pointer-events-none"
                        style={{ backgroundImage: `url(${preset.backgroundUrl})` }}
                      />

                      <div className="relative z-10">
                        <span className="text-xs font-black text-white block">
                          {preset.name}
                        </span>
                        <span className="text-[10px] text-slate-300 block leading-tight">
                          {preset.subtitle}
                        </span>
                      </div>

                      <div className="relative z-10 flex items-center justify-between mt-auto">
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-amber-300">
                          {preset.targetLabel}
                        </span>
                        {isSelected && (
                          <CheckCircle2 size={16} className="text-blue-400" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Opção de Cenário Personalizado (Upload de Imagem ou Pasta Local) */}
              <div
                className={`p-4 rounded-2xl border transition-all ${
                  isCustomMode
                    ? 'border-amber-400 bg-amber-950/20 ring-2 ring-amber-500/40'
                    : 'border-slate-800 bg-slate-950/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Upload size={16} className="text-amber-400" />
                    <span className="text-xs font-bold text-white">
                      Cenário com Imagem Própria ou de Domínio Público
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Pasta: <code className="text-amber-300 bg-slate-900 px-1.5 py-0.5 rounded">public/backgrounds/</code>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Botão de Upload de Imagem */}
                  <div>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Upload size={14} className="text-amber-400" />
                      <span>Selecionar Imagem do Computador...</span>
                    </button>
                  </div>

                  {/* Campo de Caminho na Pasta public */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="ex: praia-calma.jpg"
                      value={customImagePath}
                      onChange={(e) => setCustomImagePath(e.target.value)}
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      onClick={handleApplyCustomPath}
                      className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition-colors"
                    >
                      Carregar
                    </button>
                  </div>
                </div>

                {isCustomMode && backgroundUrl && (
                  <div className="mt-3 flex items-center gap-3 bg-slate-900 p-2 rounded-xl border border-slate-800">
                    <img
                      src={backgroundUrl}
                      alt="Preview"
                      className="w-16 h-10 object-cover rounded-lg border border-slate-700"
                    />
                    <div className="text-xs flex-1">
                      <span className="text-emerald-400 font-semibold block">Imagem de Cenário Ativa</span>
                      <span className="text-[10px] text-slate-400 truncate block max-w-md">
                        {backgroundUrl.startsWith('data:') ? 'Imagem carregada via upload' : backgroundUrl}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 2. Configurações Clínicas e Biomecânicas */}
            <div className="space-y-3">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300 block">
                2. Metas Clínicas & Personalização do Exercício:
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Postura do Paciente */}
                <div className="space-y-1 sm:col-span-2 bg-slate-950/70 p-3 rounded-2xl border border-slate-800">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                      <Footprints size={14} className="text-amber-400" />
                      <span>Postura Corporal & Segmento Motor:</span>
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {posture === 'standing' ? '🧍 Em Pé (Membros Inferiores & Pés)' : '🪑 Sentado (Membros Superiores & Mãos)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handlePostureChange('seated')}
                      className={`p-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all border ${
                        posture === 'seated'
                          ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-500/20 ring-1 ring-blue-400'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      <span>🪑 Sentado (Braços & Mãos)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePostureChange('standing')}
                      className={`p-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all border ${
                        posture === 'standing'
                          ? 'bg-emerald-600 text-white border-emerald-400 shadow-md shadow-emerald-500/20 ring-1 ring-emerald-400'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      <Footprints size={14} className="text-amber-300" />
                      <span>🧍 Em Pé (Pés & Chute a Gol)</span>
                    </button>
                  </div>
                </div>

                {/* Guia para Câmera do Celular em Jogos em Pé */}
                {posture === 'standing' && (
                  <div className="sm:col-span-2 p-3.5 bg-gradient-to-r from-emerald-950/60 to-teal-950/50 rounded-2xl border border-emerald-500/40 text-xs space-y-2 shadow-lg shadow-emerald-500/10">
                    <div className="flex items-center gap-2 text-emerald-300 font-bold">
                      <Smartphone size={16} className="text-amber-400" />
                      <span>Guia de Enquadramento para Celular em Pé (Futebol & Chute a Gol):</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      • <strong>Posicionamento do Celular:</strong> Apoie o smartphone na vertical sobre um suporte na altura da cintura/peito, a aproximadamente <strong>1,8m a 2,5m de distância</strong>.
                      <br />
                      • <strong>Enquadramento dos Pés:</strong> Certifique-se de que a câmera captura o paciente da cabeça aos pés e a linha do chão.
                      <br />
                      • <strong>Dinâmica dos Alvos:</strong> As bolas de futebol e alvos surgirão no chão para permitir o chute direto com o pé prescrito.
                    </p>
                  </div>
                )}

                {/* Nome do Jogo */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-400">Título da Sessão / Jogo:</span>
                  <input
                    type="text"
                    value={gameTitle}
                    onChange={(e) => setGameTitle(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                {/* Membro Afetado */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-400">
                    {posture === 'standing' ? 'Membro / Pé de Chute:' : 'Membro a Estimular:'}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMembroAfetado('direito')}
                      className={`py-2 px-1 rounded-xl text-[11px] font-semibold transition-all border text-center ${
                        membroAfetado === 'direito'
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {posture === 'standing' ? 'Pé Direito (D)' : 'Braço Direito'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMembroAfetado('esquerdo')}
                      className={`py-2 px-1 rounded-xl text-[11px] font-semibold transition-all border text-center ${
                        membroAfetado === 'esquerdo'
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {posture === 'standing' ? 'Pé Esquerdo (E)' : 'Braço Esquerdo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMembroAfetado('ambos')}
                      className={`py-2 px-1 rounded-xl text-[11px] font-semibold transition-all border text-center ${
                        membroAfetado === 'ambos'
                          ? 'bg-purple-600 text-white border-purple-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {posture === 'standing' ? 'Ambos os Pés' : 'Bilateral'}
                    </button>
                  </div>
                </div>

                {/* Tipo de Alvo */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-400">Tipo de Alvo Visual:</span>
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="soccer">⚽ Bola de Futebol (Futebol Terapêutico & Projetor)</option>
                    <option value="bubble">🫧 Bolha Marinha (Transparente com Reflexo)</option>
                    <option value="fruit">🍎 Maçã / Fruta (Pomar da Natureza)</option>
                    <option value="star">⭐ Estrela Dourada (Espaço Sideral)</option>
                    <option value="gem">💎 Cristal / Gema (Caverna de Cristais)</option>
                    <option value="butterfly">🦋 Borboleta (Asas Animadas)</option>
                    <option value="orb">🔮 Orbe de Energia Zen</option>
                  </select>
                </div>

                {/* Dificuldade */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-400">Nível de Dificuldade:</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['easy', 'medium', 'hard'] as const).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => setDifficulty(diff)}
                        className={`py-2 rounded-xl text-xs font-semibold capitalize transition-all border ${
                          difficulty === diff
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {diff === 'easy' ? 'Fácil' : diff === 'medium' ? 'Médio' : 'Difícil'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Meta de Alvos */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 flex justify-between">
                    <span>Meta de Alvos:</span>
                    <strong className="text-white">{targetsCount} alvos</strong>
                  </span>
                  <input
                    type="range"
                    min="5"
                    max="50"
                    step="5"
                    value={targetsCount}
                    onChange={(e) => setTargetsCount(Number(e.target.value))}
                    className="w-full accent-blue-500 cursor-pointer"
                  />
                </div>

                {/* Duração em Segundos */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 flex justify-between">
                    <span>Tempo Limite da Sessão:</span>
                    <strong className="text-white">{durationSeconds}s ({Math.round(durationSeconds / 60)} min)</strong>
                  </span>
                  <input
                    type="range"
                    min="30"
                    max="600"
                    step="30"
                    value={durationSeconds}
                    onChange={(e) => setDurationSeconds(Number(e.target.value))}
                    className="w-full accent-blue-500 cursor-pointer"
                  />
                </div>

                {/* Opacidade da Câmera vs Cenário */}
                <div className="space-y-1 sm:col-span-2 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                  <span className="text-xs text-slate-400 flex justify-between">
                    <span className="flex items-center gap-1.5">
                      <Sliders size={12} className="text-blue-400" />
                      <span>Transparência da Câmera (Mesclagem com Cenário):</span>
                    </span>
                    <strong className="text-white">{Math.round(cameraOpacity * 100)}% Câmera / {Math.round((1 - cameraOpacity) * 100)}% Cenário</strong>
                  </span>
                  <input
                    type="range"
                    min="0.3"
                    max="1.0"
                    step="0.05"
                    value={cameraOpacity}
                    onChange={(e) => setCameraOpacity(Number(e.target.value))}
                    className="w-full accent-blue-500 cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-400">
                    Permite ao paciente ver o cenário ao fundo enquanto enxerga seu próprio corpo em tempo real.
                  </p>
                </div>

                {/* Opacidade do Cenário de Fundo */}
                <div className="space-y-1 sm:col-span-2 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                  <span className="text-xs text-slate-400 flex justify-between">
                    <span className="flex items-center gap-1.5">
                      <Sliders size={12} className="text-amber-400" />
                      <span>Intensidade / Brilho do Cenário:</span>
                    </span>
                    <strong className="text-white">{Math.round(backgroundOpacity * 100)}%</strong>
                  </span>
                  <input
                    type="range"
                    min="0.2"
                    max="1.0"
                    step="0.05"
                    value={backgroundOpacity}
                    onChange={(e) => setBackgroundOpacity(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>

                {/* Dica de Hospedagem no PC e Acesso por Celular / Projetor */}
                <div className="sm:col-span-2 p-3 bg-blue-950/40 rounded-xl border border-blue-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="font-bold text-blue-300 flex items-center gap-1.5">
                      <span>📱 Acesso pelo Celular ou Projetor (PC como Servidor Host):</span>
                    </span>
                    <p className="text-[11px] text-slate-300">
                      Conecte o celular na mesma rede Wi-Fi e abra no navegador: <strong className="text-amber-300 font-mono">http://192.168.0.2:5173/</strong>
                    </p>
                  </div>
                  <span className="text-[10px] bg-blue-900/60 text-blue-200 px-2.5 py-1 rounded-lg border border-blue-700/60 whitespace-nowrap">
                    60 FPS Leve
                  </span>
                </div>
              </div>
            </div>

            {/* Ações Finais */}
            <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-800">
              <button
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveAndLaunch}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Save size={14} className="text-blue-400" />
                <span>Salvar na Biblioteca & Jogar</span>
              </button>
              <button
                onClick={handleLaunch}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-blue-500/25 transition-all transform hover:scale-[1.02]"
              >
                <Play size={14} className="fill-white" />
                <span>Jogar Agora</span>
              </button>
            </div>
          </div>
        )}

        {/* CONTEÚDO DA ABA 2: JOGOS SALVOS */}
        {activeTab === 'library' && (
          <div className="space-y-4">
            {savedGames.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-3 bg-slate-950/40 rounded-2xl border border-slate-800">
                <FolderOpen size={40} className="mx-auto text-slate-600" />
                <p className="text-sm">Nenhum jogo customizado salvo ainda.</p>
                <button
                  onClick={() => setActiveTab('create')}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-colors"
                >
                  Criar Primeiro Jogo
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto">
                {savedGames.map((game) => {
                  const spec = game.gameSpec;
                  if (!spec) return null;

                  return (
                    <div
                      key={game.id}
                      className="p-4 bg-slate-950/80 rounded-2xl border border-slate-800 hover:border-blue-500/50 transition-all flex flex-col justify-between space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-sm text-white">{game.name}</h4>
                          <span className="text-[11px] text-slate-400 block mt-0.5">
                            Cenário: {spec.scenarioName || 'Padrão'} | Alvo: {spec.targetType}
                          </span>
                        </div>
                        <button
                          onClick={(e) => handleDeleteSavedGame(game.id, e)}
                          title="Excluir da biblioteca"
                          className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-300">
                        <span className="flex items-center gap-1 font-mono text-amber-300">
                          <Target size={12} />
                          {spec.targets} alvos
                        </span>
                        <span className="flex items-center gap-1 font-mono text-sky-300">
                          <Clock size={12} />
                          {spec.duration}s
                        </span>
                        <span className="flex items-center gap-1 font-mono text-emerald-300">
                          <Activity size={12} />
                          {spec.difficulty || 'médio'}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          onLaunchGame(spec);
                          onClose();
                        }}
                        className="w-full py-2 bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/40 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                      >
                        <Play size={12} className="fill-current" />
                        <span>Iniciar Jogo</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
