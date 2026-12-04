from pathlib import Path

content = r"""// js/game/world.js
// SIGNAL LOST — SECTOR 09: игровая карта (вид сверху).
// Данные карты и отрисовка. Без персонажа и игрового цикла.

(function () {
  'use strict';

  window.SL = window.SL || {};

  var TILE = 16;
  var COLS = 60;
  var ROWS = 40;
  var WALL = 32;

  var WIDTH = COLS * TILE;
  var HEIGHT = ROWS * TILE;

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var walls = [
    { id: 'wall-top',    x: 0,             y: 0,              w: WIDTH, h: WALL },
    { id: 'wall-bottom', x: 0,             y: HEIGHT - WALL,  w: WIDTH, h: WALL },
    { id: 'wall-left',   x: 0,             y: WALL,           w: WALL,  h: HEIGHT - WALL * 2 },
    { id: 'wall-right',  x: WIDTH - WALL,  y: WALL,           w: WALL,  h: HEIGHT - WALL * 2 }
  ];

  var obstacles = [
    { id: 'crate-a',    x: 128, y: 96,  w: 64,  h: 64,  type: 'crate' },
    { id: 'crate-b',    x: 208, y: 112, w: 32,  h: 32,  type: 'crate' },
    { id: 'console',    x: 400, y: 64,  w: 160, h: 32,  type: 'console' },
    { id: 'pillar-a',   x: 320, y: 256, w: 48,  h: 48,  type: 'pillar' },
    { id: 'pillar-b',   x: 624, y: 256, w: 48,  h: 48,  type: 'pillar' },
    { id: 'generator',  x: 736, y: 112, w: 112, h: 80,  type: 'machine' },
    { id: 'barrier',    x: 96,  y: 352, w: 192, h: 32,  type: 'barrier' },
    { id: 'lockers',    x: 480, y: 480, w: 160, h: 48,  type: 'lockers' },
    { id: 'crate-c',    x: 768, y: 400, w: 64,  h: 64,  type: 'crate' }
  ];

  var colliders = walls.concat(obstacles);

  function buildFloor() {
    var c = document.createElement('canvas');
    c.width = WIDTH;
    c.height = HEIGHT;
    var g = c.getContext('2d');
    var rnd = mulberry32(9009);

    var shades = ['#0c0d0f', '#0e1013', '#101216', '#0a0b0d', '#121418'];

    for (var row = 0; row < ROWS; row++) {
      for (var col = 0; col < COLS; col++) {
        g.fillStyle = shades[Math.floor(rnd() * shades.length)];
        g.fillRect(col * TILE, row * TILE, TILE, TILE);

        if (rnd() < 0.08) {
          g.fillStyle = 'rgba(0, 0, 0, 0.45)';
          g.fillRect(col * TILE + Math.floor(rnd() * 12), row * TILE + Math.floor(rnd() * 12), 4, 4);
        }
        if (rnd() < 0.03) {
          g.fillStyle = 'rgba(70, 90, 80, 0.12)';
          g.fillRect(col * TILE + Math.floor(rnd() * 12), row * TILE + Math.floor(rnd() * 12), 2, 2);
        }
      }
    }

    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (var x = 0; x <= WIDTH; x += TILE * 4) g.fillRect(x, 0, 1, HEIGHT);
    for (var y = 0; y <= HEIGHT; y += TILE * 4) g.fillRect(0, y, WIDTH, 1);

    return c;
  }

  var floorCanvas = null;

  // Шкафчики: существующая пиксельная отрисовка сохранена без изменений.
  var LK = {
    line:  '#080b0c',
    dark:  '#141b1e',
    shade: '#1d2629',
    base:  '#2a3538',
    mid:   '#38464b',
    hi:    '#586c73',
    spec:  '#8ea2a8',
    rust:  '#5b3a22',
    rustLo:'#3a2517',
    amber: '#9a7a2c',
    led:   '#c23a2c',
    ledDim:'#5a1e19',
    paper: '#a6a28c'
  };

  function buildLockers(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var g = c.getContext('2d');
    var rnd = mulberry32(7331);
    function r(x, y, ww, hh, col) { g.fillStyle = col; g.fillRect(x, y, ww, hh); }
    function ri(n) { return Math.floor(rnd() * n); }

    var n = Math.floor(w / 32);
    for (var i = 0; i < n; i++) {
      var x = i * 32;

      r(x, 0, 32, 48, LK.base);

      r(x, 0, 32, 13, LK.mid);
      r(x, 1, 32, 1, LK.hi);
      r(x + 3, 2, 8, 1, LK.spec);
      r(x, 11, 32, 2, LK.shade);
      r(x, 13, 32, 1, LK.line);
      r(x + 2, 3, 2, 2, LK.shade);
      r(x + 28, 3, 2, 2, LK.shade);
      r(x + 2, 3, 1, 1, LK.hi);
      r(x + 28, 3, 1, 1, LK.hi);
      r(x + 6 + ri(14), 5 + ri(4), 3 + ri(4), 1, LK.shade);
      r(x + 8 + ri(12), 7 + ri(3), 2, 1, LK.base);
      if (rnd() < 0.6) r(x + 4 + ri(20), 6 + ri(4), 4, 1, LK.rustLo);

      r(x, 14, 32, 31, LK.base);
      r(x + 1, 14, 30, 1, LK.hi);
      r(x + 1, 15, 1, 29, LK.mid);
      r(x + 30, 15, 1, 29, LK.shade);

      r(x + 3, 17, 26, 26, LK.shade);
      r(x + 4, 18, 24, 24, LK.base);
      r(x + 3, 17, 26, 1, LK.hi);
      r(x + 3, 17, 1, 26, LK.hi);
      r(x + 3, 42, 26, 1, LK.dark);
      r(x + 28, 18, 1, 25, LK.dark);

      for (var v = 0; v < 4; v++) {
        r(x + 8, 20 + v * 3, 14, 1, LK.line);
        r(x + 8, 21 + v * 3, 14, 1, LK.mid);
      }

      r(x + 1, 19, 2, 4, LK.dark);
      r(x + 1, 38, 2, 4, LK.dark);
      r(x + 1, 19, 1, 1, LK.hi);
      r(x + 1, 38, 1, 1, LK.hi);

      r(x + 6, 33, 8, 5, LK.line);
      r(x + 7, 34, 6, 3, LK.amber);
      r(x + 8, 35, 1, 1, LK.line);
      r(x + 10 + (i % 2), 34, 1, 2, LK.line);

      r(x + 6, 29, 3, 2, LK.line);
      r(x + 7, 29, 1, 1, (i === 3) ? LK.ledDim : LK.led);

      r(x + 23, 29, 3, 9, LK.line);
      r(x + 24, 30, 1, 7, LK.spec);
      r(x + 23, 29, 3, 1, LK.hi);
      r(x + 22, 39, 5, 4, LK.line);
      r(x + 23, 40, 3, 2, LK.dark);
      r(x + 24, 40, 1, 1, LK.spec);
      r(x + 24, 41, 1, 1, LK.line);

      r(x, 44, 32, 1, LK.line);
      r(x, 45, 32, 3, LK.shade);
      r(x, 45, 32, 1, LK.dark);
      r(x + 2, 46, 4, 1, LK.base);
      r(x + 26, 46, 4, 1, LK.base);

      var sc = 3 + ri(3);
      for (var k = 0; k < sc; k++) {
        var sx = x + 5 + ri(20), sy = 18 + ri(22), len = 2 + ri(4);
        for (var q = 0; q < len; q++) r(sx + q, sy + (q >> 1), 1, 1, (q % 2) ? LK.hi : LK.spec);
      }

      var st = 2 + ri(3);
      for (var m = 0; m < st; m++) {
        var rx = x + 5 + ri(22), rl = 2 + ri(5);
        r(rx, 43 - rl, 1, rl, LK.rustLo);
        r(rx, 43 - Math.max(1, rl >> 1), 1, Math.max(1, rl >> 1), LK.rust);
      }

      if (i === 1 || i === 4) {
        var dx = x + 12 + ri(8), dy = 31 + ri(4);
        r(dx, dy, 4, 2, LK.shade);
        r(dx + 1, dy + 2, 4, 1, LK.hi);
      }

      r(x + 4, 18, 2, 1, LK.rustLo);
      r(x + 26 - ri(2), 41, 2, 1, LK.rust);

      if (i === 2) {
        r(x + 20, 19, 6, 4, LK.line);
        r(x + 21, 20, 4, 2, LK.amber);
        r(x + 22, 20, 1, 2, LK.line);
      }
      if (i === 0) {
        r(x + 6, 25, 5, 6, LK.paper);
        r(x + 7, 27, 3, 1, LK.rustLo);
        r(x + 7, 29, 2, 1, LK.rustLo);
      }

      r(x, 0, 1, 48, (i === 0) ? LK.line : LK.dark);
      r(x + 31, 0, 1, 48, (i === n - 1) ? LK.line : LK.dark);
    }

    r(0, 0, w, 1, LK.line);
    r(0, h - 1, w, 1, LK.line);
    return c;
  }

  var lockersCanvas = null;

  var OBSTACLE_COLORS = {
    crate:   { fill: '#3a2f22', edge: '#5a4936' },
    console: { fill: '#1f2c33', edge: '#3f6a7a' },
    pillar:  { fill: '#2a2c30', edge: '#4a4d54' },
    machine: { fill: '#2d2a1c', edge: '#6b6030' },
    barrier: { fill: '#3a1f1f', edge: '#7a3a3a' },
    lockers: { fill: '#22282a', edge: '#46555a' }
  };

  function drawRectBlock(ctx, r, fill, edge) {
    ctx.fillStyle = fill;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    ctx.fillStyle = edge;
    ctx.fillRect(r.x, r.y, r.w, 2);
    ctx.fillRect(r.x, r.y, 2, r.h);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(r.x, r.y + r.h - 2, r.w, 2);
    ctx.fillRect(r.x + r.w - 2, r.y, 2, r.h);
  }

  // Промышленный генератор. Рисуется строго внутри прежнего прямоугольника 112×80.
  function drawGenerator(ctx, o) {
    var x = o.x, y = o.y;
    ctx.save();
    ctx.translate(x, y);

    function p(px, py, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(px, py, w, h);
    }

    // Тень и тяжёлое основание.
    p(4, 7, 106, 70, 'rgba(0,0,0,0.48)');
    p(3, 4, 106, 70, '#080b0c');
    p(5, 3, 102, 68, '#20282a');
    p(7, 5, 98, 64, '#394448');
    p(8, 6, 96, 2, '#66777a');
    p(8, 7, 2, 58, '#718084');
    p(8, 65, 96, 3, '#111719');
    p(102, 7, 2, 58, '#141b1d');

    // Верхняя крышка двигателя.
    p(13, 9, 59, 20, '#182124');
    p(15, 10, 55, 17, '#303c40');
    p(16, 11, 52, 2, '#59696d');
    p(18, 14, 46, 10, '#202a2d');
    // Рёбра охлаждения.
    for (var i = 0; i < 7; i++) {
      p(20 + i * 6, 15, 2, 8, '#101719');
      p(21 + i * 6, 15, 1, 8, '#718084');
    }
    p(17, 25, 49, 2, '#111719');

    // Боковая решётка.
    p(13, 34, 43, 27, '#101719');
    p(15, 36, 39, 23, '#253135');
    for (var j = 0; j < 8; j++) {
      p(17 + j * 4, 38, 2, 19, '#0b1113');
      p(18 + j * 4, 38, 1, 19, '#536267');
    }
    p(14, 34, 41, 1, '#77868a');

    // Панель управления справа.
    p(77, 10, 23, 51, '#101719');
    p(79, 12, 19, 47, '#293538');
    p(80, 13, 17, 2, '#68777b');
    p(82, 17, 13, 13, '#071012');
    p(83, 18, 11, 9, '#15352f');
    p(84, 19, 7, 2, '#5bb58a');
    p(84, 23, 8, 1, '#34765d');
    p(93, 19, 1, 6, '#a7c3a8');

    // Переключатели и контрольные лампы.
    p(82, 34, 4, 4, '#090e10');
    p(83, 35, 2, 2, '#bd9b42');
    p(90, 34, 5, 4, '#090e10');
    p(91, 35, 3, 2, '#b43d32');
    p(82, 42, 13, 2, '#111719');
    p(83, 43, 4, 1, '#7e8d8f');
    p(90, 43, 4, 1, '#7e8d8f');
    p(82, 49, 13, 6, '#111719');
    p(84, 50, 3, 3, '#48575a');
    p(90, 50, 3, 3, '#48575a');

    // Топливная крышка и выпускной узел.
    p(61, 35, 10, 12, '#141c1e');
    p(63, 37, 6, 8, '#526064');
    p(64, 38, 4, 2, '#1b2427');
    p(61, 48, 11, 5, '#0d1315');
    p(64, 49, 5, 2, '#657579');

    // Кабель, уходящий от корпуса, остаётся внутри прежней области объекта.
    p(70, 59, 5, 4, '#080c0d');
    p(72, 61, 3, 5, '#111719');
    p(74, 64, 9, 2, '#080c0d');
    p(81, 63, 2, 4, '#9b7832');

    // Болты, маркировка и следы эксплуатации.
    var bolts = [[11, 9], [96, 9], [11, 61], [96, 61]];
    for (var b = 0; b < bolts.length; b++) {
      p(bolts[b][0], bolts[b][1], 3, 3, '#0b1012');
      p(bolts[b][0] + 1, bolts[b][1], 1, 1, '#9aa5a4');
    }
    p(17, 30, 20, 2, '#111719');
    p(18, 30, 12, 1, '#9b7832');
    p(39, 31, 7, 1, '#7b898b');
    p(48, 31, 5, 1, '#7b898b');
    p(10, 56, 3, 5, '#7b4a2a');
    p(10, 60, 8, 2, '#4b3020');
    p(56, 11, 4, 1, '#a0a9a5');
    p(58, 12, 1, 5, '#9a6b35');

    ctx.restore();
  }

  // Низкий настенный/настольный терминал. Размер и коллайдер остаются 160×32.
  function drawTerminal(ctx, o) {
    var x = o.x, y = o.y;
    ctx.save();
    ctx.translate(x, y);

    function p(px, py, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(px, py, w, h);
    }

    // Основание и корпус.
    p(3, 5, 155, 25, 'rgba(0,0,0,0.5)');
    p(2, 3, 156, 26, '#080c0e');
    p(4, 2, 152, 25, '#263237');
    p(5, 3, 150, 2, '#65777c');
    p(5, 5, 2, 19, '#718186');
    p(6, 7, 146, 17, '#344247');
    p(7, 24, 146, 2, '#111719');
    p(153, 6, 2, 18, '#111719');

    // Широкий экран слева.
    p(11, 6, 67, 16, '#080f12');
    p(13, 7, 63, 13, '#102b2b');
    p(14, 8, 60, 1, '#4e8982');
    p(15, 10, 39, 1, '#3d8177');
    p(15, 12, 51, 1, '#2d665f');
    p(15, 14, 44, 1, '#2d665f');
    p(15, 16, 28, 1, '#39766c');
    p(65, 10, 8, 2, '#6bc7a0');
    p(69, 14, 4, 4, '#153d35');
    p(70, 15, 2, 2, '#79c99d');
    // Экранный блик.
    p(13, 7, 24, 1, '#8bc7b5');

    // Центральная клавиатура.
    p(84, 7, 36, 15, '#151e21');
    p(86, 9, 32, 11, '#202c30');
    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 7; col++) {
        p(88 + col * 4, 10 + row * 3, 2, 1, (row === 0 && col === 0) ? '#a18a45' : '#738187');
      }
    }
    p(88, 19, 17, 1, '#0b1113');

    // Панель индикаторов справа.
    p(126, 7, 22, 15, '#121b1e');
    p(128, 9, 18, 4, '#080e10');
    p(130, 10, 3, 2, '#b43d32');
    p(136, 10, 3, 2, '#b99a45');
    p(142, 10, 3, 2, '#4d9b70');
    p(129, 16, 15, 1, '#627176');
    p(129, 19, 11, 1, '#46565b');

    // Нижняя кромка, винты и предупреждающая маркировка.
    p(9, 26, 142, 1, '#0c1113');
    p(8, 4, 2, 2, '#9aa6a7');
    p(150, 4, 2, 2, '#9aa6a7');
    p(8, 22, 2, 2, '#0b1012');
    p(150, 22, 2, 2, '#0b1012');
    p(42, 23, 17, 1, '#9a7838');
    p(44, 24, 13, 1, '#111719');
    p(122, 24, 23, 1, '#7d8b8e');

    ctx.restore();
  }

  function draw(ctx, camera) {
    if (!ctx) return;
    if (!floorCanvas) floorCanvas = buildFloor();

    var cx = camera && camera.x ? camera.x : 0;
    var cy = camera && camera.y ? camera.y : 0;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-cx, -cy);

    ctx.drawImage(floorCanvas, 0, 0);

    for (var i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];

      if (o.type === 'lockers') {
        if (!lockersCanvas) lockersCanvas = buildLockers(o.w, o.h);
        ctx.drawImage(lockersCanvas, o.x, o.y);
        continue;
      }

      if (o.id === 'generator') {
        drawGenerator(ctx, o);
        continue;
      }

      if (o.id === 'console') {
        drawTerminal(ctx, o);
        continue;
      }

      var col = OBSTACLE_COLORS[o.type] || OBSTACLE_COLORS.crate;
      drawRectBlock(ctx, o, col.fill, col.edge);
    }

    for (var j = 0; j < walls.length; j++) {
      drawRectBlock(ctx, walls[j], '#17191d', '#2c3037');
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(WALL, WALL, WIDTH - WALL * 2, 6);
    ctx.fillRect(WALL, WALL, 6, HEIGHT - WALL * 2);

    ctx.restore();
  }

  window.SL.world = {
    name: 'SECTOR 09',
    tileSize: TILE,
    cols: COLS,
    rows: ROWS,
    width: WIDTH,
    height: HEIGHT,
    wallThickness: WALL,

    bounds: {
      x: WALL,
      y: WALL,
      w: WIDTH - WALL * 2,
      h: HEIGHT - WALL * 2
    },

    walls: walls,
    obstacles: obstacles,
    colliders: colliders,

    draw: draw
  };
})();
"""

path = Path("/mnt/data/world.js")
path.write_text(content, encoding="utf-8")
print(f"Создан файл: {path}")
print(f"Размер: {path.stat().st_size} байт")
