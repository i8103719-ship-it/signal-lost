// js/game/voltage-ui.js
// SIGNAL LOST — мини-игра «СТАБИЛИЗАЦИЯ НАПРЯЖЕНИЯ» (электрический щиток): интерфейс и механика.
//
// Механика (этап 3.17):
//   - все три показателя постоянно колеблются: медленный случайный дрейф + быстрое дрожание стрелки;
//   - у каждого показателя свой переключатель «−» / «+»: пока палец держит половину переключателя, показатель этого канала
//     плавно идёт вниз / вверх (короткое касание даёт небольшой толчок). Каналы независимы, касаться можно несколькими пальцами;
//   - все три стрелки должны одновременно быть в своих зелёных зонах 3 секунды; выход любой стрелки из зоны сбрасывает прогресс;
//   - на прохождение 30 секунд; время вышло — экран «ВРЕМЯ ВЫШЛО» и кнопка «НАЧАТЬ ЗАНОВО» (или ВЫХОД);
//   - успех: сообщение «НАПРЯЖЕНИЕ СТАБИЛИЗИРОВАНО», повреждённый провод считается восстановленным (сохраняется в SL.save,
//     секция 'voltage'), экран закрывается, мини-игра больше не запускается. Свет сам НЕ включается — его включает рубильник
//     (power-switch.js), который после ремонта работает как обычный.
//   - пока экран открыт, игра на паузе, время мини-игры идёт своим циклом (при сворачивании приложения не тратится).
//
// Отдельный полноэкранный оверлей по образцу экрана взлома (lockpick-ui.js):
//   - пока экран открыт, игра стоит на паузе (SL.game.pause / resume), панель PAUSED не показывается (body.sl-vt-open);
//   - три индикатора напряжения (вертикальные шкалы, у каждого своя зелёная зона нормы, красная лампа «вне нормы» / зелёная «норма»);
//   - три отдельных сенсорных переключателя регулировки («−» / «+»); сейчас дают только нажатый вид, значения не меняют;
//   - таймер 00:30, индикатор стабилизации на 3 секунды (три ячейки по секунде) и красные аварийные лампы;
//   - кнопка ВЫХОД (правый верхний угол, не меньше 44 px). Только касания — клавиатура не используется;
//   - всё рисуется на Canvas в низком разрешении (image-rendering: pixelated), тексты RU / EN берутся из настроек.
// Рубильник (power-switch.js) и освещение (flashlight.js) не затрагиваются.
//
// API:
//   SL.voltage.open(opts)       — открыть экран и начать попытку. true, если открылся (false — игра не идёт, пауза или провод уже восстановлен).
//                                 opts: { onSuccess, preview: true } — onSuccess вызывается при успехе; preview — показать без запущенной игры (вид, без механики)
//   SL.voltage.win()            — мини-игра пройдена: провод восстановлен, закрыть и вызвать opts.onSuccess (вызывается самой механикой)
//   SL.voltage.isRepaired()     — провод восстановлен (мини-игра пройдена, больше не запускается)
//   SL.voltage.restart()        — новая попытка (кнопка «НАЧАТЬ ЗАНОВО»)
//   SL.voltage.close()          — закрыть (кнопка ВЫХОД). true, если состояние изменилось
//   SL.voltage.isOpen()
//   SL.voltage.setLevel(i, v)   — положение стрелки индикатора i (0…2), v = 0…1
//   SL.voltage.setTimer(sec)    — показать оставшееся время (0…30 с)
//   SL.voltage.setProgress(sec) — показать прогресс стабилизации (0…3 с)
//   SL.voltage.zones()          — зелёные зоны нормы [[lo, hi] × 3] (0…1)
//   SL.voltage.layout()         — { channels: 3, timerMax: 30, holdMax: 3 }
//   SL.voltage.state()          — { phase: 'idle'|'play'|'won'|'lost', levels, timer, hold, repaired } — для проверки
//   SL.voltage.sync() / render() — вызывает SL.game (как у экрана взлома) / обновляет тексты
// Событие window 'sl:voltage' ({ detail: { open } }). Стили — voltage.css. Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  if (S.voltage && typeof S.voltage.open === 'function') {
    if (window.console && console.warn) console.warn('SL.voltage уже подключён: повторная загрузка пропущена');
    return;
  }

  var TXT = {
    ru: {
      title: 'ЩИТОК · СТАБИЛИЗАЦИЯ НАПРЯЖЕНИЯ', status: 'ВНЕ НОРМЫ', exit: 'ВЫХОД', exitLabel: 'Выйти из мини-игры',
      line: 'ЛИНИЯ', norm: 'НОРМА', alarm: 'АВАРИЯ', dec: 'Уменьшить', inc: 'Увеличить', adj: 'РЕГУЛИРОВКА',
      time: 'ВРЕМЯ', hold: 'СТАБИЛИЗАЦИЯ', sec: 'с', note: 'Держи все три стрелки в зелёной зоне 3 секунды.',
      win: 'НАПРЯЖЕНИЕ СТАБИЛИЗИРОВАНО', winSub: 'Повреждённый провод восстановлен.',
      lose: 'ВРЕМЯ ВЫШЛО', loseSub: 'Напряжение не удалось стабилизировать.', retry: 'НАЧАТЬ ЗАНОВО'
    },
    en: {
      title: 'PANEL · VOLTAGE STABILIZATION', status: 'OUT OF RANGE', exit: 'EXIT', exitLabel: 'Leave the mini-game',
      line: 'LINE', norm: 'NORMAL', alarm: 'ALERT', dec: 'Decrease', inc: 'Increase', adj: 'ADJUST',
      time: 'TIME', hold: 'STABILIZING', sec: 's', note: 'Keep all three needles in the green zone for 3 seconds.',
      win: 'VOLTAGE STABILIZED', winSub: 'The damaged wire is repaired.',
      lose: 'TIME IS UP', loseSub: 'The voltage could not be stabilized.', retry: 'TRY AGAIN'
    }
  };

  var CH = 3;
  var TIMER_MAX = 30;
  var HOLD_MAX = 3;
  var ZONES = [[0.52, 0.68], [0.30, 0.46], [0.64, 0.80]];   // зелёные зоны нормы (доли шкалы) — у каждого индикатора своя
  var G_W = 44, G_H = 116;                                    // шкала, «пиксели арта»
  var S_W = 64, S_H = 28;                                     // переключатель, «пиксели арта»
  var T_TOP = 8, T_BOT = 108;                                 // трубка шкалы: y верхней и нижней отметки

  var DRIFT_SPEED = 0.07;                                     // макс. скорость случайного дрейфа показателя, доля шкалы в секунду
  var CTRL_SPEED = 0.30;                                      // скорость изменения показателя, пока удерживается «−» / «+»
  var TAP_NUDGE = 0.02;                                       // мгновенный толчок при касании (короткий тап тоже что-то делает)
  var WIN_SHOW_MS = 2200;                                     // сколько показывается «НАПРЯЖЕНИЕ СТАБИЛИЗИРОВАНО»
  var SAVE_KEY = 'voltage';

  var ui = null, isOpen = false, current = null;
  var levels = [0.28, 0.80, 0.50];                            // показания стрелок (после запуска считаются механикой)
  var timerSec = TIMER_MAX, holdSec = 0;
  var tilt = [0, 0, 0];                                       // нажатый вид переключателей: -1 «−», 0, +1 «+»

  var phase = 'idle';                                         // 'idle' (ничего не идёт) | 'play' | 'won' | 'lost'
  var repaired = false;                                       // провод восстановлен — мини-игра больше не запускается
  var base = [0.3, 0.8, 0.5];                                 // «настоящее» значение канала (его двигают дрейф и переключатель)
  var vel = [0, 0, 0], driftTarget = [0, 0, 0], driftLeft = [0, 0, 0];
  var wob = [{}, {}, {}];                                     // параметры быстрого дрожания стрелки
  var held = [[false, false], [false, false], [false, false]];  // [канал][0 = «−», 1 = «+»]: палец на половине переключателя
  var clockT = 0;                                             // время попытки, с (для дрожания)
  var raf = 0, lastT = 0, winTimer = 0, saveRegistered = false;
  var gaugeKey = ['', '', ''], bgCache = [{}, {}, {}];

  function lang() { try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; } }
  function T() { return TXT[lang()]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function clickSound() { try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ } }

  // Нажатие по pointerup над узлом (как в lockpick-ui.js); click с detail === 0 — доступность.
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
    node.addEventListener('click', function (e) { if (e.detail === 0) fn(); });
  }

  // ---------------------------------------------------------------------
  // Арт
  // ---------------------------------------------------------------------
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  function dith(x, y, v) { return v * 16 > BAYER[y & 3][x & 3]; }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function inZone(i) { return levels[i] >= ZONES[i][0] && levels[i] <= ZONES[i][1]; }
  function yOf(v) { return Math.round(T_BOT - v * (T_BOT - T_TOP)); }

  // Шкала: металлическая плата, стеклянная трубка, зелёная зона, красные края, засечки и стрелка-указатель.
  // Фон (плата, трубка, зона, засечки) не зависит от стрелки — рисуется один раз на канал и состояние «норма / авария».
  function drawGaugeBg(g, i, ok) {
    var x, y, z = ZONES[i];

    // плата с фаской
    for (y = 0; y < G_H; y++) for (x = 0; x < G_W; x++) rect(g, x, y, 1, 1, dith(x, y, 0.35 - y / G_H * 0.3) ? '#2c333b' : '#1b1f24');
    rect(g, 0, 0, G_W, 1, '#000'); rect(g, 0, G_H - 1, G_W, 1, '#000'); rect(g, 0, 0, 1, G_H, '#000'); rect(g, G_W - 1, 0, 1, G_H, '#000');
    rect(g, 1, 1, G_W - 2, 1, '#434c56'); rect(g, 1, 1, 1, G_H - 2, '#434c56');
    rect(g, 1, G_H - 2, G_W - 2, 1, '#08090b'); rect(g, G_W - 2, 1, 1, G_H - 2, '#08090b');
    [[4, 4], [G_W - 5, 4], [4, G_H - 5], [G_W - 5, G_H - 5]].forEach(function (p) {          // заклёпки
      rect(g, p[0] - 1, p[1] - 1, 3, 3, '#000'); rect(g, p[0], p[1], 1, 1, '#8d97a1'); rect(g, p[0] + 1, p[1] + 1, 1, 1, '#4a525b');
    });

    // трубка
    var tx = 17, tw = 12;
    rect(g, tx - 1, T_TOP - 3, tw + 2, T_BOT - T_TOP + 7, '#000');
    rect(g, tx, T_TOP - 2, tw, T_BOT - T_TOP + 5, '#050607');
    var yHi = yOf(z[1]), yLo = yOf(z[0]);
    for (y = T_TOP - 2; y <= T_BOT + 2; y++) {
      for (x = tx; x < tx + tw; x++) {
        var inside = y >= yHi && y <= yLo;
        if (inside) rect(g, x, y, 1, 1, ok ? (dith(x, y, 0.8) ? '#3ddc6a' : '#2aa84f') : (dith(x, y, 0.5) ? '#1f7a3a' : '#0f4a22'));
        else rect(g, x, y, 1, 1, dith(x, y, 0.22) ? '#4a0d12' : '#0a0405');                  // красные края — вне нормы
      }
    }
    rect(g, tx, yHi - 1, tw, 1, '#c8ffd8'); rect(g, tx, yLo + 1, tw, 1, '#c8ffd8');          // границы зоны
    for (y = T_TOP - 2; y <= T_BOT + 2; y += 2) rect(g, tx + 1, y, 1, 1, 'rgba(255,255,255,.14)');  // блик стекла

    // засечки: слева — мелкие, каждая пятая длиннее
    for (var t = 0; t <= 20; t++) {
      var ty = yOf(t / 20), major = t % 5 === 0;
      rect(g, major ? 7 : 10, ty, major ? 9 : 6, 1, major ? '#a8b0b9' : '#535d69');
    }
    // скобка зоны справа
    rect(g, 31, yHi, 5, 1, '#3ddc6a'); rect(g, 31, yLo, 5, 1, '#3ddc6a'); rect(g, 35, yHi, 1, yLo - yHi + 1, '#3ddc6a');

    // тёмная виньетка внизу
    for (y = G_H - 12; y < G_H - 2; y++) for (x = 2; x < G_W - 2; x++) if (dith(x, y, (y - (G_H - 12)) / 10 * 0.4)) rect(g, x, y, 1, 1, 'rgba(0,0,0,.6)');
  }

  function gaugeBg(i, ok) {
    var k = ok ? 1 : 0;
    if (!bgCache[i][k]) {
      var c = document.createElement('canvas'); c.width = G_W; c.height = G_H;
      drawGaugeBg(c.getContext('2d'), i, ok);
      bgCache[i][k] = c;
    }
    return bgCache[i][k];
  }

  function drawGauge(cv, i) {
    if (cv.width !== G_W) cv.width = G_W;
    if (cv.height !== G_H) cv.height = G_H;
    var g = cv.getContext('2d'), ok = inZone(i), tx = 17, tw = 12;
    g.drawImage(gaugeBg(i, ok), 0, 0);
    // стрелка: белая линия поперёк трубки + красный/зелёный указатель справа
    var ny = yOf(clamp(levels[i], 0, 1));
    rect(g, tx - 2, ny, tw + 4, 1, '#000'); rect(g, tx - 1, ny - 1, tw + 2, 3, '#000');
    rect(g, tx, ny, tw, 1, ok ? '#c8ffd8' : '#ffd6d0');
    var c = ok ? '#3ddc6a' : '#ff3b30';
    rect(g, 38, ny - 2, 4, 5, '#000');
    rect(g, 38, ny - 1, 3, 3, c); rect(g, 38, ny, 1, 1, '#fff');
  }

  // Переключатель: металлический корпус, паз, рычаг-коромысло. dir: -1 «−», 0, +1 «+».
  function drawSwitch(cv, dir) {
    cv.width = S_W; cv.height = S_H;
    var g = cv.getContext('2d'), x, y;
    for (y = 0; y < S_H; y++) for (x = 0; x < S_W; x++) rect(g, x, y, 1, 1, dith(x, y, 0.4 - y / S_H * 0.35) ? '#2c333b' : '#1b1f24');
    rect(g, 0, 0, S_W, 1, '#000'); rect(g, 0, S_H - 1, S_W, 1, '#000'); rect(g, 0, 0, 1, S_H, '#000'); rect(g, S_W - 1, 0, 1, S_H, '#000');
    rect(g, 1, 1, S_W - 2, 1, '#434c56'); rect(g, 1, 1, 1, S_H - 2, '#434c56');
    rect(g, 1, S_H - 2, S_W - 2, 1, '#08090b'); rect(g, S_W - 2, 1, 1, S_H - 2, '#08090b');

    // паз
    rect(g, 8, 10, S_W - 16, 9, '#000'); rect(g, 9, 11, S_W - 18, 7, '#050607'); rect(g, 9, 19, S_W - 18, 1, '#3a424b');
    // полоски «−» и «+» по краям паза: подсвечиваются при нажатии
    rect(g, 11, 14, 7, 1, dir < 0 ? '#ff3b30' : '#4a0d12');
    rect(g, S_W - 18, 14, 7, 1, dir > 0 ? '#3ddc6a' : '#0f4a22'); rect(g, S_W - 15, 12, 1, 5, dir > 0 ? '#3ddc6a' : '#0f4a22');

    // рычаг: шарнир внизу по центру, наклон к «−» или «+»
    var px = S_W / 2, py = 17, tipx = px + dir * 14, tipy = py - 7 + (dir === 0 ? -2 : 0);
    var n = 12, i;
    for (i = 0; i <= n; i++) {
      var qx = Math.round(px + (tipx - px) * i / n), qy = Math.round(py + (tipy - py) * i / n);
      rect(g, qx - 2, qy - 1, 5, 3, '#000');
    }
    for (i = 0; i <= n; i++) {
      var rx = Math.round(px + (tipx - px) * i / n), ry = Math.round(py + (tipy - py) * i / n);
      rect(g, rx - 1, ry, 3, 1, '#8d97a1'); rect(g, rx - 1, ry + 1, 3, 1, '#535d69');
    }
    rect(g, tipx - 3, tipy - 3, 7, 6, '#000');                                                  // головка рычага
    rect(g, tipx - 2, tipy - 2, 5, 4, dir < 0 ? '#b3202a' : (dir > 0 ? '#2aa84f' : '#7d8895'));
    rect(g, tipx - 2, tipy - 2, 5, 1, '#e4e9ee'); rect(g, tipx - 2, tipy - 2, 1, 4, '#e4e9ee');
    rect(g, px - 3, py - 1, 7, 4, '#000'); rect(g, px - 2, py, 5, 2, '#a8b0b9');                // шарнир
  }

  // ---------------------------------------------------------------------
  // Интерфейс
  // ---------------------------------------------------------------------
  function build() {
    if (ui) return true;
    if (!document.body) return false;

    var root = el('div', 'sl-vt');
    root.id = 'sl-voltage';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-hidden', 'true');
    root.setAttribute('aria-labelledby', 'sl-vt-title');

    var alarm = el('div', 'sl-vt__alarm'); alarm.setAttribute('aria-hidden', 'true');
    var card = el('div', 'sl-vt__card');

    // заголовок
    var head = el('div', 'sl-vt__head');
    var lamps = el('div', 'sl-vt__lamps'); lamps.setAttribute('aria-hidden', 'true');
    lamps.appendChild(el('i', 'sl-vt__bulb')); lamps.appendChild(el('i', 'sl-vt__bulb is-b'));
    var titles = el('div', 'sl-vt__titles');
    var title = el('div', 'sl-vt__title'); title.id = 'sl-vt-title';
    var status = el('div', 'sl-vt__status');
    titles.appendChild(title); titles.appendChild(status);
    var exitBtn = el('button', 'sl-vt__exit'); exitBtn.type = 'button';
    var exitX = el('span', 'sl-vt__exit-x', '×'); exitX.setAttribute('aria-hidden', 'true');
    var exitText = el('span', 'sl-vt__exit-text');
    exitBtn.appendChild(exitX); exitBtn.appendChild(exitText);
    head.appendChild(lamps); head.appendChild(titles); head.appendChild(exitBtn);

    // тело: три канала слева, приборы справа
    var body = el('div', 'sl-vt__body');
    var chans = el('div', 'sl-vt__chans');
    var ch = [];
    for (var i = 0; i < CH; i++) {
      (function (i) {
        var box = el('section', 'sl-vt__ch');
        var top = el('div', 'sl-vt__chtop');
        var name = el('span', 'sl-vt__chname');
        var lamp = el('i', 'sl-vt__chlamp'); lamp.setAttribute('aria-hidden', 'true');
        var stat = el('span', 'sl-vt__chstat');
        top.appendChild(lamp); top.appendChild(name); top.appendChild(stat);
        var gauge = el('div', 'sl-vt__gauge');
        var gcv = el('canvas', 'sl-vt__gcv'); gcv.setAttribute('role', 'img');
        gauge.appendChild(gcv);
        var sw = el('div', 'sl-vt__sw');
        var scv = el('canvas', 'sl-vt__scv'); scv.setAttribute('aria-hidden', 'true');
        var bm = el('button', 'sl-vt__swb is-minus', '−'); bm.type = 'button';
        var bp = el('button', 'sl-vt__swb is-plus', '+'); bp.type = 'button';
        sw.appendChild(scv); sw.appendChild(bm); sw.appendChild(bp);
        box.appendChild(top); box.appendChild(gauge); box.appendChild(sw);
        chans.appendChild(box);
        // Каждая половина переключателя помнит свой палец (pointerId): три канала управляются независимо и одновременно.
        [[bm, 0], [bp, 1]].forEach(function (pair) {
          var b = pair[0], side = pair[1], pid = null;
          b.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (pid !== null) return;
            pid = e.pointerId;
            try { b.setPointerCapture(e.pointerId); } catch (err) { /* не критично: сработает pointerleave */ }
            setHeld(i, side, true);
          });
          function up(e) { if (pid === null || e.pointerId !== pid) return; pid = null; setHeld(i, side, false); }
          b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
          b.addEventListener('lostpointercapture', up); b.addEventListener('pointerleave', up);
          b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
          b.addEventListener('keydown', function (e) {                     // доступность: Enter / пробел = короткий толчок
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nudge(i, side); }
          });
        });
        ch.push({ box: box, name: name, lamp: lamp, stat: stat, gcv: gcv, scv: scv, bm: bm, bp: bp });
      })(i);
    }

    var side = el('aside', 'sl-vt__side');
    var timeBox = el('div', 'sl-vt__panel');
    var timeLabel = el('div', 'sl-vt__label');
    var timeVal = el('div', 'sl-vt__time');
    timeBox.appendChild(timeLabel); timeBox.appendChild(timeVal);
    var holdBox = el('div', 'sl-vt__panel');
    var holdLabel = el('div', 'sl-vt__label');
    var cells = el('div', 'sl-vt__cells'); cells.setAttribute('role', 'progressbar');
    cells.setAttribute('aria-valuemin', '0'); cells.setAttribute('aria-valuemax', String(HOLD_MAX));
    var cellEls = [];
    for (var c = 0; c < HOLD_MAX; c++) { var cell = el('i', 'sl-vt__cell'); cell.appendChild(el('b')); cells.appendChild(cell); cellEls.push(cell); }
    var holdVal = el('div', 'sl-vt__holdval');
    holdBox.appendChild(holdLabel); holdBox.appendChild(cells); holdBox.appendChild(holdVal);
    var note = el('div', 'sl-vt__note');
    side.appendChild(timeBox); side.appendChild(holdBox); side.appendChild(note);

    body.appendChild(chans); body.appendChild(side);
    card.appendChild(head); card.appendChild(body);
    root.appendChild(alarm); root.appendChild(card);

    // экран результата поверх щитка: «НАПРЯЖЕНИЕ СТАБИЛИЗИРОВАНО» или «ВРЕМЯ ВЫШЛО» + кнопки
    var res = el('div', 'sl-vt__result');
    res.setAttribute('role', 'alertdialog'); res.setAttribute('aria-live', 'assertive'); res.setAttribute('aria-hidden', 'true');
    var resBox = el('div', 'sl-vt__resbox');
    var resTitle = el('div', 'sl-vt__restitle'); resTitle.id = 'sl-vt-restitle';
    var resSub = el('div', 'sl-vt__ressub');
    var resBtns = el('div', 'sl-vt__resbtns');
    var retryBtn = el('button', 'sl-vt__resbtn is-retry'); retryBtn.type = 'button';
    var leaveBtn = el('button', 'sl-vt__resbtn is-leave'); leaveBtn.type = 'button';
    resBtns.appendChild(retryBtn); resBtns.appendChild(leaveBtn);
    resBox.appendChild(resTitle); resBox.appendChild(resSub); resBox.appendChild(resBtns);
    res.appendChild(resBox);
    root.appendChild(res);

    press(exitBtn, function () { clickSound(); leave(); });
    press(retryBtn, function () { clickSound(); api.restart(); });
    press(leaveBtn, function () { clickSound(); leave(); });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(root);
    ui = { root: root, title: title, status: status, exitBtn: exitBtn, exitText: exitText, ch: ch,
           res: res, resTitle: resTitle, resSub: resSub, retryBtn: retryBtn, leaveBtn: leaveBtn,
           timeLabel: timeLabel, timeVal: timeVal, holdLabel: holdLabel, cells: cells, cellEls: cellEls, holdVal: holdVal, note: note };
    for (i = 0; i < CH; i++) drawSwitch(ch[i].scv, 0);
    return true;
  }

  function fmtTime(s) { var n = Math.max(0, Math.ceil(s)); return '00:' + (n < 10 ? '0' : '') + n; }

  function setText(node, v) { if (node.textContent !== v) node.textContent = v; }

  function paint(force) {
    if (!ui) return;
    var t = T(), all = true, i;
    for (i = 0; i < CH; i++) {
      var ok = inZone(i), c = ui.ch[i];
      all = all && ok;
      var key = yOf(clamp(levels[i], 0, 1)) + (ok ? 'o' : 'x');
      if (force || key !== gaugeKey[i]) { gaugeKey[i] = key; drawGauge(c.gcv, i); }       // перерисовка только при смещении стрелки на пиксель
      setText(c.name, t.line + ' ' + (i + 1));
      setText(c.stat, ok ? t.norm : t.alarm);
      c.box.classList.toggle('is-ok', ok);
      c.gcv.setAttribute('aria-label', t.line + ' ' + (i + 1) + ': ' + (ok ? t.norm : t.alarm));
      c.bm.setAttribute('aria-label', t.dec + ' · ' + t.line + ' ' + (i + 1));
      c.bp.setAttribute('aria-label', t.inc + ' · ' + t.line + ' ' + (i + 1));
    }
    setText(ui.status, all ? t.norm : t.status);
    ui.root.classList.toggle('is-ok', all);
    setText(ui.timeVal, fmtTime(timerSec));
    ui.timeVal.classList.toggle('is-low', timerSec <= 10);
    for (i = 0; i < HOLD_MAX; i++) ui.cellEls[i].firstChild.style.width = (clamp(holdSec - i, 0, 1) * 100) + '%';
    setText(ui.holdVal, holdSec.toFixed(1) + ' / ' + HOLD_MAX.toFixed(1) + ' ' + t.sec);
    ui.cells.setAttribute('aria-valuenow', String(holdSec));
  }

  function renderResult() {
    if (!ui) return;
    var t = T(), won = phase === 'won', lost = phase === 'lost', show = won || lost;
    ui.res.classList.toggle('is-on', show);
    ui.res.classList.toggle('is-win', won);
    ui.res.classList.toggle('is-lose', lost);
    ui.res.setAttribute('aria-hidden', show ? 'false' : 'true');
    ui.res.setAttribute('aria-label', won ? t.win : (lost ? t.lose : ''));
    setText(ui.resTitle, won ? t.win : (lost ? t.lose : ''));
    setText(ui.resSub, won ? t.winSub : (lost ? t.loseSub : ''));
    setText(ui.retryBtn, t.retry);
    setText(ui.leaveBtn, t.exit);
    ui.retryBtn.hidden = !lost;
    ui.leaveBtn.hidden = !lost;
    ui.root.classList.toggle('is-result', show);
  }

  function render() {
    if (!ui) return;
    var t = T();
    ui.title.textContent = t.title;
    ui.exitText.textContent = t.exit;
    ui.exitBtn.setAttribute('aria-label', t.exitLabel);
    ui.timeLabel.textContent = t.time;
    ui.holdLabel.textContent = t.hold;
    ui.note.textContent = t.note;
    ui.cells.setAttribute('aria-label', t.hold);
    renderResult();
    paint(true);
  }

  // ---------------------------------------------------------------------
  // Механика
  // ---------------------------------------------------------------------
  function rnd(a, b) { return a + Math.random() * (b - a); }

  function setTilt(i) {
    var d = (held[i][1] ? 1 : 0) - (held[i][0] ? 1 : 0);
    if (tilt[i] === d) return;
    tilt[i] = d;
    if (ui) {
      drawSwitch(ui.ch[i].scv, d);
      ui.ch[i].bm.classList.toggle('is-down', held[i][0]);
      ui.ch[i].bp.classList.toggle('is-down', held[i][1]);
    }
  }

  function releaseAll() {
    for (var i = 0; i < CH; i++) { held[i][0] = held[i][1] = false; setTilt(i); }
    if (ui) for (i = 0; i < CH; i++) { ui.ch[i].bm.classList.remove('is-down'); ui.ch[i].bp.classList.remove('is-down'); }
  }

  // Мгновенный толчок: короткое касание тоже сдвигает показатель.
  function nudge(i, side) {
    if (phase !== 'play') return;
    base[i] = clamp(base[i] + (side ? TAP_NUDGE : -TAP_NUDGE), 0, 1);
    refreshLevels();
    paint();
  }

  function setHeld(i, side, on) {
    if (on && !held[i][side]) { clickSound(); nudge(i, side); }
    held[i][side] = !!on;
    if (phase !== 'play' && on && !(current && current.preview)) held[i][side] = false;     // вне попытки переключатели ничего не двигают
    setTilt(i);
  }

  // Показание стрелки = значение канала + быстрое дрожание (колебание не прекращается ни на секунду).
  function refreshLevels() {
    for (var i = 0; i < CH; i++) {
      var w = wob[i];
      levels[i] = clamp(base[i] + w.a1 * Math.sin(clockT * w.f1 + w.p1) + w.a2 * Math.sin(clockT * w.f2 + w.p2), 0, 1);
    }
  }

  // Новая попытка: все стрелки стартуют вне своей зелёной зоны, таймер 30 с, прогресс 0.
  function startRun() {
    phase = 'play'; timerSec = TIMER_MAX; holdSec = 0; clockT = 0;
    for (var i = 0; i < CH; i++) {
      var z = ZONES[i], mid = (z[0] + z[1]) / 2, off = rnd(0.2, 0.36) * (Math.random() < 0.5 ? -1 : 1);
      base[i] = clamp(mid + off, 0.06, 0.94);
      if (base[i] >= z[0] - 0.1 && base[i] <= z[1] + 0.1) base[i] = clamp(mid + (off < 0 ? 0.3 : -0.3), 0.06, 0.94);
      vel[i] = 0; driftTarget[i] = rnd(-DRIFT_SPEED, DRIFT_SPEED); driftLeft[i] = rnd(0.6, 1.4);
      wob[i] = { a1: rnd(0.02, 0.032), f1: rnd(1.4, 2.2), p1: rnd(0, 6.28), a2: rnd(0.008, 0.016), f2: rnd(3.6, 5.4), p2: rnd(0, 6.28) };
    }
    releaseAll();
    refreshLevels();
  }

  function allInZone() { for (var i = 0; i < CH; i++) if (!inZone(i)) return false; return true; }

  function step(dt) {
    var i;
    clockT += dt;
    for (i = 0; i < CH; i++) {
      var dir = (held[i][1] ? 1 : 0) - (held[i][0] ? 1 : 0);
      driftLeft[i] -= dt;
      if (driftLeft[i] <= 0) { driftTarget[i] = rnd(-DRIFT_SPEED, DRIFT_SPEED); driftLeft[i] = rnd(0.6, 1.5); }
      vel[i] += (driftTarget[i] - vel[i]) * Math.min(1, dt * 2.5);                  // скорость дрейфа меняется плавно
      base[i] += (vel[i] + dir * CTRL_SPEED) * dt;
      if (base[i] < 0.03) { base[i] = 0.03; vel[i] = Math.abs(vel[i]); driftTarget[i] = Math.abs(driftTarget[i]); }       // у края шкалы дрейф разворачивается
      if (base[i] > 0.97) { base[i] = 0.97; vel[i] = -Math.abs(vel[i]); driftTarget[i] = -Math.abs(driftTarget[i]); }
    }
    refreshLevels();
    if (allInZone()) holdSec = Math.min(HOLD_MAX, holdSec + dt); else holdSec = 0;      // любая стрелка вне зоны — прогресс сбрасывается
    timerSec = Math.max(0, timerSec - dt);
    if (holdSec >= HOLD_MAX) endRun(true);
    else if (timerSec <= 0) endRun(false);
  }

  function tick(t) {
    raf = 0;
    if (!isOpen || phase !== 'play') return;
    var dt = lastT ? Math.min(0.05, Math.max(0, (t - lastT) / 1000)) : 0;            // свёрнутое приложение время попытки не тратит
    lastT = t;
    step(dt);
    paint();
    if (phase === 'play' && !raf) raf = requestAnimationFrame(tick);
  }

  function startLoop() { lastT = 0; if (!raf) raf = requestAnimationFrame(tick); }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; lastT = 0; }

  function endRun(won) {
    stopLoop();
    releaseAll();
    if (won) {
      phase = 'won'; holdSec = HOLD_MAX; repaired = true;
      try { if (S.audio && typeof S.audio.clunk === 'function') S.audio.clunk(); } catch (e) { /* звук необязателен */ }
      clearTimeout(winTimer);
      winTimer = setTimeout(function () { if (phase === 'won') api.win(); }, WIN_SHOW_MS);
      saveNow('voltage');
    } else {
      phase = 'lost'; holdSec = 0;
      try { if (S.audio && typeof S.audio.slip === 'function') S.audio.slip(); } catch (e) { /* звук необязателен */ }
    }
    renderResult();
    paint();
  }

  // Кнопка ВЫХОД: после успеха закрывает с засчитанной победой, иначе — просто закрывает.
  function leave() { if (phase === 'won') api.win(); else api.close(); }

  function teardown() {
    stopLoop();
    clearTimeout(winTimer); winTimer = 0;
    releaseAll();
    phase = 'idle';
    renderResult();
  }

  // ---- Сохранение: провод восстановлен ----
  function getState() { return { repaired: repaired }; }
  function setState(d) { repaired = !!(d && typeof d === 'object' && d.repaired === true); }
  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') saveRegistered = !!S.save.register(SAVE_KEY, { get: getState, set: setState });
  }
  function saveNow(why) { try { if (S.save && typeof S.save.autosave === 'function') S.save.autosave(why); } catch (e) { /* сохранение не критично */ } }

  // ---- Состояние ----
  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }
  function emit(open) { try { window.dispatchEvent(new CustomEvent('sl:voltage', { detail: { open: open } })); } catch (e) { /* необязательно */ } }

  function sync() {
    var run = running(), pau = run && paused(), was = isOpen;
    if (isOpen && !(current && current.preview) && !(run && pau)) { isOpen = false; current = null; teardown(); }   // игру остановили или возобновили снаружи
    if (!run && repaired) repaired = false;                    // игра остановлена: новая партия — провод снова повреждён
    tryRegisterSave();
    if (!ui) return;
    ui.root.classList.toggle('is-on', isOpen);
    ui.root.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-vt-open', isOpen);
    if (!isOpen) { var a = document.activeElement; if (a && ui.root.contains(a)) a.blur(); }
    if (was && !isOpen) emit(false);
  }

  var api = {
    open: function (opts) {
      if (isOpen) return false;
      var preview = !!(opts && opts.preview);
      if (!preview && (repaired || !running() || paused())) return false;      // провод уже восстановлен — мини-игра не запускается
      if (!ui && !build()) return false;
      current = { preview: preview, onSuccess: opts && typeof opts.onSuccess === 'function' ? opts.onSuccess : null };
      isOpen = true;                                          // до pause(): sync внутри pause() покажет экран
      if (!preview) {
        var ok = game().pause();
        if (ok === false) { isOpen = false; current = null; return false; }
      }
      phase = 'idle';
      if (!preview) startRun();
      render();
      sync();
      if (!preview) startLoop();
      emit(true);
      return true;
    },
    // Новая попытка после проигрыша (кнопка «НАЧАТЬ ЗАНОВО»).
    restart: function () {
      if (!isOpen || (current && current.preview) || phase === 'won') return false;
      stopLoop();
      startRun();
      render();
      startLoop();
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      var wasPreview = !!(current && current.preview);
      isOpen = false; current = null;
      teardown();
      if (!wasPreview && running() && paused()) game().resume();
      sync();
      emit(false);
      return true;
    },
    // Мини-игра пройдена: провод восстановлен, экран закрывается, игра продолжается, затем вызывается onSuccess из open().
    win: function () {
      if (!isOpen) return false;
      var cb = current ? current.onSuccess : null;
      var real = !(current && current.preview);
      if (real) repaired = true;
      api.close();
      if (real) saveNow('voltage');
      if (cb) { try { cb(); } catch (err) { console.error('[SL.voltage] Ошибка onSuccess:', err); } }
      return true;
    },
    isRepaired: function () { return repaired; },
    state: function () { return { phase: phase, levels: levels.slice(), timer: timerSec, hold: holdSec, repaired: repaired }; },
    isOpen: function () { return isOpen; },
    setLevel: function (i, v) { if (i >= 0 && i < CH && isFinite(v)) { levels[i] = clamp(v, 0, 1); base[i] = levels[i]; paint(); } },
    setTimer: function (s) { if (isFinite(s)) { timerSec = clamp(s, 0, TIMER_MAX); paint(); } },
    setProgress: function (s) { if (isFinite(s)) { holdSec = clamp(s, 0, HOLD_MAX); paint(); } },
    zones: function () { return ZONES.map(function (z) { return z.slice(); }); },
    layout: function () { return { channels: CH, timerMax: TIMER_MAX, holdMax: HOLD_MAX }; },
    sync: sync,
    render: render
  };

  S.voltage = api;
  tryRegisterSave();
  if (window.console && console.info) console.info('[SL] интерфейс «Стабилизация напряжения» загружен');
})(window.SL = window.SL || {});
