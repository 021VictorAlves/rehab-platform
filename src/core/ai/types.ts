export type ConditionType = 'AVC' | 'Parkinson' | string;
export type AffectedLimb = 'direito' | 'esquerdo' | 'ambos' | 'nenhum' | 'perna_direita' | 'perna_esquerda' | 'pernas' | string;
export type DifficultyLevel = 'baixa' | 'media' | 'alta' | string;
export type PatientPosture = 'em_pe' | 'sentado' | 'standing' | 'sitting' | string;

export interface PatientProfile {
  condicao: ConditionType;
  membroAfetado: AffectedLimb;
  dificuldade: DifficultyLevel;
  duracao: number; // Duração sugerida em minutos
  postura?: PatientPosture; // 'em_pe' (futebol, chutes, pernas, câmera do celular) ou 'sentado' (braços, mãos)
  observacoes?: string;
}

export interface GeneratedExercise {
  nome: string;
  movimentos: string[];
  objetivo: number;
  descricao?: string;
  tempoMinutos?: number;
  instrucoes?: string[];
}

export interface ExerciseGeneratorConfig {
  apiKey?: string;
  model?: string;
  temperature?: number;
  useFallbackOnOffline?: boolean;
}
