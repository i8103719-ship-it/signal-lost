// js/game/flashlight.js
// SIGNAL LOST — этап 3.8: базовый фонарик.
//
// Что делает модуль:
//   • Кнопка включения / выключения фонарика на экране Android (правый нижний угол, над кнопкой взаимодействия).
//   • Слой темноты поверх игрового мира (Canvas):
//       выключен — мир полностью чёрный;
//       включён  — вокруг персонажа небольшая круглая область света с мягкими краями.
//     Свет привязан к позиции игрока и двигается вместе с ним.
//   • Интерфейс не затемняется: кнопки, джойстик, пауза, инвентарь — это DOM-элементы поверх холста.
//     Темнота рисуется только внутри холста игры и до них не доходит.
//
// Этап 3.9 — заряд:
//   • Начальный заряд 8 %, максимум 100 %. Пока фонарик включён, заряд убывает (DRAIN_PER_SEC, % в секунду);
//     выключен или игра на паузе — не убывает. При 0 % фонарик выключается, включить его без заряда нельзя.
//   • Заряд показан на экране рядом с кнопкой: полоска и проценты (при низком заряде — красным и с миганием).
//   • Заряжает батарейка — предмет 'battery' из общей системы предметов (SL.items / SL.inventory, без своего инвентаря):
//     в панели инвентаря у неё кнопка «Использовать». Модуль подключает действие через SL.items.registerUse('battery', …):
//     батарейка расходуется, заряд поднимается до 100 % (MAX_CHARGE). Полностью заряженный фонарик батарейку не тратит.
//   • Заряд хранится в сохранении (секция 'flashlight' через SL.save.register) и восстанавливается при CONTINUE.
//     Включён ли фонарик — не сохраняется: партия всегда начинается с выключенным.
//
// API:
//   SL.flashlight.isOn()          — включён ли фонарик
//   SL.flashlight.set(bool)       — включить / выключить (true — состояние изменилось; без заряда включить нельзя)
//   SL.flashlight.getCharge()     — заряд, % (0…100, дробное)
//   SL.flashlight.setCharge(n)    — задать заряд (обрезается до 0…100)
//   SL.flashlight.addCharge(n)    — прибавить заряд; вернёт новый заряд
//   SL.flashlight.toggle()        — переключить (вернёт новое состояние)
//   SL.flashlight.getRadius()     — радиус света, px мира
//   SL.flashlight.setRadius(px)   — сменить радиус (на будущее: улучшения, слабая батарейка)
//   SL.flashlight.isLit(x, y, w, h) — попадает ли точка / прямоугольник (мировые координаты) в освещённую область.
//                                 Фонарик выключен или разряжен — всегда false. Это запрос к тому же свету, что рисует draw()
//                                 (тот же центр и радиус), а не отдельная система освещения; им пользуются предметы и головоломки.
//   Служебные (вызывает SL.game): update(dt), draw(ctx, cam, scale), sync(), reset()
//   Событие window 'sl:flashlight' ({ detail: { on } }) — фонарик включён / выключен.
//   Событие window 'sl:flashlight-charge' ({ detail: { charge, percent } }) — изменился показанный процент заряда.
//
// Этап 3.15 — свет комнат (рубильник, js/game/power-switch.js). Тот же слой темноты, без второй системы освещения:
//   SL.flashlight.addRoomLight(id, def)   — описать комнату: { x, y, w, h, lamps: [{ x, y, r }], spills: [{ x, y, w, h, cx, cy, r }] }
//                                           (прямоугольник комнаты, светильники, свет из дверных проёмов; мировые координаты)
//   SL.flashlight.setRoomLight(id, on, instant) — включить / выключить свет комнаты (плавно, с миганием ламп; instant — сразу)
//   SL.flashlight.isRoomLightOn(id)       — включён ли свет комнаты
//   SL.flashlight.setGlow(id, def | null) — маленький собственный свет (светодиод): { x, y, r, a }; null убирает
//   Комната с включённым светом вырезается из темноты, фонарик работает как раньше (за её пределами и внутри).
//   isLit() внутри освещённой комнаты тоже возвращает true. Фонарик, заряд и батарейки этим не меняются.
//
// Управление только касаниями (кнопка срабатывает по pointerdown — работает, пока второй палец держит джойстик).
// Стили — flashlight.css. Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр (иначе две кнопки и двойные обработчики).
  if (S.flashlight && typeof S.flashlight.toggle === 'function') {
    if (window.console && console.warn) console.warn('SL.flashlight уже подключён: повторная загрузка flashlight.js пропущена');
    return;
  }

  // ---- Настройки ----
  var START_ON = false;          // состояние в начале каждой партии
  var START_CHARGE = 8;          // начальный заряд, %
  var MAX_CHARGE = 100;          // максимальный заряд, %
  var DRAIN_PER_SEC = 0.25;      // расход при включённом фонарике, % в секунду (100 % ≈ 6 мин 40 с)
  // Этап 3.14: одна батарейка заряжает фонарик до максимума (100 %), а не добавляет фиксированную долю.
  var LOW_CHARGE = 20;           // ниже этого значения индикатор красный и мигает, %
  var DEFAULT_RADIUS = 64;       // радиус света, px мира (спрайт игрока — 32 px)
  var MIN_RADIUS = 16;
  var MAX_RADIUS = 400;
  var LIGHT_OFFSET_Y = 0;        // сдвиг центра света от центра спрайта игрока, px мира
  var LIT_RANGE = 0.70;          // доля радиуса, внутри которой объект считается освещённым (там темнота не гуще ~50 %, см. FALLOFF)

  // Профиль затемнения: [доля радиуса, непрозрачность темноты].
  // Ядро (до ~28 %) — полностью светлое, дальше плавный спад до абсолютной черноты на краю.
  var FALLOFF = [
    [0.00, 0.00],
    [0.28, 0.00],
    [0.45, 0.10],
    [0.62, 0.34],
    [0.78, 0.66],
    [0.91, 0.90],
    [1.00, 1.00]
  ];

  var LABEL = { ru: 'Фонарик', en: 'Flashlight' };
  var MSG = {
    empty: { ru: 'Фонарик разряжен', en: 'Flashlight is out of charge' },
    died: { ru: 'Заряд фонарика закончился', en: 'The flashlight has run out of charge' },
    full: { ru: 'Фонарик уже полностью заряжен', en: 'The flashlight is already fully charged' }
  };

  // ---- Состояние ----
  var on = START_ON;
  var radius = DEFAULT_RADIUS;
  var charge = START_CHARGE;     // текущий заряд, %
  var shownPct = -1;             // процент, который сейчас показан в индикаторе
  var saveRegistered = false;

  var btn = null;                // кнопка (создаётся при первом запуске игры)
  var meter = null;              // индикатор заряда: { root, fill, pct }
  var pressId = null;            // указатель, который держит кнопку
  var pressType = '';
  var wired = false;

  // Свет комнат и светодиоды (этап 3.15)
  var roomLights = Object.create(null);   // id → { def, on, level (0…1, показанная яркость), t (сек с включения) }
  var glows = Object.create(null);        // id → { x, y, r, a }
  var offCanvas = null;                   // буфер для вырезания света из темноты (создаётся при первой нужде)

  // ---- Вспомогательное ----

  function isNum(n) { return typeof n === 'number' && isFinite(n); }

  function lang() {
    try {
      return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru';
    } catch (e) {
      return 'ru';
    }
  }

  function isRunning() {
    var g = S.game;
    return !!(g && typeof g.isRunning === 'function' && g.isRunning());
  }

  function isActive() {
    var g = S.game;
    return isRunning() && !(typeof g.isPaused === 'function' && g.isPaused());
  }

  function clickSound() {
    try {
      if (S.audio && typeof S.audio.click === 'function') S.audio.click();
    } catch (err) { /* звук необязателен */ }
  }

  // ---- Состояние фонарика ----

  function say(msg) {
    try {
      if (S.interact && typeof S.interact.say === 'function') S.interact.say(msg);
    } catch (e) { /* сообщение необязательно */ }
  }

  // Процент для показа: целый, округлённый вверх — пока заряд есть, на экране не 0.
  function percent() {
    var p = Math.ceil(charge - 1e-6);
    return p < 0 ? 0 : (p > MAX_CHARGE ? MAX_CHARGE : p);
  }

  function setCharge(n) {
    if (!isNum(n)) return false;
    var c = Math.min(MAX_CHARGE, Math.max(0, n));
    if (c === charge) return false;
    charge = c;
    renderMeter();
    if (charge <= 0 && on) {
      set(false);                                  // заряд кончился — фонарик гаснет
      say(MSG.died);
    }
    return true;
  }

  function addCharge(n) {
    if (isNum(n)) setCharge(charge + n);
    return charge;
  }

  // Расход заряда. Вызывается из игрового цикла (SL.game.update), на паузе цикла нет — заряд не убывает.
  function update(dt) {
    tickRoomLights(dt);                            // яркость света комнат (этап 3.15)
    if (!on || !(dt > 0) || !isActive()) return;
    setCharge(charge - DRAIN_PER_SEC * dt);
  }

  function set(value) {
    var v = !!value;
    if (v === on) return false;
    if (v && charge <= 0) return false;            // без заряда включить нельзя
    on = v;
    renderButton();
    try {
      window.dispatchEvent(new CustomEvent('sl:flashlight', { detail: { on: on } }));
    } catch (e) { /* необязательно */ }
    return true;
  }

  function toggle() {
    if (!on && charge <= 0) {
      say(MSG.empty);
      return false;
    }
    set(!on);
    return on;
  }

  function setRadius(px) {
    if (!isNum(px)) return false;
    radius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, px));
    return true;
  }

  // Освещён ли объект. (x, y) — левый верхний угол (или точка), w и h — размер (необязательны), мировые координаты.
  // Считается от центра света до ближайшей точки прямоугольника. Центр и радиус те же, что в draw().
  function isLit(x, y, w, h) {
    if (isRoomLit(x, y, w, h)) return true;        // свет комнаты (этап 3.15)
    if (!on || charge <= 0) return false;          // выключен или разряжен — света нет
    var P = S.player;
    if (!P || !isNum(P.x) || !isNum(P.y) || !isNum(x) || !isNum(y)) return false;

    var cx = Math.round(P.x);
    var cy = Math.round(P.y + LIGHT_OFFSET_Y);
    var rw = isNum(w) && w > 0 ? w : 0;
    var rh = isNum(h) && h > 0 ? h : 0;
    var dx = Math.max(x - cx, 0, cx - (x + rw));
    var dy = Math.max(y - cy, 0, cy - (y + rh));
    var lim = radius * LIT_RANGE;
    return dx * dx + dy * dy <= lim * lim;
  }

  // ---- Отрисовка темноты ----

  // Рисуется ПОСЛЕДНИМ слоем холста (поверх карты, предметов, игрока и подсветки объекта).
  // cam — округлённая камера (та же, что у player.draw), scale — dpr * zoom, с которым игра рисует мир.
  // Темнота рисуется в пикселях холста, без трансформаций: границы совпадают с пикселями, швов нет.
  function drawDarkness(ctx, cam, scale) {
    if (!ctx || !ctx.canvas) return;

    var W = ctx.canvas.width;
    var H = ctx.canvas.height;
    if (!(W > 0) || !(H > 0)) return;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';

    var P = S.player;
    if (!on || !P || !isNum(P.x) || !isNum(P.y)) {
      // Фонарик выключен: весь мир чёрный.
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      return;
    }

    var k = isNum(scale) && scale > 0 ? scale : 1;
    var camX = cam && isNum(cam.x) ? cam.x : 0;
    var camY = cam && isNum(cam.y) ? cam.y : 0;

    // Центр света — центр спрайта игрока, с той же привязкой к целым пикселям мира, что и у спрайта.
    var cx = Math.round(P.x - camX) * k;
    var cy = Math.round(P.y - camY + LIGHT_OFFSET_Y) * k;
    var r = radius * k;

    // Квадрат вокруг света (целые пиксели холста).
    var x0 = Math.floor(cx - r);
    var x1 = Math.ceil(cx + r);
    var y0 = Math.floor(cy - r);
    var y1 = Math.ceil(cy + r);

    // Всё, что вне квадрата, — сплошная чернота: четыре полосы без перекрытий.
    var cy0 = Math.max(0, y0);
    var cy1 = Math.min(H, y1);
    if (cy0 > 0) ctx.fillRect(0, 0, W, cy0);                       // сверху
    if (cy1 < H) ctx.fillRect(0, cy1, W, H - cy1);                 // снизу
    if (cy1 > cy0) {
      if (x0 > 0) ctx.fillRect(0, cy0, Math.min(x0, W), cy1 - cy0);          // слева
      if (x1 < W) ctx.fillRect(Math.max(x1, 0), cy0, W - Math.max(x1, 0), cy1 - cy0);   // справа
    }

    // Внутри квадрата — радиальный градиент от света к темноте. Углы квадрата дальше радиуса:
    // за пределами внешней окружности градиент остаётся цвета последней точки, то есть чёрным.
    if (x1 > 0 && x0 < W && cy1 > cy0) {
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      for (var i = 0; i < FALLOFF.length; i++) {
        g.addColorStop(FALLOFF[i][0], 'rgba(0,0,0,' + FALLOFF[i][1] + ')');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }

    ctx.restore();
  }

  // ---- Свет комнат и светодиоды (этап 3.15) ----
  //
  // Темнота рисуется как раньше (drawDarkness). Если в кадре есть свет комнаты или светодиод, темнота рисуется в буфер того же
  // размера, из неё вырезаются освещённые места (destination-out), и буфер ложится на холст. Нет света — прежний путь без буфера.

  var ROOM_BASE = 0.70;          // доля темноты, снимаемая со всей комнаты при полном свете (остаётся ~30 %, у светильников светлее)
  var ROOM_LAMP = 0.30;          // добавка под каждым светильником
  var FADE_OUT = 0.18;           // сек: гашение
  var FLICKER_IN = 0.7;          // сек: включение с миганием ламп

  function isRect(r) { return r && isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h) && r.w > 0 && r.h > 0; }

  function addRoomLight(id, def) {
    if (typeof id !== 'string' || !isRect(def)) return false;
    var prev = roomLights[id];
    roomLights[id] = { def: def, on: prev ? prev.on : false, level: prev ? prev.level : 0, t: prev ? prev.t : 0 };
    return true;
  }

  function setRoomLight(id, value, instant) {
    var z = roomLights[id];
    if (!z) return false;
    var v = !!value;
    var changed = v !== z.on;
    z.on = v;
    if (instant) { z.level = v ? 1 : 0; z.t = v ? FLICKER_IN : 0; }
    else if (changed && v) z.t = 0;
    return changed;
  }

  function isRoomLightOn(id) { return !!(roomLights[id] && roomLights[id].on); }

  function setGlow(id, def) {
    if (typeof id !== 'string') return false;
    if (def && isNum(def.x) && isNum(def.y) && isNum(def.r) && def.r > 0) {
      glows[id] = { x: def.x, y: def.y, r: def.r, a: isNum(def.a) ? Math.min(1, Math.max(0, def.a)) : 0.6 };
    } else {
      delete glows[id];
    }
    return true;
  }

  // Мигание при включении: лампы «схватываются» не сразу. Детерминированно, без случайных чисел.
  function flickerLevel(t) {
    if (t >= FLICKER_IN) return 1;
    var p = t / FLICKER_IN;
    var seq = Math.sin(p * 41) + Math.sin(p * 17 + 1);
    return seq > 0.55 ? Math.min(1, 0.35 + p) : p * 0.18;
  }

  function tickRoomLights(dt) {
    if (!(dt > 0)) return;
    for (var id in roomLights) {
      var z = roomLights[id];
      if (z.on) {
        z.t += dt;
        z.level = flickerLevel(z.t);
      } else if (z.level > 0) {
        z.level = Math.max(0, z.level - dt / FADE_OUT);
      }
    }
  }

  // Освещена ли область светом комнаты: центр области внутри комнаты со светом (яркость ≥ 0,5).
  function isRoomLit(x, y, w, h) {
    if (!isNum(x) || !isNum(y)) return false;
    var cx = x + (isNum(w) && w > 0 ? w / 2 : 0);
    var cy = y + (isNum(h) && h > 0 ? h / 2 : 0);
    for (var id in roomLights) {
      var z = roomLights[id];
      var d = z.def;
      if (z.on && z.level >= 0.5 && cx >= d.x && cx <= d.x + d.w && cy >= d.y && cy <= d.y + d.h) return true;
    }
    return false;
  }

  function hasLights(cam, k, W, H) {
    var camX = cam && isNum(cam.x) ? cam.x : 0;
    var camY = cam && isNum(cam.y) ? cam.y : 0;
    var vx0 = camX, vy0 = camY, vx1 = camX + W / k, vy1 = camY + H / k;
    var id;
    for (id in roomLights) {
      var z = roomLights[id], d = z.def;
      if (z.level > 0.001 && d.x < vx1 && d.x + d.w > vx0 && d.y < vy1 && d.y + d.h > vy0) return true;
    }
    for (id in glows) {
      var g = glows[id];
      if (g.x + g.r > vx0 && g.x - g.r < vx1 && g.y + g.r > vy0 && g.y - g.r < vy1) return true;
    }
    return false;
  }

  function getBuffer(W, H) {
    if (!offCanvas) {
      try { offCanvas = document.createElement('canvas'); } catch (e) { return null; }
    }
    if (offCanvas.width !== W) offCanvas.width = W;
    if (offCanvas.height !== H) offCanvas.height = H;
    return offCanvas;
  }

  // Радиальное пятно света: alpha в центре → 0 на краю. mode — 'destination-out' (вырезание) или цвет для добавки.
  function spot(g, cx, cy, r, stops) {
    var gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = gr;
    g.fillRect(Math.floor(cx - r), Math.floor(cy - r), Math.ceil(r * 2) + 1, Math.ceil(r * 2) + 1);
  }

  function carve(o, cam, k) {
    var camX = cam && isNum(cam.x) ? cam.x : 0;
    var camY = cam && isNum(cam.y) ? cam.y : 0;
    var id, i;
    o.globalCompositeOperation = 'destination-out';

    for (id in roomLights) {
      var z = roomLights[id], d = z.def, lv = z.level;
      if (!(lv > 0.001)) continue;
      var x0 = Math.floor((d.x - camX) * k), y0 = Math.floor((d.y - camY) * k);
      var x1 = Math.ceil((d.x + d.w - camX) * k), y1 = Math.ceil((d.y + d.h - camY) * k);

      o.save();
      o.beginPath();
      o.rect(x0, y0, x1 - x0, y1 - y0);
      o.clip();
      o.fillStyle = 'rgba(0,0,0,' + (ROOM_BASE * lv).toFixed(3) + ')';
      o.fillRect(x0, y0, x1 - x0, y1 - y0);
      var lamps = d.lamps || [];
      for (i = 0; i < lamps.length; i++) {
        var L = lamps[i];
        spot(o, (L.x - camX) * k, (L.y - camY) * k, L.r * k, [
          [0, 'rgba(0,0,0,' + (ROOM_LAMP * lv).toFixed(3) + ')'],
          [0.55, 'rgba(0,0,0,' + (ROOM_LAMP * 0.5 * lv).toFixed(3) + ')'],
          [1, 'rgba(0,0,0,0)']
        ]);
      }
      o.restore();

      // Свет из дверных проёмов: мягко выходит наружу, не заходя в соседние стены.
      var sp = d.spills || [];
      for (i = 0; i < sp.length; i++) {
        var P = sp[i];
        o.save();
        o.beginPath();
        o.rect(Math.floor((P.x - camX) * k), Math.floor((P.y - camY) * k), Math.ceil(P.w * k), Math.ceil(P.h * k));
        o.clip();
        spot(o, (P.cx - camX) * k, (P.cy - camY) * k, P.r * k, [
          [0, 'rgba(0,0,0,' + (0.62 * lv).toFixed(3) + ')'],
          [1, 'rgba(0,0,0,0)']
        ]);
        o.restore();
      }
    }

    for (id in glows) {
      var gl = glows[id];
      spot(o, (gl.x - camX) * k, (gl.y - camY) * k, gl.r * k, [
        [0, 'rgba(0,0,0,' + gl.a.toFixed(3) + ')'],
        [1, 'rgba(0,0,0,0)']
      ]);
    }
    o.globalCompositeOperation = 'source-over';
  }

  // Тёплые пятна под лампами: чуть добавляют яркости поверх вырезанной темноты.
  function warm(ctx, cam, k) {
    var camX = cam && isNum(cam.x) ? cam.x : 0;
    var camY = cam && isNum(cam.y) ? cam.y : 0;
    for (var id in roomLights) {
      var z = roomLights[id], d = z.def;
      if (!(z.level > 0.001)) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(Math.floor((d.x - camX) * k), Math.floor((d.y - camY) * k), Math.ceil(d.w * k), Math.ceil(d.h * k));
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      var lamps = d.lamps || [];
      for (var i = 0; i < lamps.length; i++) {
        var L = lamps[i];
        spot(ctx, (L.x - camX) * k, (L.y - camY) * k, L.r * 0.62 * k, [
          [0, 'rgba(255,236,200,' + (0.11 * z.level).toFixed(3) + ')'],
          [1, 'rgba(255,236,200,0)']
        ]);
      }
      ctx.restore();
    }
  }

  function draw(ctx, cam, scale) {
    if (!ctx || !ctx.canvas) return;
    var W = ctx.canvas.width, H = ctx.canvas.height;
    var k = isNum(scale) && scale > 0 ? scale : 1;
    if (!(W > 0) || !(H > 0) || !hasLights(cam, k, W, H)) {
      drawDarkness(ctx, cam, scale);               // света комнат нет — прежний путь без буфера
      return;
    }
    var buf = getBuffer(W, H);
    var o = buf && buf.getContext('2d');
    if (!o) { drawDarkness(ctx, cam, scale); return; }

    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.globalAlpha = 1;
    o.clearRect(0, 0, W, H);
    drawDarkness(o, cam, scale);
    carve(o, cam, k);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(buf, 0, 0);
    warm(ctx, cam, k);
    ctx.restore();
  }

  // ---- Кнопка ----

  function el(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    return n;
  }

  // Значок фонарика (пиксельный, рисуется SVG): корпус, головка и три луча (лучи видны, когда свет включён).
  var ICON =
    '<svg class="sl-fl-btn__svg" viewBox="0 0 16 16" width="100%" height="100%" aria-hidden="true" focusable="false" shape-rendering="crispEdges">' +
      '<g class="sl-fl-btn__rays" fill="currentColor">' +
        '<rect x="7" y="0" width="2" height="2"/>' +
        '<rect x="2" y="1" width="2" height="2"/>' +
        '<rect x="12" y="1" width="2" height="2"/>' +
      '</g>' +
      '<g fill="currentColor">' +
        '<rect x="4" y="4" width="8" height="3"/>' +
        '<rect x="5" y="7" width="6" height="8"/>' +
      '</g>' +
      '<rect class="sl-fl-btn__sw" x="7" y="9" width="2" height="3"/>' +
    '</svg>';

  function releasePress() {
    if (pressId !== null && btn) {
      try {
        if (btn.hasPointerCapture && btn.hasPointerCapture(pressId)) btn.releasePointerCapture(pressId);
      } catch (e) { /* указатель уже не существует */ }
    }
    pressId = null;
    pressType = '';
    if (btn) btn.classList.remove('is-pressed');
  }

  // Касание кнопки: переключение один раз при нажатии, удержание повторов не даёт.
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();                            // без фокуса на кнопке и без «призрачных» событий мыши
    if (!isActive()) return;

    if (pressId !== null && e.pointerId !== pressId) {
      // Второй палец на кнопке игнорируем. Исключение — «зависший» указатель: у касания isPrimary === true
      // только когда других касаний нет, значит прежний палец оторван, а его pointerup потерян.
      var stale = e.pointerType === 'touch' && e.isPrimary === true && pressType === 'touch';
      if (!stale) return;
      releasePress();
    }
    if (pressId === e.pointerId) return;           // повторный down того же указателя

    pressId = e.pointerId;
    pressType = e.pointerType;
    btn.classList.add('is-pressed');
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* синтетические события */ }

    toggle();
    clickSound();
  }

  function onEnd(e) {
    if (pressId === null || e.pointerId !== pressId) return;
    releasePress();
  }

  function build() {
    if (btn) return true;
    if (!document.body) return false;

    btn = el('button', 'sl-fl-btn');
    btn.type = 'button';
    btn.id = 'sl-fl-btn';
    btn.tabIndex = -1;                             // клавиатурой кнопку не достать: управление только касаниями
    btn.style.touchAction = 'none';                // страховка для Android: без этого Chrome начнёт скролл и пришлёт pointercancel
    btn.innerHTML = ICON;

    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointerup', onEnd);
    btn.addEventListener('pointercancel', onEnd);
    btn.addEventListener('lostpointercapture', onEnd);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // Click не нужен (действие уже выполнено по pointerdown) и не должен срабатывать от клавиатуры.
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });

    // Индикатор заряда: полоска и проценты слева от кнопки. Касаний не принимает.
    var root = el('div', 'sl-fl-charge');
    root.id = 'sl-fl-charge';
    root.setAttribute('role', 'status');
    var bar = el('span', 'sl-fl-charge__bar');
    var fill = el('i', 'sl-fl-charge__fill');
    bar.appendChild(fill);
    var pct = el('span', 'sl-fl-charge__pct');
    root.appendChild(bar);
    root.appendChild(pct);
    meter = { root: root, fill: fill, pct: pct };

    document.body.appendChild(root);
    document.body.appendChild(btn);
    return true;
  }

  function wire() {
    if (wired) return;
    wired = true;
    // Если pointerup не дошёл (захват не удался, системный жест) — отпускаем кнопку сами.
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    window.addEventListener('blur', releasePress);
    window.addEventListener('pagehide', releasePress);
    window.addEventListener('orientationchange', releasePress);
    document.addEventListener('visibilitychange', releasePress);
  }

  function renderMeter() {
    var p = percent();
    if (p !== shownPct) {
      shownPct = p;
      try {
        window.dispatchEvent(new CustomEvent('sl:flashlight-charge', { detail: { charge: charge, percent: p } }));
      } catch (e) { /* необязательно */ }
    }
    if (!meter) return;
    meter.pct.textContent = p + '%';
    meter.fill.style.width = (charge / MAX_CHARGE * 100).toFixed(1) + '%';
    meter.root.classList.toggle('is-low', p <= LOW_CHARGE);
    meter.root.classList.toggle('is-empty', p <= 0);
    meter.root.setAttribute('aria-label', LABEL[lang()] + ': ' + p + '%');
  }

  function renderButton() {
    if (!btn) return;
    btn.classList.toggle('is-lit', on);
    btn.classList.toggle('is-empty', charge <= 0);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', LABEL[lang()]);
  }

  // ---- Жизненный цикл ----

  // Новая партия начинается с исходного состояния. Радиус и кнопка остаются.
  function reset() {
    releasePress();
    set(START_ON);
    setCharge(START_CHARGE);                       // новая партия — заряд снова 8 %
    renderMeter();
    renderButton();
  }

  // Приводит интерфейс в соответствие с состоянием игры. Вызывает SL.game при start / stop / pause / resume.
  function sync() {
    var running = isRunning();
    var active = isActive();

    if (running && !btn) {
      if (!build()) return;
      wire();
    }

    if (!running) {
      reset();                                     // игра остановлена: следующая партия — с выключенным фонариком
    } else if (!active) {
      releasePress();                              // пауза: нажатие сбрасывается, состояние фонарика сохраняется
    }

    if (btn) {
      btn.classList.toggle('is-on', active);       // кнопка и индикатор видны, только пока игра идёт и не на паузе
      btn.setAttribute('aria-hidden', active ? 'false' : 'true');
      if (meter) {
        meter.root.classList.toggle('is-on', active);
        meter.root.setAttribute('aria-hidden', active ? 'false' : 'true');
      }
      renderButton();
      renderMeter();
    }
    tryRegisterSave();
  }

  // ---- Батарейка (общая система предметов) ----

  // Действие «Использовать» для предмета 'battery'. Вызывает SL.inventory.use: при успехе предмет убирается из инвентаря.
  function useBattery() {
    if (charge >= MAX_CHARGE - 1e-6) return { ok: false, msg: MSG.full };       // батарейка не расходуется
    setCharge(MAX_CHARGE);
    var p = percent();
    return { ok: true, msg: { ru: 'Фонарик заряжен: ' + p + '%', en: 'Flashlight charged: ' + p + '%' } };
  }

  function tryRegisterUse() {
    if (S.items && typeof S.items.registerUse === 'function') S.items.registerUse('battery', useBattery);
  }

  // ---- Сохранения (этап 3.1) ----

  function getState() {
    return { charge: Math.round(charge * 100) / 100 };
  }

  function setState(d) {
    var c = d && typeof d === 'object' ? d.charge : undefined;
    setCharge(isNum(c) ? c : START_CHARGE);        // повреждённые данные — начальный заряд
  }

  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') {
      saveRegistered = !!S.save.register('flashlight', { get: getState, set: setState });
    }
  }

  S.flashlight = {
    isOn: function () { return on; },
    set: set,
    toggle: toggle,
    getRadius: function () { return radius; },
    setRadius: setRadius,
    isLit: isLit,
    MAX_CHARGE: MAX_CHARGE,
    getCharge: function () { return charge; },
    setCharge: setCharge,
    addCharge: addCharge,
    update: update,
    addRoomLight: addRoomLight,
    setRoomLight: setRoomLight,
    isRoomLightOn: isRoomLightOn,
    setGlow: setGlow,
    draw: draw,
    sync: sync,
    reset: reset
  };

  tryRegisterUse();
  tryRegisterSave();
})(window.SL = window.SL || {});
