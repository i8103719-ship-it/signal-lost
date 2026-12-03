// js/game/world.js
// SIGNAL LOST — SECTOR 09: игровая карта (вид сверху).
// Только данные карты и отрисовка. Без персонажа и игрового цикла.

(function () {
  'use strict';

  window.SL = window.SL || {};

  var TILE = 16;          // размер "пикселя" пола
  var COLS = 60;          // ширина комнаты в тайлах
  var ROWS = 40;          // высота комнаты в тайлах
  var WALL = 32;          // толщина стен в мире

  var WIDTH = COLS * TILE;   // 960
  var HEIGHT = ROWS * TILE;  // 640

  // Детерминированный генератор, чтобы пол всегда выглядел одинаково.
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Стены по периметру: верх, низ, лево, право.
  var walls = [
    { id: 'wall-top',    x: 0,             y: 0,              w: WIDTH, h: WALL },
    { id: 'wall-bottom', x: 0,             y: HEIGHT - WALL,  w: WIDTH, h: WALL },
    { id: 'wall-left',   x: 0,             y: WALL,           w: WALL,  h: HEIGHT - WALL * 2 },
    { id: 'wall-right',  x: WIDTH - WALL,  y: WALL,           w: WALL,  h: HEIGHT - WALL * 2 }
  ];

  // Прямоугольные препятствия внутри комнаты.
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

  // Все прямоугольники для будущих столкновений: стены + препятствия.
  var colliders = walls.concat(obstacles);

  // Предрендер пола на отдельный canvas (один раз).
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

        // Редкие "пиксели" грязи и царапин.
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

    // Тонкая сетка плит.
    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (var x = 0; x <= WIDTH; x += TILE * 4) g.fillRect(x, 0, 1, HEIGHT);
    for (var y = 0; y <= HEIGHT; y += TILE * 4) g.fillRect(0, y, WIDTH, 1);

    return c;
  }

  var floorCanvas = null;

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

    // Светлая кромка сверху/слева и тень снизу/справа — пиксельный объём.
    ctx.fillStyle = edge;
    ctx.fillRect(r.x, r.y, r.w, 2);
    ctx.fillRect(r.x, r.y, 2, r.h);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(r.x, r.y + r.h - 2, r.w, 2);
    ctx.fillRect(r.x + r.w - 2, r.y, 2, r.h);
  }

  // Отрисовка карты. Камера опциональна: { x, y } — смещение мира.
  function draw(ctx, camera) {
    if (!ctx) return;
    if (!floorCanvas) floorCanvas = buildFloor();

    var cx = camera && camera.x ? camera.x : 0;
    var cy = camera && camera.y ? camera.y : 0;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-cx, -cy);

    // Пол
    ctx.drawImage(floorCanvas, 0, 0);

    // Препятствия
    for (var i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      var col = OBSTACLE_COLORS[o.type] || OBSTACLE_COLORS.crate;
      drawRectBlock(ctx, o, col.fill, col.edge);
    }

    // Стены
    for (var j = 0; j < walls.length; j++) {
      drawRectBlock(ctx, walls[j], '#17191d', '#2c3037');
    }

    // Внутренняя тень вдоль стен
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

    // Внутренняя проходимая область (без стен).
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
