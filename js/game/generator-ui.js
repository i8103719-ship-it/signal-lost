// js/game/generator-ui.js
// SIGNAL LOST — пульт запуска генератора: ТОЛЬКО ИНТЕРФЕЙС (механика запуска не реализована).
//
// Что есть на экране:
//   1. индикатор топлива (сегментная шкала E…F, красная лампа «МАЛО»);
//   2. переключатель топливного клапана;
//   3. переключатель питания;
//   4. переключатель зажигания;
//   5. тахометр RPM (циферблат со стрелкой, красная зона);
//   6. кнопка запуска двигателя;
//   7. таймер испытания (ЖК-табло в заголовке).
// Плюс красные аварийные лампы и кнопка ВЫХОД (правый верхний угол, не меньше 44 px). Только касания.
//
// Пока это «пустой пульт»: рычаги визуально щёлкают, кнопка запуска визуально нажимается, но показания приборов
// (топливо, обороты, таймер) сами не меняются, двигатель не запускается, ничего не сохраняется. Следующий этап подключит
// механику через API ниже и событие 'sl:generator-control'.
//
// Открытие: через существующую систему взаимодействия (SL.interact). Модуль сам регистрирует объект на препятствии
// 'generator' (координаты берутся из SL.world.obstacles) и заменяет им временную заглушку 'demo-generator' из interact-objects.js.
// Как и у остальных экранов (взлом, напряжение), пока пульт открыт, игра стоит на паузе, панель PAUSED скрыта (body.sl-gn-open).
//
// API:
//   SL.generator.open(opts)         — открыть пульт. true, если открылся (false — игра не идёт, пауза или уже открыт).
//                                     opts: { preview: true } — показать без запущенной игры
//   SL.generator.close()            — закрыть (кнопка ВЫХОД, Escape). true, если состояние изменилось
//   SL.generator.isOpen()
//   SL.generator.setFuel(v)         — уровень топлива, 0…1
//   SL.generator.setRpm(v)          — обороты, 0…layout().rpmMax
//   SL.generator.setTimer(sec)      — время испытания, 0…layout().trialSeconds
//   SL.generator.setSwitch(id, on)  — рычаг 'valve' | 'power' | 'ignition' (только вид)
//   SL.generator.setStartPressed(b) — вид кнопки запуска
//   SL.generator.layout()           — { rpmMax, redline, trialSeconds, switches: ['valve','power','ignition'] }
//   SL.generator.state()            — { open, fuel, rpm, timer, switches, startPressed }
//   SL.generator.sync() / render()  — вызывает SL.game / обновляет тексты
// События window: 'sl:generator' ({ detail: { open } }), 'sl:generator-control' ({ detail: { control, value } }) —
// control: 'valve' | 'power' | 'ignition' (value: boolean) или 'start' (value: true нажата / false отпущена).
// Стили — generator.css. Обычный скрипт, без ES-модулей. Тексты RU / EN — из настроек.

