// js/game/game.js
// SIGNAL LOST — игровой цикл, Canvas и камера.
// Управляется через SL.game.start() / SL.game.stop().
// Этап 2.5.1: пауза — SL.game.pause() / resume() / togglePause() / isPaused().
// Интерфейс паузы (кнопка PAUSE и панель) — js/game/pause.js, он только читает состояние отсюда.
// Этап 2.5.2: stop() полностью очищает игру (цикл, Canvas, игрок, камера, ввод) — после него возможен новый start().
// Этап 3.1: при паузе игра просит SL.save сделать автосохранение (сохранять в stop() нельзя: игрок там сбрасывается).
// Этап 3.2: система взаимодействия (js/game/interact.js) — update и draw в цикле, sync вместе с интерфейсом паузы.
// Этап 3.6: предметы на карте (js/game/item-pickups.js) рисуются между картой и игроком; инвентарь (js/game/items.js)
// сбрасывается в sync(), когда игра остановлена.
// Этап 3.8: фонарик (js/game/flashlight.js) — слой темноты рисуется последним поверх всего холста,
// кнопка фонарика синхронизируется вместе с интерфейсом паузы. Интерфейс (DOM) темнота не затрагивает.
// Этап 3.9: заряд фонарика расходуется в update() (flashlight.update(dt)); сам заряд, индикатор и батарейки — в flashlight.js.
// Этап 3.10: экран взлома шкафчика (js/game/lockpick-ui.js) открывается на паузе; его sync() вызывается вместе с остальными.

