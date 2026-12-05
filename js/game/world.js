// js/game/world.js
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

// ---- Пол (этап 3.4.1) ----
// Весь пол рисуется один раз в отдельный холст, в кадре — один drawImage.
// У каждого слоя свой фиксированный seed: рисунок одинаков при каждом запуске,
// а правка одного слоя не сдвигает остальные.

// Тона панелей (RGB): графит с лёгким тёплым или холодным оттенком.
var SLAB_TONES = [
  [17, 19, 22], [19, 21, 24], [15, 17, 20], [20, 21, 23],
  [18, 18, 20], [16, 19, 21], [21, 23, 26], [14, 15, 18]
];

var SLAB_ROWS = [112, 96, 144, 96, 128];   // в сумме 576 — вся высота пола
var SLAB_WIDTHS = [112, 128, 160, 176, 208];

function randInt(rnd, a, b) {
  return a + Math.floor(rnd() * (b - a + 1));
}

function px(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

// Раскладка панелей: ряды одной высоты, ширины и стыки в соседних рядах разные.
function layoutSlabs() {
  var rnd = mulberry32(9009);
  var slabs = [];

  var y = WALL;

  for (var row = 0; row < SLAB_ROWS.length; row++) {
    var x = WALL - randInt(rnd, 0, 5) * 16;

    while (x < WIDTH - WALL) {
      var w = SLAB_WIDTHS[randInt(rnd, 0, SLAB_WIDTHS.length - 1)];
      var x0 = Math.max(x, WALL);
      var x1 = Math.min(x + w, WIDTH - WALL);

      if (x1 > x0) {
        slabs.push({
          x: x0,
          y: y,
          w: x1 - x0,
          h: SLAB_ROWS[row],
          tone: SLAB_TONES[randInt(rnd, 0, SLAB_TONES.length - 1)]
        });
      }

      x += w;
    }

    y += SLAB_ROWS[row];
  }

  return slabs;
}

// Основа бетона: тон панели + крупные размытые неоднородности + зерно.
// Пиксели пишутся напрямую в ImageData — это быстрее сотен тысяч fillRect.
function paintConcrete(g, slabs) {
  var rnd = mulberry32(4101);
  var img = g.createImageData(WIDTH, HEIGHT);
  var data = img.data;
  var CELL = 24;
  var gw = Math.ceil(WIDTH / CELL) + 2;
  var gh = Math.ceil(HEIGHT / CELL) + 2;
  var noise = [];
  var i, x, y;

  for (i = 0; i < gw * gh; i++) noise.push(rnd() * 2 - 1);

  // Плавный шум по редкой сетке.
  function mottle(mx, my) {
    var fx = mx / CELL;
    var fy = my / CELL;
    var ix = Math.floor(fx);
    var iy = Math.floor(fy);
    var tx = fx - ix;
    var ty = fy - iy;
    var k = iy * gw + ix;
    var top = noise[k] + (noise[k + 1] - noise[k]) * tx;
    var bot = noise[k + gw] + (noise[k + gw + 1] - noise[k + gw]) * tx;
    return top + (bot - top) * ty;
  }

  for (i = 3; i < data.length; i += 4) data[i] = 255;

  for (i = 0; i < slabs.length; i++) {
    var s = slabs[i];

    for (y = s.y; y < s.y + s.h; y++) {
      for (x = s.x; x < s.x + s.w; x++) {
        // Шум считается блоками 2×2 — пятна остаются «пиксельными».
        var d = Math.round(mottle(x & ~1, y & ~1) * 2.5);
        var grain = rnd();

        if (grain < 0.035) d -= 4;
        else if (grain < 0.06) d += 4;
        else if (grain < 0.063) d += 9;
        else if (grain < 0.25) d -= 1;
        else if (grain > 0.82) d += 1;

        var o = (y * WIDTH + x) * 4;
        data[o]     = s.tone[0] + d;
        data[o + 1] = s.tone[1] + d;
        data[o + 2] = s.tone[2] + d;
      }
    }
  }

  g.putImageData(img, 0, 0);
}

// Швы: тёмная канавка 2px и светлая фаска у соседней панели, местами забитые грязью.
function paintSeams(g, slabs) {
  var rnd = mulberry32(5202);

  function seam(x, y, len, vertical) {
    function part(off, from, n, thick, color) {
      if (vertical) px(g, x + off, y + from, thick, n, color);
      else px(g, x + from, y + off, n, thick, color);
    }

    part(-1, 0, len, 2, '#050607');

    // Фаска идёт отрезками разной яркости — край бетона стёрт неравномерно.
    for (var i = 0; i < len;) {
      var n = Math.min(randInt(rnd, 5, 22), len - i);
      var a = (0.04 + rnd() * 0.11).toFixed(3);
      part(1, i, n, 1, 'rgba(150, 162, 172, ' + a + ')');
      part(-2, i, n, 1, 'rgba(0, 0, 0, 0.22)');
      i += n;
    }

    for (var k = 0; k < len; k += randInt(rnd, 7, 26)) {
      var side = rnd() < 0.5 ? -2 : 1;
      part(side, k, Math.min(randInt(rnd, 1, 3), len - k), 1, '#060708');
    }
  }

  for (var i = 0; i < slabs.length; i++) {
    var s = slabs[i];
    if (s.y > WALL) seam(s.x, s.y, s.w, false);
    if (s.x > WALL) seam(s.x, s.y, s.h, true);
  }
}

// Грязь: рваные пятна из отдельных пиксельных блоков, гуще к центру.
function dirtPatch(g, rnd, cx, cy, rx, ry, color) {
  var count = Math.floor(rx * ry / 5);

  for (var i = 0; i < count; i++) {
    var a = rnd() * Math.PI * 2;
    var d = rnd() * rnd() + rnd() * 0.35;
    var x = Math.round(cx + Math.cos(a) * rx * d);
    var y = Math.round(cy + Math.sin(a) * ry * d);
    px(g, x, y, rnd() < 0.3 ? 2 : 1, rnd() < 0.25 ? 2 : 1, color);
  }
}

function paintDirt(g) {
  var rnd = mulberry32(6303);
  var colors = [
    'rgba(0, 0, 0, 0.34)',
    'rgba(58, 44, 26, 0.34)',
    'rgba(44, 50, 36, 0.30)'
  ];
  var i;

  // Разбросанные пятна по сетке с дрожанием: без скоплений и без видимого повтора.
  for (var gy = 0; gy < 4; gy++) {
    for (var gx = 0; gx < 6; gx++) {
      if (rnd() < 0.2) continue;
      dirtPatch(g, rnd,
        WALL + gx * 149 + randInt(rnd, 10, 138),
        WALL + gy * 144 + randInt(rnd, 10, 133),
        randInt(rnd, 10, 30), randInt(rnd, 7, 20),
        colors[randInt(rnd, 0, colors.length - 1)]);
    }
  }

  // Вдоль стен грязь не убирали — там её больше.
  for (i = 0; i < 26; i++) {
    var horizontal = rnd() < 0.6;
    var far = rnd() < 0.5;
    var x = horizontal ? randInt(rnd, WALL, WIDTH - WALL)
      : (far ? WIDTH - WALL - 5 : WALL + 5);
    var y = horizontal ? (far ? HEIGHT - WALL - 5 : WALL + 7)
      : randInt(rnd, WALL, HEIGHT - WALL);
    dirtPatch(g, rnd, x, y,
      horizontal ? randInt(rnd, 18, 42) : randInt(rnd, 7, 12),
      horizontal ? randInt(rnd, 7, 12) : randInt(rnd, 18, 42),
      colors[randInt(rnd, 0, 1)]);
  }
}

// Масляное пятно неправильной формы с брызгами и тусклым отблеском.
function oilStain(g, rnd, cx, cy, rx, ry) {
  var p1 = rnd() * 6.28;
  var p2 = rnd() * 6.28;
  var x, y, i;

  for (y = -ry - 4; y <= ry + 4; y++) {
    for (x = -rx - 4; x <= rx + 4; x++) {
      var a = Math.atan2(y / ry, x / rx);
      var edge = 1 + Math.sin(a * 3 + p1) * 0.17 + Math.sin(a * 5 + p2) * 0.11;
      var d = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry)) / edge;

      if (d < 0.62) px(g, cx + x, cy + y, 1, 1, 'rgba(2, 3, 4, 0.78)');
      else if (d < 0.9) px(g, cx + x, cy + y, 1, 1, 'rgba(10, 7, 3, 0.62)');
      else if (d < 1.12 && rnd() < 0.5) px(g, cx + x, cy + y, 1, 1, 'rgba(48, 34, 14, 0.42)');
    }
  }

  var sx = cx - Math.round(rx * 0.35);
  var sy = cy - Math.round(ry * 0.3);
  px(g, sx, sy, Math.max(2, Math.round(rx * 0.3)), 1, 'rgba(112, 138, 152, 0.34)');
  px(g, sx - 1, sy + 1, 2, 1, 'rgba(140, 122, 86, 0.30)');
  px(g, sx + Math.round(rx * 0.6), sy + Math.round(ry * 0.7), 2, 1, 'rgba(112, 138, 152, 0.18)');

  var drops = randInt(rnd, 4, 10);

  for (i = 0; i < drops; i++) {
    var ang = rnd() * Math.PI * 2;
    var dist = 1.15 + rnd() * 0.9;
    var size = rnd() < 0.3 ? 2 : 1;
    px(g,
      Math.round(cx + Math.cos(ang) * rx * dist),
      Math.round(cy + Math.sin(ang) * ry * dist),
      size, size, 'rgba(2, 3, 3, 0.7)');
  }
}

