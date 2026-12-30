/* Муушиг — дуу (WebAudio-гоор нийлэгжүүлсэн, гадны файлгүй). */
(function () {
  'use strict';
  const KEY = 'muushig.sound';
  let ctx = null;
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* */ }

  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noise(dur, freq, gain, when) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (when || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.9;
    const g = c.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(t);
  }

  function tone(freq, dur, type, gain, when) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (when || 0);
    const o = c.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.15, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }

  const SOUNDS = {
    card() { noise(0.09, 2400, 0.55); tone(180, 0.06, 'triangle', 0.05); },
    deal() { for (let i = 0; i < 7; i++) noise(0.05, 3200, 0.25, i * 0.07); },
    swap() { for (let i = 0; i < 3; i++) noise(0.06, 2800, 0.3, i * 0.08); },
    bidIn() { tone(523, 0.12, 'triangle', 0.1); tone(659, 0.16, 'triangle', 0.09, 0.08); },
    bidOut() { tone(330, 0.16, 'sine', 0.08); },
    trick() { noise(0.2, 1200, 0.25); tone(440, 0.12, 'triangle', 0.06, 0.05); },
    myTrick() { noise(0.18, 1200, 0.22); tone(660, 0.12, 'triangle', 0.1, 0.04); tone(880, 0.18, 'triangle', 0.09, 0.13); },
    turn() { tone(660, 0.16, 'triangle', 0.12); tone(990, 0.22, 'triangle', 0.1, 0.11); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, i * 0.12)); },
    lose() { [392, 330, 277, 196].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.05, i * 0.16)); },
    error() { tone(170, 0.14, 'square', 0.05); },
    join() { tone(520, 0.12, 'sine', 0.1); tone(780, 0.16, 'sine', 0.08, 0.09); },
  };

  // Kenney Casino Audio бичлэг (effects.js). Ачаалаагүй бол дээрх синтез дуу гарна.
  const SAMPLES = {
    card: { kind: 'place' },
    deal: { kind: 'deal', count: 5, gap: 0.06 },
    swap: { kind: 'take', count: 2, gap: 0.09 },
    trick: { kind: 'fan', gain: 0.7 },
    myTrick: { kind: 'fan', gain: 0.7, then: () => { tone(660, 0.12, 'triangle', 0.08, 0.05); tone(880, 0.18, 'triangle', 0.07, 0.14); } },
  };

  window.MuushigSound = {
    play(name) {
      if (!enabled || !SOUNDS[name]) return;
      try {
        const sm = SAMPLES[name];
        if (sm && window.FX && window.FX.sample(sm.kind, sm)) { if (sm.then && ac()) sm.then(); return; }
        if (ac()) SOUNDS[name]();
      } catch (e) { /* дуу гарахгүй байж болно */ }
    },
    unlock() { if (enabled) try { ac(); } catch (e) { /* */ } },
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (e) { /* */ }
      if (enabled) this.play('turn');
      return enabled;
    },
  };
})();
