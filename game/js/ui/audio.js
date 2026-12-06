// Sound, made entirely in the browser from oscillators and shaped noise: there are no sound files in the repository,
// so nothing is lifted from anywhere. The aim is a fuller space soundscape than before: a low bed for open space,
// a hull hum and an open comms channel under everything, a drive that changes with the craft and the throttle, and
// weapons, impacts and explosions with weight. A short generated reverb gives it air.
//
// Routing: every voice -> master -> a limiter (so layers never clip) -> the speakers. A reverb send on the
// explosions, launches and comms gives a tail without smearing the dry sound. A meter on the master lets a test, or
// the options screen, confirm that sound is really coming out.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; try { this.muted = localStorage.getItem('exuno-noah.mute') === '1'; } catch { /* private mode */ } }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();

    // --- master chain: master gain -> gentle limiter -> speakers
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.6;
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -6; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.2;
    this.master.connect(limit); limit.connect(c.destination);
    this.meter = c.createAnalyser(); this.meter.fftSize = 2048; this.master.connect(this.meter);

    // --- a generated reverb (a decaying noise burst as an impulse): the "air" of the scene
    const len = Math.floor(c.sampleRate * 2.6), imp = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = imp.getChannelData(ch); for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (0.3 + 0.7 * Math.pow(1 - t, 1.5)); } }
    this.verb = c.createConvolver(); this.verb.buffer = imp;
    const verbReturn = c.createGain(); verbReturn.gain.value = 0.9;
    this.verb.connect(verbReturn); verbReturn.connect(this.master);

    // --- a long loop of white noise, reused by every noise voice
    const nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;

    // --- bed 1: open space. Two very low detuned drones through a slow-breathing lowpass, panned wide.
    this.space = c.createGain(); this.space.gain.value = 0; this.space.connect(this.master);
    const slp = c.createBiquadFilter(); slp.type = 'lowpass'; slp.frequency.value = 160; slp.Q.value = 2; slp.connect(this.space);
    const drone = (f, g, type, pan) => { const o = c.createOscillator(), vg = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null;
      o.type = type; o.frequency.value = f; vg.gain.value = g; o.connect(vg); if (p) { p.pan.value = pan; vg.connect(p); p.connect(slp); } else vg.connect(slp); o.start(); return o; };
    drone(32.7, 0.5, 'sine', -0.4); drone(49, 0.32, 'triangle', 0.4); drone(65.4, 0.14, 'sine', 0);
    const scut = c.createOscillator(), scg = c.createGain(); scut.frequency.value = 0.05; scg.gain.value = 70; scut.connect(scg); scg.connect(slp.frequency); scut.start();

    // --- bed 2: the hull. A quiet airy hiss, the ship breathing around you.
    this.hull = c.createGain(); this.hull.gain.value = 0; this.hull.connect(this.master);
    const hn = c.createBufferSource(); hn.buffer = nb; hn.loop = true;
    const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 430; hf.Q.value = 0.5;
    const hg = c.createGain(); hg.gain.value = 0.5; hn.connect(hf); hf.connect(hg); hg.connect(this.hull); hn.start();

    // --- bed 3: the open channel. Faint radio static that breathes, so the comms feel live even in silence.
    this.channel = c.createGain(); this.channel.gain.value = 0; this.channel.connect(this.master);
    const cn = c.createBufferSource(); cn.buffer = nb; cn.loop = true;
    const cf = c.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 1700; cf.Q.value = 1.4;
    const cg = c.createGain(); cg.gain.value = 0.5; cn.connect(cf); cf.connect(cg); cg.connect(this.channel);
    const ctrem = c.createOscillator(), ctg = c.createGain(); ctrem.frequency.value = 0.4; ctg.gain.value = 0.35; ctrem.connect(ctg); ctg.connect(cg.gain); ctrem.start(); cn.start();

    // --- the drive: two low voices and filtered noise, rising with the throttle; a resonant whine for small craft
    this.drive = c.createGain(); this.drive.gain.value = 0; this.drive.connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o1.frequency.value = 42;
    this.o2 = c.createOscillator(); this.o2.type = 'sine'; this.o2.frequency.value = 63;
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 220;
    this.o1.connect(dlp); this.o2.connect(dlp); dlp.connect(this.drive);
    const dn = c.createBufferSource(); dn.buffer = nb; dn.loop = true;
    this.nf = c.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.frequency.value = 300; this.nf.Q.value = 0.6;
    const dng = c.createGain(); dng.gain.value = 0.5; dn.connect(this.nf); this.nf.connect(dng); dng.connect(this.drive);
    this.whine = c.createGain(); this.whine.gain.value = 0; this.whine.connect(this.drive);
    this.wo = c.createOscillator(); this.wo.type = 'triangle'; this.wo.frequency.value = 520; this.wo.connect(this.whine);
    this.o1.start(); this.o2.start(); dn.start(); this.wo.start();

    // --- the score: a slow cold chord, with a second uneasy voice that rises with danger
    this.pad = c.createGain(); this.pad.gain.value = 0; this.pad.connect(this.master);
    const plp = c.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 900; plp.connect(this.pad);
    const voice = (f, g, type, det) => { const o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; v.gain.value = g; o.connect(v); o.start(); return v; };
    for (const [f, g, t, d] of [[55, 0.5, 'sine', 0], [82.4, 0.3, 'sine', 4], [110, 0.16, 'triangle', -5], [164.8, 0.12, 'sine', 6], [246.9, 0.07, 'sine', -4], [329.6, 0.05, 'sine', 3]]) voice(f, g, t, d).connect(plp);
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.035; lfo.connect(lg); lg.connect(this.pad.gain); lfo.start();
    this.dread = c.createGain(); this.dread.gain.value = 0; this.dread.connect(plp);
    voice(58.3, 0.5, 'sawtooth', 0).connect(this.dread); voice(87.3, 0.3, 'sawtooth', 7).connect(this.dread); voice(233.1, 0.1, 'sine', 0).connect(this.dread);
    const pulse = c.createOscillator(), pg = c.createGain(); pulse.frequency.value = 1.6; pg.gain.value = 0; this.pulse = pg; pulse.connect(pg); pg.connect(this.dread.gain); pulse.start();

    this.inFlight = false; this.setMood(0, true);
  }

  // ---------------------------------------------------------------------------------------- beds
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02); try { localStorage.setItem('exuno-noah.mute', m ? '1' : '0'); } catch { /* ignore */ } }

  /** The score and the space bed follow the moment: quiet = 0 on the deck and in calm flight, danger = 1 under attack. */
  setMood(danger, quiet = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.pad.gain.setTargetAtTime(quiet ? 0.07 : 0.045, t, 1.5);
    this.dread.gain.setTargetAtTime(danger * 0.22, t, danger ? 0.8 : 2.5);
    this.pulse.gain.setTargetAtTime(danger * 0.08, t, 1);
    this.space.gain.setTargetAtTime(0.09 + danger * 0.05, t, 2);              // space opens up a touch under threat
    this.channel.gain.setTargetAtTime(0.008 + danger * 0.02, t, 1.5);        // more chatter when something is out there
  }

  /** The drive: `throttle` 0..1, `small` true for an interceptor or tug. Also turns the hull and channel beds on in flight. */
  setDrive(throttle, small) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!this.inFlight) { this.inFlight = true; this.hull.gain.setTargetAtTime(0.02, t, 1); this.channel.gain.setTargetAtTime(0.008, t, 1.5); if (this.space.gain.value < 0.02) this.space.gain.setTargetAtTime(0.09, t, 2); }
    this.drive.gain.setTargetAtTime(0.045 + throttle * (small ? 0.18 : 0.26), t, 0.15);
    this.o1.frequency.setTargetAtTime((small ? 70 : 38) + throttle * (small ? 60 : 16), t, 0.2);
    this.o2.frequency.setTargetAtTime((small ? 105 : 57) + throttle * (small ? 90 : 24), t, 0.2);
    this.nf.frequency.setTargetAtTime(200 + throttle * (small ? 900 : 300), t, 0.2);
    this.whine.gain.setTargetAtTime(small ? throttle * 0.05 : 0, t, 0.2);    // the fighter's rising whine
    this.wo.frequency.setTargetAtTime(420 + throttle * 520, t, 0.2);
  }

  /** On the deck and the title: cut the drive and settle the beds to calm. */
  calm() {
    if (!this.ctx) return; const t = this.ctx.currentTime; this.inFlight = false;
    this.drive.gain.setTargetAtTime(0, t, 0.3); this.whine.gain.setTargetAtTime(0, t, 0.3);
    this.hull.gain.setTargetAtTime(0, t, 1.5); this.channel.gain.setTargetAtTime(0, t, 1.5);
    this.setMood(0, true);
  }

  /** Loudness of what is leaving the speakers right now, 0 to about 1. */
  level() {
    if (!this.meter) return 0;
    const b = new Float32Array(this.meter.fftSize); this.meter.getFloatTimeDomainData(b);
    let q = 0; for (let i = 0; i < b.length; i++) q += b[i] * b[i];
    return Math.sqrt(q / b.length);
  }

  // ---------------------------------------------------------------------------------------- building blocks
  _tone(type, f0, f1, dur, gain, delay = 0, dest = this.master) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  /** A shaped burst of noise. filt: 'lowpass'|'bandpass'|'highpass'; f0->f1 sweep; verb adds a reverb send. */
  _burst(dur, gain, f0, f1 = f0, filt = 'lowpass', delay = 0, Q = 0.7, verb = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = filt; f.Q.value = Q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    n.connect(f); f.connect(g); g.connect(this.master);
    if (verb) { const s = c.createGain(); s.gain.value = verb; g.connect(s); s.connect(this.verb); }
    n.start(t, Math.random() * 2); n.stop(t + dur + 0.02);
  }

  // ---------------------------------------------------------------------------------------- one-shots
  shot(mine) {
    if (mine) {                                                              // interceptor: a bright zap with a tick of body
      this._tone('sawtooth', 1300, 280, 0.1, 0.14); this._burst(0.05, 0.09, 2600, 600, 'bandpass', 0, 3); this._tone('square', 2000, 900, 0.03, 0.06);
    } else {                                                                 // raider: a lower, heavier bolt
      this._tone('square', 320, 70, 0.22, 0.11); this._burst(0.12, 0.08, 900, 200, 'lowpass', 0, 2);
    }
  }
  hit(onMe) {                                                               // metal struck: inharmonic clank plus a noise crack
    this._tone('square', onMe ? 300 : 520, onMe ? 120 : 260, onMe ? 0.2 : 0.08, onMe ? 0.14 : 0.06);
    this._tone('triangle', onMe ? 470 : 880, onMe ? 190 : 440, onMe ? 0.18 : 0.07, onMe ? 0.08 : 0.04);
    this._burst(onMe ? 0.25 : 0.1, onMe ? 0.4 : 0.12, onMe ? 1800 : 2600, onMe ? 200 : 700, 'bandpass', 0, 1.5, onMe ? 0.25 : 0);
    if (onMe) this._tone('sine', 90, 40, 0.3, 0.3);                          // a thud you feel when it is your hull
  }
  boom(big) {                                                               // a ship comes apart: crack, body, sub, a long tail
    const s = big ? 1 : 0.55;
    this._burst(0.08, 0.5 * s, 6000, 1200, 'highpass', 0, 0.7, 0.4);         // the crack
    this._burst(big ? 1.1 : 0.55, 0.7 * s, 1400, 160, 'lowpass', 0.01, 0.8, 0.5);  // the body
    this._tone('sine', 110, big ? 26 : 40, big ? 1.8 : 0.9, 0.9 * s, 0.03);  // the weight under it
    this._tone('sine', 70, 24, big ? 2.6 : 1.3, 0.5 * s, 0.05);
    this._burst(big ? 3.2 : 1.6, 0.4 * s, 240, 60, 'lowpass', 0.05, 0.6, 1); // the rumble that rolls out into the dark
    for (let i = 0; i < (big ? 7 : 3); i++) this._burst(0.12, 0.14 * s, 2000, 300, 'bandpass', 0.2 + Math.random() * (big ? 1.8 : 0.7), 2, 0.3);  // it keeps breaking up
  }
  comm(kind) {                                                              // the radio: squelch opens, then a band-limited chirp
    if (kind === 'alert') { this._burst(0.12, 0.1, 2200, 1400, 'bandpass', 0, 3); return; }
    this._burst(0.06, 0.11, 1800, 1200, 'bandpass', 0, 4, 0.2);            // squelch
    const hi = kind !== 'raider';
    this._tone('sine', hi ? 1250 : 300, hi ? 1250 : 280, 0.08, 0.11, 0.04);
    this._tone('sine', hi ? 1650 : 240, hi ? 1650 : 220, 0.08, 0.1, 0.12);
  }
  alarm() { for (let i = 0; i < 3; i++) { this._tone('square', 520, 760, 0.3, 0.12, i * 0.42); this._tone('square', 523, 763, 0.3, 0.06, i * 0.42); } }  // a two-tone klaxon, slightly detuned so it bites
  chime() { if (!this.ctx) return; for (const [f, d] of [[660, 0], [990, 0.18], [1320, 0.36]]) this._tone('sine', f, f, 0.9, 0.11, d); this._tone('sine', 990, 990, 1.3, 0.05, 0.18, this._verbDest()); }   // a soft bell with a tail
  launch() {                                                                // the rail: a clunk, then a building rush
    this._tone('square', 120, 60, 0.08, 0.14); this._burst(1.6, 0.4, 300, 2600, 'bandpass', 0.05, 0.8, 0.4); this._tone('sawtooth', 50, 440, 1.3, 0.14, 0.05);
  }
  click() { this._tone('sine', 1000, 680, 0.06, 0.15); }

  _verbDest() { if (!this.ctx) return null; const g = this.ctx.createGain(); g.gain.value = 0.6; g.connect(this.verb); return g; }
}
