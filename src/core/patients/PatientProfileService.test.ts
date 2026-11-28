import { describe, it, expect, beforeEach } from 'vitest';
import { PatientProfileService } from './PatientProfileService';

describe('PatientProfileService (Perfis LGPD)', () => {
  const service = PatientProfileService.getInstance();

  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    service.clearAll();
  });

  it('deve cadastrar paciente com código automático e defini-lo como ativo', () => {
    const p1 = service.createPatient({
      displayName: 'Maria S.',
      condition: 'AVC Isquêmico',
      affectedLimb: 'Hemicorpo Direito',
    });

    expect(p1.displayName).toBe('Maria S.');
    expect(p1.code).toMatch(/^PAC-\d{4}$/);
    expect(service.getActivePatientId()).toBe(p1.id);
    expect(service.getActivePatient()?.displayName).toBe('Maria S.');
    expect(service.getPatients().length).toBe(1);
  });

  it('deve rejeitar cadastro sem nome e alternar entre múltiplos pacientes', () => {
    expect(() =>
      service.createPatient({
        displayName: '   ',
        condition: 'AVC',
        affectedLimb: 'Direito',
      })
    ).toThrow();

    const p1 = service.createPatient({
      displayName: 'J.A.',
      code: 'PRONT-01',
      condition: 'AVC',
      affectedLimb: 'Direito',
    });
    const p2 = service.createPatient({
      displayName: 'R.L.',
      code: 'PRONT-02',
      condition: 'Parkinson',
      affectedLimb: 'Bilateral',
    });

    expect(service.getActivePatientId()).toBe(p1.id);
    service.setActivePatientId(p2.id);
    expect(service.getActivePatient()?.code).toBe('PRONT-02');

    // Deletar ativo deve selecionar o restante
    expect(service.deletePatient(p2.id)).toBe(true);
    expect(service.getActivePatientId()).toBe(p1.id);
  });

  it('deve gerenciar consentimento LGPD de privacidade local', () => {
    expect(service.hasPrivacyConsent()).toBe(false);
    service.acceptPrivacyConsent();
    expect(service.hasPrivacyConsent()).toBe(true);
    service.revokePrivacyConsent();
    expect(service.hasPrivacyConsent()).toBe(false);
  });
});
