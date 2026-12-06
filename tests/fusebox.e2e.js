// tests/fusebox.e2e.js — этап 2: извлечение предохранителя из щитка Генераторной.
// Запуск: NODE_PATH=<node_modules> node tests/fusebox.e2e.js   (Chromium с эмуляцией Android, не реальное устройство)
// Скриншоты: SHOTS=/путь node tests/fusebox.e2e.js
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
  const mk = async (w, h) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
    const cdp = await ctx.newCDPSession(page);
    return { ctx, page, errs, cdp };
  };
  let { ctx, page, errs, cdp } = await mk(915, 412);
  const tapAt = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await sleep(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(120); };
  const center = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
  const tapSel = async sel => { const c = await center(sel); await tapAt(c.x, c.y); };
  const frames = n => page.evaluate(k => new Promise(r => { let i = 0; (function f() { if (++i > k) r(); else requestAnimationFrame(f); })(); }), n);
  const st = () => page.evaluate(() => SL.fusebox.state());
  const inv = () => page.evaluate(() => SL.inventory.list());
  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const FB = { x: 148, y: 1016 };                                  // у щитка Генераторной
  const startAtBox = async () => { await page.evaluate(() => { SL.game.start(); }); await frames(4); await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [FB.x, FB.y]); await frames(6); };
  const tapInteract = async () => tapSel('.sl-interact__btn');
  const openViaButton = async () => { await tapInteract(); await frames(6); };

  await page.goto(URL); await page.waitForTimeout(300);
  console.log('Подключение');
  check('SL.fusebox: новые методы', await page.evaluate(() => ['detach', 'extract', 'state'].every(n => typeof SL.fusebox[n] === 'function')));
  check('SL.audio.rivet добавлен', await page.evaluate(() => typeof SL.audio.rivet === 'function'));
  check('Нового инвентаря нет: используется SL.inventory', await page.evaluate(() => typeof SL.inventory.add === 'function' && SL.items.has('fuse')));

  console.log('Открытие щитка (касание кнопки взаимодействия)');
  await startAtBox();
  check('Цель взаимодействия — щиток', await page.evaluate(() => (SL.interact.getTarget() || {}).id) === 'gen-fusebox-faulty');
  await openViaButton();
  check('Экран открыт, игра на паузе', await page.evaluate(() => SL.fusebox.isOpen() && SL.game.isPaused()));
  check('Начальное состояние: обе заклёпки на месте', JSON.stringify(await st()) === JSON.stringify({ top: false, bottom: false, taken: false, free: false }), await st());
  const sizes = await page.evaluate(() => ['top', 'bottom'].map(id => { const r = document.querySelector('[data-rivet=' + id + ']').getBoundingClientRect(); return [r.width, r.height]; }));
  check('Кнопки заклёпок ≥ 44 px для касания', sizes.every(s => s[0] >= 44 && s[1] >= 44), sizes);
  const vis = await page.evaluate(() => ({ take: document.querySelector('.sl-fb__take').offsetParent !== null, prog: document.querySelector('.sl-fb__prog').offsetParent !== null }));
  check('Кнопки «Извлечь» нет, прогресс виден', !vis.take && vis.prog, vis);
  check('Кнопки заклёпок не пересекаются', await page.evaluate(() => { const a = document.querySelector('[data-rivet=top]').getBoundingClientRect(), b = document.querySelector('[data-rivet=bottom]').getBoundingClientRect(); return a.bottom <= b.top; }));
  await shot('1-closed-rivets');

  console.log('Заклёпки: по отдельности');
  await page.evaluate(() => { window.__snd = []; const a = SL.audio.rivet; SL.audio.rivet = function (w) { window.__snd.push(w); return a.apply(this, arguments); }; });
  await tapSel('[data-rivet=bottom]');
  check('Нижняя открепилась, верхняя осталась', (s => s.bottom && !s.top && !s.free)(await st()), await st());
  check('Звук: один вызов для нижней', JSON.stringify(await page.evaluate(() => window.__snd)) === '["bottom"]', await page.evaluate(() => window.__snd));
  await sleep(60); await shot('2-anim-bottom');
  check('Кнопка «Извлечь» ещё скрыта', await page.evaluate(() => document.querySelector('.sl-fb__take').offsetParent === null));
  check('Кнопка нижней заклёпки убрана, верхней — нет', await page.evaluate(() => document.querySelector('[data-rivet=bottom]').hidden && !document.querySelector('[data-rivet=top]').hidden));
  await tapSel('[data-rivet=top]');                                   // у верхней осталась рабочая накладка
  check('Верхняя открепилась, предохранитель свободен', (s => s.top && s.bottom && s.free && !s.taken)(await st()), await st());
  check('Звуки заклёпок разные: bottom, top', JSON.stringify(await page.evaluate(() => window.__snd)) === '["bottom","top"]', await page.evaluate(() => window.__snd));
  const rv = await page.evaluate(() => { SL.audio.start(); return null; });
  await sleep(700);
  check('Кнопка «Извлечь предохранитель» показана (≥ 48 px)', await (async () => { const c = await center('.sl-fb__take'); return c.h >= 48 && c.w >= 44; })());
  check('Текст кнопки RU', (await page.innerText('.sl-fb__take')).trim().toLowerCase() === 'извлечь предохранитель');
  await shot('3-free');

  console.log('Анимация: движется, затем гаснет');
  await tapSel('.sl-fb__exit'); await frames(4);
  await page.evaluate(() => SL.fusebox.open()); await frames(3);
  await page.evaluate(() => { SL.fusebox.close(); });

  console.log('Сохранение состояния: закрытие и переход между комнатами');
  check('Экран закрыт, игра продолжается', await page.evaluate(() => !SL.fusebox.isOpen() && !SL.game.isPaused()));
  check('Состояние осталось после закрытия', (await st()).free === true);
  await page.evaluate(() => SL.player.setPosition(700, 540)); await frames(6);          // Центральный пост
  await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [FB.x, FB.y]); await frames(6);
  await openViaButton();
  check('После перехода между комнатами заклёпки сняты, кнопка на месте', (await st()).free && await page.evaluate(() => document.querySelector('.sl-fb__take').offsetParent !== null));
  check('Секция fusebox записана в сохранение', await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('signalLost.save')); return JSON.stringify(o.sections.fusebox) === JSON.stringify({ top: true, bottom: true, taken: false }); }));

  console.log('Извлечение');
  const before = await inv();
  await tapSel('.sl-fb__take');
  await sleep(500);
  check('Предохранитель добавлен в существующий инвентарь', JSON.stringify(await inv()) === JSON.stringify(before.concat(['fuse'])), await inv());
  check('taken = true, кнопка скрыта', (await st()).taken && await page.evaluate(() => document.querySelector('.sl-fb__take').offsetParent === null));
  check('Заметка «добавлен в инвентарь» показана', (await page.innerText('.sl-fb__note')).includes('инвентарь'));
  check('Кнопки заклёпок убраны', await page.evaluate(() => [...document.querySelectorAll('.sl-fb__rivet')].every(b => b.offsetParent === null)));
  await shot('4-taken');
  check('Повторное извлечение через API: false', await page.evaluate(() => SL.fusebox.extract()) === false);
  check('Повторное нажатие на заклёпку: false', await page.evaluate(() => SL.fusebox.detach('top')) === false);
  await tapAt(...(Object.values(await center('.sl-fb__stage')).slice(0, 2)));
  check('В инвентаре по-прежнему один предохранитель', (await inv()).filter(i => i === 'fuse').length === 1, await inv());
  check('Секция сохранения: taken', await page.evaluate(() => JSON.parse(localStorage.getItem('signalLost.save')).sections.fusebox.taken === true));
  await page.evaluate(() => SL.fusebox.close()); await frames(4);

  console.log('Повторное открытие и перезагрузка страницы');
  await openViaButton();
  check('Щиток помнит: гнездо пусто, извлечь нельзя', (await st()).taken && (await page.innerText('.sl-fb__info')).includes('пусто'));
  await page.evaluate(() => SL.fusebox.close()); await frames(4);
  await page.evaluate(() => SL.save.save('test'));
  await page.reload(); await page.waitForTimeout(300);
  await page.evaluate(() => { SL.save.apply(); SL.game.start(); }); await frames(4);
  check('После перезагрузки (Continue): taken и предохранитель в инвентаре', (await st()).taken && (await inv()).includes('fuse'), [await st(), await inv()]);
  await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [FB.x, FB.y]); await frames(6);
  await openViaButton();
  check('После перезагрузки извлечь повторно нельзя', await page.evaluate(() => SL.fusebox.extract()) === false && (await inv()).filter(i => i === 'fuse').length === 1);
  await page.evaluate(() => SL.fusebox.close()); await frames(3);

  console.log('Новая партия сбрасывает щиток');
  await page.evaluate(() => SL.game.stop()); await frames(3);
  check('После остановки игры щиток нетронут', JSON.stringify(await st()) === JSON.stringify({ top: false, bottom: false, taken: false, free: false }), await st());
  await page.evaluate(() => SL.game.start()); await frames(4);
  check('Новая партия: инвентарь пуст', (await inv()).length === 0);

  console.log('Один снятый предохранитель сохраняется частично');
  await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [FB.x, FB.y]); await frames(6);
  await openViaButton();
  await tapSel('[data-rivet=top]');
  await page.evaluate(() => SL.fusebox.close()); await frames(3);
  await page.evaluate(() => SL.save.save('test')); await page.reload(); await page.waitForTimeout(300);
  await page.evaluate(() => { SL.save.apply(); SL.game.start(); }); await frames(4);
  check('Только верхняя снята после перезагрузки', JSON.stringify(await st()) === JSON.stringify({ top: true, bottom: false, taken: false, free: false }), await st());
  const broken = await page.evaluate(() => {
    SL.game.stop();
    const o = JSON.parse(localStorage.getItem('signalLost.save')); o.sections.fusebox = { top: false, bottom: false, taken: true };
    localStorage.setItem('signalLost.save', JSON.stringify(o));
    SL.save.apply(); return SL.fusebox.state();
  });
  check('Невозможное сохранение (taken без заклёпок) исправляется: все три флага', broken.top && broken.bottom && broken.taken, broken);
  const junk = await page.evaluate(() => {
    const o = JSON.parse(localStorage.getItem('signalLost.save')); o.sections.fusebox = 'мусор';
    localStorage.setItem('signalLost.save', JSON.stringify(o));
    SL.save.apply(); return SL.fusebox.state();
  });
  check('Мусор в секции не ломает: щиток нетронут', !junk.top && !junk.bottom && !junk.taken, junk);
  await page.evaluate(() => SL.game.start()); await frames(4);

  console.log('Инвентарь заполнен: предохранитель не пропадает');
  await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [FB.x, FB.y]); await frames(6);
  await openViaButton();
  for (const id of ['top', 'bottom']) if (!(await st())[id]) { await tapSel('[data-rivet=' + id + ']'); await sleep(100); }
  await page.evaluate(() => { while (!SL.inventory.isFull()) SL.inventory.add('battery'); });
  await tapSel('.sl-fb__take'); await sleep(100);
  check('При полном инвентаре предохранитель остаётся в щитке', !(await st()).taken && !(await inv()).includes('fuse'), await st());
  check('Показано «Инвентарь заполнен», кнопка осталась', (await page.innerText('.sl-fb__note')).includes('заполнен') && await page.evaluate(() => document.querySelector('.sl-fb__take').offsetParent !== null));
  await page.evaluate(() => SL.inventory.remove('battery'));
  await tapSel('.sl-fb__take'); await sleep(100);
  check('После освобождения места извлекается', (await st()).taken && (await inv()).includes('fuse'));
  await page.evaluate(() => SL.fusebox.close()); await frames(3);

  console.log('Английский язык');
  await page.evaluate(() => { SL.game.stop(); SL.settings.get().lang = 'en'; });   // модули читают язык через SL.settings.get().lang
  const lang = await page.evaluate(() => SL.settings.get().lang);
  check('Язык переключён на EN', lang === 'en', lang);
  await page.evaluate(() => SL.game.start()); await frames(4);
  await page.evaluate(([a, b]) => SL.player.setPosition(a, b), [FB.x, FB.y]); await frames(6);
  await openViaButton();
  check('EN: подсказка и подпись заклёпки', (await page.innerText('.sl-fb__hint')).includes('Tap a rivet') && (await page.getAttribute('[data-rivet=top]', 'aria-label')).includes('Top rivet'));
  await tapSel('[data-rivet=top]'); await tapSel('[data-rivet=bottom]'); await sleep(500);
  check('EN: кнопка «Take the fuse»', (await page.innerText('.sl-fb__take')).trim().toLowerCase() === 'take the fuse');
  await shot('5-en-free');
  await tapSel('.sl-fb__take'); await sleep(300);
  check('EN: заметка о добавлении', (await page.innerText('.sl-fb__note')).includes('inventory'));
  await tapSel('.sl-fb__exit'); await frames(4);
  check('Выход возвращает управление', await page.evaluate(() => !SL.game.isPaused()));

  check('Ошибок JS нет', errs.length === 0, errs);
  await ctx.close();

  console.log('Низкий экран 800×360: всё помещается');
  ({ ctx, page, errs, cdp } = await mk(800, 360));
  await page.goto(URL); await page.waitForTimeout(300);
  await startAtBox(); await openViaButton();
  await tapSel('[data-rivet=top]'); await tapSel('[data-rivet=bottom]'); await sleep(500);
  const fit = await page.evaluate(() => { const i = document.querySelector('.sl-fb__info').getBoundingClientRect(), t = document.querySelector('.sl-fb__take').getBoundingClientRect(), c = document.querySelector('.sl-fb__card').getBoundingClientRect(); return { takeInInfo: t.bottom <= i.bottom + 1 && t.top >= i.top, infoInCard: i.bottom <= c.bottom, sw: document.querySelector('.sl-fb__info').scrollHeight, ch: document.querySelector('.sl-fb__info').clientHeight }; });
  check('Кнопка внутри панели, без обрезки', fit.takeInInfo && fit.infoInCard && fit.sw <= fit.ch + 1, fit);
  await shot('6-small-free');
  check('Ошибок JS нет (800×360)', errs.length === 0, errs);
  await ctx.close();

  await browser.close();
  console.log('\nИтого: ' + ok + ' ✓, ' + bad + ' ✗');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
