(() => {
  class ShrineAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.volume = 0.7;
    }

    configure(enabled, volume) {
      this.enabled = Boolean(enabled);
      this.volume = Math.max(0, Math.min(1, Number(volume ?? 0.7)));
    }

    ensureContext() {
      if (!this.enabled || this.volume <= 0.001) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    createNoiseBuffer(ctx, durationSec) {
      const len = Math.floor(ctx.sampleRate * durationSec);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    // Soft filtered mist breeze + delicate pentatonic wind shimmer
    playMistAppear() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 1.8);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(860, now + 0.9);
      filter.frequency.exponentialRampToValueAtTime(340, now + 1.8);
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now);

      // Gentle pentatonic chime shimmer
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + 0.25 + i * 0.14);
        og.gain.setValueAtTime(0.0001, now + 0.25 + i * 0.14);
        og.gain.linearRampToValueAtTime(0.04 * vol, now + 0.3 + i * 0.14);
        og.gain.exponentialRampToValueAtTime(0.0001, now + 1.55 + i * 0.14);
        osc.connect(og).connect(ctx.destination);
        osc.start(now + 0.25 + i * 0.14);
        osc.stop(now + 1.7 + i * 0.14);
      });
    }

    // Muted wooden slide + resonant temple chime (磬)
    playDoorOpen() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      // Wooden slide rumble
      const wood = ctx.createBufferSource();
      wood.buffer = this.createNoiseBuffer(ctx, 0.75);
      const wf = ctx.createBiquadFilter();
      wf.type = 'lowpass';
      wf.frequency.setValueAtTime(220, now);
      wf.frequency.linearRampToValueAtTime(140, now + 0.75);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.linearRampToValueAtTime(0.14 * vol, now + 0.08);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      wood.connect(wf).connect(wg).connect(ctx.destination);
      wood.start(now);

      // Warm temple chime (Qing) + cinematic sub-bass swell & radiant harmonic shimmer
      this.playTempleBell(ctx, now + 0.14, 392.0, 2.8, 0.13 * vol);

      // Deep warm sub-bass swell on sanctuary reveal
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(65.41, now + 0.05);
      sub.frequency.exponentialRampToValueAtTime(98.0, now + 0.55);
      sg.gain.setValueAtTime(0.0001, now + 0.05);
      sg.gain.linearRampToValueAtTime(0.16 * vol, now + 0.35);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
      sub.connect(sg).connect(ctx.destination);
      sub.start(now + 0.05);
      sub.stop(now + 1.95);

      // Radiant golden shimmer chord
      [587.33, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'triangle';
        const st = now + 0.18 + i * 0.06;
        osc.frequency.setValueAtTime(freq, st);
        og.gain.setValueAtTime(0.0001, st);
        og.gain.linearRampToValueAtTime(0.028 * vol, st + 0.08);
        og.gain.exponentialRampToValueAtTime(0.0001, st + 1.65);
        osc.connect(og).connect(ctx.destination);
        osc.start(st);
        osc.stop(st + 1.75);
      });
    }

    playDoorClose() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      const wood = ctx.createBufferSource();
      wood.buffer = this.createNoiseBuffer(ctx, 0.45);
      const wf = ctx.createBiquadFilter();
      wf.type = 'lowpass';
      wf.frequency.setValueAtTime(240, now);
      wf.frequency.exponentialRampToValueAtTime(100, now + 0.45);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.linearRampToValueAtTime(0.12 * vol, now + 0.05);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      wood.connect(wf).connect(wg).connect(ctx.destination);
      wood.start(now);

      // Soft latch knock
      const knock = ctx.createOscillator();
      const kg = ctx.createGain();
      knock.type = 'triangle';
      knock.frequency.setValueAtTime(150, now + 0.3);
      knock.frequency.exponentialRampToValueAtTime(65, now + 0.42);
      kg.gain.setValueAtTime(0.0001, now + 0.3);
      kg.gain.linearRampToValueAtTime(0.16 * vol, now + 0.31);
      kg.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      knock.connect(kg).connect(ctx.destination);
      knock.start(now + 0.3);
      knock.stop(now + 0.46);
    }

    // 3 staggered crisp spark bursts for lighting 3 incense sticks
    playLightIncense() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      [0, 0.16, 0.32].forEach((offset) => {
        const t = now + offset;
        const src = ctx.createBufferSource();
        src.buffer = this.createNoiseBuffer(ctx, 0.22);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2400, t);
        filter.frequency.exponentialRampToValueAtTime(900, t + 0.2);
        filter.Q.value = 1.2;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.12 * vol, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        src.connect(filter).connect(gain).connect(ctx.destination);
        src.start(t);
      });
    }

    // Soft granular ash rustle + resonant singing bowl chime
    playInsertIncense() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      const ash = ctx.createBufferSource();
      ash.buffer = this.createNoiseBuffer(ctx, 0.24);
      const af = ctx.createBiquadFilter();
      af.type = 'highpass';
      af.frequency.setValueAtTime(1600, now);
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.0001, now);
      ag.gain.linearRampToValueAtTime(0.055 * vol, now + 0.04);
      ag.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      ash.connect(af).connect(ag).connect(ctx.destination);
      ash.start(now);

      this.playTempleBell(ctx, now + 0.06, 523.25, 3.0, 0.13 * vol);
    }

    playSwitchDeity() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this.playTempleBell(ctx, now + 0.02, 659.25, 1.5, 0.075 * this.volume);
    }

    // Soft wooden rattle as both crescent moon blocks are lifted & tossed
    playJiaobeiToss() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      [0, 0.065, 0.13].forEach((offset, i) => {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'triangle';
        const f = 540 + i * 95 + Math.random() * 60;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.045);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime((0.055 - i * 0.01) * vol, t + 0.004);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        osc.connect(og).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.055);
      });
    }

    // Crisp hollow hardwood/bamboo floor clack ("哒-哒哒") scaled by bounce velocity
    playJiaobeiBounce(intensity = 0.8, pitchOffset = 1.0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const amp = Math.max(0.08, Math.min(1.0, Number(intensity) || 0.5)) * this.volume;
      const p = Math.max(0.75, Math.min(1.35, Number(pitchOffset) || 1.0));

      // Sharp woody transient click
      const click = ctx.createBufferSource();
      click.buffer = this.createNoiseBuffer(ctx, 0.055);
      const cf = ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.setValueAtTime(1450 * p, now);
      cf.Q.value = 3.2;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, now);
      cg.gain.linearRampToValueAtTime(0.22 * amp, now + 0.002);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      click.connect(cf).connect(cg).connect(ctx.destination);
      click.start(now);

      // Dual modal hardwood resonances (~680Hz & ~1340Hz)
      [
        { freq: 680 * p, gain: 0.16 * amp, dur: 0.068 },
        { freq: 1340 * p, gain: 0.10 * amp, dur: 0.048 }
      ].forEach((m) => {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(m.freq, now);
        osc.frequency.exponentialRampToValueAtTime(m.freq * 0.88, now + m.dur);
        og.gain.setValueAtTime(0.0001, now);
        og.gain.linearRampToValueAtTime(m.gain, now + 0.0025);
        og.gain.exponentialRampToValueAtTime(0.0001, now + m.dur);
        osc.connect(og).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + m.dur + 0.01);
      });
    }

    // Distinct ceremonial outcome sound for 圣杯 / 笑杯 / 阴杯
    playJiaobeiOutcome(type) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = this.volume;

      if (type === 'sheng') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const st = now + i * 0.075;
          this.playTempleBell(ctx, st, freq, 1.55, 0.065 * vol);
        });
      } else if (type === 'xiao') {
        [440, 523.25].forEach((freq, i) => {
          const st = now + i * 0.11;
          const osc = ctx.createOscillator();
          const og = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, st);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.06, st + 0.12);
          og.gain.setValueAtTime(0.0001, st);
          og.gain.linearRampToValueAtTime(0.09 * vol, st + 0.012);
          og.gain.exponentialRampToValueAtTime(0.0001, st + 0.24);
          osc.connect(og).connect(ctx.destination);
          osc.start(st);
          osc.stop(st + 0.26);
        });
      } else {
        // Low resonant muted wood knock for 阴杯
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(210, now);
        osc.frequency.exponentialRampToValueAtTime(118, now + 0.28);
        og.gain.setValueAtTime(0.0001, now);
        og.gain.linearRampToValueAtTime(0.16 * vol, now + 0.01);
        og.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
        osc.connect(og).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.34);
      }
    }

    playTempleBell(ctx, startTime, baseFreq, duration, peakGain) {
      const partials = [
        { ratio: 1.0, amp: 1.0 },
        { ratio: 2.756, amp: 0.34 },
        { ratio: 5.404, amp: 0.12 }
      ];
      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * p.ratio, startTime);
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(peakGain * p.amp, startTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration / (0.8 + p.ratio * 0.22));
        osc.connect(gain).connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.1);
      });
    }
  }

  window.ShrineAudio = ShrineAudio;
})();
