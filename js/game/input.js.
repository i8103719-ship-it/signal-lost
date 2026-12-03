/* SIGNAL LOST — подэтап 2.2: система управления.
   Виртуальный джойстик для Android (левый нижний угол) + клавиатура WASD / стрелки.
   Результат — вектор SL.input.vec = { x, y }, обе координаты от -1 до 1,
   длина вектора не больше 1 (диагональ нормализована), направление сглажено.
   Ось Y направлена вниз (как в Canvas): вверх = -1, вниз = +1.

   API:
     SL.input.vec          — сглаженный вектор движения (один и тот же объект, меняется на месте)
     SL.input.raw          — целевой (несглаженный) вектор; всегда актуален — обновляется сразу при любом событии ввода
     SL.input.joystick     — состояние джойстика { active, id, x, y } (только чтение)
     SL.input.enable()     — включить управление и показать джойстик
     SL.input.disable()    — выключить, сбросить и скрыть джойстик
     SL.input.reset()      — мгновенно обнулить весь ввод (клавиши, джойстик, вектор)
     SL.input.update(dt)   — шаг сглаживания, dt в секундах
     SL.input.autoUpdate   — true (по умолчанию): модуль сам вызывает update() через requestAnimationFrame;
                             false: собственный цикл останавливается, update(dt) вызывает игровой цикл
     SL.input.enabled / running / moving — состояние (только чтение)

   Сброс управления:
     pointerup, pointercancel, lostpointercapture — джойстик отпущен: ручка возвращается в центр,
       raw обнуляется сразу, vec плавно затухает до нуля (или до вектора клавиатуры);
     blur, visibilitychange, orientationchange, screen.orientation «change», pagehide, pageshow —
       мгновенный полный сброс: клавиши, джойстик, raw и vec = 0.

   Собственный requestAnimationFrame работает только когда enabled && autoUpdate.
   Запуск игры здесь не выполняется (этап 2.4): до SL.input.enable() джойстик скрыт,
   клавиши не перехватываются, цикл не запущен. Обычный скрипт, без ES-модулей. */
