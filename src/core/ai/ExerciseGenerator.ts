import { PromptBuilder } from './PromptBuilder';
import type { GameSpecification } from '../games/engine/types';
import type { ExerciseGeneratorConfig, GeneratedExercise, PatientProfile } from './types';

/**
 * Converte uma prescrição gerada (JSON clínico) em uma GameSpecification executável pelo GameRuntime.
 */
export function createGameSpecFromPrescription(
  exercise: GeneratedExercise,
  profile?: Partial<PatientProfile>
): GameSpecification {
  const movements =
    Array.isArray(exercise.movimentos) && exercise.movimentos.length > 0
      ? exercise.movimentos
      : ['right_arm_up'];
  const lowered = movements.map((m) => m.toLowerCase());

  const isLower =
    profile?.postura === 'em_pe' ||
    profile?.postura === 'standing' ||
    lowered.some(
      (m) =>
        m.includes('foot') ||
        m.includes('feet') ||
        m.includes('kick') ||
        m.includes('leg') ||
        m.includes('chute') ||
        m.endsWith('_pe')
    ) ||
    exercise.nome.toLowerCase().includes('futebol');

  const rawDiff = (profile?.dificuldade ?? '').toLowerCase();
  const difficulty: 'easy' | 'medium' | 'hard' =
    rawDiff === 'baixa' || rawDiff === 'baixo' || rawDiff === 'low' || rawDiff === 'easy'
      ? 'easy'
      : rawDiff === 'alta' || rawDiff === 'alto' || rawDiff === 'high' || rawDiff === 'hard'
        ? 'hard'
        : 'medium';

  const targets = Math.max(5, Math.round(exercise.objetivo || 20));
  const durationMinutes = exercise.tempoMinutos ?? profile?.duracao ?? 5;
  const duration = Math.max(30, Math.round(durationMinutes * 60));

  return {
    game: exercise.nome,
    targets,
    duration,
    movements,
    difficulty,
    posture: isLower ? 'em_pe' : 'sentado',
    bodySegment: isLower ? 'lower_limbs' : 'upper_limbs',
    targetType: isLower ? 'soccer' : 'star',
    scenarioId: isLower ? 'soccer' : 'space',
    scenarioName: isLower ? 'Campo de Futebol Terapêutico' : 'Nebulosa Espacial',
    backgroundUrl: isLower ? '/backgrounds/soccer-kick.svg' : '/backgrounds/space-nebula.svg',
    backgroundOpacity: 0.85,
    cameraOpacity: 0.78,
    description: exercise.descricao,
    ...(isLower ? { ballMotionMode: 'static' as const, ballSpeed: 'normal' as const } : {}),
  };
}

export class ExerciseGenerator {
  private apiKey: string | undefined;
  private model: string;
  private temperature: number;
  private useFallbackOnOffline: boolean;

  constructor(config?: ExerciseGeneratorConfig) {
    this.apiKey =
      config?.apiKey ||
      (typeof process !== 'undefined' && process.env ? process.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY : undefined);
    this.model = config?.model || 'gemini-2.5-flash';
    this.temperature = config?.temperature ?? 0.2;
    this.useFallbackOnOffline = config?.useFallbackOnOffline ?? true;
  }

  public setApiKey(apiKey: string): void {
    this.apiKey = apiKey;
  }

  public getApiKey(): string | undefined {
    return this.apiKey;
  }

  /**
   * Recebe o perfil do paciente e gera o exercício personalizado
   * Utiliza estratégia baseada em JSON com fallback clínico determinístico
   */
  public async generateExercise(profile: PatientProfile): Promise<GeneratedExercise> {
    // 1. Se houver chave de API configurada, tenta chamada com IA
    if (this.apiKey) {
      try {
        const generated = await this.callAiApi(profile);
        if (generated) return generated;
      } catch (err) {
        console.warn('[ExerciseGenerator] Falha ao chamar API de IA, utilizando fallback clínico:', err);
        if (!this.useFallbackOnOffline) {
          throw err;
        }
      }
    }

    // 2. Estratégia de Fallback Baseada em Regras Clínicas Determinísticas (JSON)
    return this.generateOfflineExercise(profile);
  }

  /**
   * Chamada da API de IA com estratégia JSON estruturada
   */
  private async callAiApi(profile: PatientProfile): Promise<GeneratedExercise | null> {
    if (!this.apiKey) return null;

    try {
      // Import dinâmico do SDK para compatibilidade web e node
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey: this.apiKey });

      const prompt = PromptBuilder.buildFullPrompt(profile);

      // Chamada estruturada solicitando JSON
      const response = await ai.models.generateContent({
        model: this.model,
        contents: prompt,
        config: {
          temperature: this.temperature,
          responseMimeType: 'application/json',
          responseSchema: PromptBuilder.getJsonSchema(),
        },
      });

      const responseText = response.text;
      if (!responseText) {
        throw new Error('Resposta vazia da API de IA.');
      }