function paintOil(g) {
  var rnd = mulberry32(7404);

  // Крупные пятна — там, где масло уместно: у генератора, ящиков и барьера.
  var spots = [
    [758, 207, 17, 10], [834, 214, 9, 6], [716, 168, 8, 7],
    [742, 450, 13, 9], [214, 407, 15, 8],
    [188, 196, 7, 5], [520, 330, 10, 7], [404, 540, 6, 4], [884, 320, 8, 11]
  ];

  for (var i = 0; i < spots.length; i++) {
    oilStain(g, rnd, spots[i][0], spots[i][1], spots[i][2], spots[i][3]);
  }

  // Цепочка капель от генератора.
  var x = 748;
  var y = 220;

  for (var k = 0; k < 13; k++) {
    x -= randInt(rnd, 7, 13);
    y += randInt(rnd, 1, 7);
    var size = rnd() < 0.35 ? 2 : 1;
    px(g, x, y, size + 1, size, 'rgba(2, 3, 3, 0.65)');
  }
}

// Потёртости: натоптанные дорожки, царапины, следы волочения и колёс.
function paintWear(g) {
  var rnd = mulberry32(8505);
  var i, k, t;

  // Дорожки: редкие светлые пиксели вдоль обычных маршрутов.
  var paths = [
    [480, 320, 480, 112], [480, 320, 560, 462], [480, 320, 730, 216], [480, 320, 150, 250]
  ];

  for (i = 0; i < paths.length; i++) {
    var p = paths[i];

    for (k = 0; k < 520; k++) {
      t = rnd();
      var x = p[0] + (p[2] - p[0]) * t + (rnd() - rnd()) * 22;
      var y = p[1] + (p[3] - p[1]) * t + (rnd() - rnd()) * 22;
      px(g, Math.round(x), Math.round(y), rnd() < 0.2 ? 2 : 1, 1, 'rgba(138, 142, 146, 0.10)');
    }
  }

  // Группы коротких царапин с разным направлением.
  for (i = 0; i < 46; i++) {
    var cx = randInt(rnd, WALL + 16, WIDTH - WALL - 16);
    var cy = randInt(rnd, WALL + 16, HEIGHT - WALL - 16);
    var slope = rnd() * 1.4 - 0.7;
    var lines = randInt(rnd, 1, 4);

    for (k = 0; k < lines; k++) {
      var len = randInt(rnd, 4, 15);
      var ox = cx + randInt(rnd, -5, 5);
      var oy = cy + k * 3;
      var color = rnd() < 0.7 ? 'rgba(130, 140, 148, 0.16)' : 'rgba(0, 0, 0, 0.45)';

      for (t = 0; t < len; t++) {
        if (rnd() < 0.15) continue;
        px(g, ox + t, Math.round(oy + t * slope), 1, 1, color);
      }
    }
  }

  // Прерывистые дуги — тут что-то тащили или катили тележку.
  function drag(x0, y0, x1, y1, bend, gap) {
    var steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));

    for (var s = 0; s <= steps; s++) {
      var u = s / steps;
      var dx = Math.round(x0 + (x1 - x0) * u);
      var dy = Math.round(y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * bend);

      if (rnd() < 0.72) px(g, dx, dy, 1, 2, 'rgba(0, 0, 0, 0.32)');
      if (rnd() < 0.5) px(g, dx, dy + gap, 1, 2, 'rgba(0, 0, 0, 0.28)');
    }
  }

  drag(330, 190, 470, 172, 14, 11);
  drag(660, 372, 768, 424, -12, 13);
  drag(112, 470, 236, 508, 8, 9);
}

