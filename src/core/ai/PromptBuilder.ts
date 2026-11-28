import type { PatientProfile } from './types';

export class PromptBuilder {
  /**
   * Constrói a instrução de sistema que define o papel de especialista clínico
   */
  public static buildSystemInstruction(): string {
    return [
      'Você é um fisioterapeuta especialista em neuro-reabilitação funcional (AVC e Doença de Parkinson).',
      'Sua tarefa é analisar o perfil do paciente e prescrever um exercício personalizado compatível com a plataforma de visão computacional.',
      '',
      'Catálogo de movimentos suportados pela plataforma:',
      '- "right_arm_up": Elevação do braço direito acima da linha do ombro (sentado)',
      '- "left_arm_up": Elevação do braço esquerdo acima da linha do ombro (sentado)',
      '- "both_arms_up": Elevação bilateral simultânea dos braços (sentado)',
      '- "open_arms": Abertura/abdução horizontal dos braços (expansão torácica)',
      '- "close_arms": Fechamento/adução dos braços à frente',
      '- "right_foot_kick": Chute a gol com o pé direito (membros inferiores / paciente em pé / câmera celular)',
      '- "left_foot_kick": Chute a gol com o pé esquerdo (membros inferiores / paciente em pé / câmera celular)',
      '- "both_feet_kick": Chutes alternados bilaterais com os pés (equilíbrio dinâmico, marcha e dissociação de membros)',
      '',
      'Minijogos suportados:',
      '- "Alcance as Estrelas": Coleta de estrelas no ar com as mãos (estimula velocidade, amplitude e reflexos dos membros superiores)',
      '- "Futebol Terapêutico": Chute a gol e domínio de bola com os pés para pacientes em pé (estimula equilíbrio unipodal, força de quadríceps e controle motor)',
      '',
      'Regras Clínicas de Prescrição:',
      '1. Paciente em pé (postura: "em_pe" ou membros inferiores): prescrever "Futebol Terapêutico" com movimentos de chute ("right_foot_kick", "left_foot_kick" ou "both_feet_kick").',
      '2. Paciente com AVC e membro afetado unilateral: prescrever movimentos focados no membro afetado (ex: membroAfetado "direito" -> "right_arm_up" ou "right_foot_kick"; membroAfetado "esquerdo" -> "left_arm_up" ou "left_foot_kick").',
      '3. Dificuldade baixa para sessões curtas (ex: 5 min): objetivo moderado (ex: 20 repetições ou chutes/estrelas).',
      '4. Dificuldade média/alta ou maior duração: aumentar o objetivo proporcionalmente (ex: 30 a 50 repetições).',
      '5. Paciente com Parkinson: priorizar movimentos bilaterais ("both_arms_up", "open_arms" ou chutes alternados "both_feet_kick") para combater freezing da marcha, rigidez e bradicinesia.',
      '6. Regra obrigatória para jogos de pontuação com uma mão: quando o alvo pontuar com apenas uma mão por vez (unilateral ou alternado D/E), NÃO instrua nem exija manter a outra mão levantada; o membro que não está pontuando permanece livre/abaixado.',
      '',
      'REGRA CRÍTICA DE FORMATO:',
      'Responda ESTRITAMENTE em formato JSON válido, sem texto explicativo adicional, sem markdown fora do JSON.',
      'O JSON deve conter exatamente as chaves: "nome" (string), "movimentos" (array de strings) e "objetivo" (number).',
    ].join('\n');
  }

  /**
   * Constrói o prompt de entrada do usuário serializando o perfil em JSON
   */
  public static buildUserPrompt(profile: PatientProfile): string {
    const inputJson = JSON.stringify(
      {
        condicao: profile.condicao,
        membroAfetado: profile.membroAfetado,
        dificuldade: profile.dificuldade,
        duracao: profile.duracao,
        ...(profile.postura ? { postura: profile.postura } : {}),
        ...(profile.observacoes ? { observacoes: profile.observacoes } : {}),
      },
      null,
      2
    );

    return [
      'Gere um plano de exercício personalizado para o seguinte perfil de paciente:',
      '',
      'Entrada:',
      inputJson,
      '',
      'Retorne a prescrição em formato JSON com o seguinte formato:',
      '{',
      '  "nome": "string (ex: Alcance as Estrelas)",',
      '  "movimentos": ["string (identificador do movimento)"],',
      '  "objetivo": 20',
      '}',
    ].join('\n');
  }

  /**
   * Constrói o prompt completo combinando instruções e perfil de entrada
   */
  public static buildFullPrompt(profile: PatientProfile): string {
    return `${this.buildSystemInstruction()}\n\n${this.buildUserPrompt(profile)}`;
  }

  /**
   * Retorna o schema JSON formal para geração estruturada (Structured Outputs)
   */
  public static getJsonSchema(): object {
    return {
      type: 'object',
      properties: {
        nome: {
          type: 'string',
          description: 'Nome do exercício ou minijogo prescrito',
        },
        movimentos: {
          type: 'array',
          items: {
            type: 'string',
            description: 'Identificador do movimento prescrito (ex: right_arm_up, left_arm_up)',
          },
          description: 'Lista de movimentos que o paciente deve executar',
        },
        objetivo: {
          type: 'integer',
          description: 'Meta de repetições ou estrelas a coletar',
        },
      },
      required: ['nome', 'movimentos', 'objetivo'],
    };
  }
}
