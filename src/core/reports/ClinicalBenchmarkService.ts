import type { PatientSex } from '../patients/PatientProfileService';

export interface NormativeProfileRange {
  perTargetMinSec: number;
  perTargetTypicalSec: number;
  perTargetMaxSec: number;
  totalMinSec: number;
  totalTypicalSec: number;
  totalMaxSec: number;
}

export interface NormativeSexExpectations {
  healthy: NormativeProfileRange;
  parkinson: NormativeProfileRange;
  stroke: NormativeProfileRange;
}

export type FunctionalPaceBand =
  | 'healthy_range'
  | 'transition_mild'
  | 'parkinson_range'
  | 'stroke_range'
  | 'severe_slowing'
  | 'insufficient_data';

export interface BenchmarkGameInput {
  gameName: string;
  totalTargets: number;
  targetsHit: number;
  actualDurationSec: number;
  patientSex?: PatientSex;
  patientCondition?: string;
  bodySegment?: string;
  mechanic?: string;
  holdDurationMs?: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  ballMotionMode?: 'static' | 'moving';
}

export interface NormativeTimeComparison {
  referenceSex: PatientSex;
  sexUsedLabel: string;
  selectedExpectations: NormativeSexExpectations;
  bySex: {
    male: NormativeSexExpectations;
    female: NormativeSexExpectations;
  };
  totalTargets: number;
  targetsHit: number;
  actualDurationSec: number;
  patientSecPerTarget: number | null;
  patientProjectedTotalSec: number | null;
  isProjected: boolean;
  percentSlowerThanHealthy: number | null;
  functionalBand: FunctionalPaceBand;
  bandLabel: string;
  clinicalGuidance: string;
  protocolContextLabel: string;
  scientificBasis: string;
}

interface TripleRange {
  min: number;
  typical: number;
  max: number;
}

const UPPER_BASE: Record<'male' | 'female', Record<'healthy' | 'parkinson' | 'stroke', TripleRange>> = {
  male: {
    healthy: { min: 1.05, typical: 1.35, max: 1.7 },
    parkinson: { min: 1.75, typical: 2.25, max: 2.9 },
    stroke: { min: 2.2, typical: 2.95, max: 3.95 },
  },
  female: {
    healthy: { min: 1.15, typical: 1.48, max: 1.85 },
    parkinson: { min: 1.9, typical: 2.45, max: 3.15 },
    stroke: { min: 2.4, typical: 3.2, max: 4.3 },
  },
};

const LOWER_BASE: Record<'male' | 'female', Record<'healthy' | 'parkinson' | 'stroke', TripleRange>> = {
  male: {
    healthy: { min: 1.35, typical: 1.75, max: 2.2 },
    parkinson: { min: 2.2, typical: 2.8, max: 3.6 },
    stroke: { min: 2.85, typical: 3.75, max: 4.95 },
  },
  female: {
    healthy: { min: 1.5, typical: 1.92, max: 2.4 },
    parkinson: { min: 2.4, typical: 3.05, max: 3.95 },
    stroke: { min: 3.1, typical: 4.1, max: 5.4 },
  },
};

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function normalizeSegment(bodySegment?: string): 'upper' | 'lower' | 'full_body' {
  const s = (bodySegment ?? '').toLowerCase();
  if (s.includes('lower') || s.includes('perna') || s.includes('foot')) return 'lower';
  if (s.includes('full') || s.includes('misto')) return 'full_body';
  return 'upper';
}

function segmentLabelPt(segment: 'upper' | 'lower' | 'full_body'): string {
  if (segment === 'lower') return 'Membros inferiores';
  if (segment === 'full_body') return 'Corpo inteiro';
  return 'Membros superiores';
}

function mechanicLabelPt(mechanic?: string): string {
  switch (mechanic) {
    case 'hold':
      return 'Sustentação isométrica';
    case 'trace':
      return 'Trajeto guiado';
    case 'go_nogo':
      return 'Inibição cognitivo-motora (Go/No-Go)';
    default:
      return 'Alcance direto';
  }
}

