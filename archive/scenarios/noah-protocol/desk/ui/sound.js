// The Noah Protocol (unofficial fan game): the dossier desk's sound. Synthesised with the Web Audio API, no audio files.
// Quiet by default, and nothing breaks where Web Audio is missing (Node, some headless browsers): every call is then
// a no-op. Phones only allow sound after a tap, so the context is made on the first tap (sndCreate().unlock()).
//
//   const snd = sndCreate({ muted })
//   snd.unlock()            make or resume the audio context; call from a tap or key handler
//   snd.setMuted(bool)      mute fades out and suspends the context (no CPU while muted)
//   snd.room(on)            the soft ambient room tone, on while a run is on the desk
//   snd.play(cue, opts)     'approve' | 'deny' | 'file' (stamps), 'alert' (a card stops the clock), 'launch' (a lift
//                           leaves with your people aboard), 'lost' (a lift is lost), 'knell' (an alert in the log),
//                           'end' (opts.tone from the epilogue: a darker sting for overrun, compromised and sky)
//   snd.state()             { available, ctx, muted, room, counts } for tests
//   sndSnap(desk) / sndDiff(snap, desk) -> { snap, cues }   pure: which cues the desk's changes call for
//
// The page drives it from events it already knows: decisions, cards, the end, and (through sndDiff) departures that
// change status and new alert lines in the log. Levels are demo defaults (SND_LEVEL).
export const SND_KEY = 'noah-protocol:desk:sound';
export const SND_LEVEL = 0.3;             // master gain when on: quiet
const SND_ROOM_LEVEL = 0.07;              // room tone, under the master gain
const SND_GAP = { launch: 1800, lost: 2500, knell: 900, alert: 400 };  // ms: the same cue no more often than this

const sndKey = e => e ? e.t + '|' + e.text : '';

/** What the sound cares about on a desk, as plain data. */
export function sndSnap(d) {
  const deps = {};
  for (const x of d.departures) deps[x.id] = x.status;
  return { deps, last: sndKey(d.log[d.log.length - 1]) };
}

/** Cues for what changed since snap. No snap (a new or loaded desk): no cues, only a fresh snap. */
export function sndDiff(prev, d) {
  const snap = sndSnap(d), cues = [];
  if (!prev) return { snap, cues };
  for (const x of d.departures) {
    const was = prev.deps[x.id];
    if (x.status === 'flying' && was !== 'flying' && x.aboard && x.aboard.length) cues.push('launch');
    if (x.status === 'lost' && was !== 'lost') cues.push('lost');
  }
  if (!cues.length && !d.ended && snap.last !== prev.last) {
    let j = d.log.length - 1;
    while (j >= 0 && sndKey(d.log[j]) !== prev.last) j--;
    if (j >= 0 && d.log.slice(j + 1).some(e => e.tone === 'alert')) cues.push('knell');
  }
  return { snap, cues: [...new Set(cues)] };
}