      return this.parseResponse(responseText);
    } catch (err) {
      console.warn('[ExerciseGenerator] Erro no SDK @google/genai:', err);
      throw err;
    }
  }

  /**
   * Extrai e valida a saída JSON gerada pela IA, removendo blocos markdown se existirem
   */
  public parseResponse(rawResponse: string): GeneratedExercise {
    let cleanText = rawResponse.trim();

    // Remove blocos de código markdown (```json ... ```) se presentes
    if (cleanText.startsWith('```')) {
      cleanText = cleanText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    }

    // Isola o trecho JSON entre chaves
    const firstBrace = cleanText.indexOf('{');
    const lastBrace = cleanText.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace >= firstBrace) {
      cleanText = cleanText.substring(firstBrace, lastBrace + 1);
    }

    try {
      const parsed = JSON.parse(cleanText) as Partial<GeneratedExercise>;

      if (!parsed.nome || typeof parsed.nome !== 'string') {
        throw new Error('Campo "nome" ausente ou inválido no JSON retornado.');
      }
      if (!parsed.movimentos || !Array.isArray(parsed.movimentos) || parsed.movimentos.length === 0) {
        throw new Error('Campo "movimentos" ausente ou não é um array válido.');
      }
      if (typeof parsed.objetivo !== 'number' || isNaN(parsed.objetivo)) {
        throw new Error('Campo "objetivo" ausente ou não é numérico.');
      }

      return {
        nome: parsed.nome,
        movimentos: parsed.movimentos.map((m) => String(m)),
        objetivo: Math.round(parsed.objetivo),
        descricao: parsed.descricao,
        tempoMinutos: parsed.tempoMinutos,
      };
    } catch (err) {
      throw new Error(`Erro ao fazer parse do JSON retornado pela IA: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Motor de Regras Clínicas Baseado em JSON (Garante que os requisitos do usuário sejam atendidos
   * com precisão médica mesmo sem conexão à internet ou chave de API)
   */
  public generateOfflineExercise(profile: PatientProfile): GeneratedExercise {
    const isAvc = profile.condicao.toUpperCase().includes('AVC') || profile.condicao.toUpperCase().includes('STROKE');
    const isParkinson = profile.condicao.toUpperCase().includes('PARKINSON');

    const affected = profile.membroAfetado.toLowerCase();
    const diff = profile.dificuldade.toLowerCase();
    const duration = profile.duracao || 5;
    const isStanding =
      profile.postura === 'em_pe' ||
      profile.postura === 'standing' ||
      affected.includes('perna') ||
      affected.includes('pe') ||
      affected.includes('foot') ||
      affected.includes('leg') ||
      (profile.observacoes && (profile.observacoes.toLowerCase().includes('pé') || profile.observacoes.toLowerCase().includes('chute') || profile.observacoes.toLowerCase().includes('futebol')));

    // 1. Definição do Movimento Primário e Nome do Exercício
    let nome = isStanding ? 'Futebol Terapêutico' : 'Alcance as Estrelas';
    const movimentos: string[] = [];

    if (isStanding) {
      if (affected.includes('direito') || affected === 'right') {
        movimentos.push('right_foot_kick');
      } else if (affected.includes('esquerdo') || affected === 'left') {
        movimentos.push('left_foot_kick');
      } else {
        movimentos.push('both_feet_kick');
      }
    } else if (isAvc) {
      if (affected === 'direito' || affected === 'right') {
        nome = 'Alcance as Estrelas';
        movimentos.push('right_arm_up');
      } else if (affected === 'esquerdo' || affected === 'left') {
        nome = 'Alcance as Estrelas';
        movimentos.push('left_arm_up');
      } else {
        nome = 'Elevação e Alcance Bilateral';
        movimentos.push('both_arms_up');
      }
    } else if (isParkinson) {
      nome = 'Expansão Postural e Alcance';
      movimentos.push('both_arms_up', 'open_arms');
    } else {
      if (affected === 'direito') {
        movimentos.push('right_arm_up');
      } else if (affected === 'esquerdo') {
        movimentos.push('left_arm_up');
      } else {
        movimentos.push('both_arms_up');
      }
    }

    // 2. Cálculo do Objetivo (Meta de repetições / estrelas) baseado na dificuldade e duração
    let objetivo = 20;

    if (diff === 'baixa' || diff === 'baixo' || diff === 'low') {
      objetivo = Math.round(duration * 4); // 5 min -> 20 repetições
      if (objetivo < 15) objetivo = 15;
    } else if (diff === 'media' || diff === 'medio' || diff === 'medium') {
      objetivo = Math.round(duration * 6); // 5 min -> 30 repetições
    } else if (diff === 'alta' || diff === 'alto' || diff === 'high') {
      objetivo = Math.round(duration * 8); // 5 min -> 40 repetições
    }

    return {
      nome,
      movimentos,
      objetivo,
      descricao: `Exercício personalizado para reabilitação de ${profile.condicao} focado no membro ${profile.membroAfetado}.`,
      tempoMinutos: duration,
    };
  }
}
