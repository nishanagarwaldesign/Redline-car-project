/**
 * Every sound on the page is synthesised here. There are no audio files: the
 * engine, the shutter, the relays and the interface clicks are all built out
 * of oscillators and one two-second buffer of white noise, which keeps the
 * whole soundtrack at zero bytes of download.
 *
 * Nothing starts until a gesture, because browsers will not let it. The
 * graph is built on the first `ensure()` and then stays up for the life of
 * the page; muting rides the master gain rather than tearing it down, so the
 * engine keeps its state while the sound is off.
 */

/** What the frame loop tells the engine about the car, once per frame. */
export interface EngineFrame {
  /** Frame delta, seconds. */
  dt: number;
  engineOn: boolean;
  /** Target crank speed. Approached smoothly: see `rpm` below. */
  rpm: number;
  /** 0-1. Fades the petrol engine out for the EV and the explode beat. */
  engineVol: number;
  /** 0-1. Fades the electric whine in. */
  evVol: number;
  /** 0-1. Drives the whine's pitch. */
  evSpeed: number;
  /** 0 or 1. An edge on this clicks a relay. */
  signal: number;
  /** 0-1. Room tone, ducked on the finale. */
  room: number;
}

/** Master level when unmuted. Leaves headroom above the compressor. */
const MASTER_GAIN = 0.9;

export class GarageAudio {
  /** Whether sound is wanted. Starts on, as the original does. */
  on = true;

  private ctx: AudioContext | null = null;

  /** Everything is mixed into the compressor, then the master gain. */
  private master!: GainNode;
  private bus!: DynamicsCompressorNode;

  /** Two seconds of white noise, looped and filtered for every noise cue. */
  private noiseBuf!: AudioBuffer;

  // The petrol engine: two detuned saws plus a square sub, through a
  // waveshaper for the rasp and a resonant low-pass for the body.
  private eng!: GainNode;
  private lowpass!: BiquadFilterNode;
  private saw1!: OscillatorNode;
  private saw2!: OscillatorNode;
  private sub!: OscillatorNode;
  /** Amplitude modulation at half crank speed: the four-stroke beat. */
  private am!: OscillatorNode;
  /** Band-passed noise riding on top: the intake. */
  private intakeBand!: BiquadFilterNode;
  private intakeGain!: GainNode;

  // The electric motor: a sine with a third harmonic.
  private ev!: GainNode;
  private evFundamental!: OscillatorNode;
  private evHarmonic!: OscillatorNode;

  /** Low noise floor, so the garage is never digitally silent. */
  private roomGain!: GainNode;

  /** Smoothed crank speed, so the engine cannot jump in pitch. */
  private rpm = 0;
  /** Set by the starter: a window in which the engine blips to life. */
  private blipUntil = 0;
  private previousSignal = 0;

