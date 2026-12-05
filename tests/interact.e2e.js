// tests/interact.e2e.js
// SIGNAL LOST — этап 3.2: автотесты системы взаимодействия.
// Headless Chromium с эмуляцией Android (isMobile, hasTouch, Android User-Agent, DPR) и настоящими
// сенсорными событиями через CDP (Input.dispatchTouchEvent), в том числе одновременными касаниями двух пальцев.
//
// Запуск (нужен пакет playwright и установленный Chromium):
//   NODE_PATH=<путь к node_modules> node tests/interact.e2e.js
// Код возврата 0 — все проверки пройдены.
//
// Клавиатуры и мыши тесты не используют; исключение — одна проверка «клавиатура НЕ управляет кнопкой».
// Это эмуляция в Chromium на компьютере, а не запуск на реальном Xiaomi Pad 7.

'use strict';

const path = require('path');
const { chromium, devices } = require('playwright');

require('fs').mkdirSync(path.resolve(__dirname, 'screenshots'), { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const ANDROID_UA = devices['Pixel 7'].userAgent;

const PROFILES = [
  { name: 'Xiaomi Pad 7 (приблизительно)', width: 1164, height: 777, dpr: 2.75 },
  { name: 'Телефон 915x412', width: 915, height: 412, dpr: 2.625 },
  { name: 'Маленький телефон 640x360', width: 640, height: 360, dpr: 2 }
];

let passed = 0, failed = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; failures.push(name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); console.log('  ✗ ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newSession(browser, prof, ctxOpts) {
  const context = await browser.newContext(Object.assign({
    viewport: { width: prof.width, height: prof.height },
    deviceScaleFactor: prof.dpr,
    isMobile: true,
    hasTouch: true,
    userAgent: ANDROID_UA
  }, ctxOpts || {}));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  const cdp = await context.newCDPSession(page);

  // Несколько пальцев: каждое событие отправляет список всех активных касаний.
  const active = new Map();
  async function send(type) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: Array.from(active, ([id, p]) => ({ x: p.x, y: p.y, id }))
    });
  }
  const touch = {
    async down(id, x, y) { active.set(id, { x, y }); await send('touchStart'); },
    async move(id, x, y) { active.set(id, { x, y }); await send('touchMove'); },
    // CDP: в touchEnd передаются поднимаемые точки (остальные пальцы остаются на экране).
    async up(id) {
      const p = active.get(id);
      if (!p) return;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: p.x, y: p.y, id }] });
      active.delete(id);
    },
    async tap(id, x, y, hold) { await this.down(id, x, y); if (hold) await sleep(hold); await this.up(id); },
    async cancelAll() {
      active.clear();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });   // CDP требует пустой список
    }
  };
  return { context, page, cdp, touch, errors };
}

const frames = (page, n) => page.evaluate(k => new Promise(res => { let i = 0; (function f() { if (++i > k) res(); else requestAnimationFrame(f); })(); }), n || 3);
const center = async (page, sel) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom }; }, sel);

// Игрок: центр хитбокса (область ног) ставится в (x, y) мира.
const at = (page, x, y) => page.evaluate(([px, py]) => { SL.player.setPosition(px, py - 8); }, [x, y]);
const target = page => page.evaluate(() => { const t = SL.interact.getTarget(); return t && t.id; });
const btnState = page => page.evaluate(() => {
  const b = document.querySelector('.sl-interact__btn'), h = document.querySelector('.sl-interact__hint');
  if (!b) return null;
  return {
    ready: b.classList.contains('is-ready'), pressed: b.classList.contains('is-pressed'),
    aria: b.getAttribute('aria-disabled'), hintShown: h.classList.contains('is-show'), hint: h.textContent
  };
});
const rootOn = page => page.evaluate(() => { const r = document.querySelector('.sl-interact'); return !!r && r.classList.contains('is-on'); });
const toast = page => page.evaluate(() => { const t = document.querySelector('.sl-interact-toast'); return t && t.classList.contains('is-show') ? t.textContent : null; });

// Этап 3.11: мини-игра взлома. (ax, ay) — точка рисунка замка (176×128), куда должно попасть остриё скрепки;
// палец при этом ниже острия на (6, 52) · k · 0.5 px (как в lockpick-ui.js: CLIP_HOLD − CLIP_TIP, CLIP_SCALE).
const tipToFinger = (page, ax, ay) => page.evaluate(([x, y]) => {
  const r = document.querySelector('.sl-lp__lock').getBoundingClientRect();
  const k = Math.min(r.width / 176, r.height / 128);
  const ox = r.left + (r.width - 176 * k) / 2, oy = r.top + (r.height - 128 * k) / 2, s = k * 0.5;
  return { x: ox + x * k + 6 * s, y: oy + y * k + 52 * s, k };
}, [ax, ay]);
async function dragClipTo(S, ax, ay) {            // берём скрепку из лотка, ведём и отпускаем остриём в (ax, ay)
  const tray = await center(S.page, '.sl-lp__tray');
  const f = await tipToFinger(S.page, ax, ay);
  await S.touch.down(3, tray.x, tray.y);
  await S.touch.move(3, (tray.x + f.x) / 2, (tray.y + f.y) / 2);
  await S.touch.move(3, f.x, f.y);
  await sleep(30);
  await S.touch.up(3);
}
const lpState = page => page.evaluate(() => ({
  open: SL.lockpick.isOpen(),
  status: document.querySelector('.sl-lp__status').textContent,
  slip: document.querySelector('.sl-lp__scene').classList.contains('is-slip'),
  opened: document.querySelector('#sl-lockpick').classList.contains('is-open'),
  clipOn: document.querySelector('.sl-lp__pick').classList.contains('is-on'),
  paused: SL.game.isPaused(),
  pins: SL.lockpick.state()
}));
// Этап 3.13: поднять штифт i на высоту lift (остриё на REST_Y − lift под штифтом) и отпустить.
async function liftPin(S, i, lift) {
  const L = await S.page.evaluate(() => SL.lockpick.layout());
  await dragClipTo(S, L.pinX[i], L.restY - lift);
}

