import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { VoiceCoachService } from './VoiceCoachService';

describe('VoiceCoachService (Comandos de Voz PT-BR Offline)', () => {
  const voice = VoiceCoachService.getInstance();

  beforeEach(() => {
    voice.resetSession();
    voice.setEnabled(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deve falhar silenciosamente em ambiente Node sem speechSynthesis', () => {
    expect(voice.isSupported()).toBe(false);
    expect(voice.announceCountdown(3)).toBe(false);
    expect(voice.announceLimb('right', 'upper')).toBe(false);
  });

  it('deve acionar speechSynthesis em PT-BR e respeitar toggle e cooldown', () => {
    const speakMock = vi.fn();
    const cancelMock = vi.fn();

    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      voice: unknown = null;
      constructor(t: string) {
        this.text = t;
      }
    }

    vi.stubGlobal('window', {
      speechSynthesis: {
        speak: speakMock,
        cancel: cancelMock,
        getVoices: () => [{ lang: 'pt-BR', name: 'Luciana' }],
      },
      SpeechSynthesisUtterance: MockUtterance,
    });

    expect(voice.isSupported()).toBe(true);
    expect(voice.announceCountdown(3)).toBe(true);
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect((speakMock.mock.calls[0][0] as MockUtterance).text).toBe('3');
    expect((speakMock.mock.calls[0][0] as MockUtterance).lang).toBe('pt-BR');

    expect(voice.announceLimb('right', 'upper')).toBe(true);
    expect((speakMock.mock.calls[1][0] as MockUtterance).text).toBe('Mão direita');

    // Respeita cooldown imediato da mesma categoria
    expect(voice.announceLimb('left', 'upper')).toBe(false);

    // Quando desativado não fala e cancela fila
    voice.setEnabled(false);
    expect(voice.announcePraise(3)).toBe(false);
    expect(cancelMock).toHaveBeenCalled();
  });
});