function buildExpectationsForSex(
  sex: 'male' | 'female',
  input: BenchmarkGameInput,
  totalTargets: number
): NormativeSexExpectations {
  const segment = normalizeSegment(input.bodySegment);
  const segMultiplier = segment === 'full_body' ? 1.15 : 1.0;
  const source = segment === 'lower' ? LOWER_BASE[sex] : UPPER_BASE[sex];
  const diffMul =
    input.difficulty === 'easy' ? 0.92 : input.difficulty === 'hard' ? 1.12 : 1.0;

  const mechanic = input.mechanic ?? 'reach';
  const traceMul = mechanic === 'trace' ? 1.55 : 1.0;
  const ballExtra = input.ballMotionMode === 'moving' ? 0.35 : 0;
  const holdSec = mechanic === 'hold' ? Math.max(0.5, (input.holdDurationMs ?? 1500) / 1000) : 0;

  const computeGroup = (
    group: 'healthy' | 'parkinson' | 'stroke',
    cognExtra: number,
    holdFatigue: number
  ): NormativeProfileRange => {
    const base = source[group];
    const adjustOne = (val: number) =>
      round1(val * segMultiplier * diffMul * traceMul + ballExtra + cognExtra + holdSec * holdFatigue);

    const perTargetMinSec = adjustOne(base.min);
    const perTargetTypicalSec = adjustOne(base.typical);
    const perTargetMaxSec = adjustOne(base.max);

    return {
      perTargetMinSec,
      perTargetTypicalSec,
      perTargetMaxSec,
      totalMinSec: Math.round(perTargetMinSec * totalTargets),
      totalTypicalSec: Math.round(perTargetTypicalSec * totalTargets),
      totalMaxSec: Math.round(perTargetMaxSec * totalTargets),
    };
  };

  return {
    healthy: computeGroup('healthy', mechanic === 'go_nogo' ? 0.55 : 0, 1.0),
    parkinson: computeGroup('parkinson', mechanic === 'go_nogo' ? 0.95 : 0, 1.08),
    stroke: computeGroup('stroke', mechanic === 'go_nogo' ? 1.05 : 0, 1.12),
  };
}

function averageProfile(a: NormativeProfileRange, b: NormativeProfileRange, totalTargets: number): NormativeProfileRange {
  const perTargetMinSec = round1((a.perTargetMinSec + b.perTargetMinSec) / 2);
  const perTargetTypicalSec = round1((a.perTargetTypicalSec + b.perTargetTypicalSec) / 2);
  const perTargetMaxSec = round1((a.perTargetMaxSec + b.perTargetMaxSec) / 2);
  return {
    perTargetMinSec,
    perTargetTypicalSec,
    perTargetMaxSec,
    totalMinSec: Math.round(perTargetMinSec * totalTargets),
    totalTypicalSec: Math.round(perTargetTypicalSec * totalTargets),
    totalMaxSec: Math.round(perTargetMaxSec * totalTargets),
  };
}

function classifyBandAndGuidance(
  secPerTarget: number | null,
  exp: NormativeSexExpectations,
  patientCondition?: string
): { band: FunctionalPaceBand; label: string; guidance: string } {
  if (secPerTarget === null || secPerTarget <= 0) {
    return {
      band: 'insufficient_data',
      label: 'Dados insuficientes (sem acertos)',
      guidance:
        'Não houve alvos válidos nesta tentativa para estimar o ritmo motor. Recomenda-se repetir com calibração de alcance reduzida e checagem de iluminação/lateralidade.',
    };
  }

  const cond = (patientCondition ?? '').toUpperCase();
  const isStroke = cond.includes('AVC');
  const isParkinson = cond.includes('PARKINSON');

  if (secPerTarget <= exp.healthy.perTargetMaxSec) {
    return {
      band: 'healthy_range',
      label: 'Faixa Saudável / Desempenho Preservado',
      guidance:
        isStroke || isParkinson
          ? 'Ritmo motor dentro da faixa normativa saudável para o protocolo. Recomenda-se progredir dificuldade, reduzir raio dos alvos (DDA) ou introduzir tarefas com inibição cognitiva (Go/No-Go).'
          : 'Desempenho temporal compatível com a expectativa normativa saudável. Manter metas progressivas ou aumentar desafios bilaterais de velocidade.',
    };
  }

  if (secPerTarget < exp.parkinson.perTargetTypicalSec) {
    return {
      band: 'transition_mild',
      label: 'Lentidão Leve / Transição',
      guidance:
        'Ritmo discretamente acima da faixa saudável, sugerindo boa reserva funcional com leve atraso de execução. Priorizar precisão sem compensações de tronco e estímulos rítmicos moderados.',
    };
  }

  if (secPerTarget <= exp.parkinson.perTargetMaxSec) {
    return {
      band: 'parkinson_range',
      label: 'Faixa Compatível com Parkinson',
      guidance: isStroke
        ? 'Cadência próxima à zona moderada de lentidão (melhor que a média pós-AVC). Trabalhar dissociação de movimento e aceleração gradual em alcances médios.'
        : 'Ritmo compatível com bradicinesia leve a moderada esperada na Doença de Parkinson. Utilizar pistas visuais/auditivas rítmicas e treinos de amplitude ampla antes de reduzir o tamanho do alvo.',
    };
  }

  if (secPerTarget <= exp.stroke.perTargetMaxSec) {
    return {
      band: 'stroke_range',
      label: 'Faixa Compatível com Pós-AVC',
      guidance: isParkinson
        ? 'Tempo por alvo acima da média de Parkinson, aproximando-se da zona de maior comprometimento neuromotor. Avaliar fadiga, rigidez ou impacto de tarefas cognitivas duplas.'
        : 'Tempo compatível com hemiparesia pós-AVC moderada (prolongamento típico da fase de desaceleração). Manter calibração ativa indolor, evitar alvos extremos e monitorar compensação de tronco.',
    };
  }

  return {
    band: 'severe_slowing',
    label: 'Lentidão Acentuada / Baixa Agilidade',
    guidance:
      'Tempo por alvo superior ao teto esperado mesmo para quadros clínicos típicos de AVC/Parkinson. Recomenda-se reduzir quantidade de alvos, ampliar raio de colisão, recalibrar a área de alcance e incluir pausas programadas.',
  };
}