  /** True once the graph exists and the context is actually running. */
  private ready(): boolean {
    return this.on && this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Builds the graph. Called once, from `ensure`, inside a gesture.
   * Returns false where there is no Web Audio at all.
   */
  private init(): boolean {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;

    const ctx = (this.ctx = new Ctor());

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // One compressor across everything: the engine and a burst of cues can
    // otherwise clip together.
    this.bus = ctx.createDynamicsCompressor();
    this.bus.threshold.value = -18;
    this.bus.ratio.value = 4;
    this.bus.connect(this.master);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.noiseBuf = noise;

    this.buildEngine(ctx);
    this.buildElectric(ctx);
    this.buildRoomTone(ctx);

    return true;
  }

  private buildEngine(ctx: AudioContext): void {
    this.eng = ctx.createGain();
    this.eng.gain.value = 0;

    // Soft clipper. The curve is x(1+k)/(1+k|x|) with k = 6, which rounds
    // the saw tops into something that reads as combustion rather than as a
    // synth lead.
    const shaper = ctx.createWaveShaper();
    const k = 6;
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = i / 512 - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    shaper.curve = curve;

    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 400;
    this.lowpass.Q.value = 2;

    this.saw1 = ctx.createOscillator();
    this.saw1.type = 'sawtooth';
    this.saw2 = ctx.createOscillator();
    this.saw2.type = 'sawtooth';
    // Nine cents apart: the beating between them is most of the "two banks
    // of cylinders" impression.
    this.saw2.detune.value = 9;
    this.sub = ctx.createOscillator();
    this.sub.type = 'square';

    const subGain = ctx.createGain();
    subGain.gain.value = 0.45;

    // The four-stroke pulse: one amplitude dip per two revolutions.
    this.am = ctx.createOscillator();
    this.am.type = 'sine';
    const amDepth = ctx.createGain();
    amDepth.gain.value = 0.35;
    const amTarget = ctx.createGain();
    amTarget.gain.value = 0.65;
    this.am.connect(amDepth);
    amDepth.connect(amTarget.gain);

    this.saw1.connect(shaper);
    this.saw2.connect(shaper);
    this.sub.connect(subGain);
    subGain.connect(shaper);
    shaper.connect(amTarget);
    amTarget.connect(this.lowpass);
    this.lowpass.connect(this.eng);

    const intake = ctx.createBufferSource();
    intake.buffer = this.noiseBuf;
    intake.loop = true;
    this.intakeBand = ctx.createBiquadFilter();
    this.intakeBand.type = 'bandpass';
    this.intakeBand.frequency.value = 600;
    this.intakeBand.Q.value = 1.2;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    intake.connect(this.intakeBand);
    this.intakeBand.connect(this.intakeGain);
    this.intakeGain.connect(this.eng);

    this.eng.connect(this.bus);

    for (const node of [this.saw1, this.saw2, this.sub, this.am, intake]) node.start();
  }

  private buildElectric(ctx: AudioContext): void {
    this.ev = ctx.createGain();
    this.ev.gain.value = 0;

    this.evFundamental = ctx.createOscillator();
    this.evFundamental.type = 'sine';
    this.evHarmonic = ctx.createOscillator();
    this.evHarmonic.type = 'triangle';

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.25;

    this.evFundamental.connect(this.ev);
    this.evHarmonic.connect(harmonicGain);
    harmonicGain.connect(this.ev);
    this.ev.connect(this.bus);

    this.evFundamental.start();
    this.evHarmonic.start();
  }

  private buildRoomTone(ctx: AudioContext): void {
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuf;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;

    this.roomGain = ctx.createGain();
    this.roomGain.gain.value = 0.02;

    source.connect(filter);
    filter.connect(this.roomGain);
    this.roomGain.connect(this.bus);
    source.start();
  }

  /**
   * Brings the context up inside a user gesture and unmutes. Safe to call
   * repeatedly; the first call is the one that builds the graph.
   */
  async ensure(): Promise<boolean> {
    if (!this.on) return false;
    if (!this.ctx && !this.init()) return false;

    await this.ctx!.resume().catch(() => {});
    const now = this.ctx!.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(MASTER_GAIN, now, 0.05);
    return true;
  }

  /** Flips mute, or sets it. Returns the resulting state. */
  async toggle(next?: boolean): Promise<boolean> {
    this.on = next ?? !this.on;

    if (this.on && !this.ctx && !this.init()) {
      this.on = false;
      return false;
    }
    if (!this.ctx) return this.on;

    if (this.on) await this.ctx.resume().catch(() => {});

    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.on ? MASTER_GAIN : 0, now, 0.15);
    return this.on;
  }

  // ------------------------------------------------------------ primitives

  /** Attack to `peak` over `attack`, then an exponential tail over `decay`. */
  private envelope(
    gain: GainNode,
    at: number,
    attack: number,
    peak: number,
    decay: number,
  ): void {
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  }

