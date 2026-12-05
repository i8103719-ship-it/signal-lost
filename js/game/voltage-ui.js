// js/game/voltage-ui.js
// SIGNAL LOST — интерфейс мини-игры «СТАБИЛИЗАЦИЯ НАПРЯЖЕНИЯ» (электрический щиток). ТОЛЬКО ИНТЕРФЕЙС, механики нет.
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
// API (значения — только для отображения, ничего не считается):
//   SL.voltage.open(opts)       — открыть экран. true, если открылся. opts: { onSuccess, preview: true } — onSuccess вызывается при win(); preview — показать без запущенной игры (для проверки вида)
//   SL.voltage.win()            — мини-игра пройдена: закрыть и вызвать opts.onSuccess (рубильник включает свет)
//   SL.voltage.close()          — закрыть (кнопка ВЫХОД). true, если состояние изменилось
//   SL.voltage.isOpen()
//   SL.voltage.setLevel(i, v)   — положение стрелки индикатора i (0…2), v = 0…1
//   SL.voltage.setTimer(sec)    — показать оставшееся время (0…30 с)
//   SL.voltage.setProgress(sec) — показать прогресс стабилизации (0…3 с)
//   SL.voltage.zones()          — зелёные зоны нормы [[lo, hi] × 3] (0…1) — для будущей механики
//   SL.voltage.layout()         — { channels: 3, timerMax: 30, holdMax: 3 }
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
      time: 'ВРЕМЯ', hold: 'СТАБИЛИЗАЦИЯ', sec: 'с', note: 'Держи все три стрелки в зелёной зоне 3 секунды.'
    },
    en: {
      title: 'PANEL · VOLTAGE STABILIZATION', status: 'OUT OF RANGE', exit: 'EXIT', exitLabel: 'Leave the mini-game',
      line: 'LINE', norm: 'NORMAL', alarm: 'ALERT', dec: 'Decrease', inc: 'Increase', adj: 'ADJUST',
      time: 'TIME', hold: 'STABILIZING', sec: 's', note: 'Keep all three needles in the green zone for 3 seconds.'
    }
  };

  var CH = 3;
  var TIMER_MAX = 30;
  var HOLD_MAX = 3;
  var ZONES = [[0.52, 0.68], [0.30, 0.46], [0.64, 0.80]];   // зелёные зоны нормы (доли шкалы) — у каждого индикатора своя
  var G_W = 44, G_H = 116;                                    // шкала, «пиксели арта»
  var S_W = 64, S_H = 28;                                     // переключатель, «пиксели арта»
  var T_TOP = 8, T_BOT = 108;                                 // трубка шкалы: y верхней и нижней отметки

  var ui = null, isOpen = false, current = null;
  var levels = [0.28, 0.80, 0.50];                            // стартовый вид стрелок (все вне нормы)
  var timerSec = TIMER_MAX, holdSec = 0;
  var tilt = [0, 0, 0];                                       // нажатый вид переключателей: -1 «−», 0, +1 «+»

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
  function drawGauge(cv, i) {
    cv.width = G_W; cv.height = G_H;
    var g = cv.getContext('2d'), x, y;
    var ok = inZone(i), z = ZONES[i];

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

    // стрелка: белая линия поперёк трубки + красный/зелёный указатель справа
    var ny = yOf(clamp(levels[i], 0, 1));
    rect(g, tx - 2, ny, tw + 4, 1, '#000'); rect(g, tx - 1, ny - 1, tw + 2, 3, '#000');
    rect(g, tx, ny, tw, 1, ok ? '#c8ffd8' : '#ffd6d0');
    var c = ok ? '#3ddc6a' : '#ff3b30';
    rect(g, 38, ny - 2, 4, 5, '#000');
    rect(g, 38, ny - 1, 3, 3, c); rect(g, 38, ny, 1, 1, '#fff');

    // тёмная виньетка внизу
    for (y = G_H - 12; y < G_H - 2; y++) for (x = 2; x < G_W - 2; x++) if (dith(x, y, (y - (G_H - 12)) / 10 * 0.4)) rect(g, x, y, 1, 1, 'rgba(0,0,0,.6)');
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
        // нажатый вид (значение не меняется — механики пока нет)
        [[bm, -1], [bp, 1]].forEach(function (pair) {
          var b = pair[0], d = pair[1], pid = null;
          b.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            pid = e.pointerId; tilt[i] = d; b.classList.add('is-down'); drawSwitch(scv, d);
          });
          function up(e) { if (pid !== null && e.pointerId !== pid) return; pid = null; tilt[i] = 0; b.classList.remove('is-down'); drawSwitch(scv, 0); }
          b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
          b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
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

    press(exitBtn, function () { clickSound(); api.close(); });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(root);
    ui = { root: root, title: title, status: status, exitBtn: exitBtn, exitText: exitText, ch: ch,
           timeLabel: timeLabel, timeVal: timeVal, holdLabel: holdLabel, cells: cells, cellEls: cellEls, holdVal: holdVal, note: note };
    for (i = 0; i < CH; i++) drawSwitch(ch[i].scv, 0);
    return true;
  }

  function fmtTime(s) { var n = Math.max(0, Math.ceil(s)); return '00:' + (n < 10 ? '0' : '') + n; }

  function paint() {
    if (!ui) return;
    var t = T(), all = true, i;
    for (i = 0; i < CH; i++) {
      var ok = inZone(i), c = ui.ch[i];
      all = all && ok;
      drawGauge(c.gcv, i);
      c.name.textContent = t.line + ' ' + (i + 1);
      c.stat.textContent = ok ? t.norm : t.alarm;
      c.box.classList.toggle('is-ok', ok);
      c.gcv.setAttribute('aria-label', t.line + ' ' + (i + 1) + ': ' + (ok ? t.norm : t.alarm));
      c.bm.setAttribute('aria-label', t.dec + ' · ' + t.line + ' ' + (i + 1));
      c.bp.setAttribute('aria-label', t.inc + ' · ' + t.line + ' ' + (i + 1));
    }
    ui.status.textContent = all ? t.norm : t.status;
    ui.root.classList.toggle('is-ok', all);
    ui.timeVal.textContent = fmtTime(timerSec);
    ui.timeVal.classList.toggle('is-low', timerSec <= 10);
    for (i = 0; i < HOLD_MAX; i++) ui.cellEls[i].firstChild.style.width = (clamp(holdSec - i, 0, 1) * 100) + '%';
    ui.holdVal.textContent = holdSec.toFixed(1) + ' / ' + HOLD_MAX.toFixed(1) + ' ' + t.sec;
    ui.cells.setAttribute('aria-valuenow', String(holdSec));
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
    paint();
  }

  // ---- Состояние ----
  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }
  function emit(open) { try { window.dispatchEvent(new CustomEvent('sl:voltage', { detail: { open: open } })); } catch (e) { /* необязательно */ } }

  function sync() {
    var run = running(), pau = run && paused(), was = isOpen;
    if (isOpen && !(current && current.preview) && !(run && pau)) { isOpen = false; current = null; }   // игру остановили или возобновили снаружи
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
      if (!preview && (!running() || paused())) return false;
      if (!ui && !build()) return false;
      current = { preview: preview, onSuccess: opts && typeof opts.onSuccess === 'function' ? opts.onSuccess : null };
      isOpen = true;                                          // до pause(): sync внутри pause() покажет экран
      if (!preview) {
        var ok = game().pause();
        if (ok === false) { isOpen = false; current = null; return false; }
      }
      render();
      sync();
      emit(true);
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      var wasPreview = !!(current && current.preview);
      isOpen = false; current = null;
      if (!wasPreview && running() && paused()) game().resume();
      sync();
      emit(false);
      return true;
    },
    // Мини-игра пройдена (вызовет будущая механика): экран закрывается, игра продолжается, затем вызывается onSuccess из open().
    win: function () {
      if (!isOpen) return false;
      var cb = current ? current.onSuccess : null;
      api.close();
      if (cb) { try { cb(); } catch (err) { console.error('[SL.voltage] Ошибка onSuccess:', err); } }
      return true;
    },
    isOpen: function () { return isOpen; },
    setLevel: function (i, v) { if (i >= 0 && i < CH && isFinite(v)) { levels[i] = clamp(v, 0, 1); paint(); } },
    setTimer: function (s) { if (isFinite(s)) { timerSec = clamp(s, 0, TIMER_MAX); paint(); } },
    setProgress: function (s) { if (isFinite(s)) { holdSec = clamp(s, 0, HOLD_MAX); paint(); } },
    zones: function () { return ZONES.map(function (z) { return z.slice(); }); },
    layout: function () { return { channels: CH, timerMax: TIMER_MAX, holdMax: HOLD_MAX }; },
    sync: sync,
    render: render
  };

  S.voltage = api;
  if (window.console && console.info) console.info('[SL] интерфейс «Стабилизация напряжения» загружен');
})(window.SL = window.SL || {});