(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр, иначе получились бы два джойстика и двойные обработчики
  if (S.input && typeof S.input.enable === 'function' && typeof S.input.update === 'function') {
    if (window.console && console.warn) console.warn('SL.input уже подключён: повторная загрузка input.js пропущена');
    return;
  }

  const DEAD = 0.12;      // мёртвая зона джойстика (доля хода ручки)
  const TRAVEL = 0.62;    // ход ручки: доля радиуса основания
  const RATE_MOVE = 14;   // скорость сглаживания при разгоне и смене направления (1/с)
  const RATE_STOP = 20;   // скорость сглаживания при остановке (1/с)
  const EPS = 0.01;
  const MAX_DT = 0.05;    // защита от больших скачков времени

  // Физические клавиши (не зависят от раскладки) и запасной вариант по e.key
  const DIR = {
    KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1,
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1
  };
  const BY_KEY = {
    w: 'KeyW', 'ц': 'KeyW', a: 'KeyA', 'ф': 'KeyA', s: 'KeyS', 'ы': 'KeyS', d: 'KeyD', 'в': 'KeyD',
    arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight'
  };

  const vec = { x: 0, y: 0 };
  const raw = { x: 0, y: 0 };
  const pressed = new Set();
  const joy = { active: false, id: null, x: 0, y: 0 };

  let root = null;
  let joyType = '';       // pointerType указателя, который сейчас держит джойстик
  let enabled = false, inited = false, autoUpdate = true;
  let raf = 0, last = 0;

  /* ---------- вспомогательное ---------- */
  function codeOf(e) {
    if (DIR[e.code]) return e.code;
    return BY_KEY[String(e.key || '').toLowerCase()] || null;
  }
  function isEditable(t) {
    return !!(t && t.closest && t.closest('input,textarea,select,[contenteditable="true"]'));
  }
  function setKnob(px, py) {
    if (!root) return;
    root.style.setProperty('--slj-x', px.toFixed(1) + 'px');
    root.style.setProperty('--slj-y', py.toFixed(1) + 'px');
  }

  /* ---------- вектор движения ---------- */
  function keyVector(out) {
    const l = pressed.has('KeyA') || pressed.has('ArrowLeft');
    const r = pressed.has('KeyD') || pressed.has('ArrowRight');
    const u = pressed.has('KeyW') || pressed.has('ArrowUp');
    const d = pressed.has('KeyS') || pressed.has('ArrowDown');
    let x = (r ? 1 : 0) - (l ? 1 : 0);
    let y = (d ? 1 : 0) - (u ? 1 : 0);
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; } // диагональ не быстрее прямой
    out.x = x; out.y = y;
  }

  // Целевой вектор: джойстик важнее клавиатуры. Вызывается после КАЖДОГО изменения ввода,
  // поэтому SL.input.raw всегда соответствует текущему состоянию, а не состоянию прошлого кадра.
  function computeRaw() {
    if (joy.active && (joy.x || joy.y)) { raw.x = joy.x; raw.y = joy.y; }
    else keyVector(raw);
  }

  /* ---------- клавиатура ---------- */
  function onKeyDown(e) {
    if (!enabled) return;
    // При зажатом Meta/Cmd браузер может не прислать keyup — сбрасываем клавиши заранее
    if (e.metaKey) { pressed.clear(); computeRaw(); return; }
    if (e.ctrlKey || e.altKey || isEditable(e.target)) return;
    const c = codeOf(e);
    if (!c) return;
    e.preventDefault();
    pressed.add(c);
    computeRaw();
  }
  function onKeyUp(e) {
    const c = codeOf(e);
    if (!c) return;
    if (pressed.delete(c) && enabled) e.preventDefault();
    computeRaw();
  }

  /* ---------- джойстик ---------- */
  function updateFromPointer(e) {
    const r = root.getBoundingClientRect();
    const R = (r.width / 2) * TRAVEL;
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    let len = Math.hypot(dx, dy);
    if (len > R) { dx *= R / len; dy *= R / len; len = R; }
    setKnob(dx, dy);
    const n = R > 0 ? len / R : 0;
    if (!(n >= DEAD)) {                              // мёртвая зона (заодно защита от NaN)
      joy.x = 0; joy.y = 0;
    } else {
      const m = (n - DEAD) / (1 - DEAD);             // 0..1 после мёртвой зоны
      joy.x = (dx / len) * m;
      joy.y = (dy / len) * m;
    }
    computeRaw();
  }

  function releaseJoy() {
    if (joy.id !== null && root) {
      try {
        if (root.hasPointerCapture && root.hasPointerCapture(joy.id)) root.releasePointerCapture(joy.id);
      } catch (_) { /* указатель уже не существует */ }
    }
    joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
    joyType = '';
    if (root) root.classList.remove('is-active');
    setKnob(0, 0);
    computeRaw();
  }

  function onPointerDown(e) {
    if (!enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (joy.active && e.pointerId !== joy.id) {
      // Второй палец игнорируем. Исключение — «зависший» указатель: у касания isPrimary === true
      // только когда других касаний на экране нет. Значит, прежний палец уже оторван,
      // а его pointerup / pointercancel потерялись (системный жест, сбой браузера).
      const stale = e.pointerType === 'touch' && e.isPrimary === true && joyType === 'touch';
      if (!stale) return;
      releaseJoy();
    }
    e.preventDefault();
    joy.active = true;
    joy.id = e.pointerId;
    joyType = e.pointerType;
    try { root.setPointerCapture(e.pointerId); } catch (_) { /* синтетические события, старые браузеры */ }
    root.classList.add('is-active');
    updateFromPointer(e);
  }
  function onPointerMove(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    // Мышь: кнопку отпустили за пределами окна, pointerup не дошёл
    if (e.pointerType === 'mouse' && e.buttons === 0) { releaseJoy(); return; }
    updateFromPointer(e);
  }
  function onPointerEnd(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    releaseJoy(); // вектор плавно затухает до нуля (или до вектора клавиатуры)
  }

  /* ---------- сброс ---------- */
  function reset() {
    pressed.clear();
    releaseJoy();
    raw.x = raw.y = 0;
    vec.x = vec.y = 0;
    last = 0;
  }

  /* ---------- сглаживание ---------- */
  function update(dt) {
    dt = Math.max(0, Math.min(MAX_DT, +dt || 0));
    computeRaw();
    const stopping = Math.abs(raw.x) < EPS && Math.abs(raw.y) < EPS;
    const k = 1 - Math.exp(-(stopping ? RATE_STOP : RATE_MOVE) * dt);
    vec.x += (raw.x - vec.x) * k;
    vec.y += (raw.y - vec.y) * k;
    if (stopping) {
      if (Math.abs(vec.x) < EPS) vec.x = 0;
      if (Math.abs(vec.y) < EPS) vec.y = 0;
    } else if (Math.abs(raw.x - vec.x) < 0.002 && Math.abs(raw.y - vec.y) < 0.002) {
      vec.x = raw.x; vec.y = raw.y;
    }
    const m = Math.hypot(vec.x, vec.y);
    if (m > 1) { vec.x /= m; vec.y /= m; }
  }

  /* ---------- собственный цикл (только при enabled && autoUpdate) ---------- */
  function frame(t) {
    raf = 0;
    if (!enabled || !autoUpdate) return;       // цикл не перезапускается
    const dt = last ? (t - last) / 1000 : 0;
    last = t;
    update(dt);
    raf = requestAnimationFrame(frame);
  }
  function syncLoop() {
    const need = enabled && autoUpdate;
    if (need && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    else if (!need && raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* ---------- инициализация ---------- */
  function build() {
    if (root) return;
    root = document.createElement('div');
    root.id = 'sl-joy';
    root.className = 'sl-joy';
    root.setAttribute('aria-hidden', 'true');
    // Страховка для Android: без touch-action: none Chrome начнёт скроллить страницу и пришлёт pointercancel,
    // даже если game.css не загрузился или был переопределён
    root.style.touchAction = 'none';
    root.style.webkitTapHighlightColor = 'transparent';
    const knob = document.createElement('div');
    knob.className = 'sl-joy__knob';
    root.appendChild(knob);
    document.body.appendChild(root);
    if (enabled) root.classList.add('is-on');

    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('lostpointercapture', onPointerEnd);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // move/up/cancel на window: работают и при захвате указателя, и если захват не удался
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  }

  function init() {
    if (inited) return;
    inited = true;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    // Любая потеря контекста — мгновенный полный сброс, чтобы ввод не «залипал»
    window.addEventListener('blur', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener('pageshow', reset);
    window.addEventListener('orientationchange', reset);
    document.addEventListener('visibilitychange', reset);
    if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
      window.screen.orientation.addEventListener('change', reset);
    }
    if (document.body) build();
    else document.addEventListener('DOMContentLoaded', build, { once: true });
  }

  function enable() {
    init();
    enabled = true;
    if (root) root.classList.add('is-on');
    syncLoop();
  }

  function disable() {
    enabled = false;
    reset();
    if (root) root.classList.remove('is-on');
    syncLoop();
  }

  S.input = {
    vec, raw, joystick: joy,
    init, enable, disable, reset, update,
    get autoUpdate() { return autoUpdate; },
    set autoUpdate(v) { autoUpdate = !!v; syncLoop(); },
    get enabled() { return enabled; },
    get running() { return raf !== 0; },
    get moving() { return vec.x !== 0 || vec.y !== 0; }
  };

  // Подготовка: слушатели и DOM джойстика. Джойстик скрыт, цикл не запущен до SL.input.enable().
  init();
})(window.SL = window.SL || {});