export function sndCreate(opts = {}) {
  const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  const S = { ctx: null, master: null, noise: null, room: null, wantRoom: false, muted: !!opts.muted, counts: {}, last: {} };

  function sndNoiseBuffer(ctx) {
    // Two seconds of brown noise: soft, low, loops without a click worth hearing.
    const n = Math.floor(ctx.sampleRate * 2), buf = ctx.createBuffer(1, n, ctx.sampleRate), ch = buf.getChannelData(0);
    let v = 0, seed = 12345;
    for (let i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      v = (v + 0.02 * ((seed / 0x7fffffff) * 2 - 1)) / 1.02;
      ch[i] = v * 3.5;
    }
    return buf;
  }

  function unlock() {
    if (!AC) return false;
    try {
      if (!S.ctx) {
        S.ctx = new AC();
        S.master = S.ctx.createGain();
        S.master.gain.value = S.muted ? 0 : SND_LEVEL;
        S.master.connect(S.ctx.destination);
        S.noise = sndNoiseBuffer(S.ctx);
      }
      if (!S.muted && S.ctx.state === 'suspended') S.ctx.resume().catch(() => {});
      if (S.muted && S.ctx.state === 'running') S.ctx.suspend().catch(() => {});
      syncRoom();
      return true;
    } catch (e) { S.ctx = null; return false; }
  }
  const live = () => S.ctx && !S.muted && S.ctx.state !== 'closed';

  function setMuted(m) {
    S.muted = !!m;
    if (!S.ctx) return;
    try {
      const now = S.ctx.currentTime;
      S.master.gain.cancelScheduledValues(now);
      S.master.gain.setValueAtTime(S.master.gain.value, now);
      if (S.muted) {
        S.master.gain.linearRampToValueAtTime(0, now + 0.12);
        setTimeout(() => { if (S.muted && S.ctx) S.ctx.suspend().catch(() => {}); }, 200);
      } else {
        S.ctx.resume().catch(() => {});
        S.master.gain.linearRampToValueAtTime(SND_LEVEL, now + 0.2);
      }
      syncRoom();
    } catch (e) { /* ignore */ }
  }

  // ---- the room tone: looped brown noise through a low filter. One source, one filter, one gain.
  function syncRoom() {
    if (!S.ctx) return;
    try {
      const want = S.wantRoom && !S.muted, now = S.ctx.currentTime;
      if (want && !S.room) {
        const src = S.ctx.createBufferSource(); src.buffer = S.noise; src.loop = true;
        const lp = S.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.5;
        const g = S.ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(SND_ROOM_LEVEL, now + 2.5);
        src.connect(lp); lp.connect(g); g.connect(S.master); src.start();
        S.room = { src, g };
      } else if (!want && S.room) {
        const r = S.room; S.room = null;
        r.g.gain.cancelScheduledValues(now); r.g.gain.setValueAtTime(r.g.gain.value, now); r.g.gain.linearRampToValueAtTime(0, now + 0.8);
        r.src.stop(now + 0.9);
      }
    } catch (e) { /* ignore */ }
  }
  function room(on) { S.wantRoom = !!on; syncRoom(); }

  // ---- building blocks
  function env(g, t0, peak, attack, hold, release) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.setValueAtTime(peak, t0 + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
    return t0 + attack + hold + release;
  }
  function tone(freq, o) {
    const c = S.ctx, t0 = c.currentTime + (o.at || 0);
    const osc = c.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + (o.glide || o.release || 0.2));
    const g = c.createGain();
    let out = g;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; g.connect(f); out = f; }
    out.connect(S.master); osc.connect(g);
    const end = env(g, t0, o.gain, o.attack || 0.005, o.hold || 0, o.release || 0.2);
    osc.start(t0); osc.stop(end + 0.05);
  }
  function hiss(o) {
    const c = S.ctx, t0 = c.currentTime + (o.at || 0);
    const src = c.createBufferSource(); src.buffer = S.noise; src.loop = true;
    const f = c.createBiquadFilter(); f.type = o.filter || 'lowpass'; f.frequency.value = o.freq || 800; f.Q.value = o.q || 0.7;
    const g = c.createGain();
    src.connect(f); f.connect(g); g.connect(S.master);
    const end = env(g, t0, o.gain, o.attack || 0.003, o.hold || 0, o.release || 0.08);
    src.start(t0, Math.random() * 1.5); src.stop(end + 0.05);
  }

  const CUES = {
    // Stamps: a soft thud for approve, a heavier double knock for deny, a light paper tap for filing a letter.
    approve() { hiss({ freq: 1100, gain: 0.5, release: 0.06 }); tone(160, { to: 70, glide: 0.12, gain: 0.7, release: 0.2 }); },
    deny() {
      hiss({ freq: 700, gain: 0.7, release: 0.09 }); tone(115, { to: 42, glide: 0.2, gain: 0.9, release: 0.28 });
      hiss({ at: 0.09, freq: 500, gain: 0.35, release: 0.07 }); tone(90, { at: 0.09, to: 40, glide: 0.15, gain: 0.45, release: 0.2 });
    },
    file() { hiss({ filter: 'bandpass', freq: 2600, q: 1.2, gain: 0.45, release: 0.05 }); tone(330, { to: 240, glide: 0.08, type: 'triangle', gain: 0.18, release: 0.1 }); },
    // A card stops the clock: two tones, up a fourth.
    alert() {
      tone(660, { type: 'triangle', gain: 0.22, attack: 0.01, hold: 0.09, release: 0.12, lp: 2400 });
      tone(880, { at: 0.18, type: 'triangle', gain: 0.22, attack: 0.01, hold: 0.12, release: 0.2, lp: 2400 });
    },
    // A lift leaves with your people aboard: a low rumble that swells and fades.
    launch() {
      hiss({ freq: 140, gain: 0.9, attack: 0.7, hold: 1.2, release: 1.8 });
      tone(41, { gain: 0.35, attack: 0.7, hold: 1.0, release: 1.6 });
    },
    // A lift is lost: a slow, low minor chord.
    lost() {
      for (const [f, g] of [[110, 0.13], [130.8, 0.11], [164.8, 0.1], [220, 0.05]]) tone(f, { type: 'triangle', gain: g, attack: 0.5, hold: 0.6, release: 3.2, lp: 1200 });
    },
    // Something bad in the log: one quiet low note.
    knell() { tone(196, { gain: 0.12, attack: 0.01, release: 0.6, lp: 900 }); },
    // The end of a run: a short sting, darker when the ending is.
    end(o) {
      const dark = ['overrun', 'absent', 'compromised', 'sky'].includes(o && o.tone);
      const notes = dark ? [293.7, 349.2, 440, 587.3] : [261.6, 329.6, 392, 523.3];
      notes.forEach((f, i) => tone(f, { at: i * 0.14, type: 'triangle', gain: 0.12, attack: 0.02, hold: 0.9 - i * 0.14, release: 1.6, lp: 2200 }));
      tone(notes[0] / 2, { gain: 0.14, attack: 0.05, hold: 0.8, release: 1.8 });
    },
  };

  function play(cue, o) {
    S.counts[cue] = (S.counts[cue] || 0) + 1;
    if (!live() || !CUES[cue]) return false;
    const now = Date.now();
    if (SND_GAP[cue] && now - (S.last[cue] || 0) < SND_GAP[cue]) return false;
    S.last[cue] = now;
    try { if (S.ctx.state === 'suspended') S.ctx.resume().catch(() => {}); CUES[cue](o); return true; } catch (e) { return false; }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!S.ctx) return;
      try { if (document.hidden) S.ctx.suspend().catch(() => {}); else if (!S.muted) S.ctx.resume().catch(() => {}); } catch (e) { /* ignore */ }
    });
  }

  return {
    unlock, setMuted, room, play,
    muted: () => S.muted,
    state: () => ({ available: !!AC, ctx: S.ctx ? S.ctx.state : 'none', muted: S.muted, room: !!S.room, counts: { ...S.counts } }),
  };
}