export function computeNormativeTimeComparison(input: BenchmarkGameInput): NormativeTimeComparison {
  const totalTargets = Math.max(1, Math.round(input.totalTargets || 1));
  const targetsHit = Math.max(0, Math.round(input.targetsHit || 0));
  const actualDurationSec = Math.max(0, Math.round(input.actualDurationSec || 0));

  const male = buildExpectationsForSex('male', input, totalTargets);
  const female = buildExpectationsForSex('female', input, totalTargets);

  const referenceSex: PatientSex = input.patientSex ?? 'unspecified';
  const selectedExpectations: NormativeSexExpectations =
    referenceSex === 'male'
      ? male
      : referenceSex === 'female'
        ? female
        : {
            healthy: averageProfile(male.healthy, female.healthy, totalTargets),
            parkinson: averageProfile(male.parkinson, female.parkinson, totalTargets),
            stroke: averageProfile(male.stroke, female.stroke, totalTargets),
          };

  const sexUsedLabel =
    referenceSex === 'male'
      ? 'Masculino'
      : referenceSex === 'female'
        ? 'Feminino'
        : 'Média M/F (Sexo não informado)';

  const patientSecPerTarget =
    targetsHit > 0 && actualDurationSec > 0 ? round1(actualDurationSec / targetsHit) : null;
  const isProjected = targetsHit > 0 && targetsHit < totalTargets;
  const patientProjectedTotalSec =
    patientSecPerTarget !== null
      ? targetsHit >= totalTargets
        ? actualDurationSec
        : Math.round(patientSecPerTarget * totalTargets)
      : null;

  const percentSlowerThanHealthy =
    patientSecPerTarget !== null && selectedExpectations.healthy.perTargetTypicalSec > 0
      ? Math.round(
          ((patientSecPerTarget - selectedExpectations.healthy.perTargetTypicalSec) /
            selectedExpectations.healthy.perTargetTypicalSec) *
            100
        )
      : null;

  const { band, label, guidance } = classifyBandAndGuidance(
    patientSecPerTarget,
    selectedExpectations,
    input.patientCondition
  );

  const segment = normalizeSegment(input.bodySegment);
  const protocolContextLabel = `${totalTargets} alvos • ${segmentLabelPt(segment)} • ${mechanicLabelPt(input.mechanic)}`;

  return {
    referenceSex,
    sexUsedLabel,
    selectedExpectations,
    bySex: { male, female },
    totalTargets,
    targetsHit,
    actualDurationSec,
    patientSecPerTarget,
    patientProjectedTotalSec,
    isProjected,
    percentSlowerThanHealthy,
    functionalBand: band,
    bandLabel: label,
    clinicalGuidance: guidance,
    protocolContextLabel,
    scientificBasis:
      'Referência estimada (Der & Deary, 2006; Dykiert et al., 2012; Alt Murphy et al., 2011; Mazzoni et al., 2007; Lord & Fitzpatrick, 2001). Uso de apoio clínico; não substitui avaliação diagnóstica.',
  };
}