// Трещина — случайное блуждание с изломами; под тёмной линией светлая кромка.
function crack(g, rnd, x, y, angle, len, width, branches) {
  var turn = 0;

  for (var i = 0; i < len; i++) {
    if (i % 5 === 0) turn = (rnd() - 0.5) * 1.5;

    var a = angle + turn + (rnd() - 0.5) * 0.7;
    x += Math.cos(a);
    y += Math.sin(a);
    angle += (rnd() - 0.5) * 0.12;

    var ix = Math.round(x);
    var iy = Math.round(y);

    if (ix < WALL || iy < WALL || ix >= WIDTH - WALL || iy >= HEIGHT - WALL) break;

    var w = (width > 1 && i > len * 0.15 && i < len * 0.65) ? 2 : 1;

    px(g, ix, iy + 1, 1, 1, 'rgba(128, 138, 146, 0.17)');
    px(g, ix, iy, w, 1, i > len * 0.85 ? 'rgba(2, 3, 4, 0.6)' : '#030405');

    if (branches > 0 && i > 6 && rnd() < 0.045) {
      branches--;
      crack(g, rnd, x, y,
        angle + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.6),
        Math.floor((len - i) * (0.25 + rnd() * 0.35)), 1, 0);
    }
  }
}

function paintCracks(g) {
  var rnd = mulberry32(9606);
  var i;

  // Крупные ветвящиеся трещины: x, y, направление, длина.
  var big = [
    [292, 40, 1.75, 120], [610, 190, 0.5, 96], [926, 300, 3.0, 110],
    [150, 590, -1.1, 104], [400, 370, 2.4, 84], [700, 520, 0.15, 90]
  ];

  for (i = 0; i < big.length; i++) {
    crack(g, rnd, big[i][0], big[i][1], big[i][2], big[i][3], 2, 3);
  }

  // Средние и волосяные.
  for (i = 0; i < 22; i++) {
    crack(g, rnd,
      randInt(rnd, WALL + 8, WIDTH - WALL - 8),
      randInt(rnd, WALL + 8, HEIGHT - WALL - 8),
      rnd() * Math.PI * 2, randInt(rnd, 18, 46), 1, 1);
  }

  for (i = 0; i < 60; i++) {
    crack(g, rnd,
      randInt(rnd, WALL + 4, WIDTH - WALL - 4),
      randInt(rnd, WALL + 4, HEIGHT - WALL - 4),
      rnd() * Math.PI * 2, randInt(rnd, 4, 13), 1, 0);
  }
}

