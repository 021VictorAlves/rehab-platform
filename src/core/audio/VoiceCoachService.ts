const VOICE_COACH_STORAGE_KEY = 'rehab_voice_coach_enabled_v1';

type SpeechCategory = 'countdown' | 'limb' | 'wrong_limb' | 'posture' | 'praise' | 'complete' | 'general';

export class VoiceCoachService {
  private static instance: VoiceCoachService | null = null;
  private enabledCache: boolean | null = null;
  private lastSpokenAt: Record<SpeechCategory, number> = {
    countdown: 0,
    limb: 0,
    wrong_limb: 0,
    posture: 0,
    praise: 0,
    complete: 0,
    general: 0,
  };
  private lastLimbKey = '';

  public static getInstance(): VoiceCoachService {
    if (!VoiceCoachService.instance) {
      VoiceCoachService.instance = new VoiceCoachService();
    }
    return VoiceCoachService.instance;
  }

  public isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance !== 'undefined'
    );
  }

  public isEnabled(): boolean {
    if (this.enabledCache !== null) {
      return this.enabledCache;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(VOICE_COACH_STORAGE_KEY);
        if (raw === 'false') {
          this.enabledCache = false;
          return false;
        }
      }
    } catch {
      // fallback ativo
    }

    this.enabledCache = true;
    return true;
  }

  public setEnabled(enabled: boolean): void {
    this.enabledCache = enabled;
    if (!enabled) {
      this.stop();
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(VOICE_COACH_STORAGE_KEY, String(enabled));
      }
    } catch {
      // ignora erro de storage
    }
  }

  public stop(): void {
    if (!this.isSupported()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignora em navegadores restritos
    }
  }

  public resetSession(): void {
    this.lastLimbKey = '';
    this.lastSpokenAt = {
      countdown: 0,
      limb: 0,
      wrong_limb: 0,
      posture: 0,
      praise: 0,
      complete: 0,
      general: 0,
    };
    this.stop();
  }

  private pickPortugueseVoice(): SpeechSynthesisVoice | null {
    if (!this.isSupported()) return null;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return null;
      return (
        voices.find((v) => v.lang.toLowerCase() === 'pt-br') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ||
        null
      );
    } catch {
      return null;
    }
  }

  public speak(
    text: string,
    options?: {
      category?: SpeechCategory;
      cooldownMs?: number;
      interrupt?: boolean;
      rate?: number;
    }
  ): boolean {
    if (!this.isEnabled() || !this.isSupported() || !text.trim()) {
      return false;
    }

    const category = options?.category ?? 'general';
    const cooldownMs = options?.cooldownMs ?? 1200;
    const now = Date.now();

    if (now - this.lastSpokenAt[category] < cooldownMs) {
      return false;
    }
    this.lastSpokenAt[category] = now;

    try {
      const synth = window.speechSynthesis;
      if (options?.interrupt) {
        synth.cancel();
      }
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = options?.rate ?? 1.05;
      utterance.pitch = 1.0;

      const voice = this.pickPortugueseVoice();
      if (voice) {
        utterance.voice = voice;
      }

      synth.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  public announceCountdown(step: 3 | 2 | 1 | 'go'): boolean {
    const label = step === 'go' ? 'Começou!' : String(step);
    return this.speak(label, {
      category: 'countdown',
      cooldownMs: 350,
      interrupt: true,
      rate: 1.08,
    });
  }

  public announceLimb(
    limb: 'right' | 'left' | 'both' | null | undefined,
    segment: 'upper' | 'lower' = 'upper'
  ): boolean {
    if (!limb || limb === 'both') return false;
    const key = `${segment}_${limb}`;
    if (key === this.lastLimbKey && Date.now() - this.lastSpokenAt.limb < 5500) {
      return false;
    }
    this.lastLimbKey = key;

    const text =
      segment === 'lower'
        ? limb === 'right'
          ? 'Pé direito'
          : 'Pé esquerdo'
        : limb === 'right'
          ? 'Mão direita'
          : 'Mão esquerda';

    return this.speak(text, {
      category: 'limb',
      cooldownMs: 2200,
      interrupt: false,
      rate: 1.05,
    });
  }

  public announceWrongLimb(expectedLabel: string): boolean {
    return this.speak(`Atenção, use ${expectedLabel}`, {
      category: 'wrong_limb',
      cooldownMs: 2400,
      interrupt: false,
      rate: 1.05,
    });
  }

  public announcePostureCorrection(): boolean {
    return this.speak('Mantenha o tronco ereto', {
      category: 'posture',
      cooldownMs: 7000,
      interrupt: false,
      rate: 1.0,
    });
  }

  public announcePraise(comboCount: number): boolean {
    if (comboCount < 3 || comboCount % 3 !== 0) return false;
    const phrases = ['Muito bem!', 'Excelente alcance!', 'Ótimo ritmo!'];
    const phrase = phrases[Math.floor((comboCount / 3 - 1) % phrases.length)];
    return this.speak(phrase, {
      category: 'praise',
      cooldownMs: 4500,
      interrupt: false,
      rate: 1.05,
    });
  }

  public announceCompletion(): boolean {
    return this.speak('Sessão concluída! Parabéns pelo desempenho.', {
      category: 'complete',
      cooldownMs: 2000,
      interrupt: true,
      rate: 1.0,
    });
  }
}