(function () {
  'use strict';

  window.SL = window.SL || {};

  // ---- Настройки ----
  var CANVAS_ID = 'sl-game-canvas';
  var CANVAS_Z = 5;           // выше #app (2) и .fx (1), ниже джойстика .sl-joy (6) и #rotate (9)
  var MAX_DPR = 2;            // ограничение плотности пикселей (производительность)
  var MAX_DT = 0.1;           // максимальный dt за кадр, сек
  var CAMERA_SMOOTH = 8;      // скорость сглаживания камеры (больше = жёстче)
  var ZOOM_BASE = 300;        // короткая сторона экрана (CSS px) на 1x масштаба
  var BG_COLOR = '#000';

  var state = {
    canvas: null,
    ctx: null,
    running: false,
    paused: false,          // игра идёт, но кадры не обновляются (этап 2.5.1)
    rafId: 0,
    token: 0,               // защита от дублирующихся циклов
    lastTime: 0,
    cssW: 0,
    cssH: 0,
    dpr: 1,
    zoom: 1,
    viewW: 0,               // размер видимой области в мировых единицах
    viewH: 0,
    camera: { x: 0, y: 0 }, // левый верхний угол камеры в мире
    resizeTimers: [],
    listenersOn: false,
    inputAutoPrev: true     // прежнее значение SL.input.autoUpdate
  };

  // ---- Canvas ----

  function ensureCanvas() {
    if (state.canvas) return;

    var c = document.createElement('canvas');
    c.id = CANVAS_ID;
    var s = c.style;
    s.position = 'fixed';
    s.left = '0';
    s.top = '0';
    s.zIndex = String(CANVAS_Z);
    s.background = BG_COLOR;
    s.display = 'block';
    s.pointerEvents = 'none';   // касания уходят джойстику
    s.touchAction = 'none';
    s.userSelect = 'none';
    s.webkitUserSelect = 'none';
    s.imageRendering = 'pixelated';

    state.canvas = c;
    state.ctx = c.getContext('2d');
  }

  function attachCanvas() {
    if (!state.canvas.parentNode) document.body.appendChild(state.canvas);
  }

  function detachCanvas() {
    if (state.canvas && state.canvas.parentNode) {
      state.canvas.parentNode.removeChild(state.canvas);
    }
  }

  // Полное удаление холста: из DOM и из памяти. Нулевой размер сразу освобождает буфер пикселей (важно на Android).
  function destroyCanvas() {
    detachCanvas();
    if (state.canvas) {
      state.canvas.width = 0;
      state.canvas.height = 0;
    }
    state.canvas = null;
    state.ctx = null;
  }

  // ---- Размер и масштаб ----

  function resize() {
    if (!state.canvas) return;

    var w = Math.max(1, Math.round(window.innerWidth));
    var h = Math.max(1, Math.round(window.innerHeight));
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

    state.cssW = w;
    state.cssH = h;
    state.dpr = dpr;

    state.canvas.style.width = w + 'px';
    state.canvas.style.height = h + 'px';
    state.canvas.width = Math.round(w * dpr);
    state.canvas.height = Math.round(h * dpr);

    // Целочисленный зум сохраняет чёткость пиксель-арта.
    state.zoom = Math.max(1, Math.round(Math.min(w, h) / ZOOM_BASE));
    state.viewW = w / state.zoom;
    state.viewH = h / state.zoom;

    // Пересчитать камеру под новые размеры.
    var p = clampCamera(state.camera.x, state.camera.y);
    state.camera.x = p.x;
    state.camera.y = p.y;

    // Смена размера очищает холст. Во время паузы цикла нет — перерисовываем замороженный кадр сами.
    if (state.running && state.paused) {
      try {
        render();
      } catch (err) {
        console.error('[SL.game] Ошибка перерисовки на паузе:', err);
      }
    }
  }

  function scheduleResize() {
    resize();
    // После смены ориентации размеры окна на мобильных обновляются с задержкой.
    clearResizeTimers();
    state.resizeTimers.push(setTimeout(resize, 120));
    state.resizeTimers.push(setTimeout(resize, 350));
  }

  function clearResizeTimers() {
    for (var i = 0; i < state.resizeTimers.length; i++) clearTimeout(state.resizeTimers[i]);
    state.resizeTimers.length = 0;
  }

  function onVisibilityChange() {
    // Сбросить время, чтобы после возврата на вкладку не было скачка dt.
    state.lastTime = 0;
  }

  function addListeners() {
    if (state.listenersOn) return;
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', scheduleResize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    state.listenersOn = true;
  }

  function removeListeners() {
    if (!state.listenersOn) return;
    window.removeEventListener('resize', scheduleResize);
    window.removeEventListener('orientationchange', scheduleResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    state.listenersOn = false;
    clearResizeTimers();
  }

  // ---- Камера ----

  // Ограничение камеры размерами карты. Если карта меньше экрана — центрируем.
  function clampCamera(x, y) {
    var world = window.SL.world;
    var maxX = world.width - state.viewW;
    var maxY = world.height - state.viewH;

    return {
      x: maxX <= 0 ? maxX / 2 : Math.min(Math.max(x, 0), maxX),
      y: maxY <= 0 ? maxY / 2 : Math.min(Math.max(y, 0), maxY)
    };
  }

  function cameraTarget() {
    var p = window.SL.player;
    return clampCamera(p.x - state.viewW / 2, p.y - state.viewH / 2);
  }

  function snapCamera() {
    var t = cameraTarget();
    state.camera.x = t.x;
    state.camera.y = t.y;
  }

  function followCamera(dt) {
    var t = cameraTarget();
    // Сглаживание, не зависящее от частоты кадров.
    var k = 1 - Math.exp(-CAMERA_SMOOTH * dt);
    state.camera.x += (t.x - state.camera.x) * k;
    state.camera.y += (t.y - state.camera.y) * k;
  }

  // ---- Обновление и отрисовка ----

  function update(dt) {
    var input = window.SL.input;
    // Собственный цикл input.js отключён на время игры: сглаживание ввода считаем здесь,
    // один раз за кадр, перед движением персонажа.
    if (input && typeof input.update === 'function') input.update(dt);

    window.SL.player.update(dt);
    followCamera(dt);

    // Этап 3.9: расход заряда фонарика. Идёт только в игровом цикле — на паузе цикла нет, заряд не убывает.
    var flashlight = window.SL.flashlight;
    if (flashlight && typeof flashlight.update === 'function') flashlight.update(dt);

    // Этап 3.2: ближайший объект для взаимодействия ищется после движения игрока (ошибки гасятся внутри модуля).
    var interact = window.SL.interact;
    if (interact && typeof interact.update === 'function') interact.update(dt);
  }

  function render() {
    var ctx = state.ctx;
    var canvas = state.canvas;

    // Очистка всего холста (в т.ч. за пределами карты).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Масштаб: плотность пикселей * зум. Размер холста сбрасывает состояние контекста,
    // поэтому сглаживание отключаем каждый кадр.
    var scale = state.dpr * state.zoom;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // Камера, округлённая до целых — карта и персонаж не «дрожат».
    var cam = {
      x: Math.round(state.camera.x),
      y: Math.round(state.camera.y)
    };

    window.SL.world.draw(ctx, cam);

    // Этап 3.6: предметы на полу — над картой, под игроком (ошибки гасятся, цикл не страдает).
    var pickups = window.SL.pickups;
    if (pickups && typeof pickups.draw === 'function') {
      try {
        pickups.draw(ctx, cam);
      } catch (err) {
        console.error('[SL.game] Ошибка отрисовки предметов:', err);
        try { ctx.restore(); } catch (e) { /* состояние контекста не критично */ }
      }
    }

    // Этап 3.15: рубильник на стене Центрального поста (js/game/power-switch.js) — над картой, под игроком.
    var powerSwitch = window.SL.powerSwitch;
    if (powerSwitch && typeof powerSwitch.draw === 'function') {
      try {
        powerSwitch.draw(ctx, cam);
      } catch (err) {
        console.error('[SL.game] Ошибка отрисовки рубильника:', err);
        try { ctx.restore(); } catch (e) { /* состояние контекста не критично */ }
      }
    }

    window.SL.player.draw(ctx, cam);

    var interact = window.SL.interact;
    if (interact && typeof interact.draw === 'function') interact.draw(ctx, cam);

    // Этап 3.8: темнота и свет фонарика — последний слой холста (ошибки гасятся, цикл не страдает).
    var flashlight = window.SL.flashlight;
    if (flashlight && typeof flashlight.draw === 'function') {
      try {
        flashlight.draw(ctx, cam, scale);
      } catch (err) {
        console.error('[SL.game] Ошибка отрисовки фонарика:', err);
        try { ctx.restore(); } catch (e) { /* состояние контекста не критично */ }
      }
    }
  }

  function frame(ts, token) {
    // Устаревший или остановленный цикл сам завершается.
    if (token !== state.token || !state.running || state.paused) return;

    var dt = state.lastTime ? (ts - state.lastTime) / 1000 : 0;
    state.lastTime = ts;
    if (dt > MAX_DT) dt = MAX_DT;
    if (dt < 0) dt = 0;

    try {
      update(dt);
      render();
    } catch (err) {
      console.error('[SL.game] Ошибка в игровом цикле:', err);
      api.stop();
      return;
    }

    state.rafId = requestAnimationFrame(function (t) {
      frame(t, token);
    });
  }

  // ---- Пауза ----

  // Сообщить интерфейсу паузы (кнопка и панель) о смене состояния.
  function syncPauseUi() {
    var P = window.SL.pause;
    if (P && typeof P.sync === 'function') {
      try {
        P.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка интерфейса паузы:', err);
      }
    }

    // Этап 3.2: кнопка взаимодействия показывается и скрывается вместе с игрой (start / stop / pause / resume).
    var I = window.SL.interact;
    if (I && typeof I.sync === 'function') {
      try {
        I.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка интерфейса взаимодействия:', err);
      }
    }

    // Этап 3.8: кнопка фонарика показывается и скрывается вместе с игрой; при остановке фонарик выключается.
    var F = window.SL.flashlight;
    if (F && typeof F.sync === 'function') {
      try {
        F.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка интерфейса фонарика:', err);
      }
    }

    // Этап 3.15: рубильник — при остановке игры возвращается в положение ВЫКЛ.
    var PS = window.SL.powerSwitch;
    if (PS && typeof PS.sync === 'function') {
      try {
        PS.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка рубильника:', err);
      }
    }

    // Этап 3.10: экран взлома закрывается, если игру остановили или возобновили снаружи.
    var L = window.SL.lockpick;
    if (L && typeof L.sync === 'function') {
      try {
        L.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка экрана взлома:', err);
      }
    }

    // Мини-игра «Стабилизация напряжения» (js/game/voltage-ui.js): экран закрывается, если игру остановили или возобновили снаружи.
    var VT = window.SL.voltage;
    if (VT && typeof VT.sync === 'function') {
      try {
        VT.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка экрана напряжения:', err);
      }
    }

    // Пульт генератора (js/game/generator-ui.js): экран закрывается, если игру остановили или возобновили снаружи.
    var GN = window.SL.generator;
    if (GN && typeof GN.sync === 'function') {
      try {
        GN.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка пульта генератора:', err);
      }
    }

    // Неисправный электрощиток (js/game/fusebox-ui.js): экран закрывается, если игру остановили или возобновили снаружи.
    var FB = window.SL.fusebox;
    if (FB && typeof FB.sync === 'function') {
      try {
        FB.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка экрана щитка:', err);
      }
    }

    // Этап 3.6: инвентарь очищается при остановке игры (новая партия — пустой инвентарь).
    var V = window.SL.inventory;
    if (V && typeof V.sync === 'function') {
      try {
        V.sync();
      } catch (err) {
        console.error('[SL.game] Ошибка инвентаря:', err);
      }
    }
  }

  // Автосохранение (этап 3.1). Ошибка сохранения не должна ломать игру.
  function autosave(reason) {
    var V = window.SL.save;
    if (V && typeof V.autosave === 'function') {
      try {
        V.autosave(reason);
      } catch (err) {
        console.error('[SL.game] Ошибка автосохранения:', err);
      }
    }
  }

  // Запланировать следующий кадр. Единственное место, где цикл (пере)запускается после паузы.
  function scheduleFrame() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    state.token += 1;
    var token = state.token;
    state.rafId = requestAnimationFrame(function (t) {
      frame(t, token);
    });
  }

  // ---- Публичный API ----

  var api = {
    // Запуск игры. Повторный вызов во время работы игнорируется.
    start: function () {
      if (state.running) return true;

      var SL = window.SL;
      if (!SL.world || !SL.player) {
        console.error('[SL.game] Не найдены SL.world или SL.player — запуск отменён.');
        return false;
      }

      // На случай «висящего» кадра от прежнего цикла.
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }

      ensureCanvas();
      attachCanvas();
      resize();
      addListeners();

      // Игрок получает стартовую позицию при первом update(): без этого камера «прилипала» к (0, 0)
      // и плавно ехала к игроку. update(0) только размещает игрока и сразу выходит (dt не больше 0).
      if (typeof SL.player.update === 'function') SL.player.update(0);
      snapCamera();

      if (SL.input) {
        // Цикл обновления ввода ведёт игра: два параллельных requestAnimationFrame не нужны.
        state.inputAutoPrev = SL.input.autoUpdate !== false;
        SL.input.autoUpdate = false;
        if (typeof SL.input.enable === 'function') SL.input.enable();
      }

      state.running = true;
      state.paused = false;
      state.lastTime = 0;
      state.token += 1;

      var token = state.token;
      state.rafId = requestAnimationFrame(function (t) {
        frame(t, token);
      });

      syncPauseUi();
      return true;
    },

    // Остановка игры: цикл, джойстик, слушатели и Canvas.
    stop: function () {
      var wasRunning = state.running;

      state.running = false;
      state.paused = false;
      state.token += 1;           // делает любой запланированный кадр недействительным

      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }

      removeListeners();

      var input = window.SL.input;
      if (wasRunning && input) {
        if (typeof input.disable === 'function') input.disable();
        input.autoUpdate = state.inputAutoPrev;   // вернуть прежний режим ввода
      }

      // Этап 2.5.2: полная очистка. Canvas убирается из DOM и освобождается (следующий start() создаст новый),
      // игрок и камера возвращаются в исходное состояние — новая игра не наследует старую.
      destroyCanvas();
      state.lastTime = 0;
      state.camera.x = 0;
      state.camera.y = 0;
      var player = window.SL.player;
      if (player && typeof player.reset === 'function') player.reset();

      syncPauseUi();
    },

    // Пауза: цикл останавливается целиком (ни update, ни render), кадр на экране замирает.
    // Джойстик скрывается и отключается, ввод сбрасывается. Состояние игры не теряется.
    pause: function () {
      if (!state.running || state.paused) return false;

      state.paused = true;
      state.token += 1;           // запланированный кадр станет недействительным
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      state.lastTime = 0;

      var input = window.SL.input;
      if (input && typeof input.disable === 'function') input.disable();   // скрыть джойстик, сбросить ввод

      syncPauseUi();
      autosave('pause');          // этап 3.1: пауза — безопасная точка для сохранения
      return true;
    },

    // Продолжение с того же места: первый кадр идёт с dt = 0, поэтому скачка нет.
    resume: function () {
      if (!state.running || !state.paused) return false;

      state.paused = false;
      state.lastTime = 0;

      var input = window.SL.input;
      if (input && typeof input.enable === 'function') input.enable();     // autoUpdate остаётся false — ввод ведёт игра

      scheduleFrame();
      syncPauseUi();
      return true;
    },

    togglePause: function () {
      if (!state.running) return false;
      return state.paused ? api.resume() : api.pause();
    },

    isPaused: function () {
      return state.running && state.paused;
    },

    isRunning: function () {
      return state.running;
    },

    getCanvas: function () {
      return state.canvas;
    },

    // Копия текущей камеры (для отладки и будущих систем).
    getCamera: function () {
      return { x: state.camera.x, y: state.camera.y };
    }
  };

  window.SL.game = api;
})();