(function (S) {
  'use strict';

  if (S.generator && typeof S.generator.open === 'function') {
    if (window.console && console.warn) console.warn('SL.generator уже подключён: повторная загрузка пропущена');
    return;
  }

  var TXT = {
    ru: {
      title: 'ГЕНЕРАТОР · ПУЛЬТ ЗАПУСКА', status: 'ДВИГАТЕЛЬ ОСТАНОВЛЕН', exit: 'ВЫХОД', exitLabel: 'Закрыть пульт генератора',
      fuel: 'ТОПЛИВО', low: 'МАЛО', rpm: 'ОБОРОТЫ', rpmUnit: 'ОБ/МИН', trial: 'ИСПЫТАНИЕ', ctrl: 'УПРАВЛЕНИЕ',
      valve: 'КЛАПАН ТОПЛИВА', power: 'ПИТАНИЕ', ignition: 'ЗАЖИГАНИЕ', start: 'ЗАПУСК', startLabel: 'Запуск двигателя',
      on: 'вкл', off: 'выкл', alarm: 'АВАРИЯ'
    },
    en: {
      title: 'GENERATOR · START CONSOLE', status: 'ENGINE STOPPED', exit: 'EXIT', exitLabel: 'Close the generator console',
      fuel: 'FUEL', low: 'LOW', rpm: 'ENGINE SPEED', rpmUnit: 'RPM', trial: 'TRIAL', ctrl: 'CONTROLS',
      valve: 'FUEL VALVE', power: 'POWER', ignition: 'IGNITION', start: 'START', startLabel: 'Start the engine',
      on: 'on', off: 'off', alarm: 'ALERT'
    }
  };

  var SWITCHES = ['valve', 'power', 'ignition'];
  var RPM_MAX = 4000;
  var REDLINE = 3000;                       // красная зона тахометра: от этих оборотов и выше
  var TRIAL_SECONDS = 60;
  var FUEL_DEFAULT = 0.4;                   // вид по умолчанию (значение временное, его задаст механика)
  var LOW_FUEL = 0.25;                      // ниже — горит красная лампа «МАЛО»
  var SEGMENTS = 12;

  var F_W = 40, F_H = 108;                  // шкала топлива, «пиксели арта»
  var T_W = 112, T_H = 108;                 // тахометр
  var S_W = 36, S_H = 64;                   // переключатель
  var B_W = 60, B_H = 60;                   // кнопка запуска

  var ui = null, isOpen = false, current = null;
  var fuel = FUEL_DEFAULT, rpm = 0, timerSec = TRIAL_SECONDS, startDown = false;
  var sw = { valve: false, power: false, ignition: false };

  function lang() { try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; } }
  function T() { return TXT[lang()]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function setText(node, v) { if (node.textContent !== v) node.textContent = v; }
  function clickSound() { try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ } }
  function clunkSound() { try { if (S.audio && typeof S.audio.clunk === 'function') S.audio.clunk(); else clickSound(); } catch (e) { /* звук необязателен */ } }
  function emitControl(control, value) {
    try { window.dispatchEvent(new CustomEvent('sl:generator-control', { detail: { control: control, value: value } })); } catch (e) { /* необязательно */ }
  }

  // Нажатие по pointerup над узлом (как в voltage-ui.js); click с detail === 0 — доступность (клавиатура).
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
  // Арт (Canvas, низкое разрешение, image-rendering: pixelated)
  // ---------------------------------------------------------------------
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  function dith(x, y, v) { return v * 16 > BAYER[y & 3][x & 3]; }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function size(cv, w, h) { if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h; return cv.getContext('2d'); }

  // Глифы 3×5: цифры тахометра, E / F шкалы топлива, I / O рычагов.
  var GL = {
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
    '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'],
    'E': ['111', '100', '111', '100', '111'], 'F': ['111', '100', '111', '100', '100'],
    'I': ['111', '010', '010', '010', '111'], 'O': ['111', '101', '101', '101', '111']
  };
  function glyph(g, x, y, ch, c, s) {
    var rows = GL[ch], r, k;
    s = s || 1;
    for (r = 0; r < 5; r++) for (k = 0; k < 3; k++) if (rows[r].charAt(k) === '1') rect(g, x + k * s, y + r * s, s, s, c);
  }

  // Металлическая плата с фаской и заклёпками по углам.
  function plate(g, w, h, rivets) {
    var x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) rect(g, x, y, 1, 1, dith(x, y, 0.35 - y / h * 0.3) ? '#2c333b' : '#1b1f24');
    rect(g, 0, 0, w, 1, '#000'); rect(g, 0, h - 1, w, 1, '#000'); rect(g, 0, 0, 1, h, '#000'); rect(g, w - 1, 0, 1, h, '#000');
    rect(g, 1, 1, w - 2, 1, '#434c56'); rect(g, 1, 1, 1, h - 2, '#434c56');
    rect(g, 1, h - 2, w - 2, 1, '#08090b'); rect(g, w - 2, 1, 1, h - 2, '#08090b');
    if (rivets) rivets.forEach(function (p) {
      rect(g, p[0] - 1, p[1] - 1, 3, 3, '#000'); rect(g, p[0], p[1], 1, 1, '#8d97a1'); rect(g, p[0] + 1, p[1] + 1, 1, 1, '#4a525b');
    });
  }

  // 1. Индикатор топлива: сегментная шкала снизу вверх (красные — мало, жёлтые — середина, зелёные — полный бак).
  var SEG_ON = ['#ff3b30', '#e0a030', '#3ddc6a'], SEG_OFF = ['#2a0c0e', '#2b210c', '#0d2a16'];
  function segKind(i) { return i < 4 ? 0 : (i < 8 ? 1 : 2); }
  function drawFuel(cv) {
    var g = size(cv, F_W, F_H), i, lit = Math.round(clamp(fuel, 0, 1) * SEGMENTS);
    plate(g, F_W, F_H, [[4, 4], [F_W - 5, 4], [4, F_H - 5], [F_W - 5, F_H - 5]]);
    rect(g, 12, 9, 16, 90, '#000'); rect(g, 13, 10, 14, 88, '#050607');
    for (i = 0; i < SEGMENTS; i++) {
      var y = 13 + (SEGMENTS - 1 - i) * 7, k = segKind(i), on = i < lit;
      rect(g, 15, y, 10, 6, on ? SEG_ON[k] : SEG_OFF[k]);
      if (on) { rect(g, 15, y, 10, 1, 'rgba(255,255,255,.35)'); rect(g, 15, y + 5, 10, 1, 'rgba(0,0,0,.35)'); }
    }
    for (i = 0; i <= 4; i++) {                                                      // засечки справа и слева
      var ty = 15 + i * 21; rect(g, 29, ty, 6, 1, i % 2 ? '#535d69' : '#a8b0b9'); rect(g, 7, ty, 4, 1, '#535d69');
    }
    glyph(g, 3, 13, 'F', '#a8b0b9'); glyph(g, 3, 86, 'E', '#ff3b30');
    for (i = 0; i < 90; i += 2) rect(g, 14, 10 + i, 1, 1, 'rgba(255,255,255,.12)');   // блик стекла
  }

  // 5. Тахометр: циферблат 0…4 (×1000 об/мин), красная зона, стрелка.
  var A0 = 210, SWEEP = 240;                                                         // начало шкалы и её размах, градусы
  function rpmAngle(v) { return (A0 - clamp(v, 0, RPM_MAX) / RPM_MAX * SWEEP) * Math.PI / 180; }
  function drawTach(cv) {
    var g = size(cv, T_W, T_H), cx = T_W / 2, cy = 54, x, y, i;
    plate(g, T_W, T_H, [[5, 5], [T_W - 6, 5], [5, T_H - 6], [T_W - 6, T_H - 6]]);
    for (y = 0; y < T_H; y++) {
      for (x = 0; x < T_W; x++) {
        var dx = x + 0.5 - cx, dy = cy - (y + 0.5), r = Math.sqrt(dx * dx + dy * dy);
        if (r > 50) continue;
        if (r > 48) { rect(g, x, y, 1, 1, dith(x, y, 0.5 + dx / 200) ? '#8d97a1' : '#535d69'); continue; }
        if (r > 46) { rect(g, x, y, 1, 1, '#0b0d0f'); continue; }
        rect(g, x, y, 1, 1, dith(x, y, r / 46 * 0.25) ? '#0d1013' : '#05070a');         // стекло циферблата
        var a = Math.atan2(dy, dx) * 180 / Math.PI;
        if (a < -90) a += 360;
        if (a < A0 - SWEEP || a > A0 || r < 40 || r > 44) continue;                     // дуга шкалы
        var v = (A0 - a) / SWEEP * RPM_MAX;
        if (v >= REDLINE) rect(g, x, y, 1, 1, dith(x, y, 0.7) ? '#ff3b30' : '#b3202a');
        else rect(g, x, y, 1, 1, '#4a525b');
      }
    }
    for (i = 0; i <= 16; i++) {                                                         // риски: крупные — каждые 1000 об/мин
      var an = (A0 - i / 16 * SWEEP) * Math.PI / 180, major = i % 4 === 0, r0 = major ? 30 : 33, t;
      for (t = r0; t <= 38; t++) {
        rect(g, Math.round(cx + Math.cos(an) * t - 0.5), Math.round(cy - Math.sin(an) * t - 0.5), 1, 1,
          i * 250 >= REDLINE ? '#ff6a5e' : (major ? '#e4e9ee' : '#7d8895'));
      }
    }
    // стрелка: чёрный контур + красное тело, хвост за ступицей
    var na = rpmAngle(rpm), len = 36, tail = -7, ny;
    for (i = tail; i <= len; i++) {
      x = Math.round(cx + Math.cos(na) * i - 0.5); ny = Math.round(cy - Math.sin(na) * i - 0.5);
      rect(g, x - 1, ny - 1, 3, 3, '#000');
    }
    for (i = tail; i <= len; i++) {
      x = Math.round(cx + Math.cos(na) * i - 0.5); ny = Math.round(cy - Math.sin(na) * i - 0.5);
      rect(g, x, ny, 1, 1, i < 0 ? '#7a1018' : '#ff3b30');
    }
    for (i = 0; i <= 4; i++) {                                                          // цифры 0…4 (×1000) — поверх стрелки, чтобы «0» читался, когда стрелка стоит на нуле
      var ag = (A0 - i / 4 * SWEEP) * Math.PI / 180;
      glyph(g, Math.round(cx + Math.cos(ag) * 21 - 3), Math.round(cy - Math.sin(ag) * 21 - 5), String(i), i * 1000 >= REDLINE ? '#ff6a5e' : '#c9d1d8', 2);
    }
    rect(g, cx - 5, cy - 5, 10, 10, '#000'); rect(g, cx - 4, cy - 4, 8, 8, '#3a424b');   // ступица
    rect(g, cx - 4, cy - 4, 8, 1, '#8d97a1'); rect(g, cx - 4, cy - 4, 1, 8, '#8d97a1'); rect(g, cx - 1, cy - 1, 2, 2, '#0b0d0f');
  }

  // 2–4. Тумблер: металлическая плата, паз, рычаг (вверх — ВКЛ, вниз — ВЫКЛ), метки I / O.
  function drawSwitch(cv, on) {
    var g = size(cv, S_W, S_H), px = 18, py = 32, tipY = on ? 14 : 50, y, y0, y1;
    plate(g, S_W, S_H, [[4, 4], [S_W - 5, 4], [4, S_H - 5], [S_W - 5, S_H - 5]]);
    rect(g, 14, 8, 8, 48, '#000'); rect(g, 15, 9, 6, 46, '#050607'); rect(g, 15, 55, 6, 1, '#3a424b');   // паз
    glyph(g, 25, 11, 'I', on ? '#e4e9ee' : '#535d69'); glyph(g, 25, 48, 'O', on ? '#535d69' : '#ff6a5e');
    y0 = Math.min(py, tipY); y1 = Math.max(py, tipY);
    for (y = y0; y <= y1; y++) {                                                       // стержень
      rect(g, px - 3, y, 6, 1, '#000');
      rect(g, px - 2, y, 1, 1, '#e4e9ee'); rect(g, px - 1, y, 2, 1, '#8d97a1'); rect(g, px + 1, y, 1, 1, '#535d69');
    }
    rect(g, px - 6, tipY - 4, 12, 9, '#000');                                          // головка
    rect(g, px - 5, tipY - 3, 10, 7, on ? '#ff3b30' : '#8a1620');
    rect(g, px - 5, tipY - 3, 10, 1, on ? '#ffb3a8' : '#c8404a'); rect(g, px - 5, tipY - 3, 1, 7, on ? '#ffb3a8' : '#c8404a');
    rect(g, px - 5, tipY + 3, 10, 1, '#5a0c12');
    rect(g, px - 5, py - 4, 10, 9, '#000'); rect(g, px - 4, py - 3, 8, 7, '#3a424b');   // шарнир (поверх стержня)
    rect(g, px - 4, py - 3, 8, 1, '#8d97a1'); rect(g, px - 1, py - 1, 2, 2, '#0b0d0f');
  }

  // 6. Кнопка запуска: жёлто-чёрное предупреждающее кольцо и большая красная кнопка (нажатая — темнее и «утоплена»).
  function drawStart(cv, down) {
    var g = size(cv, B_W, B_H), cx = B_W / 2, cy = B_H / 2, x, y;
    g.clearRect(0, 0, B_W, B_H);
    for (y = 0; y < B_H; y++) {
      for (x = 0; x < B_W; x++) {
        var dx = x + 0.5 - cx, dy = y + 0.5 - cy, r = Math.sqrt(dx * dx + dy * dy), c = null;
        if (r > 29) continue;
        if (r > 27) c = '#000';
        else if (r > 23) c = ((x + y) >> 2) & 1 ? '#85712f' : '#0b0c0e';              // предупреждающие полосы
        else if (r > 21) c = '#000';
        else {
          var rr = down ? r + 1.5 : r;
          if (rr > 19.5) c = '#2a0a0d';                                               // фаска кнопки
          else if (down) c = (dx + dy < 0 && dith(x, y, 0.4)) ? '#a01822' : (dx + dy > 6 ? '#5a0c12' : '#8a141d');
          else if (dx + dy < -14 && dith(x, y, 0.8)) c = '#ff6a5e';
          else if (dx + dy < -2) c = dith(x, y, 0.6) ? '#ff3b30' : '#d82a2a';
          else c = dx + dy > 10 ? (dith(x, y, 0.5) ? '#7a1018' : '#8f1620') : '#b3202a';
        }
        if (c) rect(g, x, y, 1, 1, c);
      }
    }
    if (!down) { rect(g, cx - 10, cy - 11, 5, 2, '#ffd6d0'); rect(g, cx - 12, cy - 9, 2, 2, '#ffd6d0'); }   // блик
  }

  // ---------------------------------------------------------------------
  // Интерфейс
  // ---------------------------------------------------------------------
  function build() {
    if (ui) return true;
    if (!document.body) return false;

    var root = el('div', 'sl-gn');
    root.id = 'sl-generator';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-hidden', 'true');
    root.setAttribute('aria-labelledby', 'sl-gn-title');

    var alarm = el('div', 'sl-gn__alarm'); alarm.setAttribute('aria-hidden', 'true');
    var card = el('div', 'sl-gn__card');

    // заголовок: лампы, название, статус, таймер испытания, ВЫХОД
    var head = el('div', 'sl-gn__head');
    var lamps = el('div', 'sl-gn__lamps'); lamps.setAttribute('aria-hidden', 'true');
    lamps.appendChild(el('i', 'sl-gn__bulb')); lamps.appendChild(el('i', 'sl-gn__bulb is-b'));
    var titles = el('div', 'sl-gn__titles');
    var title = el('div', 'sl-gn__title'); title.id = 'sl-gn-title';
    var statusRow = el('div', 'sl-gn__statusrow');
    var statusLamp = el('i', 'sl-gn__slamp'); statusLamp.setAttribute('aria-hidden', 'true');
    var status = el('span', 'sl-gn__status');
    statusRow.appendChild(statusLamp); statusRow.appendChild(status);
    titles.appendChild(title); titles.appendChild(statusRow);
    var timerBox = el('div', 'sl-gn__timer');
    var timerLabel = el('div', 'sl-gn__tlabel');
    var timerVal = el('div', 'sl-gn__tval');
    timerBox.appendChild(timerLabel); timerBox.appendChild(timerVal);
    var exitBtn = el('button', 'sl-gn__exit'); exitBtn.type = 'button';
    var exitX = el('span', 'sl-gn__exit-x', '×'); exitX.setAttribute('aria-hidden', 'true');
    var exitText = el('span', 'sl-gn__exit-text');
    exitBtn.appendChild(exitX); exitBtn.appendChild(exitText);
    head.appendChild(lamps); head.appendChild(titles); head.appendChild(timerBox); head.appendChild(exitBtn);

    // тело: топливо | тахометр | управление
    var body = el('div', 'sl-gn__body');

    var fuelBox = el('section', 'sl-gn__panel sl-gn__fuel');
    var fuelTop = el('div', 'sl-gn__ptop');
    var fuelLabel = el('span', 'sl-gn__label');
    var fuelLamp = el('i', 'sl-gn__lowlamp'); fuelLamp.setAttribute('aria-hidden', 'true');
    fuelTop.appendChild(fuelLabel); fuelTop.appendChild(fuelLamp);
    var fuelFrame = el('div', 'sl-gn__frame');
    var fuelCv = el('canvas', 'sl-gn__cv'); fuelCv.setAttribute('role', 'img');
    fuelFrame.appendChild(fuelCv);
    var fuelRow = el('div', 'sl-gn__readrow');
    var fuelVal = el('span', 'sl-gn__read');
    var fuelLow = el('span', 'sl-gn__lowtext');
    fuelRow.appendChild(fuelVal); fuelRow.appendChild(fuelLow);
    fuelBox.appendChild(fuelTop); fuelBox.appendChild(fuelFrame); fuelBox.appendChild(fuelRow);

    var rpmBox = el('section', 'sl-gn__panel sl-gn__rpm');
    var rpmTop = el('div', 'sl-gn__ptop');
    var rpmLabel = el('span', 'sl-gn__label');
    rpmTop.appendChild(rpmLabel);
    var rpmFrame = el('div', 'sl-gn__frame');
    var rpmCv = el('canvas', 'sl-gn__cv'); rpmCv.setAttribute('role', 'img');
    rpmFrame.appendChild(rpmCv);
    var rpmRow = el('div', 'sl-gn__readrow is-center');
    var rpmVal = el('span', 'sl-gn__read');
    var rpmUnit = el('span', 'sl-gn__unit');
    rpmRow.appendChild(rpmVal); rpmRow.appendChild(rpmUnit);
    rpmBox.appendChild(rpmTop); rpmBox.appendChild(rpmFrame); rpmBox.appendChild(rpmRow);

    var ctrlBox = el('section', 'sl-gn__panel sl-gn__ctrl');
    var ctrlTop = el('div', 'sl-gn__ptop');
    var ctrlLabel = el('span', 'sl-gn__label');
    ctrlTop.appendChild(ctrlLabel);
    var sws = el('div', 'sl-gn__sws');
    var swEls = {};
    SWITCHES.forEach(function (id) {
      var b = el('button', 'sl-gn__sw'); b.type = 'button';
      b.setAttribute('role', 'switch'); b.setAttribute('data-sw', id);
      var lamp = el('i', 'sl-gn__swlamp'); lamp.setAttribute('aria-hidden', 'true');
      var cv = el('canvas', 'sl-gn__swcv'); cv.setAttribute('aria-hidden', 'true');
      var name = el('span', 'sl-gn__swname');
      b.appendChild(lamp); b.appendChild(cv); b.appendChild(name);
      sws.appendChild(b);
      swEls[id] = { btn: b, lamp: lamp, cv: cv, name: name };
      press(b, function () { clunkSound(); api.setSwitch(id, !sw[id], true); });
    });
    var startWrap = el('div', 'sl-gn__startwrap');
    var startBtn = el('button', 'sl-gn__start'); startBtn.type = 'button';
    var startCv = el('canvas', 'sl-gn__startcv'); startCv.setAttribute('aria-hidden', 'true');
    var startText = el('span', 'sl-gn__starttext');
    startBtn.appendChild(startCv); startBtn.appendChild(startText);
    startWrap.appendChild(startBtn);
    ctrlBox.appendChild(ctrlTop); ctrlBox.appendChild(sws); ctrlBox.appendChild(startWrap);

    // Кнопка запуска: пока палец держит — вид «нажата» (только вид, двигатель не запускается).
    var startPid = null;
    startBtn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (startPid !== null) return;
      startPid = e.pointerId;
      try { startBtn.setPointerCapture(e.pointerId); } catch (err) { /* не критично: сработает pointerleave */ }
      clunkSound();
      api.setStartPressed(true, true);
    });
    function startUp(e) { if (startPid === null || e.pointerId !== startPid) return; startPid = null; api.setStartPressed(false, true); }
    startBtn.addEventListener('pointerup', startUp); startBtn.addEventListener('pointercancel', startUp);
    startBtn.addEventListener('lostpointercapture', startUp); startBtn.addEventListener('pointerleave', startUp);
    startBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    startBtn.addEventListener('keydown', function (e) {                           // доступность: Enter / пробел = короткое нажатие
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (e.repeat) return;
      api.setStartPressed(true, true);
      setTimeout(function () { api.setStartPressed(false, true); }, 140);
    });

    body.appendChild(fuelBox); body.appendChild(rpmBox); body.appendChild(ctrlBox);
    card.appendChild(head); card.appendChild(body);
    root.appendChild(alarm); root.appendChild(card);

    press(exitBtn, function () { clickSound(); api.close(); });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(root);
    ui = {
      root: root, title: title, status: status, exitBtn: exitBtn, exitText: exitText, timerLabel: timerLabel, timerVal: timerVal,
      fuelLabel: fuelLabel, fuelLamp: fuelLamp, fuelCv: fuelCv, fuelVal: fuelVal, fuelLow: fuelLow,
      rpmLabel: rpmLabel, rpmCv: rpmCv, rpmVal: rpmVal, rpmUnit: rpmUnit,
      ctrlLabel: ctrlLabel, sw: swEls, startBtn: startBtn, startCv: startCv, startText: startText
    };
    return true;
  }

  function fmtTime(s) {
    var n = Math.max(0, Math.ceil(s)), m = Math.floor(n / 60), r = n % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function paintFuel() {
    if (!ui) return;
    var t = T(), pct = Math.round(clamp(fuel, 0, 1) * 100), low = fuel < LOW_FUEL;
    drawFuel(ui.fuelCv);
    setText(ui.fuelVal, pct + '%');
    setText(ui.fuelLow, low ? t.low : '');
    ui.fuelLamp.classList.toggle('is-on', low);
    ui.fuelCv.setAttribute('aria-label', t.fuel + ': ' + pct + '%');
  }
  function paintRpm() {
    if (!ui) return;
    var t = T();
    drawTach(ui.rpmCv);
    setText(ui.rpmVal, String(Math.round(rpm)));
    ui.rpmCv.setAttribute('aria-label', t.rpm + ': ' + Math.round(rpm) + ' ' + t.rpmUnit);
  }
  function paintTimer() { if (ui) setText(ui.timerVal, fmtTime(timerSec)); }
  function paintSwitch(id) {
    if (!ui) return;
    var t = T(), e = ui.sw[id], on = sw[id];
    drawSwitch(e.cv, on);
    e.btn.classList.toggle('is-on', on);
    e.lamp.classList.toggle('is-on', on);
    e.btn.setAttribute('aria-checked', on ? 'true' : 'false');
    e.btn.setAttribute('aria-label', t[id] + ': ' + (on ? t.on : t.off));
  }
  function paintStart() {
    if (!ui) return;
    drawStart(ui.startCv, startDown);
    ui.startBtn.classList.toggle('is-down', startDown);
  }

  function render() {
    if (!ui) return;
    var t = T();
    setText(ui.title, t.title);
    setText(ui.status, t.status);
    setText(ui.exitText, t.exit);
    ui.exitBtn.setAttribute('aria-label', t.exitLabel);
    setText(ui.timerLabel, t.trial);
    setText(ui.fuelLabel, t.fuel);
    setText(ui.rpmLabel, t.rpm);
    setText(ui.rpmUnit, t.rpmUnit);
    setText(ui.ctrlLabel, t.ctrl);
    setText(ui.startText, t.start);
    ui.startBtn.setAttribute('aria-label', t.startLabel);
    SWITCHES.forEach(function (id) { setText(ui.sw[id].name, t[id]); paintSwitch(id); });
    paintFuel(); paintRpm(); paintTimer(); paintStart();
  }

  // ---- Состояние ----
  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }
  function emit(open) { try { window.dispatchEvent(new CustomEvent('sl:generator', { detail: { open: open } })); } catch (e) { /* необязательно */ } }

  // Каждое открытие — «чистый» пульт: рычаги выключены, кнопка отпущена, приборы в исходном виде.
  function resetView() {
    sw.valve = sw.power = sw.ignition = false;
    startDown = false; fuel = FUEL_DEFAULT; rpm = 0; timerSec = TRIAL_SECONDS;
  }

  function sync() {
    var run = running(), pau = run && paused(), was = isOpen;
    if (isOpen && !(current && current.preview) && !(run && pau)) { isOpen = false; current = null; resetView(); }   // игру остановили или возобновили снаружи
    if (!ui) return;
    ui.root.classList.toggle('is-on', isOpen);
    ui.root.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-gn-open', isOpen);
    if (!isOpen) { var a = document.activeElement; if (a && ui.root.contains(a)) a.blur(); }
    if (was && !isOpen) emit(false);
  }

  var api = {
    open: function (opts) {
      if (isOpen) return false;
      var preview = !!(opts && opts.preview);
      if (!preview && (!running() || paused())) return false;
      if (!ui && !build()) return false;
      current = { preview: preview };
      isOpen = true;                                          // до pause(): sync внутри pause() покажет экран
      if (!preview) {
        var ok = game().pause();
        if (ok === false) { isOpen = false; current = null; return false; }
      }
      resetView();
      render();
      sync();
      emit(true);
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      var wasPreview = !!(current && current.preview);
      isOpen = false; current = null;
      resetView();
      if (!wasPreview && running() && paused()) game().resume();
      sync();
      emit(false);
      return true;
    },
    isOpen: function () { return isOpen; },
    setFuel: function (v) { if (isFinite(v)) { fuel = clamp(v, 0, 1); paintFuel(); } },
    setRpm: function (v) { if (isFinite(v)) { rpm = clamp(v, 0, RPM_MAX); paintRpm(); } },
    setTimer: function (s) { if (isFinite(s)) { timerSec = clamp(s, 0, TRIAL_SECONDS); paintTimer(); } },
    setSwitch: function (id, on, fromUser) {
      if (SWITCHES.indexOf(id) < 0) return false;
      on = !!on;
      if (sw[id] === on) return false;
      sw[id] = on;
      paintSwitch(id);
      if (fromUser) emitControl(id, on);
      return true;
    },
    setStartPressed: function (b, fromUser) {
      b = !!b;
      if (startDown === b) return false;
      startDown = b;
      paintStart();
      if (fromUser) emitControl('start', b);
      return true;
    },
    layout: function () { return { rpmMax: RPM_MAX, redline: REDLINE, trialSeconds: TRIAL_SECONDS, switches: SWITCHES.slice() }; },
    state: function () { return { open: isOpen, fuel: fuel, rpm: rpm, timer: timerSec, switches: { valve: sw.valve, power: sw.power, ignition: sw.ignition }, startPressed: startDown }; },
    sync: sync,
    render: render
  };

  // ---- Открытие через систему взаимодействия: объект на препятствии «generator» ----
  function registerInteraction() {
    var I = S.interact, W = S.world;
    if (!I || typeof I.register !== 'function' || !W || !W.obstacles) return false;
    var r = null, i;
    for (i = 0; i < W.obstacles.length; i++) if (W.obstacles[i].id === 'generator') { r = W.obstacles[i]; break; }
    if (!r) return false;
    if (typeof I.unregister === 'function') I.unregister('demo-generator');    // временная заглушка «Осмотреть генератор» заменена настоящим объектом
    return I.register({
      id: 'generator-console',
      type: 'switch',
      x: r.x, y: r.y, w: r.w, h: r.h,
      label: { ru: 'Открыть пульт генератора', en: 'Open generator console' },
      onInteract: function () { return api.open(); }
    });
  }

  // Клавиатура (компьютер): Escape закрывает пульт до menu.js (тот при этом паузу не переключает).
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !isOpen || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    api.close();
  }, true);

  S.generator = api;
  registerInteraction();
  if (window.console && console.info) console.info('[SL] интерфейс пульта генератора загружен');
})(window.SL = window.SL || {});
