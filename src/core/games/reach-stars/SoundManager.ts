export class SoundManager {
  private audioCtx: AudioContext | null = null;
  private isMuted: boolean = false;
  private volume: number = 0.6;
  private lastProximitySoundTime: number = 0;
  private lastWrongLimbSoundTime: number = 0;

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

  /**
   * Alerta sonoro suave (grave e não assustador) quando o paciente usa o membro oposto ao prescrito
   */
  public playWrongLimbFeedback(): void {
    if (this.isMuted || this.volume <= 0) return;

    const timestamp = performance.now();
    if (timestamp - this.lastWrongLimbSoundTime < 700) return;
    this.lastWrongLimbSoundTime = timestamp;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(165, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(this.volume * 0.25, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Impacto de luva + acorde positivo de defesa para o modo Goleiro
   */
  public playGoalkeeperCatch(comboCount: number = 1): void {
    if (this.isMuted || this.volume <= 0) return;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.volume * 0.48, now);
    masterGain.connect(ctx.destination);

    // Impacto seco e macio da bola nas mãos do goleiro
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(180, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(90, now + 0.09);

    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.55, now + 0.012);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(masterGain);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.12);

    // Brilho harmônico positivo de defesa concluída
    const comboPitch = Math.min(1.7, 1.0 + Math.max(0, comboCount - 1) * 0.06);
    const notes = [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const startAt = now + 0.04 + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * comboPitch, startAt);

      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(0.32, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.2);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(startAt);
      osc.stop(startAt + 0.22);
    });
  }

  /**
   * Som de chute firme na bola seguido de acorde de gol quando a bola alcança a rede
   */
  public playSoccerKick(comboCount: number = 1): void {
    if (this.isMuted || this.volume <= 0) return;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.volume * 0.5, now);
    masterGain.connect(ctx.destination);

    // Pancada grave do chute (155 -> 48 Hz)
    const kickOsc = ctx.createOscillator();
    const kickGain = ctx.createGain();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(155, now);
    kickOsc.frequency.exponentialRampToValueAtTime(48, now + 0.14);

    kickGain.gain.setValueAtTime(0.001, now);
    kickGain.gain.linearRampToValueAtTime(0.68, now + 0.01);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    kickOsc.connect(kickGain);
    kickGain.connect(masterGain);
    kickOsc.start(now);
    kickOsc.stop(now + 0.18);

    // Acorde comemorativo sincronizado com a chegada da bola na rede (~460ms)
    const comboPitch = Math.min(1.6, 1.0 + Math.max(0, comboCount - 1) * 0.05);
    const goalNotes = [523.25, 659.25, 783.99, 1046.5];
    goalNotes.forEach((freq, idx) => {
      const startAt = now + 0.46 + idx * 0.028;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * comboPitch, startAt);

      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(0.24, startAt + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.34);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(startAt);
      osc.stop(startAt + 0.36);
    });
  }

  /**
   * Pulso suave de contagem regressiva (3-2-1-Já!)
   */
  public playCountdownTick(isGo: boolean = false): void {
    if (this.isMuted || this.volume <= 0) return;

    const ctx = this.initContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);

    const dur = isGo ? 0.24 : 0.12;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(this.volume * (isGo ? 0.35 : 0.22), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /**
   * Notas musicais harmônicas (Dó5, Ré5, Mi5, Sol5) para Piano Virtual / Oposição de Dedos e Trajeto
   */
  public playPianoNote(noteIndex: 0 | 1 | 2 | 3): void {
    if (this.isMuted || this.volume <= 0) return;

    const ctx = this.initContext();
    if (!ctx) return;

    const freqs = [523.25, 587.33, 659.25, 783.99] as const;
    const freq = freqs[noteIndex] ?? freqs[0];
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.18, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(this.volume * 0.42, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 0.5);
    harmonic.stop(now + 0.5);
  }
}
