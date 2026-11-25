export class SoundManager {
  private audioCtx: AudioContext | null = null;
  private isMuted: boolean = false;
  private volume: number = 0.6;
  private lastProximitySoundTime: number = 0;

  constructor(options?: { muted?: boolean; volume?: number }) {
    this.isMuted = options?.muted ?? false;
    this.volume = options?.volume ?? 0.6;
  }

  private initContext(): AudioContext | null {
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    }

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
    } catch {
      // AudioContext unavailable or restricted
    }

    return this.audioCtx;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
  }

  public isSoundMuted(): boolean {
    return this.isMuted;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  public getVolume(): number {
    return this.volume;
  }

  /**
   * Toca o som satisfatório de coleta de estrela com arpejo e escala de tom baseada em combo
   */
  public playStarCollect(isGolden: boolean, comboCount: number = 1): void {
    if (this.isMuted || this.volume <= 0) return;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.volume * 0.45, now);
    masterGain.connect(ctx.destination);

    // Multiplicador de tom baseado no combo (estimulação neurológica auditiva positiva)
    const comboPitchMultiplier = Math.min(2.0, 1.0 + (comboCount - 1) * 0.08);

    // Notas de arpejo (Frequências harmônicas)
    const baseFreq = isGolden ? 880 : 587.33; // A5 ou D5
    const chordOffsets = isGolden ? [1.0, 1.25, 1.5, 2.0] : [1.0, 1.25, 1.5]; // Maior triad

    chordOffsets.forEach((ratio, index) => {
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();

      osc.type = isGolden ? 'triangle' : 'sine';
      const freq = baseFreq * ratio * comboPitchMultiplier;
      osc.frequency.setValueAtTime(freq, now + index * 0.045);

      // Envelope ADSR suave e brilhante
      const startTime = now + index * 0.045;
      const duration = isGolden ? 0.28 : 0.22;

      noteGain.gain.setValueAtTime(0.001, startTime);
      noteGain.gain.linearRampToValueAtTime(0.35, startTime + 0.02);
      noteGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(noteGain);
      noteGain.connect(masterGain);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    });
  }

  /**
   * Efeito sonoro de proximidade (ping sutil quando a mão entra no campo magnético da estrela)
   */
  public playProximityFeedback(proximityPercentage: number): void {
    if (this.isMuted || this.volume <= 0 || proximityPercentage < 0.75) return;

    const timestamp = performance.now();
    // Throttle para não saturar o áudio
    if (timestamp - this.lastProximitySoundTime < 280) return;
    this.lastProximitySoundTime = timestamp;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(440 + proximityPercentage * 220, now);

    const gainValue = this.volume * 0.12 * proximityPercentage;
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * Acorde comemorativo de alto combo
   */
  public playComboFanfare(): void {
    if (this.isMuted || this.volume <= 0) return;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.volume * 0.5, now);
    masterGain.connect(ctx.destination);

    const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now + idx * 0.03);
      gain.gain.linearRampToValueAtTime(0.25, now + idx * 0.03 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(now + idx * 0.03);
      osc.stop(now + 0.5);
    });
  }
}
