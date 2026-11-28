import { describe, it, expect } from 'vitest';
import { PromptBuilder } from './PromptBuilder';
import { ExerciseGenerator, createGameSpecFromPrescription } from './ExerciseGenerator';
import type { PatientProfile } from './types';

describe('Módulo de Integração com IA (Prescrição de Exercícios)', () => {
  describe('PromptBuilder', () => {
    it('deve construir o prompt do usuário contendo o JSON do perfil', () => {
      const profile: PatientProfile = {
        condicao: 'AVC',
        membroAfetado: 'direito',
        dificuldade: 'baixa',
        duracao: 5,
      };

      const userPrompt = PromptBuilder.buildUserPrompt(profile);
      expect(userPrompt).toContain('"condicao": "AVC"');
      expect(userPrompt).toContain('"membroAfetado": "direito"');
      expect(userPrompt).toContain('"dificuldade": "baixa"');
      expect(userPrompt).toContain('"duracao": 5');
    });

    it('deve fornecer instrução de sistema que exige estritamente JSON', () => {
      const systemInstruction = PromptBuilder.buildSystemInstruction();
      expect(systemInstruction).toContain('JSON');
      expect(systemInstruction).toContain('right_arm_up');
      expect(systemInstruction).toContain('left_arm_up');
      expect(systemInstruction).toContain('both_arms_up');
      expect(systemInstruction).toContain('NÃO instrua nem exija manter a outra mão levantada');
    });

    it('deve gerar JSON Schema válido para structured outputs', () => {
      const schema = PromptBuilder.getJsonSchema() as { required: string[] };
      expect(schema.required).toContain('nome');
      expect(schema.required).toContain('movimentos');
      expect(schema.required).toContain('objetivo');
    });
  });

  describe('ExerciseGenerator', () => {
    const generator = new ExerciseGenerator();

    it('deve atender com precisão o caso de uso especificado pelo usuário', async () => {
      const input: PatientProfile = {
        condicao: 'AVC',
        membroAfetado: 'direito',
        dificuldade: 'baixa',
        duracao: 5,
      };

      const output = await generator.generateExercise(input);

      expect(output).toEqual({
        nome: 'Alcance as Estrelas',
        movimentos: ['right_arm_up'],
        objetivo: 20,
        descricao: expect.any(String),
        tempoMinutos: 5,
      });

      // Validação das chaves requeridas pelo usuário
      expect(output.nome).toBe('Alcance as Estrelas');
      expect(output.movimentos).toEqual(['right_arm_up']);
      expect(output.objetivo).toBe(20);
    });

    it('deve fazer parse correto de respostas JSON com ou sem markdown', () => {
      const rawPlain = JSON.stringify({
        nome: 'Alcance as Estrelas',
        movimentos: ['right_arm_up'],
        objetivo: 20,
      });

      const parsedPlain = generator.parseResponse(rawPlain);
      expect(parsedPlain.nome).toBe('Alcance as Estrelas');
      expect(parsedPlain.movimentos).toEqual(['right_arm_up']);
      expect(parsedPlain.objetivo).toBe(20);

      // Com Markdown code block ```json ... ```
      const rawMarkdown = `\`\`\`json
{
  "nome": "Alcance as Estrelas",
  "movimentos": ["right_arm_up"],
  "objetivo": 20
}
\`\`\``;

      const parsedMarkdown = generator.parseResponse(rawMarkdown);
      expect(parsedMarkdown.nome).toBe('Alcance as Estrelas');
      expect(parsedMarkdown.movimentos).toEqual(['right_arm_up']);
      expect(parsedMarkdown.objetivo).toBe(20);
    });

    it('deve lançar erro explicativo para respostas mal formatadas', () => {
      expect(() => generator.parseResponse('texto sem json')).toThrow();
      expect(() => generator.parseResponse('{"nome": "Incompleto"}')).toThrow();
    });

    it('deve adaptar movimentos para membro esquerdo afetado em AVC', async () => {
      const inputLeft: PatientProfile = {
        condicao: 'AVC',
        membroAfetado: 'esquerdo',
        dificuldade: 'baixa',
        duracao: 5,
      };

      const output = await generator.generateExercise(inputLeft);
      expect(output.movimentos).toContain('left_arm_up');
      expect(output.objetivo).toBe(20);
    });

    it('deve adaptar movimentos bilaterais para paciente com Parkinson', async () => {
      const inputParkinson: PatientProfile = {
        condicao: 'Parkinson',
        membroAfetado: 'ambos',
        dificuldade: 'media',
        duracao: 5,
      };

      const output = await generator.generateExercise(inputParkinson);
      expect(output.movimentos).toContain('both_arms_up');
      expect(output.movimentos).toContain('open_arms');
      expect(output.objetivo).toBe(30); // 5 min x 6 = 30 reps (dificuldade média)
    });

    it('deve gerar jogo de futebol terapêutico com chute para paciente em pé', async () => {
      const inputStandingRight: PatientProfile = {
        condicao: 'AVC',
        membroAfetado: 'direito',
        dificuldade: 'baixa',
        duracao: 5,
        postura: 'em_pe',
      };

      const output = await generator.generateExercise(inputStandingRight);
      expect(output.nome).toBe('Futebol Terapêutico');
      expect(output.movimentos).toEqual(['right_foot_kick']);
      expect(output.objetivo).toBe(20);

      const inputStandingLeft: PatientProfile = {
        condicao: 'AVC',
        membroAfetado: 'esquerdo',
        dificuldade: 'media',
        duracao: 5,
        postura: 'em_pe',
      };

      const outputLeft = await generator.generateExercise(inputStandingLeft);
      expect(outputLeft.nome).toBe('Futebol Terapêutico');
      expect(outputLeft.movimentos).toEqual(['left_foot_kick']);
      expect(outputLeft.objetivo).toBe(30);

      const inputStandingBilateral: PatientProfile = {
        condicao: 'Parkinson',
        membroAfetado: 'ambos',
        dificuldade: 'baixa',
        duracao: 5,
        postura: 'em_pe',
      };

      const outputBilateral = await generator.generateExercise(inputStandingBilateral);
      expect(outputBilateral.nome).toBe('Futebol Terapêutico');
      expect(outputBilateral.movimentos).toEqual(['both_feet_kick']);
    });

    it('deve converter prescrição gerada em GameSpecification executável pelo GameRuntime', () => {
      const upperSpec = createGameSpecFromPrescription(
        {
          nome: 'Alcance as Estrelas',
          movimentos: ['right_arm_up'],
          objetivo: 20,
          tempoMinutos: 5,
          descricao: 'Treino de membro superior direito',
        },
        { postura: 'sentado', dificuldade: 'baixa', duracao: 5 }
      );

      expect(upperSpec.game).toBe('Alcance as Estrelas');
      expect(upperSpec.targets).toBe(20);
      expect(upperSpec.duration).toBe(300);
      expect(upperSpec.bodySegment).toBe('upper_limbs');
      expect(upperSpec.targetType).toBe('star');

      const lowerSpec = createGameSpecFromPrescription(
        {
          nome: 'Futebol Terapêutico',
          movimentos: ['left_foot_kick'],
          objetivo: 30,
          tempoMinutos: 4,
        },
        { postura: 'em_pe', dificuldade: 'alta', duracao: 4 }
      );

      expect(lowerSpec.bodySegment).toBe('lower_limbs');
      expect(lowerSpec.targetType).toBe('soccer');
      expect(lowerSpec.difficulty).toBe('hard');
      expect(lowerSpec.duration).toBe(240);
    });
  });
});
