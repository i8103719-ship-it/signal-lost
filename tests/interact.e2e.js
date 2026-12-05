// tests/power-switch.e2e.js — этап 3.15: рубильник и свет Центрального поста.
// Запуск: NODE_PATH=<node_modules> node tests/power-switch.e2e.js   (Chromium с эмуляцией Android, не реальное устройство)
'use strict';
const path = require('path');
const { chromium, devices } = require('playwright');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const SHOTS = process.env.SHOTS || '';
let ok = 0, bad = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('  ✓ ' + n); } else { bad++; console.log('  ✗ ' + n + (d !== undefined ? ' — ' + JSON.stringify(d) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const cdp = await ctx.newCDPSession(page);
  const tapAt = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await sleep(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x, y, id: 1 }] }); await sleep(80); };
  const frames = n => page.evaluate(k => new Promise(r => { let i = 0; (function f() { if (++i > k) r(); else requestAnimationFrame(f); })(); }), n);
  const at = async (x, y) => { await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [x, y]); await frames(6); };
  const tapInteract = async () => { const c = await page.evaluate(() => { const r = document.querySelector('.sl-interact__btn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await tapAt(c.x, c.y); };
  const start = async () => { await page.evaluate(() => { SL.game.start(); }); await frames(4); };
  // Доля тёмных (почти чёрных) пикселей в прямоугольнике холста, заданном в мировых координатах.
  const dark = (x, y, w, h) => page.evaluate(([x, y, w, h]) => {
    const cv = SL.game.getCanvas(), cam = SL.game.getCamera(), g = cv.getContext('2d');
    const dpr = cv.width / innerWidth, zoom = Math.max(1, Math.round(Math.min(innerWidth, innerHeight) / 300)), k = dpr * zoom;
    const sx = Math.max(0, Math.round((x - Math.round(cam.x)) * k)), sy = Math.max(0, Math.round((y - Math.round(cam.y)) * k));
    const sw = Math.min(cv.width - sx, Math.round(w * k)), sh = Math.min(cv.height - sy, Math.round(h * k));
    if (sw <= 0 || sh <= 0) return -1;
    const d = g.getImageData(sx, sy, sw, sh).data; let n = 0, t = 0;
    for (let i = 0; i < d.length; i += 4) { t++; if (d[i] + d[i + 1] + d[i + 2] < 12) n++; }
    return n / t;
  }, [x, y, w, h]);
  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

  await page.goto(URL); await page.waitForTimeout(300);
  console.log('Подключение');
  check('SL.powerSwitch, объект взаимодействия и свет комнаты', await page.evaluate(() => !!SL.powerSwitch && SL.interact.has('power-switch-hub') && typeof SL.flashlight.setRoomLight === 'function'));
  check('Рубильник один, в Центральном посту', await page.evaluate(() => {
    const p = SL.powerSwitch.PANEL, r = SL.world.rooms.find(r => r.id === 'hub');
    return SL.interact.list().filter(id => /switch/i.test(id)).length === 1 && p.x >= r.x && p.x + p.w <= r.x + r.w && p.y < r.y;
  }));
  check('Панель не пересекает проходимую зону (стена)', await page.evaluate(() => { const p = SL.powerSwitch.PANEL; return !SL.world.walls.every(w => !(p.x < w.x + w.w && p.x + p.w > w.x && p.y < w.y + w.h && p.y + p.h > w.y)); }));

  await start();
  console.log('Взаимодействие');
  await at(656, 44);
  check('Подсказка «Включить свет» у рубильника', await page.evaluate(() => (SL.interact.getTarget() || {}).label === 'Включить свет'), await page.evaluate(() => SL.interact.getTarget()));
  check('Свет выключен, фонарик выключен', await page.evaluate(() => !SL.powerSwitch.isOn() && !SL.flashlight.isOn() && !SL.flashlight.isRoomLightOn('hub-main')));
  const dkOff = await dark(40, 40, 880, 560);
  check('Комната тёмная (>95 % чёрного)', dkOff > 0.95, dkOff);
  await shot('1-off');

  await tapInteract();
  await sleep(120);
  const mid = await page.evaluate(() => SL.powerSwitch.isOn());
  check('Касание кнопки: рубильник включён', mid === true);
  await sleep(1100); await frames(3);
  check('Свет комнаты включён, фонарик не тронут', await page.evaluate(() => SL.flashlight.isRoomLightOn('hub-main') && !SL.flashlight.isOn() && SL.flashlight.getCharge() === 8));
  const dkOn = await dark(40, 40, 880, 560);
  check('Вся комната освещена (чёрного <30 %, до включения было >95 %)', dkOn < 0.3, dkOn);
  const far = [[60, 60], [860, 60], [60, 560], [860, 560], [480, 320]];
  const res = []; for (const f of far) { await at(Math.min(Math.max(f[0], 60), 880), Math.min(Math.max(f[1], 60), 580)); res.push(await dark(f[0] - 20, f[1] - 20, 40, 40)); }
  check('Все углы комнаты не чёрные', res.every(v => v >= 0 && v < 0.2), res);
  await at(656, 44);
  await shot('2-on');
  check('Подсказка «Выключить свет»', await page.evaluate(() => (SL.interact.getTarget() || {}).label === 'Выключить свет'));
  check('Предметы в освещённой комнате считаются освещёнными (isLit)', await page.evaluate(() => SL.flashlight.isLit(560, 340, 16, 16) && !SL.flashlight.isLit(1200, 240, 16, 16)));
  await at(960 + 32, 300);
  const outside = await dark(1010, 300, 8, 8);
  check('За пределами комнаты по-прежнему темно', outside > 0.9, outside);

  console.log('Фонарик не изменился');
  await page.evaluate(() => { SL.flashlight.set(true); }); await at(1200, 200); await frames(3);
  const lamp = await dark(1170, 170, 60, 60), away = await dark(1400, 100, 60, 60);
  check('Фонарик освещает круг в тёмной комнате (лаборатория)', lamp < 0.3 && away > 0.9, [lamp, away]);
  await page.evaluate(() => SL.flashlight.set(false));

  console.log('Выключение');
  await at(656, 44); await sleep(500);
  await tapInteract(); await sleep(1000); await frames(3);
  check('Повторное касание выключает свет', await page.evaluate(() => !SL.powerSwitch.isOn() && !SL.flashlight.isRoomLightOn('hub-main')));
  check('Комната снова тёмная', await dark(40, 40, 880, 560) > 0.95);
  check('Нельзя «задавить» рычаг во время анимации', await page.evaluate(async () => { SL.powerSwitch.toggle(); const a = SL.powerSwitch.toggle(); return a === false && SL.powerSwitch.isOn() === true; }));
  await sleep(500);

  console.log('Сохранение');
  await page.evaluate(() => SL.save.save('test'));
  const sec = await page.evaluate(() => JSON.parse(localStorage.getItem('signalLost.save')).sections['power-switch']);
  check('Секция power-switch в сохранении: on = true', sec && sec.on === true, sec);
  await page.evaluate(() => SL.game.stop());
  check('После остановки рубильник и свет выключены', await page.evaluate(() => !SL.powerSwitch.isOn() && !SL.flashlight.isRoomLightOn('hub-main')));
  await page.reload(); await page.waitForTimeout(300);
  await page.evaluate(() => { SL.save.apply(); SL.game.start(); }); await frames(6);
  check('После перезагрузки страницы и CONTINUE свет включён сразу', await page.evaluate(() => SL.powerSwitch.isOn() && SL.flashlight.isRoomLightOn('hub-main')));
  check('Комната освещена без анимации', await dark(40, 40, 880, 560) < 0.3);
  await page.evaluate(() => SL.game.stop());
  await page.evaluate(() => { SL.game.start(); }); await frames(4);
  check('Новая партия: свет выключен', await page.evaluate(() => !SL.powerSwitch.isOn()));

  console.log('Английский');
  await page.evaluate(() => { SL.settings.get().lang = 'en'; });
  await at(656, 44);
  check('EN: «Turn on the lights»', await page.evaluate(() => (SL.interact.getTarget() || {}).label === 'Turn on the lights'));
  check('Ошибок JS нет', errs.length === 0, errs);
  await browser.close();
  console.log('\nПройдено: ' + ok + ', провалено: ' + bad);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
