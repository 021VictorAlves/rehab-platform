import { describe, it, expect, beforeEach } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { RomCalibrationService } from './RomCalibrationService';
import { LateralidadeService } from './LateralidadeService';

function createPoseSample(
  rightWrist: { x: number; y: number },
  leftWrist: { x: number; y: number }
): NormalizedLandmark[] {
  const lms: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));
  // Ombros e quadris padrão
  lms[11] = { x: 0.6, y: 0.4, z: 0, visibility: 0.95 };
  lms[12] = { x: 0.4, y: 0.4, z: 0, visibility: 0.95 };
  lms[23] = { x: 0.58, y: 0.72, z: 0, visibility: 0.95 };
  lms[24] = { x: 0.42, y: 0.72, z: 0, visibility: 0.95 };
  lms[13] = { x: 0.7, y: 0.45, z: 0, visibility: 0.95 };
  lms[14] = { x: 0.3, y: 0.45, z: 0, visibility: 0.95 };

  // Mão direita (índices padrão espelhados 16/20/22/18)
  lms[16] = { ...rightWrist, z: 0, visibility: 0.95 };
  lms[18] = { x: rightWrist.x - 0.01, y: rightWrist.y - 0.01, z: 0, visibility: 0.95 };
  lms[20] = { x: rightWrist.x, y: rightWrist.y - 0.02, z: 0, visibility: 0.95 };
  lms[22] = { x: rightWrist.x + 0.01, y: rightWrist.y - 0.01, z: 0, visibility: 0.95 };
  // Mão esquerda (índices 15/19/21/17)
  lms[15] = { ...leftWrist, z: 0, visibility: 0.95 };
  lms[17] = { x: leftWrist.x + 0.01, y: leftWrist.y - 0.01, z: 0, visibility: 0.95 };
  lms[19] = { x: leftWrist.x, y: leftWrist.y - 0.02, z: 0, visibility: 0.95 };
  lms[21] = { x: leftWrist.x - 0.01, y: leftWrist.y - 0.01, z: 0, visibility: 0.95 };
  return lms;
}

describe('RomCalibrationService (Calibração Ativa 15s)', () => {
  const service = RomCalibrationService.getInstance();

  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    service.clearAll();
    LateralidadeService.getInstance().resetCalibration();
  });

  it('deve preservar os bounds originais quando não houver calibração salva', () => {
    const base = { minX: 0.15, maxX: 0.48, minY: 0.14, maxY: 0.48 };
    const result = service.applyToBounds(base, 'right', 'pac_sem_calib');
    expect(result).toEqual(base);
  });

  it('deve registrar envelope confortável dos braços D/E e limitar alvos dentro da ADM segura do paciente', () => {
    const session = service.createCalibrationSession('pac_1');

    // Simula 12 amostras com amplitude restrita (braço direito alcança só até y=0.36..0.54)
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const frame = createPoseSample(
        { x: 0.25 + t * 0.16, y: 0.36 + t * 0.18 },
        { x: 0.62 + t * 0.16, y: 0.38 + t * 0.16 }
      );
      session.sampleFrame(frame);
    }

    const live = session.getLiveProgress();
    expect(live.right?.samplesCount).toBe(12);
    expect(live.left?.samplesCount).toBe(12);

    const profile = session.finalize(15);
    expect(profile).not.toBeNull();
    expect(profile?.patientId).toBe('pac_1');

    // Outro paciente continua sem perfil
    expect(service.getProfile('pac_2')).toBeNull();

    // Para pac_1, applyToBounds usa o envelope medido (+ margem confortável)
    const base = { minX: 0.15, maxX: 0.48, minY: 0.14, maxY: 0.48 };
    const adaptedRight = service.applyToBounds(base, 'right', 'pac_1', 0);
    expect(adaptedRight.minX).toBeGreaterThanOrEqual(0.12);
    expect(adaptedRight.maxX).toBeLessThanOrEqual(0.48);
    expect(adaptedRight.minY).toBeGreaterThan(0.28);
    expect(adaptedRight.maxY).toBeGreaterThan(0.5);
  });

  it('deve rejeitar calibração insuficiente com poucas amostras ou sem amplitude', () => {
    const session = service.createCalibrationSession('pac_insuf');
    for (let i = 0; i < 4; i++) {
      session.sampleFrame(createPoseSample({ x: 0.3, y: 0.4 }, { x: 0.7, y: 0.4 }));
    }
    expect(session.finalize(15)).toBeNull();
  });
});
