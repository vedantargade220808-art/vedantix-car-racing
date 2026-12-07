import { DialogueAudio } from './DialogueAudio.js';

export class EngineAudio {
  constructor() {
    this.context = null;
    this.enabled = true;
    this.vehicle = { cylinders: 8, turboCount: 2, idleRpm: 850, redlineRpm: 6800, pitch: 1 };
    this.lastThrottle = false;
    this.lastGear = 1;
    this.dialogue = null;
  }

  setVehicle(vehicle) {
    this.vehicle = vehicle || this.vehicle;
  }

  start() {
    if (!this.enabled) return;
    if (this.context && this.context.state !== 'closed') {
      this.resumeContext();
      return;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      this.context = context;

      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.knee.value = 16;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.17;
      this.master = context.createGain();
      this.master.gain.value = 0.52;
      this.effectsBus = context.createGain();
      compressor.connect(this.effectsBus).connect(this.master).connect(context.destination);

      this.engineBus = context.createGain();
      this.engineBus.gain.value = 0.78;
      this.engineFilter = context.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 640;
      this.engineFilter.Q.value = 0.7;
      this.engineBus.connect(this.engineFilter).connect(compressor);

      this.primary = context.createOscillator();
      this.primary.type = 'sawtooth';
      this.primary.connect(this.engineBus);
      this.primary.start();

      this.secondary = context.createOscillator();
      this.secondary.type = 'triangle';
      const secondaryGain = context.createGain();
      secondaryGain.gain.value = 0.26;
      this.secondary.connect(secondaryGain).connect(this.engineBus);
      this.secondary.start();

      this.sub = context.createOscillator();
      this.sub.type = 'triangle';
      const subFilter = context.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.value = 150;
      const subGain = context.createGain();
      subGain.gain.value = 0.28;
      this.sub.connect(subFilter).connect(subGain).connect(compressor);
      this.sub.start();

      this.firing = context.createOscillator();
      this.firing.type = 'square';
      this.pulseFilter = context.createBiquadFilter();
      this.pulseFilter.type = 'lowpass';
      this.pulseFilter.frequency.value = 760;
      const pulseGain = context.createGain();
      pulseGain.gain.value = 0.035;
      this.firing.connect(this.pulseFilter).connect(pulseGain).connect(compressor);
      this.firing.start();

      const noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      let seed = 8213;
      for (let i = 0; i < samples.length; i++) {
        seed = (seed * 16807) % 2147483647;
        samples[i] = (seed / 1073741823.5) - 1;
      }
      this.noiseSource = context.createBufferSource();
      this.noiseSource.buffer = noiseBuffer;
      this.noiseSource.loop = true;

      const exhaustFilter = context.createBiquadFilter();
      exhaustFilter.type = 'bandpass';
      exhaustFilter.frequency.value = 430;
      exhaustFilter.Q.value = 0.72;
      this.exhaustGain = context.createGain();
      this.exhaustGain.gain.value = 0.016;
      this.noiseSource.connect(exhaustFilter).connect(this.exhaustGain).connect(compressor);

      const turboFilter = context.createBiquadFilter();
      turboFilter.type = 'bandpass';
      turboFilter.frequency.value = 1500;
      turboFilter.Q.value = 1.8;
      this.turboGain = context.createGain();
      this.turboGain.gain.value = 0.0001;
      this.noiseSource.connect(turboFilter).connect(this.turboGain).connect(compressor);
      this.turboFilter = turboFilter;

      this.blowoffFilter = context.createBiquadFilter();
      this.blowoffFilter.type = 'highpass';
      this.blowoffFilter.frequency.value = 850;
      this.blowoffGain = context.createGain();
      this.blowoffGain.gain.value = 0;
      this.noiseSource.connect(this.blowoffFilter).connect(this.blowoffGain).connect(compressor);

      const roadFilter = context.createBiquadFilter();
      roadFilter.type = 'highpass';
      roadFilter.frequency.value = 260;
      this.roadGain = context.createGain();
      this.roadGain.gain.value = 0.0001;
      this.noiseSource.connect(roadFilter).connect(this.roadGain).connect(compressor);

      this.noiseSource.start();
      this.dialogue = new DialogueAudio(context, this.master, this.effectsBus.gain);
      this.dialogue.preload();
      this.resumeContext();
    } catch (error) {
      console.warn('Procedural engine audio unavailable:', error);
      this.context = null;
      this.dialogue = null;
    }
  }

  resumeContext() {
    if (this.context.state === 'running') return;
    const resumed = this.context.resume?.();
    resumed?.catch(error => console.warn('Game audio could not resume:', error));
  }

