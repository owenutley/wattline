/**
 * Procedural Web Audio synthesizer for LUMEN.
 * Zero external audio assets: generates mechanical shutter clicks,
 * ascending crystal harmonic chimes, and a warm major-9th solve fanfare.
 */

const CRYSTAL_FREQUENCIES = [523.25, 659.25, 783.99, 987.77, 1174.66]; // C5 E5 G5 B5 D6
const FANFARE_FREQUENCIES = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!audioCtx) {
    const Ctor = window.AudioContext;
    if (!Ctor) {
      return null;
    }
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.02));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    channel[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.35));
  }
  noiseBuffer = buffer;
  return buffer;
}

/** Reads whether audio synthesis is currently muted. */
export function isAudioMuted(): boolean {
  return muted;
}

/** Sets the audio mute state. */
export function setAudioMuted(nextMuted: boolean): void {
  muted = nextMuted;
}

/** Plays a crisp 12ms mechanical camera-shutter click for placing or rotating optics. */
export function playShutterClick(): void {
  if (muted) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  const now = ctx.currentTime;

  // Filtered noise transient
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1850, now);
  filter.frequency.exponentialRampToValueAtTime(900, now + 0.015);
  filter.Q.value = 2.4;

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.18, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.02);

  // Subtle mechanical body click
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1600, now);
  osc.frequency.exponentialRampToValueAtTime(520, now + 0.014);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.09, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.016);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.018);
}

/** Plays an ascending harmonic chime mapped to the number of currently lit crystals (1..5). */
export function playCrystalChime(litCount: number): void {
  if (muted || litCount <= 0) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  const idx = Math.min(
    CRYSTAL_FREQUENCIES.length - 1,
    Math.max(0, litCount - 1)
  );
  const freq = CRYSTAL_FREQUENCIES[idx] ?? 523.25;
  const now = ctx.currentTime;

  const sine = ctx.createOscillator();
  sine.type = 'sine';
  sine.frequency.setValueAtTime(freq, now);

  const tri = ctx.createOscillator();
  tri.type = 'triangle';
  tri.frequency.setValueAtTime(freq * 2, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

  const triGain = ctx.createGain();
  triGain.gain.setValueAtTime(0.03, now);
  triGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.18);

  sine.connect(gain);
  tri.connect(triGain);
  triGain.connect(gain);
  gain.connect(ctx.destination);

  sine.start(now);
  tri.start(now);
  sine.stop(now + 0.36);
  tri.stop(now + 0.36);
}

/** Plays a warm major-9th arpeggio sweep synchronized with the gold solve wave. */
export function playSolveFanfare(): void {
  if (muted) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  const baseTime = ctx.currentTime;
  for (let i = 0; i < FANFARE_FREQUENCIES.length; i += 1) {
    const freq = FANFARE_FREQUENCIES[i] ?? 523.25;
    const t = baseTime + i * 0.055;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    const harmonic = ctx.createOscillator();
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 1.5, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.085, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.02, t);
    harmGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.32);

    osc.connect(gain);
    harmonic.connect(harmGain);
    harmGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    harmonic.start(t);
    osc.stop(t + 0.58);
    harmonic.stop(t + 0.58);
  }
}
