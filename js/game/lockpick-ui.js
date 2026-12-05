// js/game/lockpick-ui.js
// SIGNAL LOST — этап 3.10: экран взлома шкафчика (ТОЛЬКО ИНТЕРФЕЙС, механики взлома пока нет).
//
// Отдельный полноэкранный оверлей по образцу инвентаря (inventory-ui.js):
//   - пока экран открыт, игра стоит на паузе (SL.game.pause / resume): движение и ввод остановлены,
//     панель паузы PAUSED не показывается (класс body.sl-lp-open, стили — lockpick.css);
//   - крупный пиксельный замок (врезной цилиндр на двери шкафчика) и скрепка рисуются в этом файле на Canvas
//     (низкое разрешение + image-rendering: pixelated, как остальной арт проекта);
//   - кнопка ВЫХОД (правый верхний угол) закрывает экран и возвращает игру. Escape делает то же самое.
//
// Что здесь НЕТ (появится на следующем этапе): подбор штифтов, ввод, таймер, успех / провал.
// Точка подключения механики — SL.lockpick.unlock(): закрывает экран и вызывает onUnlock из open().
// Сейчас её никто не вызывает.
//
// API:
//   SL.lockpick.open(opts)  — открыть экран; opts: { id, onUnlock }. true, если экран открылся
//   SL.lockpick.close()     — закрыть без результата (кнопка ВЫХОД). true, если состояние изменилось
//   SL.lockpick.unlock()    — закрыть и сообщить владельцу замка (onUnlock). Для будущей механики
//   SL.lockpick.isOpen()    — открыт ли экран
//   SL.lockpick.sync()      — привести интерфейс в соответствие с игрой (вызывает SL.game при start / stop / pause / resume)
//   SL.lockpick.render()    — обновить тексты (язык RU / EN берётся из настроек)
// Событие window 'sl:lockpick' ({ detail: { open: true|false, id } }) — экран открыт / закрыт.
// Стили — lockpick.css. Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр (иначе два экрана и двойные обработчики).
  if (S.lockpick && typeof S.lockpick.open === 'function') {
    if (window.console && console.warn) console.warn('SL.lockpick уже подключён: повторная загрузка пропущена');
    return;
  }

  var TXT = {
    ru: {
      title: 'ЗАМОК ШКАФЧИКА', status: 'ЗАПЕРТО', exit: 'ВЫХОД', exitLabel: 'Выйти из мини-игры',
      tool: 'ИНСТРУМЕНТ', note: 'Взлом пока недоступен.'
    },
    en: {
      title: 'LOCKER LOCK', status: 'LOCKED', exit: 'EXIT', exitLabel: 'Leave the mini-game',
      tool: 'TOOL', note: 'Lock picking is not available yet.'
    }
  };

  // Размер рисунков в «пикселях арта». На экран они масштабируются CSS (object-fit: contain, без сглаживания).
  var LOCK_W = 176, LOCK_H = 128;
  var CLIP_W = 64, CLIP_H = 96;

  var ui = null;            // созданные DOM-узлы
  var isOpen = false;
  var current = null;       // { id, onUnlock } открытого замка

  function lang() {
    try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; }
  }
  function T() { return TXT[lang()]; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function clickSound() {
    try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ }
  }

  // Нажатие по pointerup над узлом (как в pause.js и inventory-ui.js); клавиатура (Enter / Space) даёт click с detail === 0.
  function press(node, fn) {
    var downId = null;
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      downId = e.pointerId;
    });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerId !== downId) return;
      downId = null;
      var r = node.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) fn();
    });
    node.addEventListener('pointercancel', function () { downId = null; });
    node.addEventListener('click', function (e) { if (e.detail === 0) fn(); });
  }

  // =====================================================================
  // Арт. Всё рисуется один раз при первом открытии; в кадре ничего не пересчитывается.
  // =====================================================================

  // Детерминированный генератор: рисунок одинаков при каждом запуске (без мерцания шума).
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Матрица Байера 4×4: упорядоченный дизеринг — классический приём пиксель-арта для света и теней.
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  function dith(x, y, v) { return v * 16 > BAYER[y & 3][x & 3]; }   // v 0…1 → доля закрашенных пикселей

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // Спрайт из строк ('.' — пусто; '1' — залить цветом c)
  function mask(g, ox, oy, rows, c) {
    g.fillStyle = c;
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < rows[y].length; x++) {
        if (rows[y].charAt(x) === '1') g.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }

  var DIGIT = { '0': ['111', '101', '101', '101', '111'], '7': ['111', '001', '010', '010', '010'] };

  var STEEL = ['#0e1013', '#14171b', '#1b1f24', '#232930', '#2c333b'];                  // фон двери
  var RING = ['#08090b', '#12151a', '#222831', '#363e48', '#535d69', '#7d8895'];        // скос цилиндра (от тени к блику)

  function drawLock(cv) {
    cv.width = LOCK_W;
    cv.height = LOCK_H;
    var g = cv.getContext('2d');
    var W = LOCK_W, H = LOCK_H, x, y, i;
    var R = rng(7);

    // --- Дверь: холодная сталь с вертикальной «шлифовкой» ---
    var colBias = [];
    for (x = 0; x < W; x++) colBias.push(R() < 0.5 ? 0 : (R() < 0.5 ? 1 : -1));
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        var k = 2 + colBias[x] + (R() < 0.1 ? 1 : 0) - (R() < 0.1 ? 1 : 0);
        if (dith(x, y, 0.55 - y / H * 0.6)) k += 1;                 // сверху чуть светлее
        g.fillStyle = STEEL[clamp(k, 0, 4)];
        g.fillRect(x, y, 1, 1);
      }
    }

    // --- Рамка двери и заклёпки ---
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, 2); g.fillRect(0, H - 2, W, 2); g.fillRect(0, 0, 2, H); g.fillRect(W - 2, 0, 2, H);
    g.fillStyle = '#3a424b';
    g.fillRect(2, 2, W - 4, 1); g.fillRect(2, 2, 1, H - 4);        // свет сверху и слева
    g.fillStyle = '#0a0b0d';
    g.fillRect(2, H - 3, W - 4, 1); g.fillRect(W - 3, 2, 1, H - 4);
    var rivets = [[8, 8], [W - 9, 8], [8, H - 9], [W - 9, H - 9]];
    for (i = 0; i < rivets.length; i++) rivet(g, rivets[i][0], rivets[i][1]);

    // --- Вентиляционные щели сверху ---
    for (i = 0; i < 3; i++) {
      var vy = 12 + i * 5;
      g.fillStyle = '#000'; g.fillRect(54, vy, 68, 3);
      g.fillStyle = '#2f363e'; g.fillRect(54, vy + 3, 68, 1);      // нижняя кромка щели ловит свет
      g.fillStyle = '#16191d'; g.fillRect(55, vy + 1, 66, 1);
    }

    // --- Врезная пластина замка ---
    var px = 44, py = 30, pw = 88, ph = 82;
    g.fillStyle = '#000'; g.fillRect(px - 1, py - 1, pw + 2, ph + 2);
    for (y = 0; y < ph; y++) {
      for (x = 0; x < pw; x++) {
        var b = 1 + (R() < 0.15 ? 1 : 0) - (R() < 0.12 ? 1 : 0) + (dith(x, y, 0.4 - y / ph * 0.5) ? 1 : 0);
        g.fillStyle = STEEL[clamp(b, 0, 3)];
        g.fillRect(px + x, py + y, 1, 1);
      }
    }
    g.fillStyle = '#434c56'; g.fillRect(px, py, pw, 1); g.fillRect(px, py, 1, ph);              // фаска: свет
    g.fillStyle = '#060708'; g.fillRect(px, py + ph - 1, pw, 1); g.fillRect(px + pw - 1, py, 1, ph);

    // Винты пластины (шлиц у каждого повёрнут по-своему)
    var screws = [[px + 6, py + 6, 0], [px + pw - 7, py + 6, 1], [px + 6, py + ph - 7, 1], [px + pw - 7, py + ph - 7, 0]];
    for (i = 0; i < screws.length; i++) screw(g, screws[i][0], screws[i][1], screws[i][2]);

    // --- Цилиндр замка ---
    var cx = 88, cy = 71, ro = 30, rf = 23;
    for (y = cy - ro - 1; y <= cy + ro; y++) {
      for (x = cx - ro - 1; x <= cx + ro; x++) {
        var dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d > ro + 1) continue;
        var nx = dx / (d || 1), ny = dy / (d || 1);
        var lit = -(nx * 0.62 + ny * 0.78);                          // холодный свет сверху слева
        var c;
        if (d > ro) {
          c = '#000';                                                // контур
        } else if (d > rf + 1) {
          // Выпуклый скос: от тени к блику. Справа — красный отсвет аварийной лампы.
          var v = clamp(Math.round(2.4 + lit * 2.6 + (R() - 0.5) * 0.7), 0, 5);
          c = RING[v];
          if (nx > 0.3 && lit < 0.35 && dith(x, y, clamp((nx - 0.3) * 1.3, 0, 0.85))) c = (nx > 0.82 && lit < 0) ? '#b3202a' : '#6d141b';
        } else if (d > rf) {
          c = '#050506';                                             // канавка между скосом и лицом
        } else {
          // Лицо цилиндра — тёмный матовый металл с концентрическими бороздками.
          var base = 1 + (R() < 0.18 ? 1 : 0);
          var ring = Math.abs(d - 18) < 0.6 || Math.abs(d - 12) < 0.5;
          c = ring ? '#2b323a' : STEEL[base];
          if (d > rf - 1.6) c = lit > 0.2 ? '#3a424b' : '#0c0e10';   // внутренняя фаска
          if (dith(x, y, clamp(lit * 0.2, 0, 0.3)) && d < rf - 2) c = '#242a31';
        }
        g.fillStyle = c;
        g.fillRect(x, y, 1, 1);
      }
    }

    // --- Замочная скважина ---
    var kx = cx, ky = cy - 6;
    var key = [];
    for (y = ky - 6; y <= ky + 22; y++) {
      for (x = kx - 6; x <= kx + 6; x++) {
        var inCircle = (x + 0.5 - kx) * (x + 0.5 - kx) + (y + 0.5 - ky) * (y + 0.5 - ky) <= 5.2 * 5.2;
        var sw = 2.7 + (y - ky) / 20 * 1.3;                          // щель чуть расширяется книзу
        var inSlot = y >= ky && y <= ky + 20 && Math.abs(x + 0.5 - kx) <= sw;
        if (inCircle || inSlot) key.push([x, y]);
      }
    }
    var inKey = {};
    for (i = 0; i < key.length; i++) inKey[key[i][0] + ',' + key[i][1]] = true;
    g.fillStyle = '#4a525b';                                          // блик на нижней кромке
    for (i = 0; i < key.length; i++) {
      if (!inKey[key[i][0] + ',' + (key[i][1] + 1)]) g.fillRect(key[i][0], key[i][1] + 1, 1, 1);
      else if (!inKey[(key[i][0] + 1) + ',' + key[i][1]] && R() < 0.5) g.fillRect(key[i][0] + 1, key[i][1], 1, 1);
    }
    g.fillStyle = '#000';
    for (i = 0; i < key.length; i++) g.fillRect(key[i][0], key[i][1], 1, 1);
    g.fillStyle = '#0d0f12';                                          // глубина скважины: у верхнего края чуть светлее
    for (i = 0; i < 7; i++) g.fillRect(kx - 1, ky + 8 + i * 2, 2, 1);

    // --- Царапины вокруг скважины (следы старых попыток) ---
    for (i = 0; i < 9; i++) {
      var ang = R() * Math.PI * 2, rad = 8 + R() * 12, len = 3 + (R() * 5 | 0);
      var sx = cx + Math.cos(ang) * rad, sy = cy - 2 + Math.sin(ang) * rad;
      var sa = R() * Math.PI;
      g.fillStyle = R() < 0.6 ? '#5a636f' : '#303741';
      for (var s = 0; s < len; s++) g.fillRect(Math.round(sx + Math.cos(sa) * s), Math.round(sy + Math.sin(sa) * s), 1, 1);
    }

    // --- Лампа «ЗАПЕРТО» над цилиндром ---
    g.fillStyle = '#000'; g.fillRect(cx - 5, py + 4, 11, 5);
    g.fillStyle = '#4a0d12'; g.fillRect(cx - 4, py + 5, 9, 3);
    g.fillStyle = '#ff3b30'; g.fillRect(cx - 3, py + 6, 7, 1);
    g.fillStyle = '#ffb4aa'; g.fillRect(cx - 2, py + 6, 2, 1);

    // --- Номерок шкафчика ---
    g.fillStyle = '#000'; g.fillRect(76, 115, 24, 9);
    g.fillStyle = '#2c333b'; g.fillRect(77, 116, 22, 7);
    mask(g, 81, 117, DIGIT['0'], '#a8b0b9');
    mask(g, 85, 117, DIGIT['7'], '#a8b0b9');
    g.fillStyle = '#c1121f'; g.fillRect(91, 119, 6, 1);

    // --- Ржавчина: потёки от винтов и снизу пластины ---
    for (i = 0; i < screws.length; i++) {
      var rl = 6 + (R() * 10 | 0);
      for (y = 0; y < rl; y++) {
        if (R() < 0.75) { g.fillStyle = y < rl / 2 ? '#5c3320' : '#3b2216'; g.fillRect(screws[i][0] + ((R() * 3 | 0) - 1), screws[i][1] + 3 + y, 1, 1); }
      }
    }
    for (x = px; x < px + pw; x++) {
      for (y = py + ph - 7; y < py + ph; y++) {
        if (dith(x, y, (y - (py + ph - 7)) / 7 * 0.35) && R() < 0.8) { g.fillStyle = R() < 0.5 ? '#4a2a1c' : '#6b3a20'; g.fillRect(x, y, 1, 1); }
      }
    }

    postLight(g, W, H);
  }

  function rivet(g, x, y) {
    g.fillStyle = '#000'; g.fillRect(x - 2, y - 1, 5, 3); g.fillRect(x - 1, y - 2, 3, 5);
    g.fillStyle = '#4a525b'; g.fillRect(x - 1, y - 1, 3, 3);
    g.fillStyle = '#8d97a1'; g.fillRect(x - 1, y - 1, 1, 1);
    g.fillStyle = '#1b1f24'; g.fillRect(x + 1, y + 1, 1, 1);
  }

  function screw(g, x, y, diag) {
    g.fillStyle = '#000'; g.fillRect(x - 3, y - 2, 7, 5); g.fillRect(x - 2, y - 3, 5, 7);
    g.fillStyle = '#39414a'; g.fillRect(x - 2, y - 2, 5, 5);
    g.fillStyle = '#6b7480'; g.fillRect(x - 2, y - 2, 5, 1); g.fillRect(x - 2, y - 2, 1, 5);
    g.fillStyle = '#08090b';
    for (var i = -2; i <= 2; i++) g.fillRect(x + i, diag ? y - i : y, 1, 1);   // шлиц
  }

  // Общий свет сцены: красный отсвет аварийной лампы справа и тёмная виньетка — поверх готового рисунка.
  function postLight(g, W, H) {
    var img = g.getImageData(0, 0, W, H);
    var d = img.data;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var o = (y * W + x) * 4;
        var fx = x / W, fy = y / H;
        var red = clamp(fx * 1.1 - fy * 0.35 - 0.28, 0, 1);          // сильнее справа сверху
        if (red > 0 && dith(x, y, red * 0.38)) {
          d[o] = Math.min(255, d[o] * 0.7 + 70);
          d[o + 1] = d[o + 1] * 0.62;
          d[o + 2] = d[o + 2] * 0.62;
        }
        var vx = (fx - 0.5) * 2, vy = (fy - 0.5) * 2;
        var vig = clamp((vx * vx + vy * vy - 0.55) * 0.75, 0, 0.9);   // темнее к краям
        if (vig > 0 && dith(x + 1, y + 2, vig)) {
          d[o] *= 0.5; d[o + 1] *= 0.5; d[o + 2] *= 0.5;
        }
      }
    }
    g.putImageData(img, 0, 0);
  }

  // Скрепка: путь проволоки (центральная линия) → штамп кругами. Три полукруга, четыре прямых участка.
  function clipPath() {
    var pts = [], a, n = 14;
    function line(x1, y1, x2, y2) {
      var len = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)), t;
      for (t = 0; t <= len; t++) pts.push([x1 + (x2 - x1) * t / len, y1 + (y2 - y1) * t / len]);
    }
    function arc(cx, cy, r, a0, a1) {                                 // углы в градусах, 0° — вправо, 90° — вниз
      for (var i = 0; i <= n * 2; i++) {
        a = (a0 + (a1 - a0) * i / (n * 2)) * Math.PI / 180;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    line(28, 26, 28, 62);          // внутренний хвост вниз
    arc(34, 62, 6, 180, 0);        // малая дуга снизу (180° → 90° → 0°: через низ)
    line(40, 62, 40, 22);          // вверх
    arc(30, 22, 10, 0, -180);      // дуга сверху (через верх)
    line(20, 22, 20, 72);          // вниз
    arc(34, 72, 14, 180, 0);       // большая дуга снизу
    line(48, 72, 48, 28);          // внешний конец вверх
    return pts;
  }

  function drawClip(cv) {
    cv.width = CLIP_W;
    cv.height = CLIP_H;
    var g = cv.getContext('2d');
    var W = CLIP_W, H = CLIP_H, x, y, i;
    var pts = clipPath();
    var body = new Uint8Array(W * H), outl = new Uint8Array(W * H);

    function stamp(arr, r, ox, oy) {
      for (var p = 0; p < pts.length; p++) {
        var px = pts[p][0] + ox, py = pts[p][1] + oy;
        for (var yy = Math.floor(py - r); yy <= Math.ceil(py + r); yy++) {
          for (var xx = Math.floor(px - r); xx <= Math.ceil(px + r); xx++) {
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            var ddx = xx + 0.5 - px - 0.5, ddy = yy + 0.5 - py - 0.5;
            if (ddx * ddx + ddy * ddy <= r * r) arr[yy * W + xx] = 1;
          }
        }
      }
    }
    var shadow = new Uint8Array(W * H);
    stamp(shadow, 2.4, 3, 3);
    stamp(outl, 2.6, 0, 0);
    stamp(body, 1.55, 0, 0);

    // тень на подложке (дизеринг — полупрозрачные точки)
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (shadow[y * W + x] && !outl[y * W + x] && ((x + y) & 1) === 0) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, y, 1, 1); }
    }
    // контур
    g.fillStyle = '#000';
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (outl[y * W + x]) g.fillRect(x, y, 1, 1);
    // тело: блик сверху слева, тень снизу справа, красный отсвет справа
    function B(xx, yy) { return xx >= 0 && yy >= 0 && xx < W && yy < H && body[yy * W + xx] === 1; }
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        if (!B(x, y)) continue;
        var c = '#8d97a1';
        if (!B(x - 1, y - 1) || !B(x, y - 1) && !B(x - 1, y)) c = '#e4e9ee';
        else if (!B(x + 1, y + 1) || !B(x + 1, y) && !B(x, y + 1)) c = '#4a525b';
        else if (!B(x + 1, y)) c = '#a8505a';                         // красный отсвет аварийной лампы
        g.fillStyle = c;
        g.fillRect(x, y, 1, 1);
      }
    }
    // зазубрины на концах проволоки (срез)
    var a = pts[0], z = pts[pts.length - 1];
    g.fillStyle = '#c9d0d8';
    g.fillRect(Math.round(a[0]), Math.round(a[1]), 1, 1);
    g.fillRect(Math.round(z[0]), Math.round(z[1]), 1, 1);
  }

  // =====================================================================
  // Интерфейс
  // =====================================================================

  function build() {
    if (ui) return true;
    if (!document.body) return false;

    var root = el('div', 'sl-lp');
    root.id = 'sl-lockpick';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('aria-labelledby', 'sl-lp-title');

    var alarm = el('div', 'sl-lp__alarm');
    alarm.setAttribute('aria-hidden', 'true');

    var card = el('div', 'sl-lp__card');

    // Заголовок: лампа, название, статус, кнопка выхода
    var head = el('div', 'sl-lp__head');
    var led = el('i', 'sl-lp__led');
    led.setAttribute('aria-hidden', 'true');
    var titles = el('div', 'sl-lp__titles');
    var title = el('div', 'sl-lp__title');
    title.id = 'sl-lp-title';
    var status = el('div', 'sl-lp__status');
    titles.appendChild(title);
    titles.appendChild(status);
    var exitBtn = el('button', 'sl-lp__exit');
    exitBtn.type = 'button';
    var exitX = el('span', 'sl-lp__exit-x', '×');
    exitX.setAttribute('aria-hidden', 'true');
    var exitText = el('span', 'sl-lp__exit-text');
    exitBtn.appendChild(exitX);
    exitBtn.appendChild(exitText);
    head.appendChild(led);
    head.appendChild(titles);
    head.appendChild(exitBtn);

    // Тело: слева замок, справа лоток с инструментом
    var body = el('div', 'sl-lp__body');
    var scene = el('div', 'sl-lp__scene');
    var lockCv = el('canvas', 'sl-lp__lock');
    lockCv.setAttribute('role', 'img');
    scene.appendChild(lockCv);

    var side = el('aside', 'sl-lp__side');
    var tray = el('div', 'sl-lp__tray');
    var clipCv = el('canvas', 'sl-lp__clip');
    clipCv.setAttribute('role', 'img');
    tray.appendChild(clipCv);
    var toolLabel = el('div', 'sl-lp__toollabel');
    var toolName = el('div', 'sl-lp__toolname');
    var note = el('div', 'sl-lp__note');
    side.appendChild(toolLabel);
    side.appendChild(tray);
    side.appendChild(toolName);
    side.appendChild(note);

    body.appendChild(scene);
    body.appendChild(side);
    card.appendChild(head);
    card.appendChild(body);
    root.appendChild(alarm);
    root.appendChild(card);

    drawLock(lockCv);
    drawClip(clipCv);

    press(exitBtn, function () { clickSound(); api.close(); });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(root);
    ui = {
      root: root, title: title, status: status, exitBtn: exitBtn, exitText: exitText,
      lockCv: lockCv, clipCv: clipCv, toolLabel: toolLabel, toolName: toolName, note: note
    };
    return true;
  }

  function render() {
    if (!ui) return;
    var t = T();
    ui.title.textContent = t.title;
    ui.status.textContent = t.status;
    ui.exitText.textContent = t.exit;
    ui.exitBtn.setAttribute('aria-label', t.exitLabel);
    ui.toolLabel.textContent = t.tool;
    var name = '';
    try { if (S.items && S.items.has('paperclip')) name = S.items.name('paperclip').toUpperCase(); } catch (e) { /* название необязательно */ }
    ui.toolName.textContent = name || (lang() === 'en' ? 'PAPERCLIP' : 'СКРЕПКА');
    ui.note.textContent = t.note;
    ui.lockCv.setAttribute('aria-label', t.title);
    ui.clipCv.setAttribute('aria-label', ui.toolName.textContent);
  }

  // ---- Состояние ----

  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }

  function emit(open, id) {
    try { window.dispatchEvent(new CustomEvent('sl:lockpick', { detail: { open: open, id: id } })); } catch (e) { /* необязательно */ }
  }

  // Единственное место, где классы и видимость приводятся в соответствие с игрой.
  function sync() {
    var run = running();
    var pau = run && paused();
    var wasOpen = isOpen;
    var id = current ? current.id : null;
    if (isOpen && !(run && pau)) { isOpen = false; current = null; }   // игру остановили или возобновили снаружи — экран закрывается
    if (!ui) return;

    ui.root.classList.toggle('is-on', isOpen);
    ui.root.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-lp-open', isOpen);               // прячет панель паузы (lockpick.css)
    if (!isOpen) {
      var a = document.activeElement;
      if (a && a === ui.exitBtn) a.blur();
    }
    if (wasOpen && !isOpen) emit(false, id);
  }

  var api = {
    // opts: { id: 'locker-main', onUnlock: function () {} }
    open: function (opts) {
      if (isOpen || !running() || paused()) return false;
      if (!ui && !build()) return false;
      current = { id: opts && typeof opts.id === 'string' ? opts.id : '', onUnlock: opts && typeof opts.onUnlock === 'function' ? opts.onUnlock : null };
      isOpen = true;                                     // до pause(): sync внутри pause() покажет экран
      var ok = game().pause();
      if (ok === false) { isOpen = false; current = null; return false; }
      render();
      try { ui.exitBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      emit(true, current ? current.id : '');
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      isOpen = false;                                    // до resume(): sync внутри resume() скроет экран
      var id = current ? current.id : '';
      current = null;
      if (running() && paused()) game().resume();
      sync();
      emit(false, id);
      return true;
    },
    // Для будущей механики: замок вскрыт. Экран закрывается, игра продолжается, затем вызывается onUnlock владельца замка.
    unlock: function () {
      if (!isOpen) return false;
      var cb = current ? current.onUnlock : null;
      api.close();
      if (cb) {
        try { cb(); } catch (err) { console.error('[SL.lockpick] Ошибка onUnlock:', err); }
      }
      return true;
    },
    isOpen: function () { return isOpen; },
    sync: sync,
    render: render
  };

  // Клавиатура (компьютер): Escape закрывает экран до menu.js (тот при этом паузу не переключает).
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !isOpen || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    api.close();
  }, true);

  S.lockpick = api;
  if (window.console && console.info) console.info('[SL] экран взлома 3.10 загружен');
})(window.SL = window.SL || {});