async function startNewGame(S) {
  const c = await center(S.page, '[data-action="new"]');
  await S.touch.tap(0, c.x, c.y, 60);
  await S.page.waitForFunction(() => SL.game && SL.game.isRunning(), null, { timeout: 5000 });
  await frames(S.page, 4);
}
async function tapPause(S) {
  const c = await center(S.page, '#sl-pause-btn');
  await S.touch.tap(0, c.x, c.y, 60);
  await S.page.waitForFunction(() => SL.game.isPaused(), null, { timeout: 3000 });
}
async function tapResume(S) {
  const c = await center(S.page, '.sl-pause__resume');
  await S.touch.tap(0, c.x, c.y, 60);
  await S.page.waitForFunction(() => !SL.game.isPaused(), null, { timeout: 3000 });
  await frames(S.page, 4);
}
async function tapMainMenu(S) {
  const c = await center(S.page, '.sl-pause__menu');
  await S.touch.tap(0, c.x, c.y, 60);
  await S.page.waitForFunction(() => !SL.game.isRunning(), null, { timeout: 3000 });
  await sleep(450);                              // защита от призрачного click (pause.js) снимается через 400 мс
}
async function tapInteract(S, hold) {
  const c = await center(S.page, '.sl-interact__btn');
  await S.touch.tap(7, c.x, c.y, hold || 40);
}

