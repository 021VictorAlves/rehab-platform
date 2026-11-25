import { describe, expect, it, vi } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { MotionDetector } from './MotionDetector';
import type { MovementRule } from './types';

// Gerador de landmarks neutros (repouso anatômico com braços caídos)
function createNeutralLandmarks(): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0.0,
    visibility: 0.95,
  }));

  // Nariz / Cabeça
  landmarks[0] = { x: 0.5, y: 0.2, z: 0, visibility: 0.95 };

  // Ombros (y = 0.40)
  landmarks[11] = { x: 0.42, y: 0.4, z: 0, visibility: 0.95 }; // Ombro E
  landmarks[12] = { x: 0.58, y: 0.4, z: 0, visibility: 0.95 }; // Ombro D

  // Cotovelos (y = 0.55)
  landmarks[13] = { x: 0.42, y: 0.55, z: 0, visibility: 0.95 }; // Cotovelo E
  landmarks[14] = { x: 0.58, y: 0.55, z: 0, visibility: 0.95 }; // Cotovelo D

  // Punhos em repouso (y = 0.70 - abaixo dos ombros)
  landmarks[15] = { x: 0.42, y: 0.7, z: 0, visibility: 0.95 }; // Punho E
  landmarks[16] = { x: 0.58, y: 0.7, z: 0, visibility: 0.95 }; // Punho D

  // Quadril (y = 0.75)
  landmarks[23] = { x: 0.45, y: 0.75, z: 0, visibility: 0.95 }; // Quadril E
  landmarks[24] = { x: 0.55, y: 0.75, z: 0, visibility: 0.95 }; // Quadril D

  return landmarks;
}

