// js/game/fusebox-ui.js
// SIGNAL LOST — неисправный электрощиток Генераторной (реакторной): интерфейс крупного плана.
//
// Что делает: игрок подходит к щитку (объект 'gen-fusebox' из SL.world.obstacles), в системе взаимодействия (SL.interact)
// появляется подсказка «Взаимодействовать», по нажатию открывается экран крупного плана: открытый шкаф, на нём крупно виден
// предохранитель, закреплённый двумя заклёпками — сверху и снизу. Есть кнопка закрытия.
//
// Блокировка ввода: экран открывается на паузе игры (SL.game.pause) — как пульт генератора и экран взлома. Пауза отключает
// движение, джойстик и кнопки игры (input.disable → сброс всего ввода), кнопка взаимодействия на это время неактивна.
// Закрытие (кнопка ВЫХОД или Escape) делает SL.game.resume() — управление возвращается полностью.
//
// Чего здесь НЕТ (намеренно): извлечения предохранителя, инвентаря и мини-игры. Экран только показывает щиток.
// Состояние нигде не сохраняется: это просто «осмотр», секция сохранения не нужна.
//
// API:
//   SL.fusebox.open()    — открыть экран (true, если открылся)
//   SL.fusebox.close()   — закрыть (true, если был открыт)
//   SL.fusebox.isOpen()
//   SL.fusebox.sync()    — вызывает SL.game при start / stop / pause / resume
//   Событие window 'sl:fusebox' ({ detail: { open } }).
// Стили — fusebox.css. Обычный скрипт, без ES-модулей. Тексты RU / EN — из настроек. Только касания (+ Escape на компьютере).

