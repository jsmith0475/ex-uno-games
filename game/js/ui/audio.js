// Sound, made in the browser from oscillators and noise: no sound files in the repository.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; try { this.muted = localStorage.getItem('exuno-noah.mute') === '1'; } catch { /* private mode */ } }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(c.destination);
    // drive: two low tones and filtered noise, louder with throttle
    this.drive = c.createGain(); this.drive.gain.value = 0; this.drive.connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o1.frequency.value = 42;
    this.o2 = c.createOscillator(); this.o2.type = 'sine'; this.o2.frequency.value = 63;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    this.o1.connect(lp); this.o2.connect(lp); lp.connect(this.drive);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const n = c.createBufferSource(); n.buffer = nb; n.loop = true;
    this.nf = c.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.frequency.value = 300; this.nf.Q.value = 0.6;
    const ng = c.createGain(); ng.gain.value = 0.5;
    n.connect(this.nf); this.nf.connect(ng); ng.connect(this.drive);
    this.o1.start(); this.o2.start(); n.start();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; try { localStorage.setItem('exuno-noah.mute', m ? '1' : '0'); } catch { /* ignore */ } }
  setDrive(throttle, small) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.drive.gain.setTargetAtTime(0.05 + throttle * (small ? 0.22 : 0.3), t, 0.15);
    this.o1.frequency.setTargetAtTime((small ? 70 : 38) + throttle * (small ? 60 : 16), t, 0.2);
    this.o2.frequency.setTargetAtTime((small ? 105 : 57) + throttle * (small ? 90 : 24), t, 0.2);
    this.nf.frequency.setTargetAtTime(200 + throttle * (small ? 900 : 300), t, 0.2);
  }
  _tone(type, f0, f1, dur, gain, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  _burst(dur, gain, freq, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(60, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t, Math.random()); n.stop(t + dur + 0.02);
  }
  shot(mine) { mine ? this._tone('square', 880, 220, 0.09, 0.07) : this._tone('sawtooth', 240, 70, 0.22, 0.05); }
  hit(onMe) { this._burst(onMe ? 0.35 : 0.15, onMe ? 0.5 : 0.1, onMe ? 900 : 1600); }
  boom(big) { this._burst(big ? 2.4 : 1.0, big ? 0.9 : 0.5, 500); this._tone('sine', 90, 30, big ? 1.6 : 0.7, 0.5); }
  comm(kind) { if (kind === 'alert') return; this._tone('sine', kind === 'raider' ? 300 : 1250, kind === 'raider' ? 280 : 1250, 0.07, 0.06); this._tone('sine', kind === 'raider' ? 240 : 1650, kind === 'raider' ? 220 : 1650, 0.07, 0.05, 0.09); }
  alarm() { for (let i = 0; i < 3; i++) this._tone('square', 520, 780, 0.28, 0.1, i * 0.42); }
  chime() { this._tone('sine', 660, 660, 0.5, 0.12); this._tone('sine', 990, 990, 0.7, 0.1, 0.18); this._tone('sine', 1320, 1320, 0.9, 0.08, 0.36); }
  launch() { this._burst(1.6, 0.4, 2400); this._tone('sawtooth', 60, 420, 1.3, 0.12); }
  click() { this._tone('sine', 900, 700, 0.05, 0.08); }
}