describe('MotionDetector - Sistema de Reconhecimento de Movimentos', () => {
  it('1. Deve reconhecer o movimento de "Braço Direito Levantado"', () => {
    const onRepetition = vi.fn();
    const detector = new MotionDetector({
      debounceFrames: 3,
      cooldownFrames: 3,
      onRepetition,
    });

    const raisedRightArm = createNeutralLandmarks();
    // Eleva o punho direito (y = 0.15, bem acima do ombro direito em y = 0.40)
    raisedRightArm[16] = { x: 0.58, y: 0.15, z: 0, visibility: 0.95 };

    // Executa frames com debounce (3 frames para confirmar)
    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);

    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);

    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(1);
    expect(onRepetition).toHaveBeenCalledWith(
      'RIGHT_ARM_RAISE',
      1,
      expect.objectContaining({ name: 'Braço Direito Levantado' })
    );
  });

  it('2. Deve reconhecer o movimento de "Braço Esquerdo Levantado"', () => {
    const detector = new MotionDetector({ debounceFrames: 2 });
    const raisedLeftArm = createNeutralLandmarks();
    // Eleva o punho esquerdo (y = 0.15)
    raisedLeftArm[15] = { x: 0.42, y: 0.15, z: 0, visibility: 0.95 };

    detector.update(raisedLeftArm);
    detector.update(raisedLeftArm);

    expect(detector.getRepetitionCount('LEFT_ARM_RAISE')).toBe(1);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);
  });

  it('3. Deve reconhecer o movimento de "Ambos Braços Levantados"', () => {
    const detector = new MotionDetector({ debounceFrames: 2 });
    const bothArmsRaised = createNeutralLandmarks();
    bothArmsRaised[15] = { x: 0.42, y: 0.15, z: 0, visibility: 0.95 }; // Esquerdo levantado
    bothArmsRaised[16] = { x: 0.58, y: 0.15, z: 0, visibility: 0.95 }; // Direito levantado

    detector.update(bothArmsRaised);
    detector.update(bothArmsRaised);

    expect(detector.getRepetitionCount('BOTH_ARMS_RAISE')).toBe(1);
    // Não deve contar como elevação unilateral quando ambos estão no ar
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);
    expect(detector.getRepetitionCount('LEFT_ARM_RAISE')).toBe(0);
  });

  it('4. Deve reconhecer o movimento de "Abrir Braços" (Abdução Horizontal)', () => {
    const detector = new MotionDetector({ debounceFrames: 2 });
    const openArms = createNeutralLandmarks();
    // Ombro E: x=0.45, Ombro D: x=0.55 -> largura = 0.10
    openArms[11] = { x: 0.45, y: 0.4, z: 0, visibility: 0.95 };
    openArms[12] = { x: 0.55, y: 0.4, z: 0, visibility: 0.95 };
    // Punhos abertos lateralmente na altura dos ombros
    openArms[15] = { x: 0.15, y: 0.4, z: 0, visibility: 0.95 };
    openArms[16] = { x: 0.85, y: 0.4, z: 0, visibility: 0.95 };

    detector.update(openArms);
    detector.update(openArms);

    expect(detector.getRepetitionCount('OPEN_ARMS')).toBe(1);
  });

  it('5. Deve reconhecer o movimento de "Fechar Braços" (Adução Frontal)', () => {
    const detector = new MotionDetector({ debounceFrames: 2 });
    const closeArms = createNeutralLandmarks();
    closeArms[11] = { x: 0.4, y: 0.4, z: 0, visibility: 0.95 };
    closeArms[12] = { x: 0.6, y: 0.4, z: 0, visibility: 0.95 };
    // Mãos juntas no centro do peito (y = 0.50, entre ombros 0.40 e quadril 0.75)
    closeArms[15] = { x: 0.49, y: 0.5, z: 0, visibility: 0.95 };
    closeArms[16] = { x: 0.51, y: 0.5, z: 0, visibility: 0.95 };

    detector.update(closeArms);
    detector.update(closeArms);

    expect(detector.getRepetitionCount('CLOSE_ARMS')).toBe(1);
  });

  it('6. Regra de Debounce: Ruídos isolados (tremor involuntário) não devem pontuar', () => {
    const detector = new MotionDetector({ debounceFrames: 3 });
    const neutral = createNeutralLandmarks();
    const raisedRightArm = createNeutralLandmarks();
    raisedRightArm[16] = { x: 0.58, y: 0.15, z: 0, visibility: 0.95 };

    // 1 frame levantado (ruído momentâneo)
    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);

    // Retorna imediatamente ao repouso
    detector.update(neutral);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);

    // Outro frame isolado
    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(0);
  });

  it('7. Regra Anti-Múltipla Contagem: Manter a pose parada deve contar APENAS UMA repetição', () => {
    const detector = new MotionDetector({ debounceFrames: 2, cooldownFrames: 3 });
    const raisedRightArm = createNeutralLandmarks();
    raisedRightArm[16] = { x: 0.58, y: 0.15, z: 0, visibility: 0.95 };

    // Paciente levanta o braço e o segura no alto por 30 frames contínuos
    for (let i = 0; i < 30; i++) {
      detector.update(raisedRightArm);
    }

    // Mesmo ficando parado na pose por 30 frames, deve registrar rigorosamente UMA repetição
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(1);
    expect(detector.getStatus('RIGHT_ARM_RAISE')?.state).toBe('COOLDOWN');
  });

  it('8. Ciclo Completo de Repetição: Relaxar e levantar novamente contabiliza a 2ª repetição', () => {
    const detector = new MotionDetector({ debounceFrames: 2, cooldownFrames: 2 });
    const neutral = createNeutralLandmarks();
    const raisedRightArm = createNeutralLandmarks();
    raisedRightArm[16] = { x: 0.58, y: 0.15, z: 0, visibility: 0.95 };

    // 1ª repetição
    detector.update(raisedRightArm);
    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(1);

    // Permanece no alto (mantém 1 rep)
    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(1);

    // Retorna à posição neutra por 2 quadros de cooldown para rearmar o detector
    detector.update(neutral);
    detector.update(neutral);
    expect(detector.getStatus('RIGHT_ARM_RAISE')?.state).toBe('IDLE');

    // 2ª repetição
    detector.update(raisedRightArm);
    detector.update(raisedRightArm);
    expect(detector.getRepetitionCount('RIGHT_ARM_RAISE')).toBe(2);
  });

  it('9. Extensibilidade: Permite registrar novas regras personalizadas em tempo de execução', () => {
    const detector = new MotionDetector({ debounceFrames: 1 });

    const customSquatRule: MovementRule = {
      id: 'CUSTOM_SQUAT',
      name: 'Agachamento Clínico',
      description: 'Flexão de quadril e joelhos',
      evaluate: (landmarks) => {
        // Regra de exemplo customizada
        const hip = landmarks[23];
        return {
          isMatch: hip && hip.y > 0.8,
          confidence: 0.9,
          progress: 1.0,
        };
      },
    };

    detector.registerRule(customSquatRule);
    expect(detector.getRules().some((r) => r.id === 'CUSTOM_SQUAT')).toBe(true);

    const squatLandmarks = createNeutralLandmarks();
    squatLandmarks[23] = { x: 0.45, y: 0.85, z: 0, visibility: 0.95 };

    detector.update(squatLandmarks);
    expect(detector.getRepetitionCount('CUSTOM_SQUAT')).toBe(1);
  });
});
