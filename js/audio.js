/* Синтезированный звук (WebAudio): гул станции + щелчок кнопки. Старт — по первому касанию */
(function (S) {
  'use strict';
  let ctx, master, eng = null;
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
    // Этап 2 (щиток): срыв заклёпки. Резкий щелчок среза, звон отскочившей шляпки и глухой удар о корпус.
    // which: 'top' — звонче и выше, 'bottom' — глуше и ниже: две заклёпки звучат по-разному.
    rivet(which) {
      if (!ctx || !level()) return;
      const t = ctx.currentTime, f = which === 'bottom' ? 0.78 : 1;
      const len = Math.floor(ctx.sampleRate * 0.045), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
      n.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 3900 * f; bp.Q.value = 2.2;
      ng.gain.setValueAtTime(0.6, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      n.connect(bp); bp.connect(ng); ng.connect(master); n.start(t);
      [[2480 * f, 0.16, 0.22], [3730 * f, 0.09, 0.13], [5210 * f, 0.04, 0.08]].forEach(p => {   // звон шляпки
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = p[0];
        g.gain.setValueAtTime(p[1], t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.005 + p[2]);
        o.connect(g); g.connect(master); o.start(t + 0.005); o.stop(t + p[2] + 0.02);
      });
      const k = ctx.createOscillator(), kg = ctx.createGain();                                     // удар о корпус
      k.type = 'triangle'; k.frequency.setValueAtTime(170 * f, t + 0.02); k.frequency.exponentialRampToValueAtTime(65, t + 0.1);
      kg.gain.setValueAtTime(0.3, t + 0.02); kg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      k.connect(kg); kg.connect(master); k.start(t + 0.02); k.stop(t + 0.12);
      const b = ctx.createOscillator(), bg = ctx.createGain();                                     // второй, тихий отскок
      b.type = 'square'; b.frequency.value = 4200 * f;
      bg.gain.setValueAtTime(0.05, t + 0.14); bg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      b.connect(bg); bg.connect(master); b.start(t + 0.14); b.stop(t + 0.19);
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
    },
    // Генератор (часть 1/2). Все звуки синтезируются, внешних файлов нет.
    // Тумблер пульта: сухой щелчок реле и глухой удар рычага об упор (включение звонче, выключение глуше)
    toggle(on) {
      if (!ctx || !level()) return;
      const t = ctx.currentTime, f = on ? 1 : 0.8;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(190 * f, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.09);
      g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.11);
      const len = Math.floor(ctx.sampleRate * 0.035), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
      n.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = on ? 3000 : 2200; bp.Q.value = 2.5;
      ng.gain.setValueAtTime(0.4, t + 0.04); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      n.connect(bp); bp.connect(ng); ng.connect(master); n.start(t + 0.04);
    },
    // Отказ (неверный порядок, кнопка заблокирована): короткий низкий зуммер
    deny() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime;
      [0, 0.11].forEach(dt => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square'; o.frequency.value = 118;
        g.gain.setValueAtTime(0.16, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.085);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
        o.connect(lp); lp.connect(g); g.connect(master); o.start(t + dt); o.stop(t + dt + 0.09);
      });
    },
    // Толчок стартёра: вой электромотора и «прокрутка» коленвала; p = 0…1 — чем выше обороты, тем выше тон и громче
    starter(p) {
      if (!ctx || !level()) return;
      p = Math.max(0, Math.min(1, +p || 0));
      const t = ctx.currentTime, f0 = 85 + p * 90, f1 = f0 + 55 + p * 70;
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + 0.16);
      lp.type = 'lowpass'; lp.frequency.value = 520 + p * 500;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2);
      [0.02, 0.085, 0.15].forEach(dt => {                                          // цилиндры «хватают» и сразу срываются
        const k = ctx.createOscillator(), h = ctx.createGain();
        k.type = 'triangle'; k.frequency.setValueAtTime(70 + p * 25, t + dt); k.frequency.exponentialRampToValueAtTime(34, t + dt + 0.05);
        h.gain.setValueAtTime(0.2 + p * 0.1, t + dt); h.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.055);
        k.connect(h); h.connect(master); k.start(t + dt); k.stop(t + dt + 0.06);
      });
    },
    // Двигатель чихает (слишком быстрые касания): неровные хлопки и сип
    sputter() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime;
      [0, 0.09, 0.17, 0.32].forEach((dt, i) => {
        const len = Math.floor(ctx.sampleRate * 0.06), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let j = 0; j < len; j++) d[j] = (Math.random() * 2 - 1) * (1 - j / len);
        const n = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
        n.buffer = buf; lp.type = 'lowpass'; lp.frequency.value = 500 + i * 120;
        g.gain.setValueAtTime(0.5 - i * 0.08, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.06);
        n.connect(lp); lp.connect(g); g.connect(master); n.start(t + dt);
      });
    },
    // Двигатель схватился и вышел на рабочие обороты: нарастающий гул, затем ровное тарахтение холостых
    engineStart() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(48, t); o.frequency.exponentialRampToValueAtTime(74, t + 0.55); o.frequency.exponentialRampToValueAtTime(62, t + 1.2);
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(520, t + 0.6);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42, t + 0.35); g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
      o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + 1.55);
      for (let i = 0; i < 9; i++) {                                                // тарахтение: короткие глухие удары
        const at = t + 0.3 + i * 0.12, k = ctx.createOscillator(), h = ctx.createGain();
        k.type = 'triangle'; k.frequency.setValueAtTime(78, at); k.frequency.exponentialRampToValueAtTime(36, at + 0.07);
        h.gain.setValueAtTime(0.3 * (1 - i / 11), at); h.gain.exponentialRampToValueAtTime(0.001, at + 0.08);
        k.connect(h); h.connect(master); k.start(at); k.stop(at + 0.09);
      }
    },
    // Непрерывный гул работающего генератора (часть 2/2). engine(true) — включить (повторный вызов ничего не делает), engine(false) — плавно заглушить.
    // Громкость задаёт общий регулятор master, поэтому настройки звука действуют и на уже играющий двигатель.
    engine(on) {
      if (!on) {
        if (!eng) return;
        const e = eng; eng = null;
        e.g.gain.cancelScheduledValues(ctx.currentTime); e.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
        setTimeout(() => e.nodes.forEach(n => { try { n.stop(); } catch (err) { /* уже остановлен */ } }), 700);
        return;
      }
      if (!ctx || eng) return;
      const t = ctx.currentTime, g = ctx.createGain(), lp = ctx.createBiquadFilter(), nodes = [];
      lp.type = 'lowpass'; lp.frequency.value = 300;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2, t + 0.6);
      [['sawtooth', 47, 1], ['triangle', 94, 0.45]].forEach(([type, f, v]) => {
        const o = ctx.createOscillator(), h = ctx.createGain(); o.type = type; o.frequency.value = f; h.gain.value = v;
        o.connect(h); h.connect(lp); o.start(); nodes.push(o);
      });
      const lfo = ctx.createOscillator(), lg = ctx.createGain();                  // тарахтение: дрожание громкости ~11 Гц
      lfo.frequency.value = 11; lg.gain.value = 0.07; lfo.connect(lg); lg.connect(g.gain); lfo.start(); nodes.push(lfo);
      lp.connect(g); g.connect(master);
      eng = { g, nodes };
    },
    // Питание отключено: короткий спад напряжения и глухой щелчок
    powerDown() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.9);
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, t); lp.frequency.exponentialRampToValueAtTime(90, t + 0.9);
      g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
      o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + 1);
      setTimeout(() => this.clunk(), 900);
    },
    // Запуск не удался: двигатель кашляет и глохнет, тон падает
    stall() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(24, t + 0.7);
      lp.type = 'lowpass'; lp.frequency.value = 340;
      g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
      o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + 0.78);
      setTimeout(() => this.slip(), 650);
    }
  };
  window.addEventListener('pointerdown', () => S.audio.start(), { once: true });
})(window.SL = window.SL || {});