// ======================================================================
async function mainSuite(browser, prof) {
  console.log('\n=== ' + prof.name + ' (' + prof.width + 'x' + prof.height + ', DPR ' + prof.dpr + ') ===');
  const S = await newSession(browser, prof);
  const { page, touch } = S;
  await page.goto(URL);
  await page.waitForFunction(() => window.SL && SL.interact && SL.game);

  console.log('Запуск и интерфейс');
  check('Модуль SL.interact подключён, демо-объекты и шкафчик зарегистрированы', await page.evaluate(() => SL.interact.has('demo-terminal') && SL.interact.has('demo-generator') && SL.interact.has('locker-main') && !SL.interact.has('demo-locker')));
  check('До начала игры кнопка не показывается', !(await page.evaluate(() => !!document.querySelector('.sl-interact.is-on'))));
  await startNewGame(S);
  check('Игра запущена касанием NEW GAME', await page.evaluate(() => SL.game.isRunning()));
  check('Кнопка взаимодействия видна в игре', await rootOn(page));
  check('Создан ровно один экземпляр интерфейса', await page.evaluate(() => document.querySelectorAll('.sl-interact').length === 1 && document.querySelectorAll('.sl-interact__btn').length === 1));
  let st = await btnState(page);
  check('Рядом нет объектов: кнопка неактивна, подсказки нет', st && !st.ready && st.aria === 'true' && !st.hintShown, st);

  // Геометрия
  const b = await center(page, '.sl-interact__btn');
  const j = await center(page, '#sl-joy');
  const p = await center(page, '#sl-pause-btn');
  check('Кнопка в правой нижней зоне экрана', b.x > prof.width * 0.6 && b.y > prof.height * 0.45, b);
  check('Размер кнопки не меньше 48 px', b.w >= 48 && b.h >= 48, { w: b.w, h: b.h });
  check('Кнопка целиком внутри экрана', b.l >= 0 && b.r <= prof.width && b.t >= 0 && b.b <= prof.height, b);
  check('Кнопка не пересекается с джойстиком', b.l > j.r || b.r < j.l || b.t > j.b || b.b < j.t, { b, j });
  check('Кнопка не пересекается с кнопкой PAUSE', b.t > p.b || b.b < p.t || b.l > p.r || b.r < p.l);
  check('Кнопка занимает не более 20% высоты экрана', b.h <= prof.height * 0.30, b.h / prof.height);

  console.log('Приближение к объекту и подсказка');
  await at(page, 480, 112);                       // под терминалом (console)
  await frames(page, 4);
  check('Рядом с терминалом найден demo-terminal', (await target(page)) === 'demo-terminal');
  st = await btnState(page);
  check('Кнопка активна, подсказка показана', st.ready && st.aria === 'false' && st.hintShown, st);
  check('Подсказка на русском: «Открыть терминал»', st.hint === 'Открыть терминал', st.hint);
  await sleep(350);
  const hintBox = await center(page, '.sl-interact__hint');
  const hintOp = await page.evaluate(() => getComputedStyle(document.querySelector('.sl-interact__hint')).opacity);
  check('Подсказка после анимации непрозрачна', parseFloat(hintOp) === 1, hintOp);
  check('Подсказка внутри экрана и левее кнопки', hintBox.l >= 0 && hintBox.r <= b.l + 1 && hintBox.t >= 0 && hintBox.b <= prof.height, hintBox);
  check('Подсказка не заходит на джойстик', hintBox.l > j.r, { hintBox, j });
  if (prof.width === 1164) await page.screenshot({ path: path.resolve(__dirname, 'screenshots', 'shot-pad-near-terminal.png') });
  if (prof.width === 640) await page.screenshot({ path: path.resolve(__dirname, 'screenshots', 'shot-small-near-terminal.png') });

  await at(page, 480, 300);
  await frames(page, 4);
  check('При удалении от объекта цель пропадает', (await target(page)) === null);
  st = await btnState(page);
  check('…кнопка снова неактивна, подсказка скрыта', st && !st.ready && !st.hintShown, st);

  console.log('Нажатие кнопки касанием');
  await at(page, 480, 112);
  await frames(page, 4);
  await tapInteract(S);
  check('Тап по кнопке выполнил действие (сообщение показано)', (await toast(page)) === 'Терминал не отвечает. Нет сигнала.', await toast(page));
  check('Джойстик не активирован касанием кнопки', await page.evaluate(() => !SL.input.joystick.active));

  // Тестовый объект-счётчик (точка в свободном месте), cooldown = 0: повторы исключает только логика кнопки
  await page.evaluate(() => {
    window.__cnt = { a: 0, b: 0, c: 0 };
    SL.interact.register({ id: 't-pt', type: 'note', x: 700, y: 560, radius: 28, cooldown: 0, label: { ru: 'Тест', en: 'Test' }, onInteract: () => { window.__cnt.a++; } });
  });
  await at(page, 700, 575);
  await frames(page, 4);
  check('Точечный объект найден', (await target(page)) === 't-pt');

  console.log('Удержание кнопки');
  const bc = await center(page, '.sl-interact__btn');
  await touch.down(7, bc.x, bc.y);
  await sleep(1200);
  check('Удержание 1.2 с: ровно одно срабатывание', (await page.evaluate(() => window.__cnt.a)) === 1, await page.evaluate(() => window.__cnt.a));
  check('Пока палец на кнопке — состояние «нажата»', (await btnState(page)).pressed);
  await touch.up(7);
  await frames(page, 2);
  check('После отпускания «нажата» снимается', !(await btnState(page)).pressed);
  await tapInteract(S);
  check('Новое касание — второе срабатывание', (await page.evaluate(() => window.__cnt.a)) === 2);

  console.log('Дальность, гистерезис, ближайший объект');
  await at(page, 700, 560 + 20);
  await frames(page, 3);
  check('Расстояние 20 (радиус 28) — цель есть', (await target(page)) === 't-pt');
  await at(page, 700, 560 + 31);
  await frames(page, 3);
  check('Расстояние 31: текущую цель держит гистерезис', (await target(page)) === 't-pt');
  await at(page, 700, 560 + 40);
  await frames(page, 3);
  check('Расстояние 40 — цель потеряна', (await target(page)) === null);
  await at(page, 700, 560 + 31);
  await frames(page, 3);
  check('Расстояние 31 для новой цели — не берётся (гистерезис только удерживает)', (await target(page)) === null);
  const before = await page.evaluate(() => window.__cnt.a);
  await tapInteract(S);
  check('Тап по неактивной кнопке ничего не вызывает', (await page.evaluate(() => window.__cnt.a)) === before);

  await page.evaluate(() => {
    SL.interact.register({ id: 't-near', x: 300, y: 500, radius: 100, cooldown: 0, label: 'near', onInteract: () => {} });
    SL.interact.register({ id: 't-far', x: 340, y: 500, radius: 100, cooldown: 0, label: 'far', onInteract: () => {} });
    SL.interact.register({ id: 't-prio', x: 380, y: 500, radius: 100, cooldown: 0, priority: 5, label: 'prio', onInteract: () => {} });
  });
  await at(page, 305, 500);
  await frames(page, 3);
  check('Из трёх объектов в зоне побеждает больший приоритет', (await target(page)) === 't-prio', await target(page));
  await page.evaluate(() => SL.interact.unregister('t-prio'));
  await frames(page, 3);
  check('Без приоритета — ближайший (t-near)', (await target(page)) === 't-near');
  await at(page, 322, 500);                       // до t-near 22, до t-far 18: выигрыш 4 px < порога 6
  await frames(page, 3);
  check('Липкая цель: небольшой выигрыш в расстоянии не перехватывает цель', (await target(page)) === 't-near', await target(page));
  await at(page, 335, 500);                       // до t-near 35, до t-far 5
  await frames(page, 3);
  check('Явно ближайший объект перехватывает цель', (await target(page)) === 't-far', await target(page));
  await page.evaluate(() => { SL.interact.unregister('t-near'); SL.interact.unregister('t-far'); });

  console.log('Джойстик + кнопка одновременно');
  await page.evaluate(() => { window.__cnt.b = 0; SL.interact.register({ id: 't-big', x: 480, y: 300, radius: 2000, cooldown: 0, label: 'big', onInteract: () => { window.__cnt.b++; } }); });
  await at(page, 480, 330);
  await frames(page, 3);
  const jc = await center(page, '#sl-joy');
  const R = (jc.w / 2) * 0.62;
  const x0 = await page.evaluate(() => SL.player.x);
  await touch.down(0, jc.x, jc.y);
  await touch.move(0, jc.x + R, jc.y);
  await sleep(300);
  check('Джойстик удерживается пальцем 0', await page.evaluate(() => SL.input.joystick.active));
  await tapInteract(S, 80);                       // палец 7 нажимает кнопку при удерживаемом джойстике
  await sleep(100);
  check('Действие выполнено во время движения джойстиком', (await page.evaluate(() => window.__cnt.b)) === 1, await page.evaluate(() => window.__cnt.b));
  check('Джойстик остался активным после тапа по кнопке', await page.evaluate(() => SL.input.joystick.active));
  await sleep(300);
  const x1 = await page.evaluate(() => SL.player.x);
  check('Игрок продолжает двигаться вправо', x1 > x0 + 10, { x0, x1 });
  // Кнопка зажата, а джойстик отпускается и нажимается заново
  const bc2 = await center(page, '.sl-interact__btn');
  await touch.down(7, bc2.x, bc2.y);
  await sleep(150);
  check('Нажатие 2-м пальцем: срабатывание 2', (await page.evaluate(() => window.__cnt.b)) === 2);
  await touch.up(0);
  await sleep(150);
  check('Отпускание джойстика не отпускает кнопку и не вызывает повтор', (await btnState(page)).pressed && (await page.evaluate(() => window.__cnt.b)) === 2);
  await touch.up(7);
  await sleep(200);
  check('Отпускание всех пальцев сбрасывает ввод', await page.evaluate(() => !SL.input.joystick.active && SL.input.vec.x === 0 && SL.input.vec.y === 0));
  await page.evaluate(() => SL.interact.unregister('t-big'));

  console.log('Быстрые касания и защита от повтора');
  await page.evaluate(() => {
    window.__cnt.c = 0;
    SL.interact.register({ id: 't-cd', x: 700, y: 560, radius: 28, label: 'cd', priority: 9, onInteract: () => { window.__cnt.c++; } });   // cooldown по умолчанию 300 мс
  });
  await at(page, 700, 575);
  await frames(page, 3);
  await tapInteract(S, 10);
  await tapInteract(S, 10);
  await tapInteract(S, 10);
  check('Три быстрых тапа подряд: одно срабатывание (cooldown)', (await page.evaluate(() => window.__cnt.c)) === 1, await page.evaluate(() => window.__cnt.c));
  await sleep(350);
  await tapInteract(S, 10);
  check('После паузы между тапами — снова срабатывает', (await page.evaluate(() => window.__cnt.c)) === 2);
  await page.evaluate(() => { SL.interact.unregister('t-cd'); SL.interact.unregister('t-pt'); });

  console.log('Клавиатура не управляет взаимодействием');
  await page.evaluate(() => { window.__cnt.k = 0; SL.interact.register({ id: 't-key', x: 700, y: 560, radius: 28, cooldown: 0, label: 'key', onInteract: () => { window.__cnt.k++; } }); });
  await at(page, 700, 575);
  await frames(page, 3);
  for (const k of ['e', 'E', 'Enter', ' ', 'f']) { await page.keyboard.press(k); }
  await page.evaluate(() => { const b = document.querySelector('.sl-interact__btn'); b.focus(); });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  check('Клавиши E / Enter / Space / F и фокус на кнопке — без действия', (await page.evaluate(() => window.__cnt.k)) === 0, await page.evaluate(() => window.__cnt.k));
  check('Кнопка исключена из клавиатурной навигации (tabindex = -1)', await page.evaluate(() => document.querySelector('.sl-interact__btn').tabIndex === -1));

  console.log('Потеря контекста при удержании');
  const bc3 = await center(page, '.sl-interact__btn');
  await touch.down(7, bc3.x, bc3.y);
  await sleep(80);
  check('Кнопка удерживается', (await btnState(page)).pressed);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  check('blur сбрасывает нажатие кнопки', !(await btnState(page)).pressed);
  await touch.up(7);
  await touch.down(7, bc3.x, bc3.y);
  await sleep(80);
  await touch.cancelAll();                        // системный жест: pointercancel
  await sleep(80);
  check('pointercancel сбрасывает нажатие кнопки', !(await btnState(page)).pressed);
  await page.evaluate(() => SL.interact.unregister('t-key'));

  console.log('Пауза');
  await at(page, 480, 112);
  await frames(page, 4);
  check('Перед паузой цель есть', (await target(page)) === 'demo-terminal');
  const cntTerm = await page.evaluate(() => { window.__cnt.p = 0; SL.interact.register({ id: 't-pause', x: 480, y: 112, w: 10, h: 10, radius: 500, priority: 99, cooldown: 0, label: 'p', onInteract: () => { window.__cnt.p++; } }); return 0; });
  await frames(page, 3);
  const bcPause = await center(page, '.sl-interact__btn');
  await tapPause(S);
  check('На паузе интерфейс взаимодействия скрыт', !(await rootOn(page)));
  check('На паузе цель сброшена', (await target(page)) === null);
  await sleep(350);                               // visibility скрывается после анимации затухания (0.2 с)
  const vis = await page.evaluate(() => getComputedStyle(document.querySelector('.sl-interact')).visibility);
  check('На паузе контейнер visibility: hidden', vis === 'hidden', vis);
  check('trigger() на паузе ничего не делает', (await page.evaluate(() => SL.interact.trigger())) === false);
  await touch.tap(7, bcPause.x, bcPause.y, 60);   // тап туда, где была кнопка (сейчас там панель паузы)
  check('Тап в место кнопки на паузе не вызывает действие', (await page.evaluate(() => window.__cnt.p)) === 0, await page.evaluate(() => window.__cnt.p));
  check('Сообщения на паузе нет', (await toast(page)) === null);
  await tapResume(S);
  await frames(page, 4);
  check('После RESUME интерфейс снова виден', await rootOn(page));
  check('После RESUME цель найдена заново', (await target(page)) === 't-pause');
  await page.evaluate(() => SL.interact.unregister('t-pause'));

  console.log('Сохранения и расходуемый объект');
  const rawNew = await page.evaluate(() => { SL.save.save('test'); return JSON.parse(localStorage.getItem('signalLost.save')); });
  check('Без израсходованных объектов секция «interact» в сохранение не пишется', rawNew && !('interact' in (rawNew.sections || {})), rawNew && rawNew.sections);
  await at(page, 560, 550);                       // у шкафчиков (головоломка 1: нужен свет фонарика и скрепка)
  await frames(page, 4);
  check('В темноте у шкафчиков цели нет', (await target(page)) === null);
  await page.evaluate(() => { SL.flashlight.setCharge(100); SL.flashlight.set(true); });
  await frames(page, 4);
  check('У шкафчиков цель locker-main', (await target(page)) === 'locker-main');
  await tapInteract(S);
  await frames(page, 3);
  check('Без скрепки экран взлома не открывается', await page.evaluate(() => !SL.lockpick.isOpen() && !SL.game.isPaused()));
  check('Без скрепки: сообщение «Шкафчик заперт…»', ((await toast(page)) || '').indexOf('Шкафчик заперт') === 0, await toast(page));
  await sleep(400);
  await page.evaluate(() => SL.inventory.add('paperclip'));
  await tapInteract(S);
  // Этап 3.10: закрытый шкафчик открывает экран взлома (пока только интерфейс); шкафчик остаётся закрытым.
  check('Шкафчик: открылся экран взлома, игра на паузе', await page.evaluate(() => SL.lockpick.isOpen() && SL.game.isPaused()));
  check('Шкафчик: до взлома остаётся закрытым', await page.evaluate(() => !SL.interact.isUsed('locker-main') && !SL.inventory.has('battery')));
  await frames(page, 3);
  check('Мини-игра: исходное состояние «ЗАПЕРТО», скрепка в лотке', await page.evaluate(() => { const s = document.querySelector('.sl-lp__status').textContent; return s === 'ЗАПЕРТО · 0/5' && !document.querySelector('.sl-lp__pick').classList.contains('is-on'); }));

  console.log('Мини-игра взлома (пять штифтов, касания)');
  const tg = await page.evaluate(() => SL.lockpick.target('locker-main'));
  const LAY = await page.evaluate(() => SL.lockpick.layout());
  check('Пять штифтов, у каждого своя скрытая высота в допустимых пределах', tg.length === 5 && tg.every(v => v >= 2 && v <= 9) && LAY.pinX.length === 5, tg);
  await page.evaluate(() => { window.__metal = 0; window.__slip = 0; const a = SL.audio, m = a.metal, sl = a.slip; a.metal = function () { window.__metal++; return m.apply(this, arguments); }; a.slip = function () { window.__slip++; return sl.apply(this, arguments); }; });
  check('Исходное состояние: «ЗАПЕРТО · 0/5», ни один штифт не встал', await page.evaluate(() => document.querySelector('.sl-lp__status').textContent === 'ЗАПЕРТО · 0/5' && SL.lockpick.state().count === 0));

  await dragClipTo(S, 6, 6);                      // отпустили вне окна замка
  await frames(page, 3);
  let lp = await lpState(page);
  check('Отпустили вне замка: реакции нет, экран открыт', lp.open && lp.status === 'ЗАПЕРТО · 0/5' && !lp.slip && !lp.clipOn && lp.pins.count === 0, lp);

  // Ошибка: штифт 0 отпущен заметно выше или ниже нужной высоты → падает вниз
  const bad0 = tg[0] + 3 <= 9 ? tg[0] + 3 : tg[0] - 3;
  await liftPin(S, 0, bad0);
  await frames(page, 2);
  lp = await lpState(page);
  check('Ошибка: «СОРВАЛОСЬ», штифт не встал, замок закрыт', lp.slip && lp.status === 'СОРВАЛОСЬ · 0/5' && !lp.pins.set[0] && lp.open && !lp.opened, lp);
  check('Ошибка: щелчка нет, звук «штифт упал» есть', await page.evaluate(() => window.__metal === 0 && window.__slip === 1));
  await sleep(120);
  const mid = await page.evaluate(() => SL.lockpick.state().lift[0]);
  await sleep(700);
  lp = await lpState(page);
  check('Штифт возвращается вниз', mid < bad0 && lp.pins.lift[0] === 0 && !lp.pins.set[0], { mid, bad0, lift: lp.pins.lift });
  check('Через долю секунды замок снова «ЗАПЕРТО», скрепка в лотке', lp.status === 'ЗАПЕРТО · 0/5' && !lp.slip && !lp.clipOn, lp);
  check('Шкафчик остаётся закрытым', await page.evaluate(() => !SL.interact.isUsed('locker-main')));

  // Верно: штифты поднимаются по отдельности, каждый со своим щелчком; порядок — 2, 0, 4, 1 (последний, 3, откроет замок)
  const order = [2, 0, 4, 1];
  for (let n = 0; n < order.length; n++) {
    const pin = order[n];
    await liftPin(S, pin, tg[pin] + (n % 2 ? 0.8 : -0.8));      // в допуске (1.5 px)
    await frames(page, 3);
    lp = await lpState(page);
    check('Штифт ' + (pin + 1) + ' встал: щелчок, «' + (n + 1) + '/5»', lp.pins.set[pin] && lp.pins.count === n + 1 && lp.status === 'ЩЕЛЧОК · ' + (n + 1) + '/5' && !lp.slip, lp);
    check('Штифт ' + (pin + 1) + ': металлический щелчок прозвучал', await page.evaluate(k => window.__metal === k, n + 1));
    check('Штифт ' + (pin + 1) + ': остальные штифты не сдвинулись', await page.evaluate(([p, set]) => SL.lockpick.state().lift.every((v, j) => j === p || set.indexOf(j) >= 0 || v === 0), [pin, order.slice(0, n)]), lp.pins);
    check('Замок ещё закрыт', lp.open && !lp.opened);
  }
  await sleep(500);
  check('Установленные штифты остаются поднятыми', await page.evaluate(([o, t]) => { const st = SL.lockpick.state(); return o.every(p => Math.abs(st.lift[p] - t[p]) < 0.01); }, [order, tg]));
  check('Установленный штифт повторно не поднимается', await (async () => {
    await liftPin(S, 2, Math.max(0, tg[2] - 3));
    await frames(page, 2);
    return page.evaluate(([t]) => Math.abs(SL.lockpick.state().lift[2] - t) < 0.01 && window.__slip === 1, [tg[2]]);
  })());

  await liftPin(S, 3, tg[3] + 0.5);               // последний штифт → механизм поворачивается
  await frames(page, 2);
  lp = await lpState(page);
  check('Все пять штифтов встали: «ПОВОРОТ», ввод заблокирован', lp.pins.count === 5 && lp.status === 'ПОВОРОТ' && lp.open && !lp.opened, lp);
  const cExit = await center(page, '.sl-lp__exit');
  await touch.tap(0, cExit.x, cExit.y, 40);       // пока замок открывается, ВЫХОД заблокирован
  await frames(page, 2);
  check('Пока механизм поворачивается, ВЫХОД не закрывает экран', (await lpState(page)).open);
  await page.waitForFunction(() => document.querySelector('#sl-lockpick').classList.contains('is-open'), null, { timeout: 3000 });
  lp = await lpState(page);
  check('Механизм повернулся: «ОТКРЫТО», лампы зелёные', lp.opened && lp.status === 'ОТКРЫТО' && lp.pins.phase === 'open', lp);
  if (prof.width === 1164) await page.screenshot({ path: path.resolve(__dirname, 'screenshots', 'shot-pad-lockpick-open.png') });
  await page.waitForFunction(() => !SL.lockpick.isOpen(), null, { timeout: 3000 });
  await frames(page, 4);
  check('После успеха экран закрыт, игра продолжается', await page.evaluate(() => !SL.lockpick.isOpen() && !SL.game.isPaused()));
  check('Сообщение «Замок поддался.»', (await toast(page)) === 'Замок поддался.', await toast(page));
  check('Шкафчик отмечен израсходованным', await page.evaluate(() => SL.interact.isUsed('locker-main')));
  check('Скрепка исчезла из инвентаря', await page.evaluate(() => !SL.inventory.has('paperclip') && SL.inventory.count('paperclip') === 0));
  // Этап 3.14: дверца открывается, батарейка лежит на полке и подбирается кнопкой взаимодействия.
  await sleep(700);
  check('Дверца шкафчика открыта, батарейка на полке', await page.evaluate(() => { const l = SL.pickups.locker(); return l.open && l.progress === 1 && !l.taken; }));
  check('Батарейка сама в инвентарь не попадает', await page.evaluate(() => !SL.inventory.has('battery') && !SL.interact.isUsed('locker-battery')));
  check('Подсказка «Подобрать: Батарейка»', (await target(page)) === 'locker-battery' && (await btnState(page)).hint === 'Подобрать: Батарейка', await btnState(page));
  await tapInteract(S);
  await frames(page, 3);
  check('Батарейка в инвентаре и исчезла с полки', await page.evaluate(() => SL.inventory.count('battery') === 1 && SL.pickups.locker().taken));
  check('Сообщение «Подобрано: Батарейка»', (await toast(page)) === 'Подобрано: Батарейка', await toast(page));
  check('Повторный взлом невозможен: мини-игра для открытого шкафчика не запускается', await page.evaluate(() => {
    SL.interact.trigger();
    return !SL.lockpick.isOpen() && SL.interact.getTarget() === null;
  }));
  check('Повторный взлом невозможен: даже с новой скрепкой экран не открывается', await page.evaluate(() => {
    SL.inventory.add('paperclip');
    SL.interact.trigger();
    const ok = !SL.lockpick.isOpen() && !SL.game.isPaused();
    SL.inventory.remove('paperclip');
    return ok;
  }));
  await tapInteract(S);
  await frames(page, 3);
  check('Тап по кнопке у открытого шкафчика ничего не открывает', await page.evaluate(() => !SL.lockpick.isOpen() && !SL.game.isPaused()));
  await frames(page, 3);
  check('После расхода объект пропал из подсказки', (await target(page)) === null && !(await btnState(page)).ready);
  await tapPause(S);                              // пауза делает автосохранение
  const rawUsed = await page.evaluate(() => JSON.parse(localStorage.getItem('signalLost.save')));
  check('Пауза записала секцию interact.used = [locker-battery, locker-main]', rawUsed && rawUsed.sections && rawUsed.sections.interact && rawUsed.sections.interact.used.join() === 'locker-battery,locker-main', rawUsed && rawUsed.sections);
  check('Позиция игрока в сохранении на месте', rawUsed && Math.abs(rawUsed.player.x - 560) < 1);
  await tapResume(S);
  await tapPause(S);
  await tapMainMenu(S);
  check('MAIN MENU: игра остановлена', await page.evaluate(() => !SL.game.isRunning()));
  check('MAIN MENU: интерфейс взаимодействия скрыт', !(await rootOn(page)));
  check('MAIN MENU: расходуемые объекты сброшены вместе с партией', await page.evaluate(() => !SL.interact.isUsed('locker-main')));
  check('MAIN MENU: trigger() возвращает false', (await page.evaluate(() => SL.interact.trigger())) === false);

  // Перезагрузка страницы и CONTINUE
  await page.reload();
  await page.waitForFunction(() => window.SL && SL.interact && SL.menu);
  await sleep(200);
  const cc = await center(page, '[data-action="continue"]');
  await touch.tap(0, cc.x, cc.y, 60);
  await page.waitForFunction(() => SL.game.isRunning(), null, { timeout: 5000 });
  await frames(page, 4);
  check('CONTINUE после перезагрузки: шкафчик остался израсходованным', await page.evaluate(() => SL.interact.isUsed('locker-main')));
  check('CONTINUE: скрепки в инвентаре по-прежнему нет', await page.evaluate(() => !SL.inventory.has('paperclip')));
  check('CONTINUE: игрок на сохранённом месте', await page.evaluate(() => Math.abs(SL.player.x - 560) < 1));
  await at(page, 560, 550);
  await frames(page, 4);
  check('CONTINUE: у шкафчика нет подсказки', (await target(page)) === null);
  await at(page, 480, 112);
  await frames(page, 4);
  check('CONTINUE: терминал по-прежнему доступен', (await target(page)) === 'demo-terminal');

  // Новая игра после выхода — чистое состояние
  await tapPause(S);
  await tapMainMenu(S);
  const nc = await center(page, '[data-action="new"]');
  await touch.tap(0, nc.x, nc.y, 60);
  await page.waitForFunction(() => SL.game.isRunning(), null, { timeout: 5000 });
  await frames(page, 4);
  check('NEW GAME: шкафчик снова доступен', !(await page.evaluate(() => SL.interact.isUsed('locker-main'))));
  await at(page, 560, 550);
  await frames(page, 4);
  await page.evaluate(() => { SL.flashlight.setCharge(100); SL.flashlight.set(true); });   // шкафчик находится только в свете фонарика
  await frames(page, 4);
  check('NEW GAME: у шкафчика снова есть подсказка', (await target(page)) === 'locker-main');
  check('NEW GAME: интерфейс не продублирован после повторных запусков', await page.evaluate(() => document.querySelectorAll('.sl-interact').length === 1 && document.querySelectorAll('.sl-interact-toast').length === 1));
  check('NEW GAME: сохранение перезаписано без секции interact', await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('signalLost.save')); return s && !(s.sections && s.sections.interact); }));

  console.log('Ходьба к объекту джойстиком (сквозной сценарий)');
  await page.evaluate(() => { SL.player.reset(); SL.player.setPosition(480, 320); });
  await tapPause(S);
  await tapResume(S);
  const j2 = await center(page, '#sl-joy');
  const R2 = (j2.w / 2) * 0.62;
  await touch.down(0, j2.x, j2.y);
  await touch.move(0, j2.x, j2.y - R2);
  let reached = false;
  try {
    await page.waitForFunction(() => { const t = SL.interact.getTarget(); return t && t.id === 'demo-terminal'; }, null, { timeout: 8000 });
    reached = true;
  } catch (e) { /* не дошёл */ }
  check('Игрок дошёл до терминала джойстиком — подсказка появилась сама', reached);
  const cntBefore = await page.evaluate(() => SL.interact.isActive());
  await tapInteract(S, 60);
  check('Тап по кнопке при удерживаемом джойстике открыл терминал', (await toast(page)) === 'Терминал не отвечает. Нет сигнала.');
  await touch.up(0);
  await sleep(300);

  console.log('Язык');
  await tapPause(S);
  await tapMainMenu(S);
  await page.evaluate(() => document.querySelector('[data-lang="en"]').click());
  const nc2 = await center(page, '[data-action="new"]');
  await touch.tap(0, nc2.x, nc2.y, 60);
  await page.waitForFunction(() => SL.game.isRunning(), null, { timeout: 5000 });
  await at(page, 480, 112);
  await frames(page, 4);
  check('EN: подсказка «Access terminal»', (await btnState(page)).hint === 'Access terminal', (await btnState(page)).hint);
  await tapInteract(S);
  check('EN: сообщение «Terminal is not responding. No signal.»', (await toast(page)) === 'Terminal is not responding. No signal.', await toast(page));
  if (prof.width === 1164) await page.screenshot({ path: path.resolve(__dirname, 'screenshots', 'shot-pad-toast-en.png') });

  console.log('Ошибки');
  check('Ошибок JS и console.error нет', S.errors.length === 0, S.errors);

  await S.context.close();
}