  playDialogue(id) {
    if (this.enabled) return this.dialogue?.play(id);
  }

  stopDialogue() {
    this.dialogue?.stop();
  }

  update({ speed = 0, rpm, throttle = false, boost = 0, slip = 0, gear = 1, parked = false } = {}) {
    if (!this.context || this.context.state === 'closed') return;
    const now = this.context.currentTime;
    const vehicle = this.vehicle;
    const engineRpm = rpm ?? vehicle.idleRpm;
    const crankHz = (engineRpm / 60) * vehicle.pitch;
    const firingHz = crankHz * (vehicle.cylinders / 2);
    const turbo = vehicle.turboCount > 0 ? Math.max(0, Math.min(1, boost)) : 0;

    this.primary.frequency.setTargetAtTime(Math.max(12, crankHz), now, throttle ? 0.045 : 0.15);
    this.secondary.frequency.setTargetAtTime(Math.max(24, crankHz * (vehicle.cylinders >= 12 ? 3.01 : 2.015)), now, throttle ? 0.05 : 0.17);
    this.sub.frequency.setTargetAtTime(Math.max(24, firingHz * 0.5), now, 0.11);
    this.firing.frequency.setTargetAtTime(Math.max(32, firingHz), now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(360 + engineRpm * 0.105 + (throttle ? 150 : 0), now, 0.1);
    this.pulseFilter.frequency.setTargetAtTime(420 + engineRpm * 0.055, now, 0.1);
    this.exhaustGain.gain.setTargetAtTime(0.009 + (throttle ? 0.019 : 0) + turbo * 0.008, now, 0.12);
    this.turboFilter.frequency.setTargetAtTime(900 + engineRpm * 0.24 + turbo * 1250, now, 0.09);
    this.turboGain.gain.setTargetAtTime(turbo * (0.003 + vehicle.turboCount * 0.0015), now, throttle ? 0.05 : 0.14);
    this.roadGain.gain.setTargetAtTime(0.003 + Math.min(Math.abs(speed) / 115, 1) * 0.027 + Math.min(slip, 1) * 0.028, now, 0.2);
    this.master.gain.setTargetAtTime(this.enabled ? 0.52 : 0, now, 0.06);
    if (parked !== this.parked) {
      this.engineBus.gain.setTargetAtTime(parked ? 0.06 : 0.78, now, 0.13);
      this.parked = parked;
    }

    if (this.lastThrottle && !throttle && turbo > 0.18) this.playBlowoff(turbo);
    if (gear !== this.lastGear && Math.abs(speed) > 4) this.shift();
    this.lastThrottle = throttle;
    this.lastGear = gear;
  }

  playBlowoff(amount = 0.4) {
    if (!this.context || !this.blowoffGain || this.vehicle.turboCount < 1) return;
    const now = this.context.currentTime;
    const gain = this.blowoffGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(0.0001, now);
    gain.linearRampToValueAtTime(0.018 + amount * 0.026, now + 0.018);
    gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
  }

  shift() {
    if (!this.context || !this.engineBus) return;
    const now = this.context.currentTime;
    this.engineBus.gain.cancelScheduledValues(now);
    this.engineBus.gain.setValueAtTime(0.78, now);
    this.engineBus.gain.linearRampToValueAtTime(0.44, now + 0.035);
    this.engineBus.gain.linearRampToValueAtTime(0.78, now + 0.12);
  }

  playPulse() {
    if (!this.enabled || !this.context || !this.master) return;
    const context = this.context;
    const now = context.currentTime;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(780, now);
    tone.frequency.exponentialRampToValueAtTime(170, now + 0.16);
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(0.13, now + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    tone.connect(envelope).connect(this.master);
    tone.start(now);
    tone.stop(now + 0.19);
  }

  impact(amount = 0.5) {
    if (!this.context || !this.noiseSource) return;
    const context = this.context;
    const now = context.currentTime;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = this.noiseSource.buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 150 + Math.min(1, amount) * 380;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.035 + Math.min(1, amount) * 0.075, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
    source.stop(now + 0.25);

    const thump = context.createOscillator();
    const thumpGain = context.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(118 - Math.min(1, amount) * 32, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(0.09 + Math.min(1, amount) * 0.13, now + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    thump.connect(thumpGain).connect(this.master);
    thump.start(now);
    thump.stop(now + 0.22);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.start();
    else this.stopDialogue();
    if (this.context && this.context.state !== 'closed' && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.52 : 0, this.context.currentTime, 0.06);
    }
    return this.enabled;
  }
}
