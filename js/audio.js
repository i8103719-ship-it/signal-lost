/* Синтезированный звук (WebAudio): гул станции + щелчок кнопки. Старт — по первому касанию */
(function (S) {
  'use strict';
  let ctx, master;
  const level = () => { const s = S.settings.get(); return s.sound ? s.volume / 100 : 0; };
  S.audio = {
    start() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || ctx) return;
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
      const hum = ctx.createGain(); hum.gain.value = 0.22;
      lp.connect(hum); hum.connect(master);
      [55, 55.8].forEach(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); });
      this.update();
    },
    update() { if (master) master.gain.setTargetAtTime(level() * 0.6, ctx.currentTime, 0.05); },
    click() {
      if (!ctx || !level()) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.frequency.value = 160;
      g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.09);
    },
    // Этап 3.13 (замок): металлический щелчок вставшего штифта — короткий шум через полосовой фильтр и два быстро затухающих обертона
    metal() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.05);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
      n.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 3300; bp.Q.value = 3;
      ng.gain.setValueAtTime(0.55, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      n.connect(bp); bp.connect(ng); ng.connect(master); n.start(t);
      [[2150, 0.12, 0.1], [3480, 0.08, 0.06]].forEach(p => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square'; o.frequency.value = p[0];
        g.gain.setValueAtTime(p[1], t); g.gain.exponentialRampToValueAtTime(0.001, t + p[2]);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + p[2] + 0.01);
      });
    },
    // Штифт сорвался и упал: глухой короткий стук
    slip() {
      if (!ctx || !level()) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = 'triangle'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
      g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.14);
    },
    // Механизм замка проворачивается: тяжёлый металлический удар
    clunk() {
      if (!ctx || !level()) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.28);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + 0.31);
      setTimeout(() => this.metal(), 140);
    },
    // Этап 3.15 (рубильник): тяжёлый рычаг. Скрежет хода, удар контактов в конце хода, при включении — тихие щелчки реле и дросселей ламп.
    lever(on) {
      if (!ctx || !level()) return;
      const t = ctx.currentTime;
      const burst = (at, len, freq, q, vol) => {
        const n = Math.floor(ctx.sampleRate * len), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
        g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
        s.connect(bp); bp.connect(g); g.connect(master); s.start(at);
      };
      burst(t, 0.15, on ? 1100 : 800, 1.6, 0.22);                                  // скрежет рычага на ходу
      const hit = t + 0.15;                                                       // удар в контакт
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(150, hit); o.frequency.exponentialRampToValueAtTime(52, hit + 0.16);
      g.gain.setValueAtTime(0.5, hit); g.gain.exponentialRampToValueAtTime(0.001, hit + 0.18);
      o.connect(g); g.connect(master); o.start(hit); o.stop(hit + 0.19);
      burst(hit, 0.05, 3100, 3, 0.5);                                            // металлический щелчок
      [[2150, 0.1, 0.07], [3400, 0.06, 0.05]].forEach(p => {
        const q = ctx.createOscillator(), h = ctx.createGain();
        q.type = 'square'; q.frequency.value = p[0];
        h.gain.setValueAtTime(p[1], hit); h.gain.exponentialRampToValueAtTime(0.001, hit + p[2]);
        q.connect(h); h.connect(master); q.start(hit); q.stop(hit + p[2] + 0.01);
      });
      if (on) [0.14, 0.23, 0.37].forEach(dt => burst(hit + dt, 0.025, 2400, 4, 0.12));   // лампы «схватываются»
    }
  };
  window.addEventListener('pointerdown', () => S.audio.start(), { once: true });
})(window.SL = window.SL || {});