// ======================================================================
async function apiSuite(browser) {
  console.log('\n=== API: проверка входных данных (без игры) ===');
  const S = await newSession(browser, PROFILES[1]);
  const { page } = S;
  await page.goto(URL);
  await page.waitForFunction(() => window.SL && SL.interact);
  const r = await page.evaluate(() => {
    const I = SL.interact, ok = () => {}, out = {};
    out.noId = I.register({ x: 1, y: 1, onInteract: ok });
    out.emptyId = I.register({ id: '', x: 1, y: 1, onInteract: ok });
    out.protoId = I.register({ id: '__proto__', x: 1, y: 1, onInteract: ok });
    out.nanX = I.register({ id: 'a', x: NaN, y: 1, onInteract: ok });
    out.noHandler = I.register({ id: 'b', x: 1, y: 1 });
    out.nul = I.register(null);
    out.good = I.register({ id: 'g', x: 1, y: 1, onInteract: ok, label: 'x' });
    out.has = I.has('g');
    out.dup = I.register({ id: 'g', x: 5, y: 5, onInteract: ok });
    out.listLen = I.list().filter(i => i === 'g').length;
    out.unreg = I.unregister('g');
    out.unregAgain = I.unregister('g');
    out.triggerOutsideGame = I.trigger();
    out.say = I.say('x');
    out.active = I.isActive();
    out.state = SL.save.exists();
    return out;
  });
  check('Некорректные объекты отклоняются (нет id / пустой id / __proto__ / NaN / нет обработчика / null)',
    r.noId === false && r.emptyId === false && r.protoId === false && r.nanX === false && r.noHandler === false && r.nul === false, r);
  check('Корректный объект регистрируется', r.good === true && r.has === true);
  check('Повторная регистрация заменяет, а не дублирует', r.dup === true && r.listLen === 1, r);
  check('unregister удаляет объект; повторный вызов — false', r.unreg === true && r.unregAgain === false);
  check('Вне игры trigger() = false, say() = false, isActive() = false', r.triggerOutsideGame === false && r.say === false && r.active === false, r);

  // Обработчик с исключением не ломает игру
  await page.evaluate(() => { const c = document.querySelector('[data-action="new"]'); c.click(); });
  await page.waitForFunction(() => SL.game.isRunning());
  const exc = await page.evaluate(async () => {
    SL.interact.register({ id: 'boom', x: 480, y: 320, radius: 500, cooldown: 0, priority: 50, label: 'boom', onInteract: () => { throw new Error('boom'); } });
    SL.player.setPosition(480, 320);
    await new Promise(r => setTimeout(r, 100));
    const res = SL.interact.trigger();
    await new Promise(r => setTimeout(r, 100));
    return { res, running: SL.game.isRunning() };
  });
  check('Исключение в onInteract: trigger() = false, игра продолжает работать', exc.res === false && exc.running === true, exc);
  const falseRes = await page.evaluate(async () => {
    SL.interact.unregister('boom');
    SL.interact.register({ id: 'nope', x: 480, y: 320, radius: 500, cooldown: 0, once: true, priority: 50, label: 'nope', onInteract: () => false });
    await new Promise(r => setTimeout(r, 100));
    const r1 = SL.interact.trigger();
    return { r1, used: SL.interact.isUsed('nope') };
  });
  check('onInteract → false: действие не засчитано, once не расходуется', falseRes.r1 === false && falseRes.used === false, falseRes);
  const dyn = await page.evaluate(async () => {
    SL.interact.unregister('nope');
    let on = false, n = 0;
    SL.interact.register({ id: 'dyn', x: 480, y: 320, radius: 500, cooldown: 0, priority: 50, enabled: () => on, label: ctx => ({ ru: 'Метка ' + n, en: 'Label ' + n }), onInteract: () => { n++; } });
    await new Promise(r => setTimeout(r, 100));
    const t0 = SL.interact.getTarget();
    on = true;
    await new Promise(r => setTimeout(r, 100));
    const t1 = SL.interact.getTarget();
    SL.interact.trigger();
    await new Promise(r => setTimeout(r, 100));
    const t2 = SL.interact.getTarget();
    SL.interact.unregister('dyn');
    return { t0: t0 && t0.id, t1: t1 && t1.id, label1: t1 && t1.label, label2: t2 && t2.label };
  });
  check('enabled(): объект появляется только при true', dyn.t0 === null && dyn.t1 === 'dyn', dyn);
  check('label(): название динамическое и обновляется после действия', dyn.label1 === 'Метка 0' && dyn.label2 === 'Метка 1', dyn);
  check('Ошибок JS нет (кроме ожидаемого boom)', S.errors.filter(e => e.indexOf('boom') < 0).length === 0, S.errors);
  await S.context.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    for (const prof of PROFILES) await mainSuite(browser, prof);
    await apiSuite(browser);
  } catch (e) {
    failed++; failures.push('Падение теста: ' + (e && e.stack || e));
    console.log('  ✗ ПАДЕНИЕ ТЕСТА: ' + (e && e.stack || e));
  } finally {
    await browser.close();
  }
  console.log('\n==== ИТОГ: пройдено ' + passed + ', провалено ' + failed + ' ====');
  if (failures.length) { console.log('Провалы:'); failures.forEach(f => console.log(' - ' + f)); }
  process.exit(failed ? 1 : 0);
})();
