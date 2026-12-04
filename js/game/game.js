
 // SIGNAL LOST — игровой цикл, Canvas и камера.
 // Управляется через SL.game.start() / SL.game.stop().

(function () {
  'use strict';

  window.SL = window.SL || {};

  // ---- Настройки ----
  var CANVAS_ID = 'sl-game-canvas';
  var CANVAS_Z = 5;
  var MAX_DT = 0.05;

  var canvas = null;
  var ctx = null;
  var running = false;
  var paused = false;
  var rafId = 0;
  var token = 0;
  var lastTime = 0;
  var resizeHandler = null;
  var inputAutoPrev = null;

  var camera = {
    x: 0,
    y: 0
  };

  function syncPauseUi() {
    if (window.SL.pause && typeof window.SL.pause.sync === 'function') {
      window.SL.pause.sync();
    }
  }

  function resize() {
    if (!canvas) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);

    canvas.style.width = '100%';
    canvas.style.height = '100%';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function update(dt) {
    var S = window.SL;

    if (S.input && typeof S.input.update === 'function') {
      S.input.update(dt);
    }

    if (S.player && typeof S.player.update === 'function') {
      S.player.update(dt);
    }

    if (S.player && typeof S.player.followCamera === 'function') {
      S.player.followCamera(camera);
    }
  }

  function render() {
    if (!ctx || !canvas) return;

    var S = window.SL;

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (S.world && typeof S.world.render === 'function') {
      S.world.render(ctx, camera);
    }

    if (S.player && typeof S.player.render === 'function') {
      S.player.render(ctx, camera);
    }
  }

  function frame(ts, currentToken) {
    if (
      currentToken !== token ||
      !running ||
      paused
    ) {
      return;
    }

    if (!lastTime) lastTime = ts;

    var dt = Math.min((ts - lastTime) / 1000, MAX_DT);
    lastTime = ts;

    try {
      update(dt);
      render();
    } catch (error) {
      console.error('[SIGNAL LOST] Game loop error:', error);
      api.stop();
      return;
    }

    rafId = requestAnimationFrame(function (nextTs) {
      frame(nextTs, currentToken);
    });
  }

  function scheduleFrame() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    token++;

    var currentToken = token;

    rafId = requestAnimationFrame(function (ts) {
      frame(ts, currentToken);
    });
  }

  function start() {
    if (running) return true;

    var S = window.SL;

    if (!S.world || !S.player) {
      console.error('[SIGNAL LOST] Missing world or player module.');
      return false;
    }

    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = CANVAS_ID;
      canvas.style.position = 'fixed';
      canvas.style.inset = '0';
      canvas.style.zIndex = String(CANVAS_Z);
      canvas.style.pointerEvents = 'none';

      document.body.appendChild(canvas);
      ctx = canvas.getContext('2d');

      if (!ctx) {
        canvas.remove();
        canvas = null;
        return false;
      }
    }

    resize();

    if (!resizeHandler) {
      resizeHandler = resize;
      window.addEventListener('resize', resizeHandler);
    }

    if (S.input) {
      if ('autoUpdate' in S.input) {
        inputAutoPrev = S.input.autoUpdate;
        S.input.autoUpdate = false;
      }

      if (typeof S.input.enable === 'function') {
        S.input.enable();
      }
    }

    if (S.player && typeof S.player.snapCamera === 'function') {
      S.player.snapCamera(camera);
    }

    running = true;
    paused = false;
    lastTime = 0;

    scheduleFrame();
    syncPauseUi();

    return true;
  }

  function stop() {
    running = false;
    paused = false;

    token++;

    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    if (resizeHandler) {
      window.removeEventListener('resize', resizeHandler);
      resizeHandler = null;
    }

    if (window.SL.input) {
      if (typeof window.SL.input.disable === 'function') {
        window.SL.input.disable();
      }

      if (inputAutoPrev !== null) {
        window.SL.input.autoUpdate = inputAutoPrev;
        inputAutoPrev = null;
      }
    }

    if (canvas && canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }

    canvas = null;
    ctx = null;
    lastTime = 0;

    syncPauseUi();
  }

  function pause() {
    if (!running || paused) return;

    paused = true;
    lastTime = 0;

    token++;

    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    if (window.SL.input && typeof window.SL.input.disable === 'function') {
      window.SL.input.disable();
    }

    syncPauseUi();
  }

  function resume() {
    if (!running || !paused) return;

    paused = false;
    lastTime = 0;

    if (window.SL.input && typeof window.SL.input.enable === 'function') {
      window.SL.input.enable();
    }

    scheduleFrame();
    syncPauseUi();
  }

  function togglePause() {
    if (!running) return;

    if (paused) {
      resume();
    } else {
      pause();
    }
  }

  var api = {
    start: start,
    stop: stop,
    pause: pause,
    resume: resume,
    togglePause: togglePause,

    isPaused: function () {
      return paused;
    },

    isRunning: function () {
      return running;
    },

    getCanvas: function () {
      return canvas;
    },

    getCamera: function () {
      return camera;
    }
  };

  window.SL.game = api;
})();
