import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Brain,
  Play,
  RotateCcw,
  CheckCircle2,
  X,
  Code,
  ShieldCheck,
  Cpu,
} from 'lucide-react';
import { ExerciseGenerator, createGameSpecFromPrescription } from '../../core/ai';
import type { GeneratedExercise, PatientProfile } from '../../core/ai';
import { useAccessibleModal } from '../common/useAccessibleModal';

interface AiPrescriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartExercise?: (exercise: GeneratedExercise) => void;
}

export function AiPrescriptionModal({ isOpen, onClose, onStartExercise }: AiPrescriptionModalProps) {
  const dialogRef = useAccessibleModal(isOpen, onClose);
  const navigate = useNavigate();
  const [generator] = useState(() => new ExerciseGenerator());

  const [condicao, setCondicao] = useState<'AVC' | 'Parkinson'>('AVC');
  const [postura, setPostura] = useState<'sentado' | 'em_pe'>('sentado');
  const [membroAfetado, setMembroAfetado] = useState<'direito' | 'esquerdo' | 'ambos'>('direito');
  const [dificuldade, setDificuldade] = useState<'baixa' | 'media' | 'alta'>('baixa');
  const [duracao, setDuracao] = useState<number>(5);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [generatedResult, setGeneratedResult] = useState<GeneratedExercise | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState<boolean>(true);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    setIsLoading(true);
    try {
      const profile: PatientProfile = {
        condicao,
        postura,
        membroAfetado,
        dificuldade,
        duracao,
      };

      const result = await generator.generateExercise(profile);
      setGeneratedResult(result);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStart = () => {
    if (!generatedResult) return;
    if (onStartExercise) {
      onStartExercise(generatedResult);
    } else {
      const dynamicGameSpec = createGameSpecFromPrescription(generatedResult, {
        condicao,
        postura,
        membroAfetado,
        dificuldade,
        duracao,
      });
      navigate('/game', { state: { dynamicGameSpec, prescribedExercise: generatedResult } });
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Prescrição Clínica Inteligente"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 relative text-white space-y-6 max-h-[92vh] overflow-y-auto focus:outline-none"
      >
        {/* Botão Fechar */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 transition-colors"
        >
          <X size={18} />
        </button>

        {/* Cabeçalho */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center text-white shadow-lg shadow-purple-600/20">
            <Brain size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <span>Prescrição Clínica Inteligente</span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </h2>
            <p className="text-xs text-slate-400">
              Geração de planos terapêuticos motores com estratégia JSON
            </p>
          </div>
        </div>

        {/* Badge Informativo de Código Aberto & Processamento Local */}
        <div className="p-3 bg-slate-950/80 rounded-2xl border border-slate-800 flex items-center justify-between text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-emerald-400" />
            <span className="font-semibold text-emerald-300">100% Open-Source & Privado</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
            <Cpu size={13} className="text-sky-400" />
            <span>Processamento Leve Local</span>
          </div>
        </div>

        {/* Formulário de Perfil de Entrada */}
        <div className="grid grid-cols-2 gap-4">
          {/* Condição */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Condição Clínica:</label>
            <select
              value={condicao}
              onChange={(e) => setCondicao(e.target.value as 'AVC' | 'Parkinson')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
            >
              <option value="AVC">AVC (Acidente Vascular Cerebral)</option>
              <option value="Parkinson">Doença de Parkinson</option>
            </select>
          </div>

          {/* Postura */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Postura do Paciente:</label>
            <select
              value={postura}
              onChange={(e) => setPostura(e.target.value as 'sentado' | 'em_pe')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
            >
              <option value="sentado">🪑 Sentado (Braços & Mãos)</option>
              <option value="em_pe">🧍 Em Pé (Pés & Chute a Gol / Celular)</option>
            </select>
          </div>

          {/* Membro Afetado */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">
              {postura === 'em_pe' ? 'Pé de Chute / Membro Afetado:' : 'Membro Afetado:'}
            </label>
            <select
              value={membroAfetado}
              onChange={(e) => setMembroAfetado(e.target.value as 'direito' | 'esquerdo' | 'ambos')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
            >
              <option value="direito">{postura === 'em_pe' ? 'Pé Direito' : 'Braço Direito'}</option>
              <option value="esquerdo">{postura === 'em_pe' ? 'Pé Esquerdo' : 'Braço Esquerdo'}</option>
              <option value="ambos">{postura === 'em_pe' ? 'Ambos os Pés (Alternado)' : 'Bilateral (Ambos)'}</option>
            </select>
          </div>

          {/* Dificuldade */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Dificuldade:</label>
            <select
              value={dificuldade}
              onChange={(e) => setDificuldade(e.target.value as 'baixa' | 'media' | 'alta')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
            >
              <option value="baixa">Baixa (Iniciante)</option>
              <option value="media">Média (Moderada)</option>
              <option value="alta">Alta (Desafio)</option>
            </select>
          </div>

          {/* Duração */}
          <div className="space-y-1.5 col-span-2 sm:col-span-1">
            <label className="text-xs font-semibold text-slate-300">Duração (minutos):</label>
            <input
              type="number"
              min={1}
              max={30}
              value={duracao}
              onChange={(e) => setDuracao(Math.max(1, parseInt(e.target.value) || 5))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
            />
          </div>
        </div>

        {/* Botão de Disparo */}
        <button
          onClick={handleGenerate}
          disabled={isLoading}
          className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-purple-600/30 flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <>
              <RotateCcw className="w-4 h-4 animate-spin" />
              <span>Processando Prescrição...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Gerar Exercício sob Medida</span>
            </>
          )}
        </button>

        {/* Exibição do Resultado Gerado (JSON) */}
        {generatedResult && (
          <div className="space-y-3 pt-2 border-t border-slate-800 animate-fadeIn">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 size={16} />
                Prescrição Gerada com Sucesso:
              </span>
              <button
                onClick={() => setShowJsonPreview((prev) => !prev)}
                className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
              >
                <Code size={13} />
                <span>{showJsonPreview ? 'Ocultar JSON' : 'Ver JSON'}</span>
              </button>
            </div>

            {/* Card Amigável */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-amber-300">{generatedResult.nome}</h3>
                <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                  Meta: {generatedResult.objetivo} reps/alvos
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="text-slate-500 font-semibold">Movimento:</span>
                <code className="bg-slate-900 px-2 py-0.5 rounded text-sky-300 font-mono text-[11px] border border-slate-800">
                  {generatedResult.movimentos.join(', ')}
                </code>
              </div>
            </div>

            {/* Visualizador de JSON Estrito */}
            {showJsonPreview && (
              <pre className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                {JSON.stringify(
                  {
                    nome: generatedResult.nome,
                    movimentos: generatedResult.movimentos,
                    objetivo: generatedResult.objetivo,
                  },
                  null,
                  2
                )}
              </pre>
            )}

            {/* Ação Iniciar Treino */}
            <button
              onClick={handleStart}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2"
            >
              <Play size={16} />
              <span>Iniciar Exercício Prescrito</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
