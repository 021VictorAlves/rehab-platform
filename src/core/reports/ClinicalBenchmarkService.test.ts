import { describe, expect, it } from 'vitest';
import { computeNormativeTimeComparison } from './ClinicalBenchmarkService';

describe('ClinicalBenchmarkService', () => {
  it('estratifica por sexo biológico (masculino mais rápido que feminino) e ordena saudável < parkinson < pós-AVC', () => {
    const male = computeNormativeTimeComparison({
      gameName: 'Pomar',
      totalTargets: 15,
      targetsHit: 15,
      actualDurationSec: 22,
      patientSex: 'male',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });

    const female = computeNormativeTimeComparison({
      gameName: 'Pomar',
      totalTargets: 15,
      targetsHit: 15,
      actualDurationSec: 22,
      patientSex: 'female',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });

    expect(male.selectedExpectations.healthy.totalTypicalSec).toBeLessThan(
      male.selectedExpectations.parkinson.totalTypicalSec
    );
    expect(male.selectedExpectations.parkinson.totalTypicalSec).toBeLessThan(
      male.selectedExpectations.stroke.totalTypicalSec
    );

    expect(male.selectedExpectations.healthy.perTargetTypicalSec).toBeLessThan(
      female.selectedExpectations.healthy.perTargetTypicalSec
    );
    expect(male.selectedExpectations.parkinson.perTargetTypicalSec).toBeLessThan(
      female.selectedExpectations.parkinson.perTargetTypicalSec
    );
    expect(male.selectedExpectations.stroke.perTargetTypicalSec).toBeLessThan(
      female.selectedExpectations.stroke.perTargetTypicalSec
    );
  });

  it('ajusta expectativas para mecânicas hold, trace, go_nogo e membros inferiores', () => {
    const baseReach = computeNormativeTimeComparison({
      gameName: 'Reach',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 15,
      patientSex: 'male',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });

    const hold = computeNormativeTimeComparison({
      gameName: 'Hold',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 32,
      patientSex: 'male',
      bodySegment: 'upper_limbs',
      mechanic: 'hold',
      holdDurationMs: 2000,
    });

    const trace = computeNormativeTimeComparison({
      gameName: 'Trace',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 25,
      patientSex: 'male',
      bodySegment: 'upper_limbs',
      mechanic: 'trace',
    });

    const goNoGo = computeNormativeTimeComparison({
      gameName: 'GoNoGo',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 22,
      patientSex: 'male',
      bodySegment: 'upper_limbs',
      mechanic: 'go_nogo',
    });

    const lower = computeNormativeTimeComparison({
      gameName: 'Futebol',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 20,
      patientSex: 'male',
      bodySegment: 'lower_limbs',
      mechanic: 'reach',
    });

    expect(hold.selectedExpectations.healthy.totalTypicalSec).toBeGreaterThan(
      baseReach.selectedExpectations.healthy.totalTypicalSec + 15
    );
    expect(trace.selectedExpectations.healthy.totalTypicalSec).toBeGreaterThan(
      baseReach.selectedExpectations.healthy.totalTypicalSec
    );
    expect(goNoGo.selectedExpectations.parkinson.totalTypicalSec).toBeGreaterThan(
      baseReach.selectedExpectations.parkinson.totalTypicalSec
    );
    expect(lower.selectedExpectations.stroke.totalTypicalSec).toBeGreaterThan(
      baseReach.selectedExpectations.stroke.totalTypicalSec
    );
  });

  it('projeta tempo total em conclusão parcial e classifica faixas funcionais com orientação clínica', () => {
    const partial = computeNormativeTimeComparison({
      gameName: 'Estrelas',
      totalTargets: 20,
      targetsHit: 10,
      actualDurationSec: 23,
      patientSex: 'male',
      patientCondition: 'Doença de Parkinson',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });
    expect(partial.isProjected).toBe(true);
    expect(partial.patientSecPerTarget).toBe(2.3);
    expect(partial.patientProjectedTotalSec).toBe(46);
    expect(partial.functionalBand).toBe('parkinson_range');
    expect(partial.clinicalGuidance.length).toBeGreaterThan(20);

    const healthy = computeNormativeTimeComparison({
      gameName: 'Estrelas',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 13,
      patientSex: 'male',
      patientCondition: 'AVC Isquêmico',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });
    expect(healthy.isProjected).toBe(false);
    expect(healthy.functionalBand).toBe('healthy_range');

    const stroke = computeNormativeTimeComparison({
      gameName: 'Estrelas',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 34,
      patientSex: 'female',
      patientCondition: 'AVC Isquêmico',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });
    expect(stroke.functionalBand).toBe('stroke_range');

    const severe = computeNormativeTimeComparison({
      gameName: 'Estrelas',
      totalTargets: 10,
      targetsHit: 10,
      actualDurationSec: 65,
      patientSex: 'female',
      bodySegment: 'upper_limbs',
      mechanic: 'reach',
    });
    expect(severe.functionalBand).toBe('severe_slowing');

    const zeroHits = computeNormativeTimeComparison({
      gameName: 'Estrelas',
      totalTargets: 10,
      targetsHit: 0,
      actualDurationSec: 10,
      patientSex: 'unspecified',
    });
    expect(zeroHits.functionalBand).toBe('insufficient_data');
    expect(zeroHits.patientSecPerTarget).toBeNull();
    expect(zeroHits.bySex.male.healthy.totalTypicalSec).toBeGreaterThan(0);
    expect(zeroHits.bySex.female.healthy.totalTypicalSec).toBeGreaterThan(0);
  });
});
