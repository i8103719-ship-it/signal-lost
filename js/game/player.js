// js/game/player.js
// SIGNAL LOST — игрок: движение, коллизии, анимация ходьбы.
// Без игрового цикла и карты. Использует SL.input.vec, SL.world, SL.playerSprite.

(function () {
  'use strict';

  window.SL = window.SL || {};

  // ---- Настройки ----
  var SPRITE_SIZE = 32;
  var SPEED = 90;            // пикселей в секунду
  var DEADZONE = 0.12;       // мёртвая зона джойстика
  var WALK_FPS = 8;          // скорость анимации ходьбы
  var WALK_FRAMES = 4;       // число кадров ходьбы в спрайте
  var IDLE_FRAME = 0;        // кадр в покое
  var MAX_DT = 0.05;         // ограничение dt (защита от больших скачков)
  var MAX_STEP = 4;          // максимальный сдвиг за один подшаг, px

  // Значения направления для SL.playerSprite.draw.
  // Если спрайт ожидает другие значения (например, числа) — поменяйте здесь.
  var DIR = { up: 'up', down: 'down', left: 'left', right: 'right' };

  // Хитбокс относительно центра спрайта (область ног).
  var HB = { x: -8, y: 2, w: 16, h: 12 };

  function overlaps(px, py, c) {
    var l = px + HB.x;
    var t = py + HB.y;
    return l < c.x + c.w && l + HB.w > c.x && t < c.y + c.h && t + HB.h > c.y;
  }

  function getColliders() {
    var w = window.SL.world;
    if (!w) return [];
    if (w.colliders) return w.colliders;
    return (w.walls || []).concat(w.obstacles || []);
  }

  function clampToBounds(p) {
    var w = window.SL.world;
    if (!w || !w.bounds) return;
    var b = w.bounds;
    var minX = b.x - HB.x;
    var maxX = b.x + b.w - HB.x - HB.w;
    var minY = b.y - HB.y;
    var maxY = b.y + b.h - HB.y - HB.h;
    if (p.x < minX) p.x = minX;
    if (p.x > maxX) p.x = maxX;
    if (p.y < minY) p.y = minY;
    if (p.y > maxY) p.y = maxY;
  }

  var player = {
    // Центр спрайта в мировых координатах.
    x: 0,
    y: 0,
    speed: SPEED,
    dir: DIR.down,
    frame: IDLE_FRAME,
    moving: false,

    _animTime: 0,
    _placed: false,

    // Хитбокс в мировых координатах (для будущих проверок: враги, предметы).
    getHitbox: function () {
      return { x: this.x + HB.x, y: this.y + HB.y, w: HB.w, h: HB.h };
    },

    // Установить позицию вручную.
    setPosition: function (x, y) {
      this.x = x;
      this.y = y;
      this._placed = true;
    },

    // Сброс к состоянию «до первого запуска» (этап 2.5.2). Его вызывает SL.game.stop():
    // следующая новая игра снова начнётся на стартовой позиции, а не там, где игрок вышел в меню.
    reset: function () {
      this.x = 0;
      this.y = 0;
      this.dir = DIR.down;
      this.frame = IDLE_FRAME;
      this.moving = false;
      this._animTime = 0;
      this._placed = false;      // update() заново вызовет _spawn()
    },

    // ---- Сохранения (этап 3.1). Используются SL.save; на движение и отрисовку не влияют. ----

    // Можно ли поставить игрока в (x, y): числа, внутри комнаты, хитбокс не заходит в стены и препятствия.
    // Допуск 0.01 px: позиция вплотную к стене после записи в JSON не должна считаться «внутри» стены.
    isPositionValid: function (x, y) {
      if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return false;
      var E = 0.01;
      var w = window.SL.world;
      if (w && w.bounds) {
        var b = w.bounds;
        if (x < b.x - HB.x - E || x > b.x + b.w - HB.x - HB.w + E) return false;
        if (y < b.y - HB.y - E || y > b.y + b.h - HB.y - HB.h + E) return false;
      }
      var cols = getColliders();
      var l = x + HB.x;
      var t = y + HB.y;
      for (var i = 0; i < cols.length; i++) {
        var c = cols[i];
        if (l + E < c.x + c.w && l + HB.w - E > c.x && t + E < c.y + c.h && t + HB.h - E > c.y) return false;
      }
      return true;
    },

    // Состояние для сохранения. null — игрок ещё не размещён в мире (сохранять нечего).
    getState: function () {
      if (!this._placed || !isFinite(this.x) || !isFinite(this.y)) return null;
      return { x: this.x, y: this.y, dir: this.dir };
    },

    // Восстановить позицию и направление. false — данные некорректны, игрок не изменён.
    setState: function (s) {
      if (!s || typeof s !== 'object') return false;
      var d = s.dir;
      if (d !== DIR.up && d !== DIR.down && d !== DIR.left && d !== DIR.right) return false;
      if (!this.isPositionValid(s.x, s.y)) return false;
      this.x = s.x;
      this.y = s.y;
      this.dir = d;
      this.frame = IDLE_FRAME;
      this.moving = false;
      this._animTime = 0;
      this._placed = true;       // update() не будет ставить игрока на стартовую позицию
      return true;
    },

    // Начальная позиция: центр комнаты, при занятости — ближайшая свободная.
    _spawn: function () {
      var w = window.SL.world;
      if (!w) return;
      var b = w.bounds || { x: 0, y: 0, w: w.width || 0, h: w.height || 0 };
      var cx = b.x + b.w / 2;
      var cy = b.y + b.h / 2;
      // Этап 3.5.1: карта больше прежней, старт остаётся в прежней комнате (world.spawn).
      if (w.spawn && isFinite(w.spawn.x) && isFinite(w.spawn.y)) {
        cx = w.spawn.x;
        cy = w.spawn.y;
      }
      var cols = getColliders();

      function free(x, y) {
        for (var i = 0; i < cols.length; i++) {
          if (overlaps(x, y, cols[i])) return false;
        }
        return true;
      }

      this.x = cx;
      this.y = cy;
      if (!free(cx, cy)) {
        for (var r = 16; r < 400; r += 16) {
          for (var a = 0; a < 16; a++) {
            var ang = (a / 16) * Math.PI * 2;
            var tx = cx + Math.cos(ang) * r;
            var ty = cy + Math.sin(ang) * r;
            if (free(tx, ty)) {
              this.x = tx;
              this.y = ty;
              this._placed = true;
              return;
            }
          }
        }
      }
      this._placed = true;
    },

    // Сдвиг по одной оси с остановкой у ближайшего препятствия.
    _moveAxis: function (dx, dy, cols) {
      if (dx !== 0) {
        this.x += dx;
        for (var i = 0; i < cols.length; i++) {
          var c = cols[i];
          if (overlaps(this.x, this.y, c)) {
            if (dx > 0) this.x = c.x - HB.x - HB.w;
            else this.x = c.x + c.w - HB.x;
          }
        }
      }
      if (dy !== 0) {
        this.y += dy;
        for (var j = 0; j < cols.length; j++) {
          var d = cols[j];
          if (overlaps(this.x, this.y, d)) {
            if (dy > 0) this.y = d.y - HB.y - HB.h;
            else this.y = d.y + d.h - HB.y;
          }
        }
      }
    },

    update: function (dt) {
      if (!this._placed) this._spawn();

      if (!(dt > 0)) return;
      if (dt > MAX_DT) dt = MAX_DT;

      // Вектор ввода.
      var v = (window.SL.input && window.SL.input.vec) || null;
      var vx = v && isFinite(v.x) ? v.x : 0;
      var vy = v && isFinite(v.y) ? v.y : 0;

      var len = Math.sqrt(vx * vx + vy * vy);
      if (len < DEADZONE) {
        vx = 0;
        vy = 0;
        len = 0;
      } else if (len > 1) {
        // Нормализация: диагональ не быстрее прямого движения.
        vx /= len;
        vy /= len;
      }

      this.moving = len > 0;

      if (this.moving) {
        // Направление спрайта — по преобладающей оси.
        if (Math.abs(vx) > Math.abs(vy)) {
          this.dir = vx > 0 ? DIR.right : DIR.left;
        } else {
          this.dir = vy > 0 ? DIR.down : DIR.up;
        }

        // Движение подшагами с раздельной проверкой осей.
        var cols = getColliders();
        var dist = Math.sqrt(vx * vx + vy * vy) * this.speed * dt;
        var steps = Math.max(1, Math.ceil(dist / MAX_STEP));
        var sx = (vx * this.speed * dt) / steps;
        var sy = (vy * this.speed * dt) / steps;

        for (var s = 0; s < steps; s++) {
          this._moveAxis(sx, 0, cols);
          this._moveAxis(0, sy, cols);
        }
        clampToBounds(this);

        // Анимация ходьбы.
        this._animTime += dt;
        this.frame = Math.floor(this._animTime * WALK_FPS) % WALK_FRAMES;
      } else {
        this._animTime = 0;
        this.frame = IDLE_FRAME;
      }
    },

    // camera — необязательный объект { x, y }: смещение мира на экране.
    draw: function (ctx, camera) {
      if (!ctx) return;

      var camX = camera && isFinite(camera.x) ? camera.x : 0;
      var camY = camera && isFinite(camera.y) ? camera.y : 0;

      var sx = Math.round(this.x - camX - SPRITE_SIZE / 2);
      var sy = Math.round(this.y - camY - SPRITE_SIZE / 2);

      // Простая тень под ногами.
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(Math.round(this.x - camX - 8), Math.round(this.y - camY + 10), 16, 4);
      ctx.restore();

      var sprite = window.SL.playerSprite;
      if (sprite && typeof sprite.draw === 'function') {
        sprite.draw(ctx, this.dir, this.frame, sx, sy);
      }
    }
  };

  window.SL.player = player;
})();
