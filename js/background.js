/* Фон: коридор SECTOR 09. Рисуется в низком разрешении (pixel-art), апскейл делает CSS */
(function (S) {
  'use strict';
  const W = 384, H = 216, VX = W * 0.62, VY = H * 0.46, F = 6, rnd = Math.random;
  const cv = document.getElementById('bg'), cx = cv.getContext('2d');
  cv.width = W; cv.height = H;
  const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const P = (X, Y, z) => [VX + (X - VX) / z, VY + (Y - VY) / z];   // перспектива
  const scene = mk(W, H), g = scene.getContext('2d');
  const lamps = [], leds = [];

  function poly(pts, fill, stroke) {
    g.beginPath();
    pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.stroke(); }
  }
  const line = (a, b, c) => poly([a, b], null, c);
  const sprite = (r, rgb) => {
    const c = mk(r * 2, r * 2), k = c.getContext('2d'), gr = k.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    k.fillStyle = gr; k.fillRect(0, 0, r * 2, r * 2);
    return c;
  };
  const redGlow = sprite(64, '255,30,20'), greenGlow = sprite(8, '60,255,120'), fogSpr = sprite(96, '150,130,130');

  function build() {
    const side = (x0, x1) => { const l = g.createLinearGradient(x0, 0, x1, 0); l.addColorStop(0, '#16191c'); l.addColorStop(1, '#08090b'); return l; };
    g.fillStyle = '#030304'; g.fillRect(0, 0, W, H);
    poly([P(0,0,F), P(W,0,F), P(W,H,F), P(0,H,F)], '#0a0c0d');            // дальняя стена
    poly([P(0,0,1), P(0,0,F), P(0,H,F), P(0,H,1)], side(0, VX));           // левая стена
    poly([P(W,0,1), P(W,0,F), P(W,H,F), P(W,H,1)], side(W, VX));           // правая стена
    poly([P(0,0,1), P(W,0,1), P(W,0,F), P(0,0,F)], '#07080a');             // потолок
    poly([P(0,H,1), P(W,H,1), P(W,H,F), P(0,H,F)], '#0d0d0f');             // пол
    [1.35, 1.8, 2.4, 3.2, 4.3, 5.5].forEach(z => {                          // швы панелей
      [0, H].forEach(Y => line(P(0,Y,z), P(W,Y,z), '#15181b'));
      [0, W].forEach(X => line(P(X,0,z), P(X,H,z), '#15181b'));
    });
    [0.25, 0.5, 0.75].forEach(k => line(P(W*k,H,1), P(W*k,H,F), '#111315'));
    [[0,1.55,2.35], [0,3.1,3.9], [W,2,2.8], [W,4.3,5.1]].forEach(([X, a, b]) => {   // металлические двери
      const d = (b - a) * 0.15;
      poly([P(X,H*.22,a), P(X,H*.22,b), P(X,H,b), P(X,H,a)], '#0e1215', '#262e35');
      poly([P(X,H*.35,a+d), P(X,H*.35,b-d), P(X,H*.9,b-d), P(X,H*.9,a+d)], '#0b0e10', '#1b2127');
      leds.push(P(X, H * 0.28, (a + b) / 2));
    });
    [1.7, 2.9, 4.5].forEach(z => { const p = P(W / 2, 0, z); lamps.push({ x: p[0], y: p[1], z, f: 1, until: 0 }); });
  }

  function figure(t, a) {                      // неясный силуэт в конце коридора
    cx.save();
    cx.translate(VX + 3, P(0, H, F)[1]); cx.scale(0.8, 0.8); cx.rotate(Math.sin(t * 0.4) * 0.015);
    cx.globalAlpha = a; cx.fillStyle = '#010101';
    cx.beginPath(); cx.ellipse(0, -29, 3, 4.2, 0, 0, 7); cx.fill();
    cx.fillRect(-5, -25, 10, 3); cx.fillRect(-3, -22, 6, 11);
    cx.fillRect(-3, -11, 2, 11); cx.fillRect(1, -11, 2, 11);
    cx.fillRect(-6, -24, 1.5, 17); cx.fillRect(4.5, -24, 1.5, 17);
    cx.restore();
  }

  const dust = Array.from({ length: 45 }, () => ({ x: rnd() * W, y: rnd() * H, vx: (rnd() - 0.5) * 4, vy: (rnd() - 0.5) * 2.5, a: 0.1 + rnd() * 0.3 }));
  const fogs = Array.from({ length: 4 }, (_, i) => ({ x: rnd() * W, y: H * 0.55 + rnd() * H * 0.2, s: 1 + rnd(), v: (i % 2 ? 1 : -1) * (2 + rnd() * 3) }));
  let last = 0, glitchUntil = 0, lossUntil = 0, nextGlitch = 2, nextLoss = 9;
  let raf = 0, running = false, built = false;   // управление циклом: start() / stop()

  function frame(ms) {
    raf = 0;
    if (!running) return;                      // stop() вызван — цикл не продолжается
    raf = requestAnimationFrame(frame);
    if (ms - last < 33) return;                // ~30 FPS
    const dt = Math.min((ms - last) / 1000, 0.1), t = ms / 1000;
    last = ms;
    cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
    cx.drawImage(scene, 0, 0);

    cx.globalCompositeOperation = 'lighter';   // свет: аварийные лампы, индикаторы
    cx.globalAlpha = 0.25; cx.drawImage(greenGlow, VX - 24, VY - 24, 48, 48);
    lamps.forEach(l => {
      if (t > l.until) { l.f = 1; if (rnd() < 0.001) l.until = t + 0.15 + rnd() * 0.45; }
      else l.f = rnd() < 0.5 ? 0.12 : 0.8;
      const s = 150 / l.z, w = 16 / l.z;
      cx.globalAlpha = 0.55 * l.f * (0.75 + 0.25 * Math.sin(t * 2 + l.z));
      cx.drawImage(redGlow, l.x - s / 2, l.y - s / 5, s, s);
      cx.globalAlpha = l.f; cx.fillStyle = '#ff3b30'; cx.fillRect(l.x - w / 2, l.y, w, 2);
    });
    leds.forEach((p, i) => {
      cx.globalAlpha = Math.sin(t * 1.5 + i * 2) > 0.6 ? 0.3 : 0.8;
      cx.drawImage(greenGlow, p[0] - 8, p[1] - 8);
      cx.fillStyle = '#4dff88'; cx.fillRect(p[0] - 1, p[1] - 1, 2, 2);
    });

    cx.globalCompositeOperation = 'source-over';
    figure(t, 0.5 + 0.4 * Math.sin(t * 0.3));
    fogs.forEach(f => {                        // туман
      f.x += f.v * dt; if (f.x > W + 100) f.x = -100; if (f.x < -100) f.x = W + 100;
      const s = 192 * f.s; cx.globalAlpha = 0.07; cx.drawImage(fogSpr, f.x - s / 2, f.y - s / 3, s, s * 0.6);
    });
    cx.globalAlpha = 1;
    dust.forEach(d => {                        // пыль
      d.x = (d.x + d.vx * dt + W) % W; d.y = (d.y + d.vy * dt + H) % H;
      cx.fillStyle = `rgba(210,190,190,${d.a})`; cx.fillRect(d.x | 0, d.y | 0, 1, 1);
    });

    if (rnd() < 0.08) { cx.fillStyle = 'rgba(255,255,255,.05)'; cx.fillRect(0, rnd() * H | 0, W, 1); }
    if (t > nextGlitch) { glitchUntil = t + 0.12; nextGlitch = t + 3 + rnd() * 6; }
    if (t > nextLoss) { lossUntil = t + 0.15 + rnd() * 0.2; nextLoss = t + 12 + rnd() * 14; }
    if (t < glitchUntil) for (let i = 0; i < 3; i++) {           // разрыв строк
      const y = rnd() * H | 0, h = 2 + rnd() * 14 | 0;
      cx.drawImage(cv, 0, y, W, h, (rnd() - 0.5) * 16, y, W, h);
    }
    if (t < lossUntil) {                                           // потеря сигнала
      cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { cx.fillStyle = `rgba(200,200,200,${rnd() * 0.25})`; cx.fillRect(rnd() * W, rnd() * H | 0, 20 + rnd() * 80, 1); }
    }
  }

  S.background = {
    start() {
      if (running) return;                     // повторный вызов не создаёт второй цикл
      last = 0;                                // после паузы время кадров считается заново
      running = true;
      if (!built) { build(); built = true; }   // сцена рисуется один раз
      if (!raf) raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
  };
})(window.SL = window.SL || {});
