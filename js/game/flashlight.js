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
  function draw(ctx, cam, scale) {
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
    draw: draw,
    sync: sync,
    reset: reset
  };

  tryRegisterUse();
  tryRegisterSave();
})(window.SL = window.SL || {});
