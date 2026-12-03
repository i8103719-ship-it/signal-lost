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
    }
  };
  window.addEventListener('pointerdown', () => S.audio.start(), { once: true });
})(window.SL = window.SL || {});
