import { Haptics, ImpactStyle } from '@capacitor/haptics';

export class SoundSynth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.muted = false;
    this.whiteNoise = null;
    this.brownNoise = null;
    this._laserNodes = null;
    this._lastCrashTime = 0;
    this._lastHornTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.16;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;

      this.compressor.connect(this.master);
      this.master.connect(this.ctx.destination);

      this.whiteNoise = this._createNoiseBuffer(false);
      this.brownNoise = this._createNoiseBuffer(true);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
    if (this.muted) this.stopLaser();
  }

  _createNoiseBuffer(brown = false) {
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    if (!brown) {
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.04 * w) / 1.04;
        data[i] = last * 3.1;
      }
    }
    return buf;
  }

  _haptic(style = 'medium') {
    if (this.muted) return;
    try {
      const map = {
        light: ImpactStyle.Light,
        medium: ImpactStyle.Medium,
        heavy: ImpactStyle.Heavy,
      };
      Haptics.impact({ style: map[style] || ImpactStyle.Medium }).catch(() => {});
    } catch {
      // Haptics unavailable on web preview
    }
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.compressor && this.ctx.state === 'running');
  }

  playExplosion(intensity = 1) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const k = Math.min(2.0, Math.max(0.35, intensity));
    const dur = 0.75 + k * 0.55;

    // 1. Sub-bass chest drop
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(102, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.42 * k);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(Math.min(0.9, 0.52 * k), now + 0.014);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55 * k);
    sub.connect(subGain).connect(this.compressor);
    sub.start(now);
    sub.stop(now + 0.6 * k);

    // 2. Mid punch transient
    const punch = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(210, now);
    punch.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    punchGain.gain.setValueAtTime(0.32 * Math.min(1.4, k), now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    punch.connect(punchGain).connect(this.compressor);
    punch.start(now);
    punch.stop(now + 0.24);

    // 3. Low-pass brown noise roar
    const roar = this.ctx.createBufferSource();
    roar.buffer = this.brownNoise;
    const roarFilter = this.ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.setValueAtTime(1100 + k * 350, now);
    roarFilter.frequency.exponentialRampToValueAtTime(120, now + dur);
    const roarGain = this.ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(Math.min(0.75, 0.44 * k), now + 0.02);
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    roar.connect(roarFilter).connect(roarGain).connect(this.compressor);
    roar.start(now);
    roar.stop(now + dur + 0.05);

    // 4. Crisp high-frequency debris crackle
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.whiteNoise;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(2200, now + 0.06);
    crackFilter.Q.value = 0.8;
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.linearRampToValueAtTime(0.14 * Math.min(1.3, k), now + 0.05);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38 + k * 0.2);
    crack.connect(crackFilter).connect(crackGain).connect(this.compressor);
    crack.start(now);
    crack.stop(now + 0.65);

    this._haptic(k >= 1.1 ? 'heavy' : 'medium');
  }

  playCrash(isGlass = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this._lastCrashTime < 0.065) return;
    this._lastCrashTime = now;

    if (isGlass) {
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.032;
        const src = this.ctx.createBufferSource();
        src.buffer = this.whiteNoise;
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'highpass';
        filt.frequency.value = 3400 + i * 1100;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.11, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        src.connect(filt).connect(gain).connect(this.compressor);
        src.start(t);
        src.stop(t + 0.12);
      }
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoise;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(320 + Math.random() * 140, now);
    filt.Q.value = 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(filt).connect(gain).connect(this.compressor);
    src.start(now);
    src.stop(now + 0.26);
    this._haptic('light');
  }

  playLaserTick() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (this._laserNodes) {
      this._laserNodes.gain.gain.setTargetAtTime(0.16, now, 0.03);
      return;
    }
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(108, now);
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(218, now);

    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(680, now);
    filt.Q.value = 2.4;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.04);

    oscA.connect(filt);
    oscB.connect(filt);
    filt.connect(gain).connect(this.compressor);
    oscA.start(now);
    oscB.start(now);
    this._laserNodes = { oscA, oscB, gain };
  }

  stopLaser() {
    if (!this._laserNodes || !this.ctx) return;
    const { oscA, oscB, gain } = this._laserNodes;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.035);
    setTimeout(() => {
      try {
        oscA.stop();
        oscB.stop();
      } catch {
        // already stopped
      }
    }, 120);
    this._laserNodes = null;
  }

  playQuake() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoise;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(190, now);
    filt.frequency.linearRampToValueAtTime(85, now + 1.3);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.65, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    src.connect(filt).connect(gain).connect(this.compressor);
    src.start(now);
    src.stop(now + 1.55);

    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(48, now);
    sub.frequency.linearRampToValueAtTime(28, now + 1.35);
    sGain.gain.setValueAtTime(0.45, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    sub.connect(sGain).connect(this.compressor);
    sub.start(now);
    sub.stop(now + 1.45);
    this._haptic('heavy');
  }

  playSingularity(isEject = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscA.type = 'sine';
    oscB.type = 'triangle';
    if (isEject) {
      oscA.frequency.setValueAtTime(60, now);
      oscA.frequency.exponentialRampToValueAtTime(420, now + 0.35);
      oscB.frequency.setValueAtTime(92, now);
      oscB.frequency.exponentialRampToValueAtTime(620, now + 0.35);
      gain.gain.setValueAtTime(0.42, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    } else {
      oscA.frequency.setValueAtTime(220, now);
      oscA.frequency.exponentialRampToValueAtTime(36, now + 1.0);
      oscB.frequency.setValueAtTime(226, now);
      oscB.frequency.exponentialRampToValueAtTime(38, now + 1.0);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    }
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(this.compressor);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 1.1);
    oscB.stop(now + 1.1);
    this._haptic(isEject ? 'heavy' : 'medium');
  }

  playSonicBoom() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const crack = this.ctx.createBufferSource();
    crack.buffer = this.whiteNoise;
    const cFilt = this.ctx.createBiquadFilter();
    cFilt.type = 'highpass';
    cFilt.frequency.setValueAtTime(1400, now);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.45, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    crack.connect(cFilt).connect(cGain).connect(this.compressor);
    crack.start(now);
    crack.stop(now + 0.14);

    this.playExplosion(1.15);
  }

  playClusterDrop() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.34);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain).connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  playTeslaArc() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(420, now);
    carrier.frequency.exponentialRampToValueAtTime(135, now + 0.24);
    mod.type = 'square';
    mod.frequency.value = 55;
    modGain.gain.value = 260;

    mod.connect(modGain).connect(carrier.frequency);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    carrier.connect(gain).connect(this.compressor);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.28);
    mod.stop(now + 0.28);
    this._haptic('light');
  }

  playTornadoWind() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoise;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(240, now);
    filt.frequency.exponentialRampToValueAtTime(760, now + 0.5);
    filt.frequency.exponentialRampToValueAtTime(220, now + 1.15);
    filt.Q.value = 2.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    src.connect(filt).connect(gain).connect(this.compressor);
    src.start(now);
    src.stop(now + 1.25);
  }

  playVehicleHorn() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this._lastHornTime < 1.2) return;
    this._lastHornTime = now;

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1400;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.setValueAtTime(0.11, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    filt.connect(gain).connect(this.compressor);

    for (const freq of [410, 512]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.connect(filt);
      osc.start(now);
      osc.stop(now + 0.32);
    }
  }

  dispose() {
    this.stopLaser();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