// Скол: рваная ямка с тенью по верхнему краю, светлой нижней кромкой и крошкой.
function chip(g, rnd, cx, cy, size) {
  var x = cx - (size >> 1);
  var rows = Math.max(2, Math.round(size * (0.45 + rnd() * 0.35)));
  var y = cy - (rows >> 1);

  for (var r = 0; r < rows; r++) {
    var taper = Math.round(Math.abs(r - (rows - 1) / 2) * (0.7 + rnd() * 0.8));
    var left = x + taper + randInt(rnd, -1, 1);
    var w = Math.max(1, size - taper * 2 + randInt(rnd, -1, 1));

    px(g, left, y + r, w, 1, r < 2 ? '#050607' : '#0b0c0e');

    // Обнажившийся щебень внутри скола.
    for (var q = 1; q < w - 1; q++) {
      if (r > 0 && rnd() < 0.16) px(g, left + q, y + r, 1, 1, rnd() < 0.3 ? '#2b2e32' : '#1a1c1f');
    }

    px(g, left - 1, y + r, 1, 1, 'rgba(0, 0, 0, 0.5)');
    px(g, left + w, y + r, 1, 1, 'rgba(142, 152, 160, 0.24)');
    if (r === rows - 1) px(g, left, y + r + 1, w, 1, 'rgba(150, 160, 168, 0.38)');
  }

  var crumbs = randInt(rnd, 2, 6);

  for (var i = 0; i < crumbs; i++) {
    var dx = cx + randInt(rnd, -size, size);
    var dy = cy + randInt(rnd, -size, size);
    var cw = rnd() < 0.3 ? 2 : 1;
    px(g, dx, dy, cw, 1, '#34383d');
    px(g, dx, dy + 1, cw, 1, '#050607');
  }
}

function paintChips(g, slabs) {
  var rnd = mulberry32(1707);
  var i;

  // Бетон чаще всего крошится на углах и краях панелей.
  for (i = 0; i < slabs.length; i++) {
    var s = slabs[i];
    if (s.x <= WALL || s.y <= WALL) continue;

    if (rnd() < 0.55) {
      chip(g, rnd, s.x + randInt(rnd, -1, 2), s.y + randInt(rnd, -1, 2), randInt(rnd, 7, 14));
    }

    if (rnd() < 0.5) {
      if (rnd() < 0.5) chip(g, rnd, s.x + randInt(rnd, 12, s.w - 8), s.y + 1, randInt(rnd, 5, 11));
      else chip(g, rnd, s.x + 1, s.y + randInt(rnd, 12, s.h - 10), randInt(rnd, 4, 8));
    }
  }

  // Выбоины внутри панелей.
  for (i = 0; i < 26; i++) {
    chip(g, rnd,
      randInt(rnd, WALL + 10, WIDTH - WALL - 10),
      randInt(rnd, WALL + 10, HEIGHT - WALL - 10),
      randInt(rnd, 3, 7));
  }
}

