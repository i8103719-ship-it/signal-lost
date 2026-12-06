// js/game/fusebox-ui.js
// SIGNAL LOST — неисправный электрощиток Генераторной (реакторной): интерфейс крупного плана.
//
// Что делает: игрок подходит к щитку (объект 'gen-fusebox' из SL.world.obstacles), в системе взаимодействия (SL.interact)
// появляется подсказка «Взаимодействовать», по нажатию открывается экран крупного плана: открытый шкаф, на нём крупно виден
// предохранитель, закреплённый двумя заклёпками — сверху и снизу.
//
// Этап 2 (извлечение предохранителя):
//   - на каждую заклёпку можно нажать (кнопка-накладка поверх холста, цель ≥ 48 px, работает пальцем на Android);
//   - каждая заклёпка открепляется отдельно: пиксельная анимация (вспышка, искры, шляпка отлетает) и свой металлический звук
//     (SL.audio.rivet: верхняя звонче, нижняя глуше);
//   - когда сняты обе, предохранитель «освобождается» (провисает и покачивается) и появляется кнопка «Извлечь предохранитель»;
//   - по кнопке предохранитель кладётся в существующий инвентарь (SL.inventory.add('fuse')). Если инвентарь заполнен — ничего не
//     теряется: предохранитель остаётся в щитке, кнопка остаётся;
//   - после извлечения гнездо пустое, повторно извлечь нельзя.
//
// Сохранение: секция 'fusebox' в SL.save ({ top, bottom, taken }); пишется после каждого изменения и при паузе, переживает закрытие
// экрана, переходы между комнатами и перезагрузку. Нетронутый щиток секцию не пишет — старые сохранения не меняются.
// При остановке игры (новая партия) состояние сбрасывается, как у генератора.
//
// Блокировка ввода: экран открывается на паузе игры (SL.game.pause) — как пульт генератора и экран взлома. Пауза отключает
// движение, джойстик и кнопки игры (input.disable → сброс всего ввода), кнопка взаимодействия на это время неактивна.
// Закрытие (кнопка ВЫХОД или Escape) делает SL.game.resume() — управление возвращается полностью.
//
// Чего здесь НЕТ (намеренно): использования предохранителя в щитке, мини-игр. Инвентарь свой не создаётся.
//
// API:
//   SL.fusebox.open()    — открыть экран (true, если открылся)
//   SL.fusebox.close()   — закрыть (true, если был открыт)
//   SL.fusebox.isOpen()
//   SL.fusebox.detach(id) — открепить заклёпку 'top' | 'bottom' (только при открытом экране; true — открепилась)
//   SL.fusebox.extract()  — извлечь предохранитель в инвентарь (только при открытом экране, обе заклёпки сняты; true — извлечён)
//   SL.fusebox.state()    — { top, bottom, taken, free }: true у заклёпки — открепилась; free — обе сняты; taken — предохранитель извлечён
//   SL.fusebox.sync()    — вызывает SL.game при start / stop / pause / resume
//   События window: 'sl:fusebox' ({ detail: { open } }), 'sl:fusebox-rivet' ({ detail: { id } }), 'sl:fusebox-extracted'.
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
  var ITEM_ID = 'fuse';                   // предмет из SL.items (items.js)
  var SAVE_KEY = 'fusebox';               // секция в SL.save
  var RIVETS = [                          // центры заклёпок на картинке 72×88; pct — положение кнопки-накладки на холсте
    { id: 'top',    x: 36, y: 27, dir: 1 },
    { id: 'bottom', x: 36, y: 63, dir: -1 }
  ];
  var FX_MS = 560;                        // полёт шляпки заклёпки
  var OUT_STEPS = 5, OUT_STEP_MS = 70;    // вытягивание предохранителя: шаги по 1 px вверх
  var NOTE_MS = 2600;

  var TXT = {
    ru: {
      title: 'ЭЛЕКТРОЩИТОК · ГЕНЕРАТОРНАЯ', status: 'НЕИСПРАВЕН',
      exit: 'ВЫХОД', exitLabel: 'Закрыть щиток',
      infoTitle: 'ПРЕДОХРАНИТЕЛЬ',
      info1: 'Керамический корпус обгорел и треснул. Клеммы вокруг закопчены.',
      info2: 'Предохранитель закреплён двумя заклёпками: сверху и снизу.',
      info2b: 'Одна заклёпка снята. Предохранитель всё ещё держится на второй.',
      info2c: 'Обе заклёпки сняты. Предохранитель свободно сидит в зажимах.',
      info1Taken: 'На месте предохранителя остался чистый след на закопчённой панели. Контакты потускнели.',
      info2Taken: 'Гнездо пусто: предохранитель уже извлечён.',
      hint: 'Нажмите на заклёпку, чтобы открепить её.',
      progress: 'Заклёпки', 
      take: 'Извлечь предохранитель',
      noteTaken: 'Предохранитель добавлен в инвентарь',
      noteFull: 'Инвентарь заполнен: предохранитель остался в щитке',
      rivetTop: 'Верхняя заклёпка', rivetBottom: 'Нижняя заклёпка',
      rivetAct: 'нажмите, чтобы открепить',
      canvasLabel: 'Крупный план неисправного электрощитка: предохранитель на двух заклёпках',
      canvasLabel1: 'Крупный план электрощитка: одна заклёпка снята, предохранитель держится на второй',
      canvasLabel2: 'Крупный план электрощитка: обе заклёпки сняты, предохранитель свободен',
      canvasLabelTaken: 'Крупный план электрощитка: гнездо предохранителя пусто',
      interact: 'Взаимодействовать'
    },
    en: {
      title: 'POWER PANEL · GENERATOR ROOM', status: 'FAULTY',
      exit: 'EXIT', exitLabel: 'Close the panel',
      infoTitle: 'FUSE',
      info1: 'The ceramic body is scorched and cracked. The terminals around it are blackened.',
      info2: 'The fuse is held in place by two rivets: one at the top, one at the bottom.',
      info2b: 'One rivet is off. The fuse is still held by the other one.',
      info2c: 'Both rivets are off. The fuse sits loose in its clamps.',
      info1Taken: 'A clean imprint is left where the fuse was, on the sooty panel. The contacts have gone dull.',
      info2Taken: 'The socket is empty: the fuse has already been taken.',
      hint: 'Tap a rivet to detach it.',
      progress: 'Rivets',
      take: 'Take the fuse',
      noteTaken: 'Fuse added to your inventory',
      noteFull: 'Inventory is full: the fuse stays in the panel',
      rivetTop: 'Top rivet', rivetBottom: 'Bottom rivet',
      rivetAct: 'tap to detach',
      canvasLabel: 'Close-up of the faulty power panel: a fuse held by two rivets',
      canvasLabel1: 'Close-up of the power panel: one rivet is off, the fuse is held by the other',
      canvasLabel2: 'Close-up of the power panel: both rivets are off, the fuse is loose',
      canvasLabelTaken: 'Close-up of the power panel: the fuse socket is empty',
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
  var fuseCv = null;            // слой предохранителя (без заклёпок)
  var st = { top: false, bottom: false, taken: false };   // true у заклёпки — открепилась; taken — предохранитель извлечён
  var fx = [];                  // активные эффекты открепления: { id, t0, sparks: [...] }
  var outFx = null;             // вытягивание предохранителя: { t0 }
  var fxRaf = 0;
  var sway = 0;                 // шаг покачивания свободного предохранителя
  var noteTimer = 0;
  var saveRegistered = false;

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

    // Пустое гнездо под предохранителем (видно после извлечения): чистый след на закопчённой панели и тусклые контакты.
    // Без rnd(): картинка остаётся детерминированной, а вид остальных деталей не меняется.
    r(23, 22, 26, 46, '#0d1114');                              // углубление за корпусом
    r(23, 22, 26, 1, '#07090a'); r(24, 23, 1, 44, '#0a0d0f'); r(47, 23, 1, 44, '#1a2127');
    r(25, 32, 22, 26, '#1c2328');                              // светлый «отпечаток» корпуса: под ним пыль не копилась
    r(25, 32, 22, 3, '#12171a'); r(27, 35, 3, 4, '#151a1d'); r(41, 35, 4, 3, '#151a1d');
    r(26, 31, 20, 1, '#080a0c'); r(26, 58, 20, 1, '#080a0c');
    [[24, 25], [24, 60]].forEach(function (c) {                // тусклые латунные контактные площадки
      r(c[0], c[1], 24, 5, '#3c2c1c');
      r(c[0], c[1], 24, 1, '#7a5c36');
      r(c[0] + 1, c[1] + 4, 22, 1, '#1e150d');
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

  // Слой предохранителя (без заклёпок): рисуется поверх картинки щитка и двигается отдельно (покачивание, вытягивание).
  function paintFuse() {
    var cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    var g = cv.getContext('2d');
    function r(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    var INK = '#050607';

    // Латунные колпаки и керамический корпус.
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

    return cv;
  }

  // Заклёпка: круглая шляпка с шайбой, блик и тень. Рисуется отдельно, чтобы её можно было открепить.
  function paintRivet(g, cx, cy) {
    function r(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    function circ(rad, c) {
      g.fillStyle = c;
      for (var dy = -rad; dy <= rad; dy++) {
        var dx = Math.floor(Math.sqrt(rad * rad - dy * dy + 0.5));
        g.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
      }
    }
    circ(3, '#2a1c14');
    circ(2, '#6f7b84');
    r(cx - 2, cy - 1, 5, 3, '#9aa4ab');
    r(cx - 1, cy - 2, 3, 5, '#9aa4ab');
    r(cx - 1, cy - 1, 3, 3, '#c9d0d4');
    r(cx - 1, cy - 1, 1, 1, '#ffffff');
    r(cx + 1, cy + 1, 1, 1, '#6f7b84');
    r(cx + 2, cy + 1, 1, 1, '#4d5963');
  }

  // Гнездо открепившейся заклёпки: тёмное отверстие с погнутым ободком.
  function paintHole(g, cx, cy) {
    g.fillStyle = '#2a1c14'; g.fillRect(cx - 2, cy - 2, 5, 5);
    g.fillStyle = '#050607'; g.fillRect(cx - 1, cy - 1, 3, 3);
    g.fillStyle = '#6f7b84'; g.fillRect(cx - 2, cy - 2, 1, 1); g.fillRect(cx + 2, cy + 2, 1, 1);
    g.fillStyle = '#a8763f'; g.fillRect(cx + 1, cy - 2, 1, 1);
  }

  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function isFree() { return st.top && st.bottom; }
  function detachedCount() { return (st.top ? 1 : 0) + (st.bottom ? 1 : 0); }
  function pristine() { return !st.top && !st.bottom && !st.taken; }

  // Метка-«прицел» вокруг заклёпки, которую ещё можно нажать (мигает вместе с лампой).
  function reticle(g, cx, cy, on) {
    g.fillStyle = on ? '#ffb347' : '#7a4f1c';
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sy) {
        g.fillRect(cx + sx * 5, cy + sy * 5, 1, 1);
        g.fillRect(cx + sx * 4, cy + sy * 5, 1, 1);
        g.fillRect(cx + sx * 5, cy + sy * 4, 1, 1);
      });
    });
  }

  function draw() {
    if (!ui) return;
    if (!base) base = paintBase();
    if (!fuseCv) fuseCv = paintFuse();
    var g = ui.g, now = nowMs(), i;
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

    // Предохранитель: сидит на месте, свободно провисает и покачивается (обе заклёпки сняты) или вытягивается из гнезда.
    var dx = 0, dy = 0, alpha = 1, showFuse = !st.taken;
    if (isFree() && !st.taken) { dy = 1; dx = [0, -1, 0, 1][sway % 4]; }
    if (outFx) {
      var k = Math.floor((now - outFx.t0) / OUT_STEP_MS);
      if (k >= OUT_STEPS) { outFx = null; }
      else { showFuse = true; dx = 0; dy = -k; alpha = k >= OUT_STEPS - 2 ? 0.5 : 1; }
    }
    if (showFuse) {
      g.globalAlpha = alpha;
      g.drawImage(fuseCv, dx, dy);
      g.globalAlpha = 1;
      if (isFree() && !outFx) {                                // тень под провисшим корпусом и блик на свободных колпаках
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(25, 58 + dy, 22, 1);
        g.fillStyle = '#e8c88a'; g.fillRect(25 + dx, 23 + dy, 1, 1); g.fillRect(25 + dx, 59 + dy, 1, 1);
      }
    }

    // Заклёпки: на месте (с меткой-подсказкой), гнёзда после открепления, летящие шляпки и искры.
    for (i = 0; i < RIVETS.length; i++) {
      var rv = RIVETS[i];
      if (st[rv.id]) { if (showFuse) paintHole(g, rv.x + dx, rv.y + dy); }
      else if (!st.taken) { paintRivet(g, rv.x, rv.y); reticle(g, rv.x, rv.y, blink); }
    }
    for (i = fx.length - 1; i >= 0; i--) {
      var f = fx[i], t = (now - f.t0) / 1000;
      if (t * 1000 > FX_MS) { fx.splice(i, 1); continue; }
      var rv2 = f.rv, j;
      if (t < 0.1) {                                           // вспышка: кольцо вокруг гнезда
        g.fillStyle = t < 0.05 ? '#ffffff' : '#ffb347';
        for (j = 0; j < 8; j++) {
          var ax = [0, 4, 5, 4, 0, -4, -5, -4][j], ay = [-5, -4, 0, 4, 5, 4, 0, -4][j];
          g.fillRect(rv2.x + ax, rv2.y + ay, 1, 1);
        }
      }
      var rx = Math.round(rv2.x + rv2.dir * 72 * t), ry = Math.round(rv2.y - 46 * t + 0.5 * 320 * t * t);
      paintRivet(g, rx, ry);                                   // шляпка летит и падает
      for (j = 0; j < f.sparks.length; j++) {
        var sp = f.sparks[j];
        if (t > sp.life) continue;
        g.fillStyle = sp.c;
        g.fillRect(Math.round(rv2.x + sp.vx * t), Math.round(rv2.y + sp.vy * t + 0.5 * 240 * t * t), sp.big ? 2 : 1, 1);
      }
    }
  }

  function tick() {
    blink = !blink;
    spark = Math.random() < 0.35;
    sway++;
    draw();
  }
  function startAnim() { stopAnim(); blink = true; spark = false; draw(); timer = setInterval(tick, ANIM_MS); }
  function stopAnim() { if (timer) clearInterval(timer); timer = 0; stopFx(); }

  // Короткая анимация: рисуем каждый кадр, пока есть эффекты (иначе экран перерисовывает только таймер лампы).
  function fxLoop() {
    fxRaf = 0;
    if (!isOpen) { fx = []; outFx = null; return; }
    draw();
    if (fx.length || outFx) fxRaf = requestAnimationFrame(fxLoop);
  }
  function startFx() { if (!fxRaf) fxRaf = requestAnimationFrame(fxLoop); }
  function stopFx() { if (fxRaf) cancelAnimationFrame(fxRaf); fxRaf = 0; fx = []; outFx = null; }

  // Искры: детерминированный разброс (без Math.random: анимация одинакова при каждом нажатии).
  function makeSparks(rv) {
    var out = [], seed = rv.id === 'top' ? 7 : 19, n = 11, c = ['#ffe9a0', '#ffb347', '#c9d0d4', '#9aa4ab'], i;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (i = 0; i < n; i++) {
      var ang = (i / n) * Math.PI * 2 + rnd() * 0.5, sp = 22 + rnd() * 30;
      out.push({ vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 14, life: 0.24 + rnd() * 0.22, c: c[i % c.length], big: i % 4 === 0 });
    }
    return out;
  }

  // Короткий «толчок» холста при срыве заклёпки (пошаговая CSS-анимация).
  function shake() {
    if (!ui) return;
    var v = ui.view;
    v.classList.remove('is-shake');
    void v.offsetWidth;
    v.classList.add('is-shake');
  }

  // Масштаб холста — целое число: пиксели остаются чёткими. Берём максимум, который помещается на экран.
  function fit() {
    if (!ui) return;
    var stg = ui.stage;
    var cs = window.getComputedStyle ? window.getComputedStyle(stg) : null;
    var pw = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
    var ph = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0;
    var aw = stg.clientWidth - pw, ah = stg.clientHeight - ph;
    var k = Math.max(1, Math.floor(Math.min(aw / CW, ah / CH)));
    ui.view.style.width = (CW * k) + 'px';
    ui.view.style.height = (CH * k) + 'px';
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
    var view = el('div', 'sl-fb__view');                  // обёртка холста: на ней лежат кнопки заклёпок
    var canvas = el('canvas', 'sl-fb__canvas');
    canvas.width = CW; canvas.height = CH;
    canvas.setAttribute('role', 'img');
    view.appendChild(canvas);
    var rivetBtns = {};
    RIVETS.forEach(function (rv) {
      var b = el('button', 'sl-fb__rivet'); b.type = 'button';
      b.style.left = (rv.x / CW * 100) + '%';
      b.style.top = (rv.y / CH * 100) + '%';
      b.setAttribute('data-rivet', rv.id);
      press(b, function () { api.detach(rv.id); });
      view.appendChild(b);
      rivetBtns[rv.id] = b;
    });
    stage.appendChild(view);

    var info = el('section', 'sl-fb__info');
    var infoTitle = el('h3', 'sl-fb__info-title');
    var info1 = el('p', 'sl-fb__info-text');
    var info2 = el('p', 'sl-fb__info-text is-key');
    var prog = el('div', 'sl-fb__prog');                  // «Заклёпки: 1/2» + две метки
    var pips = el('span', 'sl-fb__pips');
    pips.setAttribute('aria-hidden', 'true');
    pips.appendChild(el('i', 'sl-fb__pip')); pips.appendChild(el('i', 'sl-fb__pip'));
    var progText = el('span', 'sl-fb__prog-text');
    prog.appendChild(pips); prog.appendChild(progText);
    var hint = el('p', 'sl-fb__info-text sl-fb__hint');
    var takeBtn = el('button', 'sl-fb__take'); takeBtn.type = 'button';
    press(takeBtn, function () { api.extract(); });
    var note = el('p', 'sl-fb__note');
    note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite');
    info.appendChild(infoTitle); info.appendChild(info1); info.appendChild(info2);
    info.appendChild(prog); info.appendChild(hint); info.appendChild(takeBtn); info.appendChild(note);

    body.appendChild(stage); body.appendChild(info);
    card.appendChild(head); card.appendChild(body);
    root.appendChild(card);

    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    press(exitBtn, function () { clickSound(); api.close(); });

    document.body.appendChild(root);

    var g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    ui = {
      root: root, card: card, stage: stage, view: view, canvas: canvas, g: g, rivetBtns: rivetBtns,
      title: title, status: status, exitBtn: exitBtn, exitText: exitText,
      infoTitle: infoTitle, info1: info1, info2: info2,
      prog: prog, pips: pips.children, progText: progText, hint: hint, takeBtn: takeBtn, note: note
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
    var t = T(), n = detachedCount(), free = isFree(), taken = st.taken, rivetNames = { top: t.rivetTop, bottom: t.rivetBottom };
    setText(ui.title, t.title);
    setText(ui.status, t.status);
    setText(ui.exitText, t.exit);
    ui.exitBtn.setAttribute('aria-label', t.exitLabel);
    setText(ui.infoTitle, t.infoTitle);
    setText(ui.info1, taken ? t.info1Taken : t.info1);
    setText(ui.info2, taken ? t.info2Taken : (free ? t.info2c : (n === 1 ? t.info2b : t.info2)));
    ui.canvas.setAttribute('aria-label', taken ? t.canvasLabelTaken : (free ? t.canvasLabel2 : (n === 1 ? t.canvasLabel1 : t.canvasLabel)));

    // Прогресс и подсказка: пока предохранитель в гнезде и не свободен.
    var showProg = !taken && !free;
    ui.prog.hidden = !showProg;
    setText(ui.progText, t.progress + ': ' + n + '/2');
    ui.pips[0].classList.toggle('is-done', n >= 1);
    ui.pips[1].classList.toggle('is-done', n >= 2);
    ui.hint.hidden = !showProg;
    setText(ui.hint, t.hint);

    // Кнопка заклёпки есть только у ещё закреплённой заклёпки; у снятой и после извлечения её нет.
    RIVETS.forEach(function (rv) {
      var b = ui.rivetBtns[rv.id], gone = st[rv.id] || taken;
      b.hidden = gone; b.disabled = gone;
      b.setAttribute('aria-label', rivetNames[rv.id] + ': ' + t.rivetAct);
    });

    // Кнопка «Извлечь предохранитель»: обе заклёпки сняты, предохранитель ещё в щитке.
    var canTake = free && !taken;
    ui.takeBtn.hidden = !canTake; ui.takeBtn.disabled = !canTake;
    setText(ui.takeBtn, t.take);
    ui.root.classList.toggle('is-free', free && !taken);
    ui.root.classList.toggle('is-empty', taken);
  }

  // Короткое сообщение в панели (тост игры лежит под этим экраном и не виден).
  function note(kind) {
    if (!ui) return;
    var t = T();
    setText(ui.note, kind === 'full' ? t.noteFull : t.noteTaken);
    ui.note.classList.toggle('is-warn', kind === 'full');
    ui.note.classList.add('is-on');
    if (noteTimer) clearTimeout(noteTimer);
    noteTimer = setTimeout(hideNote, NOTE_MS);
  }
  function hideNote() {
    if (noteTimer) clearTimeout(noteTimer);
    noteTimer = 0;
    if (ui) { ui.note.classList.remove('is-on'); ui.note.classList.remove('is-warn'); setText(ui.note, ''); }
  }

  // ---- Сохранение (SL.save, секция 'fusebox') ----

  function getState() {
    if (pristine()) return undefined;                 // нетронутый щиток секцию не пишет: старые сохранения не меняются
    return { top: st.top, bottom: st.bottom, taken: st.taken };
  }
  function setState(d) {
    var o = d && typeof d === 'object' ? d : {};
    var taken = o.taken === true;
    st.taken = taken;
    st.top = taken || o.top === true;                 // «невозможные» сохранения: извлечь можно только со снятыми заклёпками
    st.bottom = taken || o.bottom === true;
    fx = []; outFx = null;
    if (ui) { render(); draw(); }
  }
  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') saveRegistered = !!S.save.register(SAVE_KEY, { get: getState, set: setState });
  }
  function saveNow(why) { try { if (S.save && typeof S.save.autosave === 'function') S.save.autosave(why); } catch (e) { /* сохранение не критично */ } }

  // Полный сброс: новая партия. Заклёпки на месте, предохранитель в гнезде.
  function resetState() {
    st.top = false; st.bottom = false; st.taken = false;
    fx = []; outFx = null; sway = 0;
    hideNote();
    if (ui) { render(); draw(); }
  }

  // ---- Звук ----
  function rivetSound(id) {
    var A = S.audio;
    try {
      if (A && typeof A.rivet === 'function') A.rivet(id);
      else if (A && typeof A.metal === 'function') A.metal();     // запасной вариант: общий металлический щелчок
    } catch (e) { /* звук необязателен */ }
  }
  function sound(name) { try { if (S.audio && typeof S.audio[name] === 'function') S.audio[name](); } catch (e) { /* звук необязателен */ } }

  // ---- Действия ----

  function detach(id) {
    var rv = null, i;
    for (i = 0; i < RIVETS.length; i++) if (RIVETS[i].id === id) rv = RIVETS[i];
    if (!rv || !isOpen || st.taken || st[id]) return false;      // нет такой заклёпки, экран закрыт, уже снята
    st[id] = true;
    fx.push({ rv: rv, t0: nowMs(), sparks: makeSparks(rv) });
    rivetSound(id);
    shake();
    hideNote();
    saveNow('fusebox');
    render();
    draw();
    startFx();
    try { window.dispatchEvent(new CustomEvent('sl:fusebox-rivet', { detail: { id: id } })); } catch (e) { /* необязательно */ }
    return true;
  }

  function extract() {
    if (!isOpen || st.taken || !isFree()) return false;
    var V = S.inventory;
    if (!V || typeof V.add !== 'function' || !S.items || !S.items.has(ITEM_ID)) return false;
    if (!V.add(ITEM_ID)) {                                       // инвентарь полон: предохранитель остаётся в щитке
      sound('deny');
      note('full');
      return false;
    }
    st.taken = true;                                             // сразу после add: повторно извлечь нельзя
    outFx = { t0: nowMs() };
    sound('metal');
    saveNow('fusebox');
    render();
    note('taken');
    draw();
    startFx();
    try { window.dispatchEvent(new CustomEvent('sl:fusebox-extracted')); } catch (e) { /* необязательно */ }
    return true;
  }

  // Приводит экран в соответствие с состоянием игры. Вызывает SL.game при start / stop / pause / resume.
  function sync() {
    var run = running(), pau = run && paused();
    if (isOpen && !(run && pau)) {                 // игру остановили или возобновили снаружи
      isOpen = false;
      stopAnim();
    }
    if (!run && !isOpen && !pristine()) resetState();   // игра остановлена: новая партия — щиток снова нетронут
    tryRegisterSave();
    if (!ui) return;
    if (!isOpen) hideNote();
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
      hideNote();
      isOpen = true;                               // до pause(): sync внутри pause() покажет экран
      var ok = game().pause();                     // пауза: движение, джойстик и игровой ввод отключены
      if (ok === false) { isOpen = false; return false; }
      sync();
      fit();
      draw();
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
    detach: detach,
    extract: extract,
    state: function () { return { top: st.top, bottom: st.bottom, taken: st.taken, free: isFree() }; },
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
  tryRegisterSave();                       // секция сохранения подключается сразу: SL.save.apply() вызывается до старта игры
  registerInteraction();
  if (window.console && console.info) console.info('[SL] экран неисправного электрощитка загружен');
})(window.SL = window.SL || {});
