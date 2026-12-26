import { Haptics, ImpactStyle } from '@capacitor/haptics';

export class SoundSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.laserOsc = null;
    this.laserGain = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) this.stopLaser();
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.6;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  _haptic(style) {
    try {
      Haptics.impact({ style }).catch(() => {});
    } catch {
      // Web preview fallback
    }
  }

  playExplosion(intensity = 1) {
    const c = Math.max(0.4, Math.min(2.2, intensity));
    this._haptic(c >= 1.2 ? ImpactStyle.Heavy : ImpactStyle.Medium);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118 * Math.min(1.2, c), now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.55 * c);
    oscGain.gain.setValueAtTime(0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65 * c);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.7 * c);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(760 * c, now);
    filter.frequency.exponentialRampToValueAtTime(85, now + 0.9 * c);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.34, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95 * c);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 1.0 * c);
  }

  playCrash(isGlass = false) {
    this._haptic(ImpactStyle.Light);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = isGlass ? 'highpass' : 'bandpass';
    filter.frequency.setValueAtTime(isGlass ? 2200 : 320, now);
    filter.Q.setValueAtTime(isGlass ? 1.5 : 0.9, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isGlass ? 0.13 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGlass ? 0.22 : 0.34));
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.36);
  }

  playLaserTick() {
    if (this.muted || !this.ctx) return;
    if (!this.laserOsc) {
      this.laserOsc = this.ctx.createOscillator();
      this.laserGain = this.ctx.createGain();
      this.laserOsc.type = 'sawtooth';
      this.laserOsc.frequency.setValueAtTime(145, this.ctx.currentTime);
      this.laserGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(640, this.ctx.currentTime);
      filter.Q.setValueAtTime(2.4, this.ctx.currentTime);
      this.laserOsc.connect(filter);
      filter.connect(this.laserGain);
      this.laserGain.connect(this.ctx.destination);
      this.laserOsc.start();
    }
    const now = this.ctx.currentTime;
    this.laserGain.gain.cancelScheduledValues(now);
    this.laserGain.gain.setTargetAtTime(0.11, now, 0.03);
    this.laserOsc.frequency.setTargetAtTime(150 + Math.random() * 45, now, 0.04);
    this._haptic(ImpactStyle.Light);
  }

  stopLaser() {
    if (this.laserGain && this.ctx) {
      this.laserGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.laserGain.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.05);
    }
  }

  playQuake() {
    this._haptic(ImpactStyle.Heavy);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.linearRampToValueAtTime(55, now + 1.5);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 1.7);
  }

  playSingularity(isEject = false) {
    this._haptic(isEject ? ImpactStyle.Heavy : ImpactStyle.Medium);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isEject ? 'triangle' : 'sine';
    if (isEject) {
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.55);
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.62);
    } else {
      osc.frequency.setValueAtTime(50, now);
      osc.frequency.exponentialRampToValueAtTime(200, now + 1.9);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 1.8);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 2.05);
    }
  }

  playSonicBoom() {
    this._haptic(ImpactStyle.Heavy);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.52);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(1400, now);
    f.frequency.exponentialRampToValueAtTime(180, now + 0.35);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.44);
  }

  playClusterDrop() {
    this._haptic(ImpactStyle.Medium);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(920, now);
    f.Q.setValueAtTime(0.8, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    n.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.68);
  }

  playTeslaArc() {
    this._haptic(ImpactStyle.Light);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880 + Math.random() * 620, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.18);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playTornadoWind() {
    this._haptic(ImpactStyle.Medium);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.setValueAtTime(2.6, now);
    f.frequency.setValueAtTime(220, now);
    f.frequency.exponentialRampToValueAtTime(680, now + 0.8);
    f.frequency.exponentialRampToValueAtTime(190, now + 1.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.05, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.5);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
    n.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 1.6);
  }

  playVehicleHorn() {
    this._haptic(ImpactStyle.Light);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [340, 425].forEach((freq) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  dispose() {
    if (this.laserOsc) {
      try {
        this.laserOsc.stop();
        this.laserOsc.disconnect();
      } catch {
        // Already stopped
      }
      this.laserOsc = null;
      this.laserGain = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