function buildFloor() {
  var c = document.createElement('canvas');
  c.width = WIDTH;
  c.height = HEIGHT;
  var g = c.getContext('2d');
  var slabs = layoutSlabs();

  // Порядок слоёв важен: сколы и трещины ложатся поверх грязи.
  paintConcrete(g, slabs);
  paintSeams(g, slabs);
  paintDirt(g);
  paintWear(g);
  paintOil(g);
  paintCracks(g);
  paintChips(g, slabs);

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

  function r(x, y, ww, hh, col) {
    g.fillStyle = col;
    g.fillRect(x, y, ww, hh);
  }

  function ri(n) {
    return Math.floor(rnd() * n);
  }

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

    if (rnd() < 0.6) {
      r(x + 4 + ri(20), 6 + ri(4), 4, 1, LK.rustLo);
    }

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
      var sx = x + 5 + ri(20);
      var sy = 18 + ri(22);
      var len = 2 + ri(4);

      for (var q = 0; q < len; q++) {
        r(sx + q, sy + (q >> 1), 1, 1, (q % 2) ? LK.hi : LK.spec);
      }
    }

    var st = 2 + ri(3);

    for (var m = 0; m < st; m++) {
      var rx = x + 5 + ri(22);
      var rl = 2 + ri(5);
      r(rx, 43 - rl, 1, rl, LK.rustLo);
      r(rx, 43 - Math.max(1, rl >> 1), 1, Math.max(1, rl >> 1), LK.rust);
    }

    if (i === 1 || i === 4) {
      var dx = x + 12 + ri(8);
      var dy = 31 + ri(4);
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
  var x = o.x;
  var y = o.y;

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

  // Кабель, уходящий от корпуса.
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

// Низкий настенный/настольный терминал. Размер остаётся 160×32.
function drawTerminal(ctx, o) {
  var x = o.x;
  var y = o.y;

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
  p(13, 7, 24, 1, '#8bc7b5');

  // Центральная клавиатура.
  p(84, 7, 36, 15, '#151e21');
  p(86, 9, 32, 11, '#202c30');

  for (var row = 0; row < 3; row++) {
    for (var col = 0; col < 7; col++) {
      p(
        88 + col * 4,
        10 + row * 3,
        2,
        1,
        (row === 0 && col === 0) ? '#a18a45' : '#738187'
      );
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

// Этап 3.4.2: слой окружения (js/game/environment.js).
// Если модуль не подключён, один раз пишем причину в консоль, а не молчим.
var envWarned = false;

function drawEnvironment(ctx, layer) {
  var env = window.SL.environment;

  if (env && typeof env.draw === 'function') {
    env.draw(ctx, layer);
    return;
  }

  if (!envWarned) {
    envWarned = true;

    if (window.console && console.warn) {
      console.warn('[SL.world] SL.environment не найден — декорации не рисуются. ' +
        'Проверьте тег <script src="js/game/environment.js"> в index.html (после world.js) и откройте env-check.html.');
    }
  }
}

function draw(ctx, camera) {
  if (!ctx) return;

  if (!floorCanvas) {
    floorCanvas = buildFloor();
  }

  var cx = camera && camera.x ? camera.x : 0;
  var cy = camera && camera.y ? camera.y : 0;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(-cx, -cy);

  ctx.drawImage(floorCanvas, 0, 0);

  // Этап 3.4.2: кабели и мусор на полу — под препятствиями.
  drawEnvironment(ctx, 'ground');

  for (var i = 0; i < obstacles.length; i++) {
    var o = obstacles[i];

    if (o.type === 'lockers') {
      if (!lockersCanvas) {
        lockersCanvas = buildLockers(o.w, o.h);
      }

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

  // Этап 3.4.2: детали на ящиках, колоннах и барьере.
  drawEnvironment(ctx, 'props');

  for (var j = 0; j < walls.length; j++) {
    drawRectBlock(ctx, walls[j], '#17191d', '#2c3037');
  }

  // Этап 3.4.2: трубы, щитки и кабель-каналы на стенах.
  drawEnvironment(ctx, 'walls');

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
