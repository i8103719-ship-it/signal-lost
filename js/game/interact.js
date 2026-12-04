// js/game/interact.js
// SIGNAL LOST — этап 3.2: универсальная система взаимодействия с объектами мира.
//
// Только сенсорное управление: экранная кнопка справа внизу + подсказка с названием действия.
// Клавиатуры и мыши модуль не слушает: кнопка срабатывает от касания (pointerdown), удержание повтор не вызывает.
// Модуль не создаёт предметов, инвентаря и заданий — только находит ближайший объект и вызывает его действие.
//
// Регистрация объекта:
//   SL.interact.register({
//     id:         'terminal-1',              // уникальная строка (повторная регистрация заменяет объект)
//     x, y, w, h,                            // прямоугольник объекта в мировых координатах (w, h необязательны: точка)
//     radius:     28,                        // дальность, px мира, от хитбокса игрока до края прямоугольника
//     label:      { ru: '…', en: '…' },      // название действия: строка, { ru, en } или function (ctx) → строка / { ru, en }
//     onInteract: function (ctx) { … },      // действие; вернуть false — «не получилось» (once не расходуется)
//     type:       'terminal',                // необязательная метка вида объекта (door, note, item, switch…)
//     priority:   0,                         // при близких объектах выигрывает больший приоритет
//     enabled:    true,                      // boolean или function (ctx) → boolean
//     once:       false,                     // true: после успешного действия объект больше не доступен (состояние сохраняется)
//     cooldown:   300                        // минимальная пауза между срабатываниями, мс
//   });
//   ctx = { id, type, object, player, say(text) }
//
// API:
//   SL.interact.register(def) / unregister(id) / has(id) / list()
//   SL.interact.getTarget()   — { id, type, label, distance } или null
//   SL.interact.trigger()     — выполнить действие текущего объекта (true — выполнено). Вызывает кнопка.
//   SL.interact.say(text, ms) — короткое сообщение сверху экрана (строка или { ru, en })
//   SL.interact.isUsed(id)    — расходован ли once-объект
//   SL.interact.isActive()    — игра идёт и не на паузе
//   Служебные (вызывает SL.game): update(dt), draw(ctx, cam), sync(), reset()
//   Событие window 'sl:interact-target' ({ detail: { id } }) — смена ближайшего объекта.
//
// Сохранения: расходованные once-объекты пишутся в секцию 'interact' (SL.save.register).
// Пока таких объектов нет, секция не пишется и формат сохранения не меняется.
// Стили — game.css, раздел «Этап 3.2». Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр (иначе две кнопки и двойные обработчики).
  if (S.interact && typeof S.interact.register === 'function') {
    if (window.console && console.warn) console.warn('SL.interact уже подключён: повторная загрузка interact.js пропущена');
    return;
  }

  // ---- Настройки ----
  var DEFAULT_RADIUS = 28;      // px мира
  var HYSTERESIS = 6;           // текущий объект теряется на этом расстоянии дальше радиуса (нет мерцания на границе)
  var SWITCH_GAIN = 6;          // другой объект перехватывает цель, только если ближе на столько px
  var DEFAULT_COOLDOWN = 300;   // мс
  var TOAST_MS = 2600;

  var LABEL_FALLBACK = { ru: 'Взаимодействовать', en: 'Interact' };
  var ARIA = { ru: 'Взаимодействие', en: 'Interact' };

  // ---- Состояние ----
  var objects = Object.create(null);   // id → объект
  var order = [];                      // id в порядке регистрации
  var used = Object.create(null);      // id → true: расходованные once-объекты
  var lastTrigger = Object.create(null);
  var target = null;
  var targetDist = 0;
  var shownLabel = null;               // текст, который сейчас показан в подсказке

  var ui = { root: null, hint: null, hintText: null, btn: null, toast: null };
  var pressId = null;                  // указатель, который держит кнопку
  var pressType = '';
  var toastTimer = 0;
  var wired = false;
  var saveRegistered = false;

  // ---- Вспомогательное ----

  function now() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function isNum(n) { return typeof n === 'number' && isFinite(n); }

  function lang() {
    try {
      return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru';
    } catch (e) {
      return 'ru';
    }
  }

  function pick(v) {
    if (v && typeof v === 'object') return v[lang()] || v.ru || v.en || '';
    return typeof v === 'string' ? v : '';
  }

  function isActive() {
    var g = S.game;
    return !!(g && typeof g.isRunning === 'function' && g.isRunning() &&
      !(typeof g.isPaused === 'function' && g.isPaused()));
  }

  // Игра запущена (в том числе на паузе).
  function isRunning() {
    var g = S.game;
    return !!(g && typeof g.isRunning === 'function' && g.isRunning());
  }

  function makeCtx(o) {
    return { id: o.id, type: o.type, object: o, player: S.player, say: say };
  }

  function labelOf(o) {
    var v = o.label;
    try {
      if (typeof v === 'function') v = v(makeCtx(o));
    } catch (e) {
      v = '';
    }
    return pick(v) || pick(LABEL_FALLBACK);
  }

  function isAvailable(o) {
    if (o.once && used[o.id]) return false;
    var en = o.enabled;
    if (typeof en === 'function') {
      try { return !!en(makeCtx(o)); } catch (e) { return false; }
    }
    return en !== false;
  }

  // Точка игрока для расстояния: центр хитбокса (область ног).
  function playerPoint() {
    var P = S.player;
    if (!P || typeof P.getHitbox !== 'function') return null;
    var h = P.getHitbox();
    if (!h || !isNum(h.x) || !isNum(h.y)) return null;
    return { x: h.x + h.w / 2, y: h.y + h.h / 2 };
  }

  // Расстояние от точки до ближайшего края прямоугольника (0 — точка внутри).
  function distTo(o, p) {
    var dx = Math.max(o.x - p.x, 0, p.x - (o.x + o.w));
    var dy = Math.max(o.y - p.y, 0, p.y - (o.y + o.h));
    return Math.sqrt(dx * dx + dy * dy);
  }

  // ---- Реестр ----

  function register(def) {
    if (!def || typeof def !== 'object') return false;
    var id = def.id;
    if (typeof id !== 'string' || !id || id === '__proto__') return false;
    if (!isNum(def.x) || !isNum(def.y)) return false;
    if (typeof def.onInteract !== 'function') return false;

    var o = {
      id: id,
      type: typeof def.type === 'string' ? def.type : '',
      x: def.x,
      y: def.y,
      w: isNum(def.w) && def.w > 0 ? def.w : 0,
      h: isNum(def.h) && def.h > 0 ? def.h : 0,
      radius: isNum(def.radius) && def.radius > 0 ? def.radius : DEFAULT_RADIUS,
      label: def.label,
      priority: isNum(def.priority) ? def.priority : 0,
      enabled: def.enabled === undefined ? true : def.enabled,
      once: !!def.once,
      cooldown: isNum(def.cooldown) && def.cooldown >= 0 ? def.cooldown : DEFAULT_COOLDOWN,
      onInteract: def.onInteract
    };

    if (!objects[id]) order.push(id);
    objects[id] = o;
    if (target && target.id === id) setTarget(null, 0);   // геометрия могла измениться — цель найдётся заново
    return true;
  }

  function unregister(id) {
    if (!objects[id]) return false;
    delete objects[id];
    delete lastTrigger[id];
    var i = order.indexOf(id);
    if (i >= 0) order.splice(i, 1);
    if (target && target.id === id) setTarget(null, 0);
    return true;
  }

  // ---- Поиск ближайшего объекта ----

  function setTarget(o, d) {
    targetDist = d;
    if (o === target) return;
    target = o;
    shownLabel = null;
    renderHint();
    try {
      window.dispatchEvent(new CustomEvent('sl:interact-target', { detail: { id: o ? o.id : null } }));
    } catch (e) { /* необязательно */ }
  }

  function findTarget() {
    var p = playerPoint();
    if (!p) { setTarget(null, 0); return; }

    var best = null, bestD = Infinity;
    var cur = target, curD = Infinity, curOk = false;

    for (var i = 0; i < order.length; i++) {
      var o = objects[order[i]];
      if (!o || !isAvailable(o)) continue;
      var d = distTo(o, p);
      var isCur = o === cur;
      if (d > o.radius + (isCur ? HYSTERESIS : 0)) continue;
      if (isCur) { curOk = true; curD = d; }
      if (!best || o.priority > best.priority || (o.priority === best.priority && d < bestD)) {
        best = o;
        bestD = d;
      }
    }

    // Липкость: текущий объект удерживается, пока другой не станет заметно ближе (или важнее).
    if (curOk && best !== cur && best.priority <= cur.priority && bestD > curD - SWITCH_GAIN) {
      best = cur;
      bestD = curD;
    }

    setTarget(best, best ? bestD : 0);
  }

  // ---- Действие ----

  function trigger() {
    if (!isActive()) return false;
    findTarget();                                  // позиция могла измениться с прошлого кадра
    var o = target;
    if (!o) return false;

    var t = now();
    var prev = lastTrigger[o.id];
    if (prev !== undefined && t - prev < o.cooldown) return false;
    lastTrigger[o.id] = t;

    var res;
    try {
      res = o.onInteract(makeCtx(o));
    } catch (err) {
      console.error('[SL.interact] Ошибка действия «' + o.id + '»:', err);
      return false;
    }
    if (res === false) return false;

    if (o.once) used[o.id] = true;
    findTarget();                                  // once-объект исчезает из подсказки сразу
    pulse();
    return true;
  }

  // ---- Кадр игры ----

  function update() {
    try {
      if (!isActive()) {
        if (target) setTarget(null, 0);
        return;
      }
      findTarget();
      if (target) renderHint();                    // название могло измениться (язык, состояние объекта)
    } catch (err) {
      console.error('[SL.interact] Ошибка обновления:', err);
    }
  }

  // Рамка вокруг ближайшего объекта (в мировых координатах, ctx уже масштабирован игрой).
  function draw(ctx, cam) {
    if (!target || !ctx || !isActive()) return;
    try {
      drawMarker(ctx, cam, target);
    } catch (err) {
      console.error('[SL.interact] Ошибка отрисовки:', err);   // подсветка не должна останавливать игровой цикл
      try { ctx.restore(); } catch (e) { /* состояние контекста не критично */ }
    }
  }

  function drawMarker(ctx, cam, o) {
    var cx = cam && isNum(cam.x) ? cam.x : 0;
    var cy = cam && isNum(cam.y) ? cam.y : 0;
    var a = 0.55 + 0.35 * Math.sin(now() / 160);

    ctx.save();
    ctx.fillStyle = 'rgba(255, 59, 48, ' + a.toFixed(2) + ')';

    if (o.w === 0 && o.h === 0) {
      // Точечный объект: маленький ромб.
      var px = Math.round(o.x - cx), py = Math.round(o.y - cy);
      ctx.fillRect(px - 1, py - 4, 2, 8);
      ctx.fillRect(px - 4, py - 1, 8, 2);
    } else {
      var x = Math.round(o.x - cx) - 3;
      var y = Math.round(o.y - cy) - 3;
      var w = Math.round(o.w) + 6;
      var h = Math.round(o.h) + 6;
      var L = Math.max(3, Math.min(8, Math.floor(w / 3), Math.floor(h / 3)));
      // Четыре угловых скобки толщиной 1 px мира.
      ctx.fillRect(x, y, L, 1);                    ctx.fillRect(x, y, 1, L);
      ctx.fillRect(x + w - L, y, L, 1);            ctx.fillRect(x + w - 1, y, 1, L);
      ctx.fillRect(x, y + h - 1, L, 1);            ctx.fillRect(x, y + h - L, 1, L);
      ctx.fillRect(x + w - L, y + h - 1, L, 1);    ctx.fillRect(x + w - 1, y + h - L, 1, L);
    }
    ctx.restore();
  }

  // ---- Интерфейс ----

  function el(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    return n;
  }

  function releasePress() {
    if (pressId !== null && ui.btn) {
      try {
        if (ui.btn.hasPointerCapture && ui.btn.hasPointerCapture(pressId)) ui.btn.releasePointerCapture(pressId);
      } catch (e) { /* указатель уже не существует */ }
    }
    pressId = null;
    pressType = '';
    if (ui.btn) ui.btn.classList.remove('is-pressed');
  }

  // Касание кнопки: действие срабатывает один раз при нажатии. Пока палец удерживается, повторов нет.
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
    ui.btn.classList.add('is-pressed');
    try { ui.btn.setPointerCapture(e.pointerId); } catch (err) { /* синтетические события */ }

    trigger();
  }

  function onEnd(e) {
    if (pressId === null || e.pointerId !== pressId) return;
    releasePress();
  }

  function build() {
    if (ui.root) return true;
    if (!document.body) return false;

    var root = el('div', 'sl-interact');
    root.id = 'sl-interact';
    root.setAttribute('aria-hidden', 'true');

    var hint = el('div', 'sl-interact__hint');
    var hintText = el('span', 'sl-interact__hint-text');
    hint.appendChild(hintText);

    var btn = el('button', 'sl-interact__btn');
    btn.type = 'button';
    btn.tabIndex = -1;                             // клавиатурой кнопку не достать: управление только касаниями
    btn.setAttribute('aria-disabled', 'true');
    btn.style.touchAction = 'none';                // страховка для Android: без этого Chrome начнёт скролл и пришлёт pointercancel
    btn.appendChild(el('span', 'sl-interact__icon'));

    root.appendChild(hint);
    root.appendChild(btn);

    var toast = el('div', 'sl-interact-toast');
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    ui.root = root;
    ui.hint = hint;
    ui.hintText = hintText;
    ui.btn = btn;
    ui.toast = toast;

    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointerup', onEnd);
    btn.addEventListener('pointercancel', onEnd);
    btn.addEventListener('lostpointercapture', onEnd);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // Click не нужен (действие уже выполнено по pointerdown) и не должен срабатывать от клавиатуры.
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });

    document.body.appendChild(root);
    document.body.appendChild(toast);
    return true;
  }

  function wire() {
    if (wired) return;
    wired = true;
    // Если pointerup не дошёл (захват не удался, системный жест) — отпускаем кнопку сами.
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    // Любая потеря контекста — сбрасываем нажатие, чтобы кнопка не «залипала».
    window.addEventListener('blur', releasePress);
    window.addEventListener('pagehide', releasePress);
    window.addEventListener('orientationchange', releasePress);
    document.addEventListener('visibilitychange', releasePress);
  }

  function renderHint() {
    if (!ui.root) return;
    var has = !!target;
    var text = has ? labelOf(target) : '';

    if (has && text !== shownLabel) {
      ui.hintText.textContent = text;
      shownLabel = text;
    } else if (!has) {
      shownLabel = null;                           // текст остаётся до конца анимации скрытия
    }
    ui.hint.classList.toggle('is-show', has);
    ui.btn.classList.toggle('is-ready', has);
    ui.btn.setAttribute('aria-disabled', has ? 'false' : 'true');
    ui.btn.setAttribute('aria-label', has ? text : ARIA[lang()]);
  }

  // Короткая вспышка кнопки при успешном действии.
  function pulse() {
    if (!ui.btn) return;
    ui.btn.classList.remove('is-pulse');
    void ui.btn.offsetWidth;                       // перезапуск CSS-анимации
    ui.btn.classList.add('is-pulse');
  }

  function say(text, ms) {
    if (!ui.toast || !isActive()) return false;
    var s = pick(text);
    if (!s) return false;
    ui.toast.textContent = s;
    ui.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, isNum(ms) && ms > 0 ? ms : TOAST_MS);
    return true;
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = 0;
    if (ui.toast) ui.toast.classList.remove('is-show');
  }

  // ---- Жизненный цикл ----

  // Полный сброс игровой части: цель, нажатие, сообщения, расходованные once-объекты.
  // Зарегистрированные объекты остаются — это содержимое мира, а не состояние партии.
  function reset() {
    releasePress();
    hideToast();
    used = Object.create(null);
    lastTrigger = Object.create(null);
    setTarget(null, 0);
  }

  // Приводит интерфейс в соответствие с состоянием игры. Вызывает SL.game при start / stop / pause / resume.
  function sync() {
    tryRegisterSave();
    var running = isRunning();
    var active = isActive();

    if (running && !ui.root) {
      if (!build()) return;
      wire();
    }

    if (!running) {
      reset();                                     // игра остановлена: новая партия начнётся с чистого состояния
    } else if (!active) {
      releasePress();                              // пауза: нажатие сбрасывается, цель найдётся заново после resume
      hideToast();
      setTarget(null, 0);
    }

    if (ui.root) {
      ui.root.classList.toggle('is-on', active);
      ui.root.setAttribute('aria-hidden', active ? 'false' : 'true');
    }
    renderHint();
  }

  // ---- Сохранения (этап 3.1) ----

  function getState() {
    var ids = [];
    for (var id in used) if (used[id]) ids.push(id);
    if (!ids.length) return undefined;             // нечего сохранять — секция в записи не появляется
    ids.sort();
    return { used: ids };
  }

  function setState(d) {
    used = Object.create(null);
    if (!d || typeof d !== 'object' || !Array.isArray(d.used)) return;
    for (var i = 0; i < d.used.length; i++) {
      var id = d.used[i];
      if (typeof id === 'string' && id && id !== '__proto__') used[id] = true;
    }
    if (isActive()) findTarget();
  }

  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') {
      saveRegistered = !!S.save.register('interact', { get: getState, set: setState });
    }
  }

  S.interact = {
    DEFAULT_RADIUS: DEFAULT_RADIUS,
    register: register,
    unregister: unregister,
    has: function (id) { return !!objects[id]; },
    list: function () { return order.slice(); },
    getTarget: function () {
      return target ? { id: target.id, type: target.type, label: labelOf(target), distance: targetDist } : null;
    },
    trigger: trigger,
    say: say,
    isUsed: function (id) { return !!used[id]; },
    isActive: isActive,
    update: update,
    draw: draw,
    sync: sync,
    reset: reset
  };

  tryRegisterSave();
})(window.SL = window.SL || {});
