// js/game/lockpick-ui.js
// SIGNAL LOST — этап 3.13: экран взлома шкафчика + мини-игра «пять штифтов» (визуал замка — этап 3.12).
//
// Отдельный полноэкранный оверлей по образцу инвентаря (inventory-ui.js):
//   - пока экран открыт, игра стоит на паузе (SL.game.pause / resume): движение и ввод остановлены,
//     панель паузы PAUSED не показывается (класс body.sl-lp-open, стили — lockpick.css);
//   - крупный пиксельный замок (разрез цилиндра: 5 штифтов с пружинами, согнутая скрепка-натяжитель) и скрепка-отмычка рисуются в этом файле на Canvas
//     (низкое разрешение + image-rendering: pixelated, как остальной арт проекта);
//   - кнопка ВЫХОД (правый верхний угол) закрывает экран и возвращает игру. Escape делает то же самое.
//
// Мини-игра (этап 3.13), управление только касаниями (на компьютере — мышью):
//   - у замка пять штифтов; у каждого своя скрытая высота подъёма (TARGET_MIN…TARGET_MAX px арта, случайная, одна на замок за сессию);
//   - игрок берёт скрепку из лотка и ведёт её пальцем: остриё скрепки приподнято над пальцем. Остриё под штифтом толкает его вверх —
//     штифт поднимается вслед за остриём (высота подъёма = REST_Y − y острия);
//   - отпустил остриё под штифтом на нужной высоте (допуск TOLERANCE) — металлический щелчок, штифт остаётся поднятым, «ЩЕЛЧОК · n/5»;
//   - отпустил на другой высоте — штифт срывается и падает вниз («СОРВАЛОСЬ»), затем снова «ЗАПЕРТО»;
//   - отпустил вне цилиндра или не под штифтом — скрепка просто возвращается в лоток, попытка не засчитывается;
//   - когда встали все пять штифтов — механизм поворачивается («ПОВОРОТ»), лампа зеленеет, «ОТКРЫТО», затем вызывается unlock();
//   - вибрация (Android) подсказывает «тепло»: чем ближе высота к нужной, тем сильнее короткий импульс.
// Скрепка не расходуется здесь и батарейка здесь не выдаётся: это решает владелец замка в onUnlock (item-pickups.js).
// Точка подключения — SL.lockpick.unlock(): закрывает экран и вызывает onUnlock из open().
//
// API:
//   SL.lockpick.open(opts)  — открыть экран; opts: { id, onUnlock }. true, если экран открылся
//   SL.lockpick.close()     — закрыть без результата (кнопка ВЫХОД). true, если состояние изменилось
//   SL.lockpick.unlock()    — закрыть и сообщить владельцу замка (onUnlock). Вызывается при успехе мини-игры
//   SL.lockpick.target(id)  — скрытые высоты пяти штифтов [h0…h4] в px арта (для автотестов)
//   SL.lockpick.layout()    — геометрия мини-игры в координатах рисунка замка: { pinX: [5], restY, tolerance } (для автотестов)
//   SL.lockpick.state()     — { lift: [5], set: [5], count, phase: 'idle' | 'turn' | 'open' } (для автотестов)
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
      title: 'ЗАМОК ШКАФЧИКА', status: 'ЗАПЕРТО', slip: 'СОРВАЛОСЬ', click: 'ЩЕЛЧОК', turn: 'ПОВОРОТ', opened: 'ОТКРЫТО',
      exit: 'ВЫХОД', exitLabel: 'Выйти из мини-игры',
      tool: 'ИНСТРУМЕНТ', note: 'Поднимай штифты скрепкой по одному и отпускай.'
    },
    en: {
      title: 'LOCKER LOCK', status: 'LOCKED', slip: 'SLIPPED', click: 'CLICK', turn: 'TURNING', opened: 'OPEN',
      exit: 'EXIT', exitLabel: 'Leave the mini-game',
      tool: 'TOOL', note: 'Lift the pins one at a time with the clip, then let go.'
    }
  };

  // Размер рисунков в «пикселях арта». На экран они масштабируются CSS (object-fit: contain, без сглаживания).
  var LOCK_W = 176, LOCK_H = 128;
  var CLIP_W = 64, CLIP_H = 96;

  // Геометрия мини-игры в «пикселях арта» замка (см. drawLock: цилиндр cx = 88, cy = 71, лицо rf = 23).
  var FACE = { x: 88, y: 71, r: 23 };     // лицо цилиндра: остриё скрепки работает только внутри него
  var PIN_COUNT = 5;
  var REST_Y = 84;                        // y острия, при котором штифт не поднят (под нижними концами штифтов, они на y = 82)
  var TOLERANCE = 1.5;                    // допуск по высоте подъёма, px арта
  var MIN_LIFT = 0.75;                    // подъём меньше этого — касание не считается попыткой
  var MAX_LIFT = 13;                      // выше штифт поднять нельзя
  var TARGET_MIN = 2, TARGET_MAX = 9;     // скрытая высота каждого штифта выбирается в этих пределах
  var PIN_HIT = 4;                        // половина шага между штифтами: остриё дальше от оси штифта штифт не берёт
  var WARM_R = 3;                         // ближе этого к нужной высоте телефон отзывается вибрацией, а колпачок штифта теплеет
  var CLIP_SCALE = 0.5;                   // размер скрепки в руке относительно масштаба замка
  var CLIP_TIP = { x: 28, y: 26 };        // остриё скрепки в её рисунке (drawClip: конец внутреннего хвоста)
  var CLIP_HOLD = { x: 34, y: 78 };       // точка рисунка, которую «держит» палец (нижний изгиб)
  var SET_MS = 90;                        // штифт докатывается до точной высоты
  var FALL_MS = 260;                      // срыв: штифт падает вниз
  var SLIP_MS = 420;                      // реакция замка на срыв (ввод игнорируется)
  var TURN_MS = 520;                      // механизм поворачивается после пятого штифта
  var OPEN_MS = 700;                      // пауза «замок открылся» перед закрытием экрана

  var ui = null;            // созданные DOM-узлы
  var isOpen = false;
  var current = null;       // { id, onUnlock } открытого замка

  var targets = {};         // id замка → скрытые высоты пяти штифтов; живёт до перезагрузки страницы
  var drag = null;          // { pid } пока скрепка в руке
  var tip = null;           // остриё скрепки в координатах рисунка замка
  var statusKey = 'status'; // какой текст показывает строка состояния: status / slip / click / turn / opened
  var busy = false;         // идёт реакция на срыв: ввод игнорируется
  var finishing = false;    // все штифты встали: ждём открытия, выход заблокирован
  var timers = [];
  var lastBuzz = 0;

  var lift = [0, 0, 0, 0, 0];             // текущий подъём каждого штифта (px арта)
  var setPins = [false, false, false, false, false];
  var count = 0;                          // сколько штифтов встало
  var phase = 'idle';                     // idle → turn (механизм поворачивается) → open
  var hover = -1;                         // штифт под остриём, пока скрепка в руке
  var warmPin = -1;                       // штифт, высота которого близка к нужной (колпачок теплеет)
  var tweens = [];                        // плавные движения штифтов { i, from, to, t0, ms, kind }
  var raf = 0, dirty = false;
  var lockG = null, base = null;          // холст замка и его неизменный фон (без механизма)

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
          c = '#050506';                                             // окно разреза: его рисует drawMechanism
        }
        g.fillStyle = c;
        g.fillRect(x, y, 1, 1);
      }
    }

    // --- Разрез цилиндра: 5 штифтов, пружины, плунжер и согнутая скрепка-натяжитель ---
    drawMechanism(g, false);
    drawWrenchOutside(g);

    // --- Царапины на скосе корпуса (следы старых попыток) ---
    for (i = 0; i < 9; i++) {
      var ang = R() * Math.PI * 2, rad = 25 + R() * 4, len = 3 + (R() * 4 | 0);
      var sx = cx + Math.cos(ang) * rad, sy = cy + Math.sin(ang) * rad;
      var sa = R() * Math.PI;
      g.fillStyle = R() < 0.6 ? '#7d8895' : '#303741';
      for (var s = 0; s < len; s++) {
        var qx = Math.round(sx + Math.cos(sa) * s), qy = Math.round(sy + Math.sin(sa) * s);
        var qd = Math.sqrt((qx + 0.5 - cx) * (qx + 0.5 - cx) + (qy + 0.5 - cy) * (qy + 0.5 - cy));
        if (qd > rf + 2 && qd < ro - 0.5) g.fillRect(qx, qy, 1, 1);
      }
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

    // Всё, кроме механизма, готово: сохраняем фон. Дальше механизм и свет перерисовывает compose().
    lockG = g;
    base = document.createElement('canvas');
    base.width = W;
    base.height = H;
    base.getContext('2d').drawImage(cv, 0, 0);
    compose();
  }

  // ---------------------------------------------------------------------
  // Этап 3.12: разрез цилиндрового замка (вид сбоку). Всё внутри FACE — круга, куда игрок ведёт остриё скрепки.
  // Сверху вниз: потолок камер, пружины (медь), верхние штифты (сталь), линия сдвига (красная), нижние штифты (латунь),
  // полость замка и согнутая скрепка-натяжитель. Координаты — «пиксели арта» (цилиндр cx = 88, cy = 71, лицо rf = 23).
  // ---------------------------------------------------------------------
  var CU = ['#2e170c', '#5c3320', '#8a4b24', '#b87333', '#d9945a', '#f0b98a'];   // медь: от тени к блику
  var PIN_X = [72, 80, 88, 96, 104];                  // центры пяти штифтов (шаг 8 px)
  var PIN_KEY = [7, 5, 9, 6, 8];                     // длины нижних штифтов (у каждого штифта своя «насечка» ключа)
  var DRV_LEN = 5;                                    // длина верхнего штифта
  var SHEAR_Y = 71, CEIL_Y = 58, KEY_BOTTOM = 82;

  // Рисует только внутри круга окна (всё, что снаружи, отсекается), поэтому края получаются ровными по пикселям.
  // st (необязательно): { lift: [5], set: [5], warm } — подъём штифтов, вставшие штифты и штифт с «тёплым» колпачком.
  function drawMechanism(g, open, st) {
    var cx = 88, cy = 71, rf = 23, x, y, i, k;
    function put(px, py, c) {
      var dx = px + 0.5 - cx, dy = py + 0.5 - cy;
      if (dx * dx + dy * dy > rf * rf) return;
      g.fillStyle = c;
      g.fillRect(px, py, 1, 1);
    }
    function rect(x0, y0, w, h, c) { for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) put(x0 + xx, y0 + yy, c); }

    // Фон: корпус выше линии сдвига тёмнее, сердечник (плунжер) ниже — светлее; дизеринг вместо градиента.
    for (y = cy - rf; y <= cy + rf; y++) {
      for (x = cx - rf; x <= cx + rf; x++) {
        var up = y < SHEAR_Y;
        var base = up ? '#15191e' : '#242b33';
        var alt = up ? '#1c2127' : '#2d353e';
        put(x, y, dith(x, y, up ? 0.35 : 0.3 + (y - SHEAR_Y) / 60) ? alt : base);
      }
    }
    // Фаска сердечника у линии сдвига и красная линия сдвига
    rect(62, SHEAR_Y + 1, 52, 1, '#3a424b');
    rect(62, SHEAR_Y, 52, 1, open ? '#3ddc6a' : '#c1121f');

    // Полость замка внизу (куда заходят нижние штифты и скрепка)
    rect(60, 79, 56, 10, '#050607');
    rect(60, 79, 56, 1, '#0b0d10');
    rect(60, 89, 56, 1, '#434c56');

    // Состояние штифтов: в запертом замке стыки разной высоты (часть пересекает линию сдвига), в открытом — все на линии
    for (i = 0; i < 5; i++) {
      var px = PIN_X[i];
      var rest = KEY_BOTTOM - PIN_KEY[i];                              // стык штифтов в покое
      var lv = (!open && st && st.lift) ? clamp(st.lift[i] || 0, 0, rest - DRV_LEN - CEIL_Y - 1) : 0;   // не выше потолка камеры
      var iface = open ? SHEAR_Y : rest - lv;                         // граница верхнего и нижнего штифта
      var drvTop = iface - DRV_LEN;
      var keyBot = iface + PIN_KEY[i];

      rect(px - 3, CEIL_Y, 7, (open ? 83 : KEY_BOTTOM + 1) - CEIL_Y, '#030304');   // камера (чёрный контур штифта)
      rect(px - 3, CEIL_Y, 7, 1, '#2c333b');                                       // потолок камеры

      // Пружина: чередование «виток / просвет» — читается как катушка
      for (y = CEIL_Y + 1, k = 0; y < drvTop; y++, k++) {
        if (k % 2 === 0) {
          put(px - 2, y, CU[5]); put(px - 1, y, CU[4]); put(px, y, CU[4]); put(px + 1, y, CU[3]); put(px + 2, y, CU[2]);
        } else {
          put(px - 2, y, CU[2]); put(px + 2, y, CU[1]);
        }
      }

      // Верхний штифт: сталь
      var steel = ['#a8b0b9', '#7d8895', '#7d8895', '#535d69', '#2c333b'];
      for (y = drvTop; y < iface; y++) {
        for (k = 0; k < 5; k++) put(px - 2 + k, y, y === drvTop ? (st && st.warm === i ? (k < 4 ? '#ffd27a' : '#c88a2e') : (k < 4 ? '#e4e9ee' : '#7d8895')) : steel[k]);
      }
      // Нижний штифт: латунь/медь, заострённый низ
      var brass = [CU[4], CU[3], CU[3], CU[2], CU[1]];
      for (y = iface; y <= keyBot; y++) {
        var tipRow = keyBot - y;                                          // 0 — самая нижняя строка
        var lo = tipRow === 0 ? 2 : (tipRow === 1 ? 1 : 0), hi = 4 - lo;
        for (k = lo; k <= hi; k++) put(px - 2 + k, y, y === iface ? CU[5 - (k > 2 ? 2 : 0)] : brass[k]);
      }
      // Стык штифтов: тёмная щель; в открытом замке — зелёный блик
      for (k = 0; k < 5; k++) put(px - 2 + k, iface, open ? (k < 2 ? '#c8ffd8' : '#3ddc6a') : (st && st.set && st.set[i] ? '#3ddc6a' : '#0e1013'));
    }

    // Согнутая скрепка-натяжитель лежит на дне полости
    rect(60, 85, 41, 2, '#000');
    rect(60, 85, 40, 1, '#a8b0b9');
    rect(60, 86, 40, 1, '#535d69');
    rect(100, 85, 1, 2, '#e4e9ee');
    put(100, 85, '#e4e9ee'); put(101, 85, '#7d8895'); put(101, 86, '#4a525b');

    // Медный ободок окна (скос внутрь корпуса): свет сверху слева, красный отсвет справа
    for (y = cy - rf; y <= cy + rf; y++) {
      for (x = cx - rf; x <= cx + rf; x++) {
        var ddx = x + 0.5 - cx, ddy = y + 0.5 - cy, d = Math.sqrt(ddx * ddx + ddy * ddy);
        if (d > rf || d <= rf - 1.6) continue;
        var l = -(ddx * 0.62 + ddy * 0.78) / (d || 1);
        var v = clamp(Math.round(2.2 + l * 2.2), 0, 5);
        put(x, y, ddx > 8 && l < 0.2 && dith(x, y, 0.45) ? '#7a1a20' : CU[v]);
      }
    }
  }

  // Часть скрепки-натяжителя вне окна: проволока выходит из полости, огибает скос и загибается вниз по пластине.
  function drawWrenchOutside(g) {
    function seg(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    seg(56, 84, 15, 4, '#000');           // контур горизонтального участка
    seg(55, 84, 4, 21, '#000');           // контур вертикального участка
    seg(55, 102, 11, 4, '#000');          // контур «лапки»
    seg(57, 85, 14, 1, '#a8b0b9'); seg(57, 86, 14, 1, '#535d69');
    seg(56, 85, 1, 19, '#a8b0b9'); seg(57, 85, 1, 18, '#7d8895');
    seg(56, 103, 9, 1, '#a8b0b9'); seg(56, 104, 9, 1, '#4a525b');
    seg(56, 85, 2, 1, '#e4e9ee');
    seg(58, 88, 1, 17, 'rgba(0,0,0,0.45)');   // тень на пластине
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
    line(28, 26, 31, 31);          // согнутый кончик: небольшой излом (остриё остаётся в точке 28, 26)
    line(31, 31, 28, 36);
    line(28, 36, 28, 62);          // внутренний хвост вниз
    arc(34, 62, 6, 180, 0);        // малая дуга снизу (180° → 90° → 0°: через низ)
    line(40, 62, 40, 22);          // вверх
    arc(30, 22, 10, 0, -180);      // дуга сверху (через верх)
    line(20, 22, 20, 72);          // вниз
    arc(34, 72, 14, 180, 0);       // большая дуга снизу
    line(48, 72, 48, 38);          // внешний конец вверх
    line(48, 38, 52, 31);          // отогнутый наружу кончик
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

  // Лампа состояния над цилиндром: красная — заперто, зелёная — открыто.
  function paintLamp(g, open) {
    var c = open ? ['#06210f', '#3ddc6a', '#c8ffd8'] : ['#4a0d12', '#ff3b30', '#ffb4aa'];
    g.fillStyle = '#000'; g.fillRect(83, 34, 11, 5);
    g.fillStyle = c[0]; g.fillRect(84, 35, 9, 3);
    g.fillStyle = c[1]; g.fillRect(85, 36, 7, 1);
    g.fillStyle = c[2]; g.fillRect(86, 36, 2, 1);
  }

  // Перерисовывает замок целиком: готовый фон → лампа → механизм с текущим подъёмом штифтов → скрепка-натяжитель → общий свет.
  function compose() {
    if (!lockG || !base) return;
    var open = phase === 'open';
    lockG.drawImage(base, 0, 0);
    paintLamp(lockG, open);
    drawMechanism(lockG, open, { lift: lift, set: setPins, warm: warmPin });
    drawWrenchOutside(lockG);
    postLight(lockG, LOCK_W, LOCK_H);
  }

  // =====================================================================
  // Мини-игра: пять штифтов
  // =====================================================================

  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function clearTimers() { while (timers.length) clearTimeout(timers.pop()); }

  function buzz(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* вибрация необязательна */ }
  }

  function sound(name) {
    try { if (S.audio && typeof S.audio[name] === 'function') S.audio[name](); } catch (e) { /* звук необязателен */ }
  }

  // Скрытые высоты пяти штифтов: у каждого своя, одна раскладка на замок, пока страница не перезагружена.
  function secret(id) {
    var key = id || '';
    if (!targets[key]) {
      var arr = [];
      for (var i = 0; i < PIN_COUNT; i++) arr.push(Math.round((TARGET_MIN + Math.random() * (TARGET_MAX - TARGET_MIN)) * 10) / 10);
      targets[key] = arr;
    }
    return targets[key];
  }

  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function inFace(p) { return dist(p, FACE) <= FACE.r; }

  // Штифт под остриём (по оси x) или -1.
  function pinAt(x) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < PIN_COUNT; i++) {
      var d = Math.abs(x - PIN_X[i]);
      if (d < bd) { bd = d; best = i; }
    }
    return bd <= PIN_HIT ? best : -1;
  }

  // Подъём штифта, который даёт остриё в текущем положении.
  function liftAtTip() { return clamp(REST_Y - tip.y, 0, MAX_LIFT); }

  // Где рисунок замка на экране (canvas растянут с object-fit: contain, поэтому по краям могут быть поля).
  function lockMetrics() {
    var r = ui.lockCv.getBoundingClientRect();
    var k = Math.min(r.width / LOCK_W, r.height / LOCK_H) || 1;
    return { k: k, ox: r.left + (r.width - LOCK_W * k) / 2, oy: r.top + (r.height - LOCK_H * k) / 2 };
  }

  function showClip(on) {
    ui.pickCv.classList.toggle('is-on', on);
    ui.clipCv.classList.toggle('is-lifted', on);
  }

  // Скрепка в руке: палец держит нижний изгиб, остриё выше пальца (его не закрывает рука).
  function moveClip(cx, cy) {
    var m = lockMetrics(), s = m.k * CLIP_SCALE, pk = ui.pickCv;
    pk.style.width = (CLIP_W * s) + 'px';
    pk.style.height = (CLIP_H * s) + 'px';
    pk.style.left = (cx - CLIP_HOLD.x * s) + 'px';
    pk.style.top = (cy - CLIP_HOLD.y * s) + 'px';
    var tx = cx + (CLIP_TIP.x - CLIP_HOLD.x) * s, ty = cy + (CLIP_TIP.y - CLIP_HOLD.y) * s;
    tip = { x: (tx - m.ox) / m.k, y: (ty - m.oy) / m.k };
  }

  // ---- Плавное движение штифтов и перерисовка (не чаще одного раза за кадр) ----

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function step() {
    raf = 0;
    var t = now();
    for (var j = tweens.length - 1; j >= 0; j--) {
      var w = tweens[j], p = (t - w.t0) / w.ms;
      if (p >= 1) { lift[w.i] = w.to; tweens.splice(j, 1); }
      else {
        p = w.kind === 'fall' ? p * p : 1 - (1 - p) * (1 - p);       // падение ускоряется, подъём тормозится
        lift[w.i] = w.from + (w.to - w.from) * p;
      }
      dirty = true;
    }
    if (dirty) { dirty = false; compose(); }
    if (tweens.length) raf = requestAnimationFrame(step);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(step); }
  function redraw() { dirty = true; kick(); }

  function tween(i, to, ms, kind) {
    for (var j = tweens.length - 1; j >= 0; j--) if (tweens[j].i === i) tweens.splice(j, 1);
    tweens.push({ i: i, from: lift[i], to: to, t0: now(), ms: ms, kind: kind });
    kick();
  }
  function settle(i, to) {                                            // страховка: конечное положение не зависит от кадров
    for (var j = tweens.length - 1; j >= 0; j--) if (tweens[j].i === i) tweens.splice(j, 1);
    lift[i] = to;
    redraw();
  }

  // ---- Касания ----

  // Пока скрепка в руке, штифт под остриём поднимается вслед за ним; остальные не вставшие штифты опущены.
  function track() {
    var p = (tip && inFace(tip)) ? pinAt(tip.x) : -1;
    if (p >= 0 && setPins[p]) p = -1;                                 // вставший штифт больше не двигается
    var l = p >= 0 ? liftAtTip() : 0;
    var changed = p !== hover;
    for (var i = 0; i < PIN_COUNT; i++) {
      if (setPins[i]) continue;
      var v = i === p ? l : 0;
      if (lift[i] !== v) { lift[i] = v; changed = true; }
    }
    hover = p;

    // «Тепло»: чем ближе высота к нужной, тем теплее колпачок и сильнее короткий импульс вибрации.
    var w = -1;
    if (p >= 0 && l >= MIN_LIFT && current) {
      var d = Math.abs(l - secret(current.id)[p]);
      if (d <= WARM_R) {
        w = p;
        var t = Date.now();
        if (t - lastBuzz >= 130) { lastBuzz = t; buzz(d <= TOLERANCE ? 22 : 9); }
      }
    }
    if (w !== warmPin) { warmPin = w; changed = true; }
    if (changed) redraw();
  }

  // Опускает все не вставшие штифты и убирает подсказки.
  function releaseAll() {
    var changed = hover !== -1 || warmPin !== -1;
    for (var i = 0; i < PIN_COUNT; i++) if (!setPins[i] && lift[i] !== 0) { lift[i] = 0; changed = true; }
    hover = -1; warmPin = -1;
    if (changed) redraw();
  }

  function onDown(e) {
    if (!isOpen || busy || finishing || drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = { pid: e.pointerId };
    try { ui.body.setPointerCapture(e.pointerId); } catch (err) { /* без захвата тоже работает */ }
    e.preventDefault();
    showClip(true);
    moveClip(e.clientX, e.clientY);
    track();
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    moveClip(e.clientX, e.clientY);
    track();
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    moveClip(e.clientX, e.clientY);
    drag = null;
    try { ui.body.releasePointerCapture(e.pointerId); } catch (err) { /* уже отпущен */ }
    var p = (tip && inFace(tip)) ? pinAt(tip.x) : -1;
    var l = tip ? liftAtTip() : 0;
    showClip(false);
    if (p < 0 || setPins[p] || l < MIN_LIFT) { releaseAll(); return; }   // не под штифтом / вставший штифт / не подняли — попытки нет
    attempt(p, l);
  }
  function onCancel(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    drag = null;
    showClip(false);
    releaseAll();
  }

  function attempt(p, l) {
    if (!current) return;
    releaseAll();
    lift[p] = l;                                                       // штифт отпущен на этой высоте
    if (Math.abs(l - secret(current.id)[p]) <= TOLERANCE) pinSet(p); else pinSlip(p);
    redraw();
  }

  function setStatus(key) {
    statusKey = key;
    if (ui) ui.status.textContent = statusText();
  }

  // Верная высота: щелчок, штифт точно встаёт на свою высоту и остаётся поднятым.
  function pinSet(p) {
    var tg = secret(current.id)[p];
    setPins[p] = true;
    count++;
    setStatus('click');
    sound('metal');
    buzz(18);
    tween(p, tg, SET_MS, 'rise');
    later(function () { settle(p, tg); }, SET_MS + 30);
    if (count >= PIN_COUNT) turn();
  }

  // Неверная высота: штифт срывается и падает вниз, замок на миг реагирует.
  function pinSlip(p) {
    busy = true;
    setStatus('slip');
    ui.scene.classList.add('is-slip');
    sound('slip');
    buzz(70);
    tween(p, 0, FALL_MS, 'fall');
    later(function () {
      settle(p, 0);
      ui.scene.classList.remove('is-slip');
      setStatus('status');
      busy = false;
    }, SLIP_MS);
  }

  // Все пять штифтов встали: механизм поворачивается, затем замок открыт и через OPEN_MS экран закрывается (onUnlock владельца).
  function turn() {
    finishing = true;
    phase = 'turn';
    setStatus('turn');
    later(function () {
      phase = 'open';
      setStatus('opened');
      ui.root.classList.add('is-open');
      ui.scene.classList.add('is-open');
      sound('clunk');
      buzz([30, 40, 70]);
      redraw();
      later(function () { api.unlock(); }, OPEN_MS);
    }, TURN_MS);
  }

  // Возвращает мини-игру в исходное состояние (при открытии, закрытии и остановке игры снаружи).
  function resetRun() {
    clearTimers();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    tweens = []; dirty = false;
    drag = null; tip = null; busy = false; finishing = false; statusKey = 'status';
    for (var i = 0; i < PIN_COUNT; i++) { lift[i] = 0; setPins[i] = false; }
    count = 0; phase = 'idle'; hover = -1; warmPin = -1;
    if (!ui) return;
    ui.root.classList.remove('is-open');
    ui.scene.classList.remove('is-slip', 'is-wrong', 'is-open');
    ui.pickCv.classList.remove('is-on', 'is-wrong');
    ui.clipCv.classList.remove('is-lifted');
    compose();
    ui.status.textContent = statusText();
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

    // Скрепка в руке (этап 3.11): копия рисунка из лотка, следует за пальцем поверх всего экрана.
    var pickCv = el('canvas', 'sl-lp__pick');
    pickCv.width = CLIP_W;
    pickCv.height = CLIP_H;
    pickCv.setAttribute('aria-hidden', 'true');

    root.appendChild(alarm);
    root.appendChild(card);
    root.appendChild(pickCv);

    drawLock(lockCv);
    drawClip(clipCv);
    pickCv.getContext('2d').drawImage(clipCv, 0, 0);

    press(exitBtn, function () { if (finishing) return; clickSound(); api.close(); });

    body.addEventListener('pointerdown', onDown);
    body.addEventListener('pointermove', onMove);
    body.addEventListener('pointerup', onUp);
    body.addEventListener('pointercancel', onCancel);
    body.addEventListener('lostpointercapture', onCancel);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(root);
    ui = {
      root: root, title: title, status: status, exitBtn: exitBtn, exitText: exitText,
      body: body, scene: scene, pickCv: pickCv,
      lockCv: lockCv, clipCv: clipCv, toolLabel: toolLabel, toolName: toolName, note: note
    };
    return true;
  }

  // «ЗАПЕРТО · 0/5», «СОРВАЛОСЬ · 1/5», «ЩЕЛЧОК · 2/5»; «ПОВОРОТ» и «ОТКРЫТО» — без счёта.
  function statusText() {
    var t = T(), s = t[statusKey] || t.status;
    if (statusKey === 'turn' || statusKey === 'opened') return s;
    return s + ' · ' + count + '/' + PIN_COUNT;
  }

  function render() {
    if (!ui) return;
    var t = T();
    ui.title.textContent = t.title;
    ui.status.textContent = statusText();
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
    if (isOpen && !(run && pau)) { isOpen = false; current = null; resetRun(); }   // игру остановили или возобновили снаружи — экран закрывается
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
      resetRun();                                        // каждое открытие — с чистого листа (скрытая точка замка остаётся прежней)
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
      resetRun();
      if (running() && paused()) game().resume();
      sync();
      emit(false, id);
      return true;
    },
    // Замок вскрыт (мини-игра, этап 3.13). Экран закрывается, игра продолжается, затем вызывается onUnlock владельца замка.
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
    target: function (id) {
      return secret(typeof id === 'string' ? id : (current ? current.id : '')).slice();
    },
    layout: function () { return { pinX: PIN_X.slice(), restY: REST_Y, tolerance: TOLERANCE }; },
    state: function () { return { lift: lift.slice(), set: setPins.slice(), count: count, phase: phase }; },
    sync: sync,
    render: render
  };

  // Клавиатура (компьютер): Escape закрывает экран до menu.js (тот при этом паузу не переключает).
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !isOpen || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (!finishing) api.close();                         // пока замок открывается, выход заблокирован
  }, true);

  S.lockpick = api;
  if (window.console && console.info) console.info('[SL] экран взлома 3.13 загружен');
})(window.SL = window.SL || {});