  /** A filtered burst of the noise buffer. The workhorse for every knock. */
  private noise(
    at: number,
    duration: number,
    type: BiquadFilterType,
    frequency: number,
    q: number,
    peak: number,
    sweepTo?: number,
  ): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, at);
    filter.Q.value = q;
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, at + duration);

    const gain = ctx.createGain();
    // Attack is a third of the duration, capped: short cues stay percussive.
    this.envelope(gain, at, Math.min(0.08, duration * 0.3), peak, duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.bus);
    source.start(at);
    source.stop(at + duration + 0.2);
  }

  /** A single pitched blip, optionally sweeping to another frequency. */
  private tone(
    at: number,
    frequency: number,
    duration: number,
    peak: number,
    type: OscillatorType = 'sine',
    sweepTo?: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, at);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, at + duration);

    const gain = ctx.createGain();
    this.envelope(gain, at, 0.004, peak, duration);

    osc.connect(gain);
    gain.connect(this.bus);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  // ----------------------------------------------------------------- cues

  /**
   * The roller shutter, for the whole `duration` it takes to rise: a motor
   * tone that spins up and dies away, a rattle of slats built from dozens of
   * scheduled noise taps, and a thump at each end.
   */
  shutter(duration = 2.7): void {
    if (!this.ready()) return;
    const ctx = this.ctx!;
    const start = ctx.currentTime;

    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(52, start);
    motor.frequency.linearRampToValueAtTime(68, start + 0.5);
    motor.frequency.setValueAtTime(68, start + duration - 0.3);
    motor.frequency.linearRampToValueAtTime(40, start + duration);

    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 240;

    const motorGain = ctx.createGain();
    motorGain.gain.setValueAtTime(0, start);
    motorGain.gain.linearRampToValueAtTime(0.16, start + 0.2);
    motorGain.gain.setValueAtTime(0.16, start + duration - 0.25);
    motorGain.gain.linearRampToValueAtTime(0, start + duration);

    motor.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(this.bus);
    motor.start(start);
    motor.stop(start + duration + 0.1);

    // The slats. One looped noise source, gated open and shut at irregular
    // intervals: each gap is a slat passing the guide.
    const rattle = ctx.createBufferSource();
    rattle.buffer = this.noiseBuf;
    rattle.loop = true;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2600;
    band.Q.value = 0.9;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 700;

    const gate = ctx.createGain();
    gate.gain.setValueAtTime(0, start);
    for (let at = start + 0.05; at < start + duration - 0.15; ) {
      const peak = 0.05 + Math.random() * 0.12;
      const gap = 0.018 + Math.random() * 0.03;
      gate.gain.setValueAtTime(peak, at);
      gate.gain.exponentialRampToValueAtTime(0.004, at + gap * 0.8);
      at += gap;
    }
    gate.gain.setValueAtTime(0, start + duration);

    rattle.connect(band);
    band.connect(highpass);
    highpass.connect(gate);
    gate.connect(this.bus);
    rattle.start(start);
    rattle.stop(start + duration + 0.1);

    // Thump as it breaks free, and again as it hits the top, with a small
    // metallic ring on the stop.
    this.noise(start, 0.12, 'lowpass', 500, 0.7, 0.5);
    this.tone(start, 70, 0.25, 0.25, 'sine', 45);
    this.noise(start + duration, 0.25, 'lowpass', 400, 0.7, 0.7);
    this.tone(start + duration, 85, 0.4, 0.35, 'sine', 40);
    this.tone(start + duration + 0.02, 1900, 0.5, 0.03, 'sine', 1800);
  }

  /**
   * The studio lights coming on: a contactor snap, a low thunk, and a
   * mains-frequency hum that fades as the tubes settle.
   */
  lightOn(): void {
    if (!this.ready()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    this.noise(now, 0.05, 'highpass', 2500, 0.8, 0.25);
    this.tone(now, 58, 0.7, 0.45, 'sine', 42);
    this.noise(now + 0.01, 0.35, 'lowpass', 300, 0.7, 0.3);

    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 100;

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 400;

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0, now);
    humGain.gain.linearRampToValueAtTime(0.03, now + 0.05);
    humGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);

    hum.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(this.bus);
    hum.start(now);
    hum.stop(now + 1.7);
  }

  /** A quiet rising arpeggio as the page itself comes up. */
  rise(): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    for (const [index, frequency] of [220, 277, 330, 440].entries()) {
      this.tone(now + index * 0.07, frequency, 1.8, 0.025, 'sine', frequency * 1.5);
    }
  }

  /**
   * The starter motor: band-passed noise chopped by an 11 Hz square, which
   * is the ring gear. Sets a window just after it stops in which `update`
   * blips the engine, so the car catches rather than simply being on.
   */
  starter(): void {
    if (!this.ready()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuf;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 2;

    const gate = ctx.createGain();
    gate.gain.value = 0;

    const chop = ctx.createOscillator();
    chop.type = 'square';
    chop.frequency.value = 11;
    const chopDepth = ctx.createGain();
    chopDepth.gain.value = 0.12;
    chop.connect(chopDepth);
    chopDepth.connect(gate.gain);

    gate.gain.setValueAtTime(0.12, now);
    gate.gain.setValueAtTime(0.12, now + 0.55);
    gate.gain.linearRampToValueAtTime(0, now + 0.7);

    source.connect(band);
    band.connect(gate);
    gate.connect(this.bus);
    source.start(now);
    chop.start(now);
    source.stop(now + 0.8);
    chop.stop(now + 0.8);

    this.blipUntil = now + 0.6;
  }

  /** Interface click. Deliberately tiny: it fires on every button. */
  click(): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.tone(now, 2400, 0.03, 0.08, 'square', 1200);
    this.noise(now, 0.02, 'highpass', 4000, 0.7, 0.05);
  }

  /** Crossing into a new beat. */
  tick(): void {
    if (!this.ready()) return;
    this.tone(this.ctx!.currentTime, 880, 0.12, 0.05, 'sine', 660);
  }

  /** The indicator relay, on each edge of the signal. */
  relay(on: boolean): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.tone(now, on ? 1900 : 1400, 0.025, 0.1, 'square');
    this.noise(now, 0.03, 'bandpass', on ? 3000 : 2200, 4, 0.08);
  }

  /** The car coming apart, or back together. The sweep reverses. */
  whoosh(apart: boolean): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.noise(now, 0.9, 'bandpass', apart ? 300 : 2400, 1.4, 0.35, apart ? 2400 : 300);
    this.tone(now + 0.05, apart ? 90 : 140, 0.5, 0.12, 'sine', apart ? 140 : 70);
  }

  /** Entering or leaving x-ray: three glassy tones, rising or falling. */
  shimmer(entering: boolean): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    for (const [index, offset] of [0, 0.06, 0.12].entries()) {
      const spread = 1 + index * 0.5;
      this.tone(
        now + offset,
        (entering ? 660 : 990) * spread,
        0.6,
        0.03,
        'sine',
        (entering ? 990 : 660) * spread,
      );
    }
  }

  // ------------------------------------------------------- the chase's cues

  /** The two-tone siren, repeated while a police car is closing. */
  siren(): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.tone(now, 740, 0.2, 0.05, 'square', 740);
    this.tone(now + 0.22, 560, 0.2, 0.05, 'square', 560);
  }

  /**
   * A knock. `power` is 0-1: a light brush against a kerb at one end, a
   * full side swipe at the other.
   */
  thud(power = 0.5): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.tone(now, 90, 0.25, 0.25 + power * 0.3, 'sine', 40);
    this.noise(now, 0.18, 'lowpass', 700, 0.7, 0.25 + power * 0.4, 200);
    // The panel's own ring, which is what makes it sound like a car rather
    // than a drum.
    this.noise(now + 0.01, 0.22 + power * 0.2, 'bandpass', 2600, 2.5, 0.12 + power * 0.2, 1400);
  }

  /** The end of a run. */
  crash(): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.noise(now, 0.5, 'lowpass', 900, 0.7, 0.9, 120);
    this.tone(now, 110, 0.5, 0.5, 'sine', 35);
    this.noise(now + 0.03, 0.25, 'highpass', 3000, 0.8, 0.3);
  }

  /** Metal along a kerb. Randomised, so a long scrape never loops. */
  scrape(): void {
    if (!this.ready()) return;
    this.noise(this.ctx!.currentTime, 0.14, 'bandpass', 2200 + Math.random() * 1400, 6, 0.09, 1600);
  }

  /** Tyres letting go. A very narrow band, which is the squeal. */
  squeal(): void {
    if (!this.ready()) return;
    this.noise(this.ctx!.currentTime, 0.16, 'bandpass', 2900 + Math.random() * 500, 14, 0.05);
  }

  /** The rush of air as something goes past within inches. */
  near(): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.noise(now, 0.45, 'bandpass', 1800, 1.6, 0.22, 380);
    this.tone(now, 1320, 0.12, 0.03, 'sine', 1760);
  }

  /** A gearchange. Barely there, under the engine. */
  shift(): void {
    if (!this.ready()) return;
    this.noise(this.ctx!.currentTime, 0.05, 'bandpass', 900, 3, 0.05);
  }

  // ---------------------------------------------------------------- frame

  /** Called once per frame with the car's state. */
  update(frame: EngineFrame): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    let target = frame.engineOn ? frame.rpm : 0;

    // Just after the starter lets go, force a blip that decays into the
    // idle: the engine catches instead of fading up.
    if (this.blipUntil && now > this.blipUntil && now < this.blipUntil + 0.5) {
      target = Math.max(target, 2600 - (now - this.blipUntil) * 3000);
    }

    // Revs rise faster than they fall, which is most of why it sounds
    // mechanical rather than like a fader.
    this.rpm += (target - this.rpm) * Math.min(1, frame.dt * (target > this.rpm ? 6 : 3));

    const rpm = Math.max(this.rpm, 1);
    // Four-stroke: one firing per cylinder per two revolutions, four
    // cylinders, so the firing frequency is twice the shaft speed.
    const firing = (rpm / 60) * 2;
    const glide = 0.08;

    this.saw1.frequency.setTargetAtTime(firing, now, glide);
    this.saw2.frequency.setTargetAtTime(firing * 1.002, now, glide);
    this.sub.frequency.setTargetAtTime(firing / 2, now, glide);
    this.am.frequency.setTargetAtTime(firing / 2, now, glide);
    this.lowpass.frequency.setTargetAtTime(260 + rpm * 0.22, now, glide);
    this.intakeBand.frequency.setTargetAtTime(400 + rpm * 0.25, now, glide);

    // How far up the rev range we are, from idle to redline.
    const load = Math.min(1, Math.max(0, (rpm - 900) / 4500));
    this.intakeGain.gain.setTargetAtTime(0.04 + load * 0.22, now, glide);

    // Below about 700 rpm the engine is cranking, not running, so its level
    // is scaled down rather than cut.
    const cranking = this.rpm > 40 ? Math.min(1, this.rpm / 700) : 0;
    this.eng.gain.setTargetAtTime(frame.engineVol * cranking * (0.11 + load * 0.1), now, 0.1);

    const whine = 180 + frame.evSpeed * 900;
    this.evFundamental.frequency.setTargetAtTime(whine, now, 0.1);
    this.evHarmonic.frequency.setTargetAtTime(whine * 3.01, now, 0.1);
    this.ev.gain.setTargetAtTime(frame.evVol * (0.025 + frame.evSpeed * 0.03), now, 0.15);

    this.roomGain.gain.setTargetAtTime(0.018 * frame.room, now, 0.3);

    if (frame.signal !== this.previousSignal) {
      this.relay(frame.signal > 0);
      this.previousSignal = frame.signal;
    }
  }
}
