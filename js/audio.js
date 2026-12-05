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
    }
  };
  window.addEventListener('pointerdown', () => S.audio.start(), { once: true });
})(window.SL = window.SL || {});