(function (S) {
  'use strict';

  if (S.fusebox && typeof S.fusebox.open === 'function') {
    if (window.console && console.warn) console.warn('SL.fusebox уже подключён: повторная загрузка пропущена');
    return;
  }

  var OBSTACLE_ID = 'gen-fusebox';        // препятствие в SL.world.obstacles (Генераторная, южная стена)
  var OBJECT_ID = 'gen-fusebox-faulty';   // id в SL.interact
  var CW = 72, CH = 88;                   // размер холста крупного плана в «пикселях арта»
  var ANIM_MS = 520;                      // мигание лампы и искры

  var TXT = {
    ru: {
      title: 'ЭЛЕКТРОЩИТОК · ГЕНЕРАТОРНАЯ', status: 'НЕИСПРАВЕН',
      exit: 'ВЫХОД', exitLabel: 'Закрыть щиток',
      infoTitle: 'ПРЕДОХРАНИТЕЛЬ',
      info1: 'Керамический корпус обгорел и треснул. Клеммы вокруг закопчены.',
      info2: 'Предохранитель закреплён двумя заклёпками: сверху и снизу.',
      canvasLabel: 'Крупный план неисправного электрощитка: предохранитель на двух заклёпках',
      interact: 'Взаимодействовать'
    },
    en: {
      title: 'POWER PANEL · GENERATOR ROOM', status: 'FAULTY',
      exit: 'EXIT', exitLabel: 'Close the panel',
      infoTitle: 'FUSE',
      info1: 'The ceramic body is scorched and cracked. The terminals around it are blackened.',
      info2: 'The fuse is held in place by two rivets: one at the top, one at the bottom.',
      canvasLabel: 'Close-up of the faulty power panel: a fuse held by two rivets',
      interact: 'Interact'
    }
  };

  // ---- Состояние ----
  var ui = null;
  var isOpen = false;
  var shown = false;            // экран показан (для события)
  var timer = 0;
  var base = null;              // кэш статичной части картинки
  var blink = true, spark = false;
  var wired = false;

  // ---- Вспомогательное ----
  function lang() { try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; } }
  function T() { return TXT[lang()]; }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function setText(node, v) { if (node && node.textContent !== v) node.textContent = v; }
  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }
  function clickSound() { try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ } }
  function emit(open) {
    try { window.dispatchEvent(new CustomEvent('sl:fusebox', { detail: { open: open } })); } catch (e) { /* необязательно */ }
  }

  // Нажатие на кнопку: срабатывает при отпускании внутри кнопки (палец, съехавший в сторону, не нажимает).
  function press(node, fn) {
    var downId = null;
    node.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button !== 0) return; downId = e.pointerId; });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerId !== downId) return;
      downId = null;
      var r = node.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) fn();
    });
    node.addEventListener('pointercancel', function () { downId = null; });
    node.addEventListener('click', function (e) { if (e.detail === 0) fn(); });   // клавиатура / доступность
  }

  // ---- Рисование крупного плана (пиксель-арт 72×88, масштабируется целым числом) ----

  function paintBase() {
    var cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    var g = cv.getContext('2d');

    var seed = 20260412;                                  // детерминированный «износ»: картинка всегда одинаковая
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function ri(n) { return Math.floor(rnd() * n); }
    function r(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    function circ(cx, cy, rad, c) {
      g.fillStyle = c;
      for (var dy = -rad; dy <= rad; dy++) {
        var dx = Math.floor(Math.sqrt(rad * rad - dy * dy + 0.5));
        g.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
      }
    }
    var INK = '#050607', Y = '#b0902d', K = '#0b0c0e', i, j, x, y;

    function hazard(hx, hy, hw, hh, wear) {
      for (j = 0; j < hh; j++) {
        for (i = 0; i < hw; i++) {
          var on = ((i + j) % 8) < 4;
          var c = on ? Y : K;
          if (on && j === 0) c = '#c9a73b';
          if (rnd() < wear) c = on ? '#6b5a22' : '#3a434a';
          r(hx + i, hy + j, 1, 1, c);
        }
      }
    }

    // Корпус: верхняя грань, лицевая сторона, тёмная боковина справа.
    r(0, 0, CW, CH, INK);
    r(1, 1, CW - 2, 6, '#3a444c');
    r(1, 1, CW - 2, 1, '#667580');
    r(1, 6, CW - 2, 1, '#151a1e');
    r(1, 7, CW - 2, 72, '#2a3036');
    r(CW - 4, 7, 3, 72, '#171c20');
    r(CW - 5, 7, 1, 72, '#10151a');

    // Жёлто-чёрная полоса над проёмом.
    r(11, 7, 50, 7, INK);
    hazard(12, 8, 48, 5, 0.12);

    // Проём: нутро шкафа.
    r(11, 14, 50, 62, '#0a0d0f');
    r(12, 15, 48, 60, '#14191d');
    r(12, 15, 48, 3, '#07090a');
    r(12, 15, 3, 60, '#0b0e10');
    r(59, 15, 1, 60, '#232a30');
    r(12, 73, 48, 1, '#1d2328');

    // Подтёки ржавчины сверху (до деталей, чтобы не лезли поверх предохранителя).
    for (i = 0; i < 4; i++) {
      x = 14 + ri(44); if (x > 21 && x < 50) x = x < 36 ? 15 + ri(5) : 51 + ri(6);
      var len = 6 + ri(12);
      r(x, 18, 1, len, '#35221a'); r(x, 18 + len, 1, 1, '#5a3a22');
    }

    // Клеммы (четыре угла держателя): корпус, блик, паз, винт.
    [[14, 24], [52, 24], [14, 61], [52, 61]].forEach(function (c) {
      r(c[0], c[1], 7, 6, '#2a3036');
      r(c[0], c[1], 7, 1, '#8f9aa0');
      r(c[0] + 1, c[1] + 2, 5, 1, '#0b0d0f');
      r(c[0] + 2, c[1] + 3, 2, 2, '#6f7b84');
      r(c[0] + 2, c[1] + 3, 1, 1, '#aab3b8');
    });
    // Подводящие жилы.
    r(21, 27, 2, 1, '#8a5c34'); r(49, 27, 3, 1, '#8a5c34');
    r(21, 64, 2, 1, '#5a3a22');
    // Оборванная жила справа внизу.
    r(49, 64, 2, 1, '#8a5c34'); r(50, 65, 1, 4, '#8a5c34'); r(50, 69, 1, 1, '#c79a5a');
    // Подпалины вокруг правых клемм.
    r(51, 55, 8, 1, '#0b0d0f'); r(52, 56, 6, 1, '#1b1d1f');
    r(52, 31, 6, 3, '#0b0d0f'); r(54, 34, 4, 2, '#1b1d1f'); r(57, 29, 1, 2, '#0b0d0f');

    // Открытая дверца слева: сорвана с одной петли, нижний угол оторван.
    r(1, 10, 10, 66, INK);
    r(2, 11, 8, 64, '#3c464e');
    r(2, 11, 1, 64, '#66747e');
    r(9, 12, 1, 62, '#161b1f');
    hazard(3, 18, 5, 40, 0.15);
    r(10, 20, 2, 6, INK); r(10, 20, 1, 1, '#aab3b8');          // целая петля
    r(10, 56, 2, 6, INK); r(10, 61, 1, 1, '#4d5963');          // вырванная петля
    r(1, 66, 6, 10, INK);                                      // оторванный угол
    r(2, 65, 4, 1, '#8f9aa0'); r(3, 70, 1, 3, '#8a5c34');
    for (i = 0; i < 9; i++) r(2 + ri(6), 12 + ri(44), 1, 1, i % 2 ? '#8a959b' : '#1b2126');

    // Верхний и нижний зажимы держателя.
    r(23, 19, 26, 3, '#0b0d0f'); r(24, 19, 24, 1, '#4d5963');
    r(23, 68, 26, 3, '#0b0d0f'); r(24, 68, 24, 1, '#4d5963');

    // Предохранитель: латунные колпаки и керамический корпус.
    r(23, 22, 26, 10, '#7a5230');                              // верхний колпак
    r(23, 22, 26, 1, '#c79a5a');
    r(24, 23, 1, 8, '#a8763f');
    r(46, 23, 3, 8, '#5e3d22');
    r(23, 29, 26, 1, '#5e3d22');                               // кольцевая канавка
    r(23, 31, 26, 1, '#35221a');

    r(25, 32, 22, 26, '#a89c82');                              // корпус
    r(26, 32, 4, 26, '#cfc4a8');
    r(41, 32, 6, 26, '#6e644e');
    r(25, 40, 22, 11, '#d8d0bf');                              // бирка
    r(25, 41, 22, 1, '#a02a24');
    r(27, 44, 14, 1, '#4a4a42'); r(27, 46, 9, 1, '#6e644e'); r(27, 48, 11, 1, '#6e644e');
    r(25, 32, 22, 5, '#1e1c18');                               // копоть сверху
    r(27, 37, 3, 6, '#2a2824'); r(41, 37, 4, 3, '#3a362e'); r(35, 37, 2, 3, '#2a2824');
    r(36, 52, 1, 1, INK); r(37, 53, 1, 1, INK); r(37, 54, 1, 2, INK);   // трещина
    r(35, 56, 1, 1, '#1e1c18'); r(38, 56, 1, 1, INK);

    r(23, 58, 26, 10, '#7a5230');                              // нижний колпак
    r(23, 58, 26, 1, '#c79a5a');
    r(24, 59, 1, 8, '#a8763f');
    r(46, 59, 3, 8, '#5e3d22');
    r(23, 65, 26, 1, '#5e3d22');
    r(23, 67, 26, 1, '#35221a');

    // Две заклёпки: верхняя и нижняя. Круглая шляпка с шайбой, блик и тень.
    [[36, 27], [36, 63]].forEach(function (c) {
      circ(c[0], c[1], 3, '#2a1c14');
      circ(c[0], c[1], 2, '#6f7b84');
      r(c[0] - 2, c[1] - 1, 5, 3, '#9aa4ab');
      r(c[0] - 1, c[1] - 2, 3, 5, '#9aa4ab');
      r(c[0] - 1, c[1] - 1, 3, 3, '#c9d0d4');
      r(c[0] - 1, c[1] - 1, 1, 1, '#ffffff');
      r(c[0] + 1, c[1] + 1, 1, 1, '#6f7b84');
      r(c[0] + 2, c[1] + 1, 1, 1, '#4d5963');
    });

    // Мёртвая лампа и гнездо рабочей (она рисуется отдельно: мигает).
    r(49, 15, 5, 5, INK); r(50, 16, 3, 3, '#3a100e');
    r(54, 15, 5, 5, INK);

    // Маркировка слева внизу проёма.
    r(14, 70, 6, 2, '#85712f'); r(14, 70, 6, 1, '#b0902d');

    // Износ на корпусе: подтёки, царапины, вмятина.
    r(CW - 7, 2, 5, 3, '#4a555e'); r(CW - 6, 3, 4, 1, '#232a30');
    r(CW - 2, 0, 2, 3, INK); r(CW - 5, 4, 3, 1, '#0b0d0f');
    r(59, 8, 1, 14, '#35221a'); r(59, 22, 1, 2, '#5a3a22');
    for (i = 0; i < 5; i++) {
      x = (i % 2 ? 14 : 52) + ri(3); y = 38 + ri(14);
      var n = 3 + ri(3);
      for (j = 0; j < n; j++) r(x + j, y + j, 1, 1, j % 4 === 3 ? '#1b2126' : '#5e6c76');
    }

    // Цоколь: жёлто-чёрная полоса и подтёки.
    r(1, 79, CW - 2, 7, '#1b2024');
    hazard(2, 80, CW - 4, 4, 0.1);
    r(2, 84, CW - 4, 1, INK);
    r(18, 79, 1, 1, '#5a3a22'); r(52, 79, 2, 1, '#35221a');

    return cv;
  }

  function draw() {
    if (!ui) return;
    if (!base) base = paintBase();
    var g = ui.g;
    g.clearRect(0, 0, CW, CH);
    g.drawImage(base, 0, 0);

    // Слабо тлеющая лампа: мигает.
    if (blink) {
      g.fillStyle = '#c8322a'; g.fillRect(55, 16, 3, 3);
      g.fillStyle = '#ff8a70'; g.fillRect(55, 16, 1, 1);
    } else {
      g.fillStyle = '#5a1a16'; g.fillRect(55, 16, 3, 3);
    }
    // Искра на оборванной жиле.
    if (spark) {
      g.fillStyle = '#ffe9a0'; g.fillRect(50, 69, 1, 1);
      g.fillStyle = '#ffb347'; g.fillRect(51, 68, 1, 1); g.fillRect(49, 70, 1, 1);
    }
  }

  function tick() {
    blink = !blink;
    spark = Math.random() < 0.35;
    draw();
  }
  function startAnim() { stopAnim(); blink = true; spark = false; draw(); timer = setInterval(tick, ANIM_MS); }
  function stopAnim() { if (timer) clearInterval(timer); timer = 0; }

  // Масштаб холста — целое число: пиксели остаются чёткими. Берём максимум, который помещается на экран.
  function fit() {
    if (!ui) return;
    var st = ui.stage;
    var cs = window.getComputedStyle ? window.getComputedStyle(st) : null;
    var pw = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
    var ph = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0;
    var aw = st.clientWidth - pw, ah = st.clientHeight - ph;
    var k = Math.max(1, Math.floor(Math.min(aw / CW, ah / CH)));
    ui.canvas.style.width = (CW * k) + 'px';
    ui.canvas.style.height = (CH * k) + 'px';
  }

  // ---- Интерфейс ----

  function build() {
    if (ui) return true;
    if (!document.body) return false;

    var root = el('div', 'sl-fb');
    root.id = 'sl-fusebox';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('aria-labelledby', 'sl-fb-title');

    var card = el('div', 'sl-fb__card');

    var head = el('div', 'sl-fb__head');
    var lamps = el('div', 'sl-fb__lamps');
    lamps.appendChild(el('i', 'sl-fb__bulb')); lamps.appendChild(el('i', 'sl-fb__bulb is-b'));
    var titles = el('div', 'sl-fb__titles');
    var title = el('div', 'sl-fb__title'); title.id = 'sl-fb-title';
    var statusRow = el('div', 'sl-fb__statusrow');
    var statusLamp = el('i', 'sl-fb__slamp');
    var status = el('span', 'sl-fb__status');
    statusRow.appendChild(statusLamp); statusRow.appendChild(status);
    titles.appendChild(title); titles.appendChild(statusRow);

    var exitBtn = el('button', 'sl-fb__exit'); exitBtn.type = 'button';
    var exitX = el('span', 'sl-fb__exit-x', '×'); exitX.setAttribute('aria-hidden', 'true');
    var exitText = el('span', 'sl-fb__exit-text');
    exitBtn.appendChild(exitX); exitBtn.appendChild(exitText);

    head.appendChild(lamps); head.appendChild(titles); head.appendChild(exitBtn);

    var body = el('div', 'sl-fb__body');
    var stage = el('div', 'sl-fb__stage');
    var canvas = el('canvas', 'sl-fb__canvas');
    canvas.width = CW; canvas.height = CH;
    canvas.setAttribute('role', 'img');
    stage.appendChild(canvas);

    var info = el('section', 'sl-fb__info');
    var infoTitle = el('h3', 'sl-fb__info-title');
    var info1 = el('p', 'sl-fb__info-text');
    var info2 = el('p', 'sl-fb__info-text is-key');
    info.appendChild(infoTitle); info.appendChild(info1); info.appendChild(info2);

    body.appendChild(stage); body.appendChild(info);
    card.appendChild(head); card.appendChild(body);
    root.appendChild(card);

    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    press(exitBtn, function () { clickSound(); api.close(); });

    document.body.appendChild(root);

    var g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    ui = {
      root: root, card: card, stage: stage, canvas: canvas, g: g,
      title: title, status: status, exitBtn: exitBtn, exitText: exitText,
      infoTitle: infoTitle, info1: info1, info2: info2
    };

    if (!wired) {
      wired = true;
      window.addEventListener('resize', function () { if (isOpen) fit(); });
      window.addEventListener('orientationchange', function () { if (isOpen) setTimeout(fit, 120); });
    }
    return true;
  }

  function render() {
    if (!ui) return;
    var t = T();
    setText(ui.title, t.title);
    setText(ui.status, t.status);
    setText(ui.exitText, t.exit);
    ui.exitBtn.setAttribute('aria-label', t.exitLabel);
    setText(ui.infoTitle, t.infoTitle);
    setText(ui.info1, t.info1);
    setText(ui.info2, t.info2);
    ui.canvas.setAttribute('aria-label', t.canvasLabel);
  }

  // Приводит экран в соответствие с состоянием игры. Вызывает SL.game при start / stop / pause / resume.
  function sync() {
    var run = running(), pau = run && paused();
    if (isOpen && !(run && pau)) {                 // игру остановили или возобновили снаружи
      isOpen = false;
      stopAnim();
    }
    if (!ui) return;
    ui.root.classList.toggle('is-on', isOpen);
    ui.root.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-fb-open', isOpen);
    if (!isOpen) { var a = document.activeElement; if (a && ui.root.contains(a)) a.blur(); }
    if (shown !== isOpen) { shown = isOpen; emit(isOpen); }
  }

  var api = {
    open: function () {
      if (isOpen) return false;
      if (!running() || paused()) return false;
      if (!ui && !build()) return false;
      render();
      isOpen = true;                               // до pause(): sync внутри pause() покажет экран
      var ok = game().pause();                     // пауза: движение, джойстик и игровой ввод отключены
      if (ok === false) { isOpen = false; return false; }
      sync();
      fit();
      startAnim();
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      isOpen = false;
      stopAnim();
      if (running() && paused()) game().resume();  // ввод включается обратно, джойстик возвращается
      sync();
      return true;
    },
    isOpen: function () { return isOpen; },
    sync: sync
  };

  // ---- Открытие через систему взаимодействия: объект на препятствии «gen-fusebox» ----
  function registerInteraction() {
    var I = S.interact, W = S.world;
    if (!I || typeof I.register !== 'function' || !W || !W.obstacles) return false;
    var r = null, i;
    for (i = 0; i < W.obstacles.length; i++) if (W.obstacles[i].id === OBSTACLE_ID) { r = W.obstacles[i]; break; }
    if (!r) return false;
    return I.register({
      id: OBJECT_ID,
      type: 'fusebox',
      x: r.x, y: r.y, w: r.w, h: r.h,
      label: function () { return { ru: TXT.ru.interact, en: TXT.en.interact }; },
      onInteract: function () { return api.open(); }
    });
  }

  // Клавиатура (компьютер): Escape закрывает экран до menu.js (тот при этом паузу не переключает).
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !isOpen || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    api.close();
  }, true);

  S.fusebox = api;
  registerInteraction();
  if (window.console && console.info) console.info('[SL] экран неисправного электрощитка загружен');
})(window.SL = window.SL || {});
