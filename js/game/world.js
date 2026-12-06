// js/game/world.js
// SIGNAL LOST — SECTOR 09: игровая карта (вид сверху).
// Этап 3.5.1: станция из нескольких помещений (коридоры, комнаты, дверные проёмы).
// Данные карты и отрисовка. Без персонажа и игрового цикла.
//
// Карта собирается из прямоугольников проходимой площади (AREAS) и дверных проёмов (DOORS)
// на сетке 16×16: всё остальное — стена. Прямоугольники стен для коллизий получаются
// слиянием плиток, рисунок стен строится из той же сетки: проёмы и коллизии не разойдутся.
// Прежняя комната (960×640) осталась на тех же координатах — это «Центральный пост».

(function () {
'use strict';

window.SL = window.SL || {};

var TILE = 16;
var COLS = 100;
var ROWS = 70;
var WALL = 32;

var WIDTH = COLS * TILE;     // 1600
var HEIGHT = ROWS * TILE;    // 1120

// Прежняя комната SECTOR 09 (этап ≤3.4.2): координаты не менялись.
var LEGACY = { x: 0, y: 0, w: 960, h: 640 };

// Старт новой игры — там же, где и раньше (центр прежней комнаты).
var SPAWN = { x: 480, y: 320 };

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Планировка станции (этап 3.5.1) ----
//
//   x→  0        960 1024 1056                       1568
//   y   ┌──────────┬──┬────┬────────────────────────────┐
//   ↓   │  ЦЕНТР.  │В │    │  ЛАБОРАТОРИЯ  (y32–336)    │
//       │  ПОСТ    │К │    ├────────────────────────────┤
//       │ (охрана, │1 │    │  МЕД. БЛОК    (y368–608)   │
//  640  ├──────────┴──┴────┴────────────────────────────┤
//       │        ЦЕНТРАЛЬНЫЙ КОРИДОР (y640–720)          │
//  752  ├───────┬──────┬──┬──┬───────────────────────────┤
//       │ГЕНЕРА-│СКЛАД │К2│  │   СЕРВЕРНАЯ               │
//       │ТОРНАЯ │      │  │  │                           │
//  1088 └───────┴──────┴──┴──┴───────────────────────────┘

var AREAS = [
  { id: 'hub',            kind: 'hub',      name: { ru: 'Центральный пост', en: 'Central post' },
    x: 32,   y: 32,   w: 896, h: 576, sign: 'SECURITY', sx: 270, sy: 19 },
  { id: 'corridor-east',  kind: 'corridor', name: { ru: 'Восточный коридор', en: 'East corridor' },
    x: 960,  y: 32,   w: 64,  h: 688, axis: 'v' },
  { id: 'corridor-main',  kind: 'corridor', name: { ru: 'Центральный коридор', en: 'Main corridor' },
    x: 32,   y: 640,  w: 1536, h: 80, axis: 'h' },
  { id: 'corridor-south', kind: 'corridor', name: { ru: 'Южный коридор', en: 'South corridor' },
    x: 880,  y: 720,  w: 64,  h: 368, axis: 'v' },
  { id: 'lab',            kind: 'room',     name: { ru: 'Лаборатория', en: 'Laboratory' },
    x: 1056, y: 32,   w: 512, h: 304, sign: 'LAB', sx: 1300 },
  { id: 'medical',        kind: 'room',     name: { ru: 'Медицинский блок', en: 'Medical block' },
    x: 1056, y: 368,  w: 512, h: 240, sign: 'MED', sx: 1170 },
  { id: 'generator',      kind: 'room',     name: { ru: 'Генераторная', en: 'Generator room' },
    x: 32,   y: 752,  w: 368, h: 336, sign: 'GEN', sx: 90 },
  { id: 'storage',        kind: 'room',     name: { ru: 'Склад', en: 'Storage' },
    x: 432,  y: 752,  w: 416, h: 336, sign: 'STORE', sx: 484 },
  { id: 'server',         kind: 'room',     name: { ru: 'Серверная', en: 'Server room' },
    x: 976,  y: 752,  w: 592, h: 336, sign: 'SERVER', sx: 1080 }
];

// Дверные проёмы (в стене толщиной 32). o: 'h' — проход через горизонтальную стену, 'v' — через вертикальную.
var DOORS = [
  { id: 'd-hub-east',    x: 928,  y: 304, w: 32, h: 64, o: 'v' },
  { id: 'd-hub-south-a', x: 320,  y: 608, w: 64, h: 32, o: 'h' },
  { id: 'd-hub-south-b', x: 704,  y: 608, w: 64, h: 32, o: 'h' },
  { id: 'd-lab',         x: 1024, y: 160, w: 32, h: 64, o: 'v' },
  { id: 'd-medical',     x: 1024, y: 448, w: 32, h: 64, o: 'v' },
  { id: 'd-lab-medical', x: 1376, y: 336, w: 64, h: 32, o: 'h' },
  { id: 'd-medical-hall',x: 1280, y: 608, w: 64, h: 32, o: 'h' },
  { id: 'd-generator',   x: 192,  y: 720, w: 64, h: 32, o: 'h' },
  { id: 'd-storage',     x: 560,  y: 720, w: 64, h: 32, o: 'h' },
  { id: 'd-gen-storage', x: 400,  y: 880, w: 32, h: 64, o: 'v' },
  { id: 'd-storage-s',   x: 848,  y: 800, w: 32, h: 64, o: 'v' },
  { id: 'd-server-s',    x: 944,  y: 880, w: 32, h: 64, o: 'v' },
  { id: 'd-server-n',    x: 1200, y: 720, w: 64, h: 32, o: 'h' }
];

// Сетка: 1 — стена/пустота, 0 — проходимо.
function buildGrid() {
  var g = [];
  var ty, tx;

  for (ty = 0; ty < ROWS; ty++) {
    var row = [];
    for (tx = 0; tx < COLS; tx++) row.push(1);
    g.push(row);
  }

  function fill(r, v) {
    for (var y = r.y / TILE; y < (r.y + r.h) / TILE; y++) {
      for (var x = r.x / TILE; x < (r.x + r.w) / TILE; x++) g[y][x] = v;
    }
  }

  var i;
  for (i = 0; i < AREAS.length; i++) fill(AREAS[i], 0);

  // Срезанные углы комнат (2×2 плитки): помещения не выглядят просто прямоугольниками.
  for (i = 0; i < AREAS.length; i++) {
    var a = AREAS[i];
    if (a.kind !== 'room') continue;
    fill({ x: a.x, y: a.y, w: 32, h: 32 }, 1);
    fill({ x: a.x + a.w - 32, y: a.y, w: 32, h: 32 }, 1);
    fill({ x: a.x, y: a.y + a.h - 32, w: 32, h: 32 }, 1);
    fill({ x: a.x + a.w - 32, y: a.y + a.h - 32, w: 32, h: 32 }, 1);
  }

  for (i = 0; i < DOORS.length; i++) fill(DOORS[i], 0);

  return g;
}

var grid = buildGrid();

function solidTile(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
  return grid[ty][tx] === 1;
}

// Стены для коллизий: плитки сливаются в строки, одинаковые строки — в прямоугольники.
function buildWallRects() {
  var open = [];
  var out = [];
  var ty, tx;

  for (ty = 0; ty <= ROWS; ty++) {
    var runs = [];

    if (ty < ROWS) {
      tx = 0;
      while (tx < COLS) {
        if (grid[ty][tx] === 1) {
          var s = tx;
          while (tx < COLS && grid[ty][tx] === 1) tx++;
          runs.push([s, tx - s]);
        } else {
          tx++;
        }
      }
    }

    var next = [];

    for (var o = 0; o < open.length; o++) {
      var cur = open[o];
      var found = -1;

      for (var k = 0; k < runs.length; k++) {
        if (runs[k][0] === cur.tx && runs[k][1] === cur.tw) { found = k; break; }
      }

      if (found >= 0) {
        cur.th++;
        next.push(cur);
        runs.splice(found, 1);
      } else {
        out.push(cur);
      }
    }

    for (var n = 0; n < runs.length; n++) {
      next.push({ tx: runs[n][0], tw: runs[n][1], ty: ty, th: 1 });
    }

    open = next;
  }

  return out.map(function (r, i) {
    return { id: 'wall-' + i, x: r.tx * TILE, y: r.ty * TILE, w: r.tw * TILE, h: r.th * TILE };
  });
}

var walls = buildWallRects();

var obstacles = [
  // ---- Центральный пост: прежние объекты, координаты не менялись ----
  { id: 'crate-a',    x: 128, y: 96,  w: 64,  h: 64,  type: 'crate' },
  { id: 'crate-b',    x: 208, y: 112, w: 32,  h: 32,  type: 'crate' },
  { id: 'console',    x: 400, y: 64,  w: 160, h: 32,  type: 'console' },
  { id: 'pillar-a',   x: 320, y: 256, w: 48,  h: 48,  type: 'pillar' },
  { id: 'pillar-b',   x: 624, y: 256, w: 48,  h: 48,  type: 'pillar' },
  { id: 'generator',  x: 736, y: 112, w: 112, h: 80,  type: 'machine' },
  { id: 'barrier',    x: 96,  y: 352, w: 192, h: 32,  type: 'barrier' },
  { id: 'lockers',    x: 480, y: 480, w: 160, h: 48,  type: 'lockers' },
  { id: 'crate-c',    x: 768, y: 400, w: 64,  h: 64,  type: 'crate' },
  { id: 'main-fusebox', x: 264, y: 32, w: 104, h: 56, type: 'fusebox' },   // главный электрощиток: северная стена, под табличкой SECURITY (только вид, без взаимодействия)

  // ---- Коридоры: несущие колонны и завалы ----
  { id: 'col-1', x: 512,  y: 640, w: 32, h: 32, type: 'column' },
  { id: 'col-2', x: 1120, y: 640, w: 32, h: 32, type: 'column' },
  { id: 'col-3', x: 1440, y: 640, w: 32, h: 32, type: 'column' },
  { id: 'col-4', x: 320,  y: 688, w: 32, h: 32, type: 'column' },
  { id: 'col-5', x: 720,  y: 688, w: 32, h: 32, type: 'column' },
  { id: 'col-6', x: 1104, y: 688, w: 32, h: 32, type: 'column' },
  { id: 'col-7', x: 1456, y: 688, w: 32, h: 32, type: 'column' },
  { id: 'rubble-main',  x: 416, y: 688,  w: 64, h: 32, type: 'rubble' },
  { id: 'rubble-east',  x: 992, y: 240,  w: 32, h: 48, type: 'rubble' },
  { id: 'rubble-south', x: 880, y: 1008, w: 32, h: 56, type: 'rubble' },

  // ---- Лаборатория ----
  { id: 'lab-fridge',  x: 1096, y: 32,  w: 40,  h: 40, type: 'labfridge' },
  { id: 'lab-table-1', x: 1120, y: 80,  w: 96,  h: 32, type: 'labtable' },
  { id: 'lab-table-2', x: 1248, y: 80,  w: 96,  h: 32, type: 'labtable' },
  { id: 'lab-table-3', x: 1376, y: 80,  w: 96,  h: 32, type: 'labtable' },
  { id: 'lab-hood',    x: 1496, y: 32,  w: 40,  h: 56, type: 'labcab' },
  { id: 'lab-rig',     x: 1232, y: 168, w: 128, h: 48, type: 'labrig' },
  { id: 'lab-table-4', x: 1120, y: 264, w: 96,  h: 32, type: 'labtable' },
  { id: 'lab-table-5', x: 1264, y: 264, w: 96,  h: 32, type: 'labtable' },
  { id: 'lab-cab-1',   x: 1520, y: 128, w: 48,  h: 96, type: 'labcab' },
  { id: 'lab-cab-2',   x: 1520, y: 248, w: 48,  h: 56, type: 'labcab' },

  // ---- Медицинский блок ----
  { id: 'med-bed-1', x: 1104, y: 376, w: 40, h: 72, type: 'bed' },
  { id: 'med-bed-2', x: 1168, y: 376, w: 40, h: 72, type: 'bed' },
  { id: 'med-bed-3', x: 1232, y: 376, w: 40, h: 72, type: 'bed' },
  { id: 'med-bed-4', x: 1296, y: 376, w: 40, h: 72, type: 'bed' },
  { id: 'med-bed-5', x: 1104, y: 528, w: 40, h: 72, type: 'bed' },
  { id: 'med-bed-6', x: 1168, y: 528, w: 40, h: 72, type: 'bed' },
  { id: 'med-bed-7', x: 1232, y: 528, w: 40, h: 72, type: 'bed' },
  { id: 'med-cab-1', x: 1464, y: 368, w: 64, h: 32, type: 'medcab' },
  { id: 'med-cab-2', x: 1528, y: 424, w: 40, h: 96, type: 'medcab' },
  { id: 'med-cab-3', x: 1392, y: 568, w: 96, h: 40, type: 'medcab' },
  { id: 'med-exam',  x: 1384, y: 456, w: 72, h: 40, type: 'exam' },

  // ---- Генераторная ----
  { id: 'gen-trans-1', x: 64,  y: 784,  w: 96,  h: 64, type: 'transformer' },
  { id: 'gen-trans-2', x: 288, y: 784,  w: 80,  h: 64, type: 'transformer' },
  { id: 'gen-turbine', x: 80,  y: 920,  w: 160, h: 96, type: 'turbine' },
  { id: 'gen-tank',    x: 288, y: 960,  w: 80,  h: 96, type: 'tank' },
  { id: 'gen-panel',   x: 176, y: 1048, w: 96,  h: 40, type: 'ctrlpanel' },
  { id: 'gen-barrels', x: 72,  y: 1032, w: 48,  h: 48, type: 'barrels' },
  { id: 'gen-fusebox', x: 124, y: 1032, w: 48,  h: 56, type: 'faultbox' },   // неисправный электрощиток: южная стена, между бочками и пультом (только вид)

  // ---- Склад ----
  { id: 'sto-shelf-n1', x: 472, y: 752,  w: 80,  h: 40, type: 'shelf' },
  { id: 'sto-shelf-n2', x: 656, y: 752,  w: 152, h: 40, type: 'shelf' },
  { id: 'sto-shelf-s1', x: 472, y: 1040, w: 128, h: 48, type: 'shelf' },
  { id: 'sto-shelf-s2', x: 632, y: 1040, w: 112, h: 48, type: 'shelf' },
  { id: 'sto-shelf-s3', x: 768, y: 1000, w: 40,  h: 88, type: 'shelf' },
  { id: 'sto-cargo-1',  x: 576, y: 872,  w: 64,  h: 64, type: 'cargo' },
  { id: 'sto-cargo-2',  x: 656, y: 888,  w: 48,  h: 48, type: 'cargo' },
  { id: 'sto-cargo-3',  x: 528, y: 968,  w: 48,  h: 48, type: 'cargo' },
  { id: 'sto-pallet',   x: 752, y: 872,  w: 64,  h: 64, type: 'pallet' },

  // ---- Серверная (стойки добавляются ниже по рядам) ----
  { id: 'srv-ups',    x: 1496, y: 792, w: 64, h: 96, type: 'ups' },
  { id: 'srv-cooler', x: 1424, y: 896, w: 96, h: 56, type: 'cooler' }
];

(function addServerRacks() {
  var rows = [
    { y: 792,  xs: [1032, 1080, 1128, 1288, 1336, 1384, 1432] },
    { y: 896,  xs: [1104, 1152, 1200, 1248, 1296, 1344] },
    { y: 1008, xs: [1032, 1080, 1128, 1176, 1224, 1272, 1344, 1392, 1440, 1488] }
  ];

  for (var r = 0; r < rows.length; r++) {
    for (var i = 0; i < rows[r].xs.length; i++) {
      obstacles.push({
        id: 'srv-rack-' + (r + 1) + '-' + (i + 1),
        x: rows[r].xs[i], y: rows[r].y, w: 40, h: 72, type: 'rack'
      });
    }
  }
})();

var colliders = walls.concat(obstacles);

// Размеры текущего прохода рисования пола: сначала прежняя комната (960×640), затем вся станция.
var PW = WIDTH;
var PH = HEIGHT;
var K = 1;   // во сколько раз площадь больше прежней комнаты — по этому числу растёт количество деталей

function setPaintDims(w, h) {
  PW = w;
  PH = h;
  K = (w * h) / (LEGACY.w * LEGACY.h);
}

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
var SLAB_PWS = [112, 128, 160, 176, 208];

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

  for (var row = 0; y < PH - WALL; row++) {
    var rowH = Math.min(SLAB_ROWS[row % SLAB_ROWS.length], PH - WALL - y);
    var x = WALL - randInt(rnd, 0, 5) * 16;

    while (x < PW - WALL) {
      var w = SLAB_PWS[randInt(rnd, 0, SLAB_PWS.length - 1)];
      var x0 = Math.max(x, WALL);
      var x1 = Math.min(x + w, PW - WALL);

      if (x1 > x0) {
        slabs.push({
          x: x0,
          y: y,
          w: x1 - x0,
          h: rowH,
          tone: SLAB_TONES[randInt(rnd, 0, SLAB_TONES.length - 1)]
        });
      }

      x += w;
    }

    y += rowH;
  }

  return slabs;
}

// Основа бетона: тон панели + крупные размытые неоднородности + зерно.
// Пиксели пишутся напрямую в ImageData — это быстрее сотен тысяч fillRect.
function paintConcrete(g, slabs, skip) {
  var rnd = mulberry32(4101);
  var img = g.createImageData(PW, PH);
  var data = img.data;
  var CELL = 24;
  var gw = Math.ceil(PW / CELL) + 2;
  var gh = Math.ceil(PH / CELL) + 2;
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
        if (skip && skip(x, y)) continue;

        // Шум считается блоками 2×2 — пятна остаются «пиксельными».
        var d = Math.round(mottle(x & ~1, y & ~1) * 2.5);
        var grain = rnd();

        if (grain < 0.035) d -= 4;
        else if (grain < 0.06) d += 4;
        else if (grain < 0.063) d += 9;
        else if (grain < 0.25) d -= 1;
        else if (grain > 0.82) d += 1;

        var o = (y * PW + x) * 4;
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
  var GY = Math.floor((PH - WALL * 2) / 144);
  var GX = Math.floor((PW - WALL * 2) / 149);

  for (var gy = 0; gy < GY; gy++) {
    for (var gx = 0; gx < GX; gx++) {
      if (rnd() < 0.2) continue;
      dirtPatch(g, rnd,
        WALL + gx * 149 + randInt(rnd, 10, 138),
        WALL + gy * 144 + randInt(rnd, 10, 133),
        randInt(rnd, 10, 30), randInt(rnd, 7, 20),
        colors[randInt(rnd, 0, colors.length - 1)]);
    }
  }

  // Вдоль стен грязь не убирали — там её больше.
  for (i = 0; i < Math.round(26 * K); i++) {
    var horizontal = rnd() < 0.6;
    var far = rnd() < 0.5;
    var x = horizontal ? randInt(rnd, WALL, PW - WALL)
      : (far ? PW - WALL - 5 : WALL + 5);
    var y = horizontal ? (far ? PH - WALL - 5 : WALL + 7)
      : randInt(rnd, WALL, PH - WALL);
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
  for (i = 0; i < Math.round(46 * K); i++) {
    var cx = randInt(rnd, WALL + 16, PW - WALL - 16);
    var cy = randInt(rnd, WALL + 16, PH - WALL - 16);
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

    if (ix < WALL || iy < WALL || ix >= PW - WALL || iy >= PH - WALL) break;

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
  for (i = 0; i < Math.round(22 * K); i++) {
    crack(g, rnd,
      randInt(rnd, WALL + 8, PW - WALL - 8),
      randInt(rnd, WALL + 8, PH - WALL - 8),
      rnd() * Math.PI * 2, randInt(rnd, 18, 46), 1, 1);
  }

  for (i = 0; i < Math.round(60 * K); i++) {
    crack(g, rnd,
      randInt(rnd, WALL + 4, PW - WALL - 4),
      randInt(rnd, WALL + 4, PH - WALL - 4),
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
  for (i = 0; i < Math.round(26 * K); i++) {
    chip(g, rnd,
      randInt(rnd, WALL + 10, PW - WALL - 10),
      randInt(rnd, WALL + 10, PH - WALL - 10),
      randInt(rnd, 3, 7));
  }
}

// ---- Пол станции (этап 3.5.1) ----
// Прежняя комната рисуется прежним кодом на своём холсте 960×640 и переносится в общий пол без изменений.
// Остальная станция проходит тот же конвейер слоёв (бетон → швы → грязь → износ → масло → трещины → сколы),
// после чего каждое помещение получает собственное покрытие.

function inLegacyRoom(x, y) {
  return x >= WALL && y >= WALL && x < LEGACY.w - WALL && y < LEGACY.h - WALL;
}

function solidPx(x, y) {
  return solidTile(x >> 4, y >> 4);
}

function paintFloorLayers(skip) {
  var c = document.createElement('canvas');
  c.width = PW;
  c.height = PH;
  var g = c.getContext('2d');
  var slabs = layoutSlabs();

  // Порядок слоёв важен: сколы и трещины ложатся поверх грязи.
  paintConcrete(g, slabs, skip);
  paintSeams(g, slabs);
  paintDirt(g);
  paintWear(g);
  paintOil(g);
  paintCracks(g);
  paintChips(g, slabs);

  return c;
}

function areaPx(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

// Жёлто-чёрная рамка вокруг тяжёлого оборудования.
function hazardFrame(g, x, y, w, h) {
  var t = 3;
  var n, i;

  function seg(sx, sy, sw, sh, k) {
    px(g, sx, sy, sw, sh, k % 2 ? 'rgba(10, 10, 10, 0.75)' : 'rgba(133, 113, 47, 0.62)');
  }

  n = 0;
  for (i = 0; i < w; i += 8) seg(x + i, y, Math.min(8, w - i), t, n++);
  n = 0;
  for (i = 0; i < w; i += 8) seg(x + i, y + h - t, Math.min(8, w - i), t, n++);
  n = 0;
  for (i = 0; i < h; i += 8) seg(x, y + i, t, Math.min(8, h - i), n++);
  n = 0;
  for (i = 0; i < h; i += 8) seg(x + w - t, y + i, t, Math.min(8, h - i), n++);
}

function floorCorridor(g, rnd, a) {
  var gx, gy, i;

  areaPx(g, a.x, a.y, a.w, a.h, 'rgba(6, 8, 10, 0.30)');

  // Стальные плиты 32×32 с заклёпками.
  for (gx = a.x; gx < a.x + a.w; gx += 32) {
    px(g, gx, a.y, 1, a.h, 'rgba(0, 0, 0, 0.55)');
    px(g, gx + 1, a.y, 1, a.h, 'rgba(150, 160, 170, 0.07)');
  }

  for (gy = a.y; gy < a.y + a.h; gy += 32) {
    px(g, a.x, gy, a.w, 1, 'rgba(0, 0, 0, 0.55)');
    px(g, a.x, gy + 1, a.w, 1, 'rgba(150, 160, 170, 0.07)');
  }

  for (gx = a.x; gx < a.x + a.w; gx += 32) {
    for (gy = a.y; gy < a.y + a.h; gy += 32) {
      px(g, gx + 4, gy + 4, 1, 1, 'rgba(150, 160, 170, 0.16)');
      px(g, gx + 27, gy + 4, 1, 1, 'rgba(150, 160, 170, 0.16)');
      px(g, gx + 4, gy + 27, 1, 1, 'rgba(150, 160, 170, 0.12)');
      px(g, gx + 27, gy + 27, 1, 1, 'rgba(150, 160, 170, 0.12)');
    }
  }

  // Предупреждающие штрихи вдоль стен (не поперёк перекрёстков).
  var dash = 'rgba(133, 113, 47, 0.50)';

  if (a.axis === 'h') {
    for (gx = a.x + 8; gx < a.x + a.w - 24; gx += 48) {
      if (gx > 856 && gx < 1040) continue;
      px(g, gx, a.y + 6, 24, 2, dash);
      px(g, gx, a.y + a.h - 8, 24, 2, dash);
    }
  } else {
    var y0 = a.y + 8;
    var y1 = a.y + a.h - 24;
    if (a.id === 'corridor-east') y1 = 640 - 32;

    for (gy = y0; gy < y1; gy += 48) {
      px(g, a.x + 6, gy, 2, 24, dash);
      px(g, a.x + a.w - 8, gy, 2, 24, dash);
    }
  }

  // Подтёки и лужи.
  var n = Math.round(a.w * a.h / 3200);
  for (i = 0; i < n; i++) {
    dirtPatch(g, rnd,
      a.x + randInt(rnd, 8, a.w - 8), a.y + randInt(rnd, 8, a.h - 8),
      randInt(rnd, 8, 24), randInt(rnd, 5, 12),
      rnd() < 0.7 ? 'rgba(0, 0, 0, 0.34)' : 'rgba(58, 44, 26, 0.32)');
  }

  for (i = 0; i < Math.round(n / 3); i++) {
    oilStain(g, rnd, a.x + randInt(rnd, 16, a.w - 16), a.y + randInt(rnd, 16, a.h - 16),
      randInt(rnd, 5, 11), randInt(rnd, 4, 7));
  }
}

function floorLab(g, rnd, a) {
  var gx, gy, i, j;

  areaPx(g, a.x, a.y, a.w, a.h, 'rgba(26, 58, 62, 0.11)');

  for (i = 0, gx = a.x; gx < a.x + a.w; gx += 16, i++) {
    for (j = 0, gy = a.y; gy < a.y + a.h; gy += 16, j++) {
      if ((i + j) % 2) areaPx(g, gx, gy, 16, 16, 'rgba(120, 160, 165, 0.035)');
    }
    px(g, gx, a.y, 1, a.h, 'rgba(0, 0, 0, 0.36)');
  }

  for (gy = a.y; gy < a.y + a.h; gy += 16) px(g, a.x, gy, a.w, 1, 'rgba(0, 0, 0, 0.36)');

  // Химические разливы и тёмные ожоги.
  var spills = [[1180, 150], [1420, 230], [1290, 300], [1480, 110]];
  for (i = 0; i < spills.length; i++) {
    dirtPatch(g, rnd, spills[i][0], spills[i][1], randInt(rnd, 12, 22), randInt(rnd, 8, 14), 'rgba(36, 86, 66, 0.30)');
    dirtPatch(g, rnd, spills[i][0] + 3, spills[i][1] + 2, 8, 5, 'rgba(0, 0, 0, 0.35)');
  }

  dirtPatch(g, rnd, 1296, 228, 34, 14, 'rgba(0, 0, 0, 0.42)');

  // Битое стекло.
  for (i = 0; i < 70; i++) {
    var sx = a.x + randInt(rnd, 40, a.w - 40);
    var sy = a.y + randInt(rnd, 40, a.h - 40);
    px(g, sx, sy, rnd() < 0.3 ? 2 : 1, 1, 'rgba(170, 205, 215, 0.42)');
  }

  for (i = 0; i < 4; i++) {
    crack(g, rnd, a.x + randInt(rnd, 40, a.w - 40), a.y + randInt(rnd, 40, a.h - 40),
      rnd() * 6.28, randInt(rnd, 20, 44), 1, 1);
  }
}

function floorMedical(g, rnd, a) {
  var gx, gy, i;

  areaPx(g, a.x, a.y, a.w, a.h, 'rgba(70, 92, 80, 0.07)');

  for (gx = a.x; gx < a.x + a.w; gx += 24) px(g, gx, a.y, 1, a.h, 'rgba(0, 0, 0, 0.30)');
  for (gy = a.y; gy < a.y + a.h; gy += 24) px(g, a.x, gy, a.w, 1, 'rgba(0, 0, 0, 0.30)');

  // Выцветшая зелёная линия-указатель от входа.
  for (gx = a.x; gx < 1380; gx += 24) px(g, gx, 477, 12, 3, 'rgba(46, 107, 77, 0.38)');
  for (gy = 477; gy < 560; gy += 24) px(g, 1380, gy, 3, 12, 'rgba(46, 107, 77, 0.38)');

  // Кровь: пятна у коек и след волочения к двери.
  var spots = [[1124, 468], [1190, 470], [1250, 520], [1320, 500], [1124, 520], [1420, 540], [1180, 420]];
  for (i = 0; i < spots.length; i++) {
    dirtPatch(g, rnd, spots[i][0], spots[i][1], randInt(rnd, 8, 18), randInt(rnd, 5, 10), 'rgba(80, 14, 12, 0.55)');
  }

  for (i = 0; i < 160; i++) {
    var t = rnd();
    px(g, Math.round(1250 - t * 190), Math.round(470 + Math.sin(t * 5) * 6 + rnd() * 4), 2, 1, 'rgba(70, 12, 10, 0.50)');
  }

  for (i = 0; i < 40; i++) {
    px(g, a.x + randInt(rnd, 30, a.w - 30), a.y + randInt(rnd, 30, a.h - 30), 2, 1, 'rgba(160, 156, 140, 0.35)');
  }
}

function floorGenerator(g, rnd, a) {
  var gx, gy, i;

  areaPx(g, a.x, a.y, a.w, a.h, 'rgba(0, 0, 0, 0.28)');

  // Стальная решётка 4×4.
  for (gx = a.x; gx < a.x + a.w; gx += 4) px(g, gx, a.y, 1, a.h, 'rgba(0, 0, 0, 0.50)');
  for (gy = a.y; gy < a.y + a.h; gy += 4) px(g, a.x, gy, a.w, 1, 'rgba(0, 0, 0, 0.36)');
  for (gx = a.x + 1; gx < a.x + a.w; gx += 16) px(g, gx, a.y, 1, a.h, 'rgba(150, 160, 170, 0.045)');

  // Жёлто-чёрные рамки вокруг оборудования.
  hazardFrame(g, 68, 908, 184, 120);
  hazardFrame(g, 52, 772, 124, 88);
  hazardFrame(g, 276, 772, 104, 88);
  hazardFrame(g, 276, 948, 104, 120);

  var oils = [[150, 898, 16, 8], [330, 934, 11, 6], [100, 868, 10, 6], [250, 1040, 9, 5], [60, 1010, 9, 7], [220, 870, 7, 5]];
  for (i = 0; i < oils.length; i++) oilStain(g, rnd, oils[i][0], oils[i][1], oils[i][2], oils[i][3]);

  for (i = 0; i < 6; i++) {
    dirtPatch(g, rnd, a.x + randInt(rnd, 20, a.w - 20), a.y + randInt(rnd, 20, a.h - 20),
      randInt(rnd, 14, 28), randInt(rnd, 8, 14), 'rgba(58, 44, 26, 0.34)');
  }
}

function floorStorage(g, rnd, a) {
  var gx, i;

  areaPx(g, a.x, a.y, a.w, a.h, 'rgba(22, 18, 12, 0.10)');

  // Разметка мест хранения и проход по центру.
  var bays = [[560, 860, 96, 92], [736, 860, 96, 92], [512, 956, 80, 76], [440, 860, 96, 92]];
  for (i = 0; i < bays.length; i++) {
    var b = bays[i];
    var col = 'rgba(150, 125, 45, 0.42)';
    px(g, b[0], b[1], b[2], 2, col);
    px(g, b[0], b[1] + b[3] - 2, b[2], 2, col);
    px(g, b[0], b[1], 2, b[3], col);
    px(g, b[0] + b[2] - 2, b[1], 2, b[3], col);
  }

  for (gx = 472; gx < 820; gx += 40) px(g, gx, 828, 22, 2, 'rgba(150, 125, 45, 0.40)');

  // Пыль, рассыпанный груз, обрывки бумаги и щепа.
  for (i = 0; i < 8; i++) {
    dirtPatch(g, rnd, a.x + randInt(rnd, 20, a.w - 20), a.y + randInt(rnd, 20, a.h - 20),
      randInt(rnd, 12, 30), randInt(rnd, 8, 16), 'rgba(58, 44, 26, 0.38)');
  }

  for (i = 0; i < 46; i++) {
    px(g, a.x + randInt(rnd, 24, a.w - 24), a.y + randInt(rnd, 24, a.h - 24), rnd() < 0.4 ? 3 : 2, 1,
      rnd() < 0.6 ? 'rgba(160, 156, 140, 0.45)' : 'rgba(110, 80, 46, 0.55)');
  }

  for (i = 0; i < 3; i++) {
    crack(g, rnd, a.x + randInt(rnd, 40, a.w - 40), a.y + randInt(rnd, 40, a.h - 40),
      rnd() * 6.28, randInt(rnd, 30, 60), 2, 2);
  }
}

function floorServer(g, rnd, a) {
  var gx, gy, i;

  areaPx(g, a.x, a.y, a.w, a.h, 'rgba(14, 26, 40, 0.13)');

  // Фальшпол: плитки 32×32 с перфорацией.
  for (gx = a.x; gx < a.x + a.w; gx += 32) {
    px(g, gx, a.y, 1, a.h, 'rgba(0, 0, 0, 0.60)');
    px(g, gx + 1, a.y, 1, a.h, 'rgba(120, 150, 175, 0.07)');
  }

  for (gy = a.y; gy < a.y + a.h; gy += 32) {
    px(g, a.x, gy, a.w, 1, 'rgba(0, 0, 0, 0.60)');
    px(g, a.x, gy + 1, a.w, 1, 'rgba(120, 150, 175, 0.07)');
  }

  for (gx = a.x; gx < a.x + a.w; gx += 32) {
    for (gy = a.y; gy < a.y + a.h; gy += 32) {
      px(g, gx + 8, gy + 8, 2, 2, 'rgba(0, 0, 0, 0.45)');
      px(g, gx + 22, gy + 8, 2, 2, 'rgba(0, 0, 0, 0.45)');
      px(g, gx + 8, gy + 22, 2, 2, 'rgba(0, 0, 0, 0.45)');
      px(g, gx + 22, gy + 22, 2, 2, 'rgba(0, 0, 0, 0.45)');
    }
  }

  // Кабельные лотки под рядами стоек.
  var rowsY = [864, 968, 1080];
  for (i = 0; i < rowsY.length; i++) {
    var ty = rowsY[i] - 4;
    px(g, 1016, ty, 520, 5, 'rgba(0, 0, 0, 0.52)');
    px(g, 1016, ty + 1, 520, 1, 'rgba(70, 40, 24, 0.55)');
    px(g, 1016, ty + 3, 520, 1, 'rgba(30, 50, 80, 0.55)');
  }

  // Прогар у охладителя и лужа хладагента.
  dirtPatch(g, rnd, 1470, 960, 36, 14, 'rgba(0, 0, 0, 0.45)');
  dirtPatch(g, rnd, 1180, 960, 28, 10, 'rgba(30, 70, 100, 0.26)');

  for (i = 0; i < 4; i++) {
    crack(g, rnd, a.x + randInt(rnd, 40, a.w - 40), a.y + randInt(rnd, 40, a.h - 40),
      rnd() * 6.28, randInt(rnd, 20, 50), 1, 1);
  }
}

// Грязь у основания стен — только за пределами прежней комнаты.
function edgeGrime(g, rnd) {
  for (var ty = 0; ty < ROWS; ty++) {
    for (var tx = 0; tx < COLS; tx++) {
      if (solidTile(tx, ty)) continue;
      var x = tx * TILE;
      var y = ty * TILE;
      if (inLegacyRoom(x + 8, y + 8)) continue;

      var nearN = solidTile(tx, ty - 1);
      var nearS = solidTile(tx, ty + 1);
      var nearW = solidTile(tx - 1, ty);
      var nearE = solidTile(tx + 1, ty);
      if (!(nearN || nearS || nearW || nearE)) continue;
      if (rnd() > 0.38) continue;

      var cx = x + 8 + (nearW ? -6 : nearE ? 6 : randInt(rnd, -5, 5));
      var cy = y + 8 + (nearN ? -6 : nearS ? 6 : randInt(rnd, -5, 5));
      dirtPatch(g, rnd, cx, cy, randInt(rnd, 6, 12), randInt(rnd, 4, 8),
        rnd() < 0.75 ? 'rgba(0, 0, 0, 0.34)' : 'rgba(58, 44, 26, 0.30)');
    }
  }
}

function paintRoomFloors(g) {
  var rnd = mulberry32(3501);

  for (var i = 0; i < AREAS.length; i++) {
    var a = AREAS[i];
    if (a.kind === 'hub') continue;

    g.save();
    g.beginPath();
    g.rect(a.x, a.y, a.w, a.h);
    g.clip();

    if (a.kind === 'corridor') floorCorridor(g, rnd, a);
    else if (a.id === 'lab') floorLab(g, rnd, a);
    else if (a.id === 'medical') floorMedical(g, rnd, a);
    else if (a.id === 'generator') floorGenerator(g, rnd, a);
    else if (a.id === 'storage') floorStorage(g, rnd, a);
    else if (a.id === 'server') floorServer(g, rnd, a);

    g.restore();
  }

  edgeGrime(g, rnd);
}

function buildFloor() {
  // 1) Прежняя комната — прежним кодом (тот же рисунок, что и в этапе 3.4.1).
  setPaintDims(LEGACY.w, LEGACY.h);
  var legacy = paintFloorLayers(null);

  // 2) Вся станция; прежнюю комнату пропускаем — её рисунок переносится ниже.
  setPaintDims(WIDTH, HEIGHT);
  var c = paintFloorLayers(function (x, y) {
    return inLegacyRoom(x, y) || solidPx(x, y);
  });
  var g = c.getContext('2d');

  g.drawImage(legacy,
    WALL, WALL, LEGACY.w - WALL * 2, LEGACY.h - WALL * 2,
    WALL, WALL, LEGACY.w - WALL * 2, LEGACY.h - WALL * 2);

  paintRoomFloors(g);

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


// ---- Новые предметы обстановки (этап 3.5.1) ----
// Каждый предмет рисуется один раз в маленький холст ровно по размеру своего коллайдера,
// в кадре — один drawImage. Рисунок стабилен: seed берётся из id предмета.

var PROP_TYPES = {};

function hashStr(s) {
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function propCtx(g) {
  return {
    r: function (x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); },
    circ: function (cx, cy, rad, c) {
      g.fillStyle = c;
      for (var dy = -rad; dy <= rad; dy++) {
        var dx = Math.floor(Math.sqrt(rad * rad - dy * dy + 0.5));
        g.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
      }
    }
  };
}

function boxBase(p, w, h, body, hi, lo) {
  p.r(0, 0, w, h, '#050607');
  p.r(1, 1, w - 2, h - 2, body);
  p.r(1, 1, w - 2, 1, hi);
  p.r(1, 1, 1, h - 2, hi);
  p.r(1, h - 2, w - 2, 1, lo);
  p.r(w - 2, 1, 1, h - 2, lo);
}

function ri(rnd, n) {
  return Math.floor(rnd() * n);
}

PROP_TYPES.labtable = function (p, w, h, rnd) {
  boxBase(p, w, h, '#33403f', '#5d7270', '#151c1c');
  p.r(3, 3, w - 6, h - 7, '#3d4b4a');
  p.r(3, 3, w - 6, 1, '#6b8280');
  p.r(3, h - 4, w - 6, 1, '#1d2525');

  var liquids = ['#2d6b5a', '#7a3a2c', '#4a5c3a', '#3a4a6a'];
  var n = Math.floor(w / 24);

  for (var i = 0; i < n; i++) {
    var x = 6 + i * 22 + ri(rnd, 6);
    var kind = ri(rnd, 3);

    if (kind === 0) {
      p.r(x, 6, 6, 9, '#142022');
      p.r(x + 1, 8, 4, 6, liquids[ri(rnd, 4)]);
      p.r(x + 1, 8, 4, 1, '#a5beb8');
    } else if (kind === 1) {
      p.r(x, 8, 11, 7, '#8e8a74');
      p.r(x + 1, 9, 7, 1, '#5a574a');
      p.r(x + 1, 11, 5, 1, '#5a574a');
      p.r(x + 6, 13, 6, 3, '#4a1410');
    } else {
      p.r(x, 5, 9, 4, '#20282b');
      p.r(x + 2, 9, 4, 7, '#2b353a');
      p.r(x + 1, 6, 3, 1, '#7d8d92');
    }
  }

  p.r(w - 14, h - 11, 8, 5, '#10181a');
  p.r(w - 12, h - 10, 2, 1, '#a43228');
};

PROP_TYPES.labrig = function (p, w, h, rnd) {
  boxBase(p, w, h, '#1f2a30', '#4b5d66', '#0c1114');

  for (var i = 0; i < 5; i++) {
    var x = 8 + i * 23;
    p.r(x, 5, 15, 26, '#0b1214');
    p.r(x + 2, 8, 11, 21, i % 2 ? '#1b4642' : '#46281c');
    p.r(x + 3, 9, 2, 18, i % 2 ? '#6fb8aa' : '#a86a3a');
    p.r(x - 1, 4, 17, 3, '#586870');
    p.r(x + 5, 3, 5, 2, '#8a9aa0');
  }

  p.r(5, 33, w - 10, 11, '#0f171a');
  p.r(8, 35, 44, 7, '#0b3733');
  p.r(9, 36, 30, 1, '#4f9a8c');
  p.r(9, 38, 22, 1, '#2d665f');
  p.r(9, 40, 36, 1, '#2d665f');
  p.r(60, 36, 3, 3, '#a43228');
  p.r(66, 36, 3, 3, '#8a6a28');
  p.r(72, 36, 3, 3, '#2e6b4d');
  p.r(82, 36, 34, 5, '#151e22');
  p.r(84, 37, 30, 1, '#53646b');
  p.r(w - 14, 44, 2, 3, '#7a4a2a');
};

PROP_TYPES.labcab = function (p, w, h, rnd) {
  boxBase(p, w, h, '#3b4649', '#667a7e', '#161d1f');
  var vertical = h >= w;
  var len = vertical ? h : w;
  var n = Math.max(1, Math.floor((len - 6) / 22));
  var cell = Math.floor((len - 6) / n);

  for (var i = 0; i < n; i++) {
    var o = 3 + i * cell;

    if (vertical) {
      p.r(4, o, w - 8, cell - 3, '#16262a');
      p.r(5, o + 1, w - 10, 1, '#4e6c70');
      p.r(w - 8, o + cell / 2 - 2, 2, 5, '#8d9ea2');
      if (rnd() < 0.5) {
        p.r(6, o + 4, 3, 1, '#9db4b8');
        p.r(8, o + 5, 2, 1, '#9db4b8');
        p.r(10, o + 6, 3, 1, '#9db4b8');
      }
    } else {
      p.r(o, 4, cell - 3, h - 8, '#16262a');
      p.r(o + 1, 5, 1, h - 10, '#4e6c70');
    }
  }
};

PROP_TYPES.labfridge = function (p, w, h) {
  boxBase(p, w, h, '#4c5759', '#7b8e92', '#192022');
  p.r(3, 3, w - 6, 8, '#2a3437');
  for (var i = 0; i < 5; i++) p.r(5 + i * 6, 5, 4, 1, '#10181a');
  p.r(3, 14, w - 6, 1, '#10181a');
  p.r(w - 9, 17, 2, 10, '#9aaeb2');
  p.r(6, 18, 9, 5, '#0b1618');
  p.r(7, 19, 3, 1, '#a43228');
  p.r(8, h - 7, w - 16, 2, '#1d2527');
};

PROP_TYPES.bed = function (p, w, h, rnd) {
  p.r(0, 0, w, h, '#050607');
  p.r(1, 1, w - 2, h - 2, '#252c2e');
  p.r(1, 8, 2, h - 12, '#6b7679');
  p.r(w - 3, 8, 2, h - 12, '#6b7679');
  p.r(3, 12, w - 6, h - 16, '#515c56');
  p.r(3, 12, w - 6, 1, '#75827b');
  p.r(5, 3, w - 10, 11, '#8c9088');
  p.r(5, 3, w - 10, 1, '#b4b8ae');
  p.r(5, 13, w - 10, 1, '#4b4e48');

  var blankets = ['#2d4044', '#3a3f35', '#34303a'];
  var by = 30 + ri(rnd, 8);
  p.r(3, by, w - 6, h - by - 4, blankets[ri(rnd, 3)]);
  p.r(3, by, w - 6, 2, '#1a2224');
  p.r(5, by + 6, w - 10, 1, 'rgba(0,0,0,0.35)');

  var stains = ri(rnd, 4);
  for (var i = 0; i < stains; i++) {
    p.r(5 + ri(rnd, w - 16), 14 + ri(rnd, h - 26), 3 + ri(rnd, 5), 2 + ri(rnd, 3), '#4a1410');
  }

  p.r(2, h - 4, 4, 3, '#10181a');
  p.r(w - 6, h - 4, 4, 3, '#10181a');
};

PROP_TYPES.medcab = function (p, w, h, rnd) {
  boxBase(p, w, h, '#59635f', '#8a968f', '#1c2220');
  var horizontal = w >= h;
  var len = horizontal ? w : h;
  var n = Math.max(1, Math.floor(len / 28));
  var cell = Math.floor(len / n);

  for (var i = 1; i < n; i++) {
    if (horizontal) p.r(i * cell, 3, 1, h - 6, '#1f2624');
    else p.r(3, i * cell, w - 6, 1, '#1f2624');
  }

  var cx = Math.floor(w / 2);
  var cy = Math.floor(h / 2);
  p.r(cx - 1, cy - 3, 3, 7, '#8c2a24');
  p.r(cx - 3, cy - 1, 7, 3, '#8c2a24');

  if (horizontal) {
    p.r(cell - 4, Math.floor(h / 2) - 2, 2, 5, '#c0c9c4');
    p.r(3, 3, w - 6, 1, '#a9b5ae');
  } else {
    p.r(Math.floor(w / 2) - 2, cell - 4, 5, 2, '#c0c9c4');
    p.r(3, 3, 1, h - 6, '#a9b5ae');
  }

  if (rnd() < 0.8) p.r(3 + ri(rnd, Math.max(1, w - 10)), h - 6, 5, 2, '#4a1410');
};

PROP_TYPES.exam = function (p, w, h) {
  boxBase(p, w, h, '#3a4244', '#6a787c', '#12181a');
  p.r(4, 6, 40, h - 12, '#4a524e');
  p.r(4, 6, 40, 1, '#7b857f');
  p.r(6, 9, 14, h - 18, '#5a625c');
  p.r(48, 5, 20, 12, '#20282b');
  p.r(50, 7, 16, 3, '#8a9a9c');
  p.r(52, 12, 3, 3, '#a8a46a');
  p.r(58, 12, 3, 3, '#8a9a9c');
  p.r(46, 22, 22, 2, '#586870');
  p.r(60, 26, 6, 7, '#4a1410');
};

PROP_TYPES.transformer = function (p, w, h, rnd) {
  boxBase(p, w, h, '#262d33', '#4f5d68', '#0c1013');

  for (var x = 5; x < w - 5; x += 4) {
    p.r(x, 24, 2, h - 38, '#151a1e');
    p.r(x + 2, 24, 1, h - 38, '#3c4954');
  }

  var n = Math.floor((w - 12) / 26);
  for (var i = 0; i < n; i++) {
    var cx = 16 + i * 26 + Math.floor((w - 12 - n * 26) / 2);
    p.circ(cx, 13, 7, '#2a1c14');
    p.circ(cx, 13, 5, '#6b3a22');
    p.circ(cx - 1, 12, 2, '#a86a3a');
    p.r(cx - 1, 20, 3, 5, '#8a9298');
  }

  for (var s = 0; s < w - 2; s += 8) p.r(1 + s, h - 9, Math.min(8, w - 2 - s), 3, (s / 8) % 2 ? '#0c0d0e' : '#85712f');

  p.r(w - 18, 30, 12, 9, '#6a5a22');
  p.r(w - 16, 32, 8, 5, '#c3a63a');
  p.r(w - 13, 33, 2, 2, '#1a1608');

  if (rnd() < 0.8) p.r(8 + ri(rnd, w - 24), 40, 2, 10, 'rgba(90, 50, 25, 0.7)');
};

PROP_TYPES.turbine = function (p, w, h, rnd) {
  p.r(0, 0, w, h, '#050607');
  p.r(1, h - 14, w - 2, 13, '#10151a');
  p.r(1, h - 14, w - 2, 1, '#2c353d');

  for (var b = 6; b < w - 6; b += 22) {
    p.r(b, h - 12, 5, 3, '#6b7882');
    p.r(b + 9, h - 6, 5, 3, '#6b7882');
  }

  var tones = ['#46515c', '#3d4852', '#323c46', '#28303a', '#232a33', '#1b2128'];
  for (var i = 0; i < 6; i++) {
    p.r(10, 18 + i * 3, w - 20, 3, tones[i]);
    p.r(10, 18 + (11 - i) * 3, w - 20, 3, tones[Math.min(5, i + 1)]);
  }

  for (var x = 26; x < w - 24; x += 16) {
    p.r(x, 15, 5, 42, '#0f1418');
    p.r(x + 1, 16, 1, 40, '#6a7882');
  }

  p.r(2, 12, 10, 48, '#3b4650');
  p.r(2, 12, 10, 1, '#7b8892');
  p.r(w - 12, 12, 10, 48, '#3b4650');
  p.r(w - 12, 12, 10, 1, '#7b8892');

  for (var k = 0; k < 4; k++) {
    p.r(4, 16 + k * 11, 2, 2, '#98a3aa');
    p.r(w - 7, 16 + k * 11, 2, 2, '#98a3aa');
  }

  p.r(w / 2 - 10, 3, 20, 12, '#20282e');
  p.circ(w / 2, 9, 4, '#0b1013');
  p.circ(w / 2, 9, 3, '#bdb89a');
  p.r(w / 2, 6, 1, 4, '#8a2a24');
  p.r(w - 40, 4, 22, 5, '#7a4a2a');

  for (var s = 0; s < 6; s++) {
    p.r(14 + ri(rnd, w - 40), 22 + ri(rnd, 30), 2 + ri(rnd, 3), 6 + ri(rnd, 10), 'rgba(110, 62, 30, 0.55)');
  }
};

PROP_TYPES.tank = function (p, w, h, rnd) {
  p.r(0, 0, w, h, '#050607');
  p.r(6, 0, w - 12, h, '#050607');
  p.r(1, 6, w - 2, h - 12, '#2d353c');
  p.r(6, 1, w - 12, h - 2, '#2d353c');
  p.r(1, 6, 3, h - 12, '#4d5a64');
  p.r(w - 4, 6, 3, h - 12, '#171c20');

  var cx = Math.floor(w / 2);
  var cy = Math.floor(h / 2);
  p.circ(cx, cy, 30, '#232b32');
  p.circ(cx, cy, 28, '#38434c');
  p.circ(cx - 2, cy - 2, 22, '#434f59');
  p.circ(cx, cy, 10, '#1b2228');
  p.circ(cx, cy, 8, '#4b5963');
  p.r(cx - 6, cy - 1, 13, 3, '#20282d');
  p.r(cx - 1, cy - 6, 3, 13, '#20282d');

  for (var i = 0; i < 8; i++) {
    var a = i * Math.PI / 4;
    p.r(Math.round(cx + Math.cos(a) * 25), Math.round(cy + Math.sin(a) * 25), 2, 2, '#98a3aa');
  }

  p.r(w - 12, h - 20, 9, 6, '#6a5a22');
  p.r(w - 10, h - 19, 5, 3, '#c3a63a');

  for (var s = 0; s < 5; s++) {
    p.r(8 + ri(rnd, w - 20), 4 + ri(rnd, h - 20), 2, 6 + ri(rnd, 12), 'rgba(110, 62, 30, 0.5)');
  }
};

PROP_TYPES.ctrlpanel = function (p, w, h, rnd) {
  boxBase(p, w, h, '#2a343a', '#566872', '#0e1316');

  p.r(6, 5, 32, 17, '#071214');
  p.r(7, 6, 30, 15, '#0f3330');
  p.r(8, 7, 20, 1, '#4f9a8c');
  p.r(8, 10, 26, 1, '#2d665f');
  p.r(8, 13, 18, 1, '#2d665f');
  p.r(8, 16, 24, 1, '#2d665f');

  p.r(44, 5, 20, 17, '#071214');
  p.circ(54, 13, 6, '#0b1113');
  p.circ(54, 13, 5, '#aeb2a0');
  p.r(54, 9, 1, 5, '#8a2a24');
  p.r(54, 13, 4, 1, '#8a2a24');

  for (var i = 0; i < 6; i++) {
    p.r(70 + (i % 3) * 7, 7 + Math.floor(i / 3) * 7, 5, 5, ['#8a2a24', '#8a6a28', '#2e6b4d'][i % 3]);
  }

  p.r(6, 26, w - 12, 8, '#10181b');
  for (var k = 0; k < 10; k++) p.r(9 + k * 8, 28, 4, 4, rnd() < 0.3 ? '#9a7838' : '#738187');
};

PROP_TYPES.barrels = function (p, w, h, rnd) {
  p.r(0, 0, w, h, 'rgba(0,0,0,0)');
  var cols = ['#5a3a22', '#2d4a66', '#3d4a2c', '#6a2a24'];
  var spots = [[12, 12], [35, 13], [13, 35], [35, 35]];

  for (var i = 0; i < 4; i++) {
    var cx = spots[i][0];
    var cy = spots[i][1];
    var c = cols[(i + ri(rnd, 3)) % 4];
    p.circ(cx, cy, 11, '#050607');
    p.circ(cx, cy, 10, c);
    p.circ(cx - 1, cy - 1, 7, 'rgba(255,255,255,0.10)');
    p.circ(cx, cy, 4, '#171b1e');
    p.circ(cx, cy, 2, '#7b8790');
    p.r(cx - 10, cy - 1, 3, 3, 'rgba(0,0,0,0.35)');
    p.r(cx + 7, cy - 1, 3, 3, 'rgba(0,0,0,0.35)');
    p.r(cx - 8, cy - 6, 2, 1, '#98a3aa');
  }

  p.r(21, 40, 6, 3, '#1a1008');
};

PROP_TYPES.shelf = function (p, w, h, rnd) {
  p.r(0, 0, w, h, '#050607');
  p.r(1, 1, w - 2, h - 2, '#2c3338');
  p.r(1, 1, w - 2, 1, '#566068');
  p.r(2, 3, w - 4, h - 6, '#0e1215');

  var horizontal = w >= h;
  var boxes = ['#4a3a28', '#5a4a34', '#3a4046', '#5c5e56', '#3e3326', '#4a4034'];

  if (horizontal) {
    var rows = h >= 36 ? 2 : 1;
    var rh = Math.floor((h - 6) / rows);

    for (var r = 0; r < rows; r++) {
      var x = 3;
      while (x < w - 8) {
        var bw = 8 + ri(rnd, 12);
        if (x + bw > w - 3) bw = w - 3 - x;
        if (rnd() > 0.2) {
          var bh = rh - 2 - ri(rnd, 4);
          p.r(x, 3 + r * rh + (rh - 2 - bh), bw - 1, bh, boxes[ri(rnd, boxes.length)]);
          p.r(x, 3 + r * rh + (rh - 2 - bh), bw - 1, 1, 'rgba(255,255,255,0.12)');
          p.r(x + 2, 3 + r * rh + (rh - 2 - bh) + 3, Math.max(1, bw - 5), 1, '#a8a48a');
        }
        x += bw + 1;
      }
      p.r(2, 3 + (r + 1) * rh - 1, w - 4, 1, '#424b52');
    }
  } else {
    var cols = w >= 36 ? 2 : 1;
    var cw = Math.floor((w - 4) / cols);

    for (var c = 0; c < cols; c++) {
      var y = 3;
      while (y < h - 8) {
        var bh2 = 8 + ri(rnd, 14);
        if (y + bh2 > h - 3) bh2 = h - 3 - y;
        if (rnd() > 0.2) {
          p.r(3 + c * cw, y, cw - 3, bh2 - 1, boxes[ri(rnd, boxes.length)]);
          p.r(3 + c * cw, y, cw - 3, 1, 'rgba(255,255,255,0.12)');
        }
        y += bh2 + 1;
      }
    }
  }

  for (var i = 0; i < 2; i++) p.r(1 + (w - 4) * i, 1, 2, h - 2, '#4a545c');
};

PROP_TYPES.cargo = function (p, w, h, rnd) {
  boxBase(p, w, h, '#4a3a28', '#7a6244', '#1a130b');

  for (var y = 8; y < h - 3; y += 8) p.r(2, y, w - 4, 1, '#2a1f14');
  p.r(2, 2, 4, h - 4, '#3a3a3a');
  p.r(w - 6, 2, 4, h - 4, '#3a3a3a');
  p.r(3, 3, 2, 2, '#98a3aa');
  p.r(w - 5, 3, 2, 2, '#98a3aa');

  for (var i = 0; i < Math.min(w, h) - 14; i++) {
    p.r(7 + i, 7 + i, 1, 1, 'rgba(20, 14, 8, 0.7)');
  }

  var cx = Math.floor(w / 2);
  p.r(cx - 4, Math.floor(h / 2) - 3, 9, 7, '#85712f');
  p.r(cx - 2, Math.floor(h / 2) - 1, 5, 3, '#1a1608');

  if (rnd() < 0.7) p.r(8 + ri(rnd, w - 20), h - 6, 8, 3, 'rgba(0,0,0,0.4)');
};

PROP_TYPES.pallet = function (p, w, h, rnd) {
  p.r(0, 0, w, h, '#050607');
  p.r(1, 1, w - 2, h - 2, '#3a3022');

  for (var i = 0; i < 4; i++) {
    var x = 3 + (i % 2) * 30;
    var y = 3 + Math.floor(i / 2) * 30;
    p.r(x, y, 28, 28, '#4a4c46');
    p.r(x, y, 28, 1, '#8a8c84');
    p.r(x, y, 1, 28, '#7a7c74');
    p.r(x + 2, y + 6, 24, 1, 'rgba(210,220,225,0.18)');
    p.r(x + 2, y + 15, 24, 1, 'rgba(210,220,225,0.14)');
    p.r(x + 5, y + 10, 8, 5, '#a8a48a');
    p.r(x, y + 27, 28, 1, '#14171a');
  }

  p.r(30, 3, 3, 58, '#2a2318');
  p.r(3, 30, 58, 3, '#2a2318');
  p.r(40 + ri(rnd, 10), 40 + ri(rnd, 10), 7, 4, '#3a2c1a');
};

PROP_TYPES.rack = function (p, w, h, rnd) {
  var state = rnd();
  p.r(0, 0, w, h, '#050607');
  p.r(1, 1, w - 2, h - 2, '#161c20');
  p.r(1, 1, w - 2, 7, '#2b343a');
  p.r(1, 1, w - 2, 1, '#566872');

  for (var v = 0; v < 5; v++) p.r(4 + v * 7, 4, 4, 1, '#0b1013');

  for (var s = 0; s < 5; s++) {
    var y = 10 + s * 12;
    p.r(3, y, w - 6, 10, '#0c1114');
    p.r(3, y, w - 6, 1, '#27313a');
    p.r(w - 9, y + 3, 4, 4, '#1a2227');

    if (state < 0.55) {
      p.r(6, y + 3, 2, 2, rnd() < 0.8 ? '#2e8a5d' : '#8a6a28');
      p.r(10, y + 3, 2, 2, rnd() < 0.5 ? '#2e8a5d' : '#10181a');
      p.r(14, y + 5, 8, 1, '#26323a');
    } else if (state < 0.78) {
      if (s % 2 === 0) p.r(6, y + 3, 2, 2, '#b43d32');
      p.r(14, y + 5, 8, 1, '#26323a');
    } else {
      p.r(14, y + 5, 8, 1, '#1a232a');
    }
  }

  var cc = ['#8a5c34', '#2a3a5a', '#3a3a3a'];
  for (var k = 0; k < 3; k++) {
    var cx = 6 + ri(rnd, w - 14);
    p.r(cx, h - 10, 2, 9, cc[k]);
  }

  p.r(2, h - 3, w - 4, 2, '#0a0e10');
};

PROP_TYPES.cooler = function (p, w, h) {
  boxBase(p, w, h, '#3a444a', '#6a7a82', '#10171a');

  for (var i = 0; i < 2; i++) {
    var cx = 26 + i * 44;
    p.circ(cx, 26, 19, '#0b1013');
    p.circ(cx, 26, 17, '#222b31');
    p.circ(cx, 26, 4, '#586870');

    for (var b = 0; b < 4; b++) {
      var a = b * Math.PI / 2 + (i ? 0.5 : 0.1);
      for (var t = 5; t < 16; t++) {
        p.r(Math.round(cx + Math.cos(a) * t), Math.round(26 + Math.sin(a) * t), 3, 2, '#3a454d');
      }
    }
  }

  for (var s = 0; s < w - 2; s += 8) p.r(1 + s, h - 7, Math.min(8, w - 2 - s), 3, (s / 8) % 2 ? '#0c0d0e' : '#85712f');
  p.r(w - 12, 6, 6, 3, '#2e6b4d');
  p.r(w - 12, 12, 6, 3, '#8a2a24');
};

PROP_TYPES.ups = function (p, w, h, rnd) {
  boxBase(p, w, h, '#252d33', '#4b5a64', '#0b0f12');

  for (var j = 0; j < 6; j++) {
    for (var i = 0; i < 3; i++) {
      var x = 5 + i * 19;
      var y = 5 + j * 14;
      p.r(x, y, 17, 12, '#10181c');
      p.r(x + 1, y + 1, 15, 10, '#1d2a31');
      p.r(x + 3, y, 3, 2, '#8a2a24');
      p.r(x + 11, y, 3, 2, '#0a0a0a');
      if (rnd() < 0.15) p.r(x + 4, y + 5, 8, 2, '#8a6a28');
    }
  }

  p.r(w - 14, h - 11, 10, 7, '#6a5a22');
  p.r(w - 12, h - 10, 6, 4, '#c3a63a');
  p.r(2, h - 4, w - 4, 2, '#0a0e10');
};

PROP_TYPES.column = function (p, w, h, rnd) {
  p.r(0, 0, w, h, '#050607');
  p.r(1, 1, w - 2, h - 2, '#2b2e32');
  p.r(1, 1, w - 2, 2, '#4f545b');
  p.r(1, 1, 2, h - 2, '#464b52');
  p.r(w - 3, 1, 2, h - 2, '#16181b');
  p.r(1, h - 3, w - 2, 2, '#16181b');
  p.r(4, 4, w - 8, h - 8, '#33373c');
  p.r(5, 5, w - 10, 1, '#4a4f56');

  for (var s = 0; s < w - 2; s += 6) p.r(1 + s, h - 8, Math.min(6, w - 2 - s), 3, (s / 6) % 2 ? '#0c0d0e' : '#85712f');

  for (var i = 0; i < 4; i++) p.r(5 + ri(rnd, w - 12), 5 + ri(rnd, h - 18), 2, 2, '#1a1c1f');
  p.r(8 + ri(rnd, 10), 8, 1, 10, '#0b0c0e');
};

PROP_TYPES.rubble = function (p, w, h, rnd) {
  var cx = w / 2;
  var cy = h / 2;
  var tones = ['#2b2e32', '#383b40', '#1d1f22', '#4a4d52', '#3a2c20', '#5a3a22'];
  var n = Math.floor(w * h / 7);

  for (var i = 0; i < n; i++) {
    var x = Math.floor(rnd() * w);
    var y = Math.floor(rnd() * h);
    var dx = (x - cx) / (w / 2);
    var dy = (y - cy) / (h / 2);
    if (Math.pow(Math.abs(dx), 3) + Math.pow(Math.abs(dy), 3) > 1.05 + rnd() * 0.25) continue;

    var bw = 2 + ri(rnd, 5);
    var bh = 2 + ri(rnd, 4);
    var col = tones[ri(rnd, tones.length)];
    p.r(x, y, Math.min(bw, w - x), Math.min(bh, h - y), col);
    p.r(x, y, Math.min(bw, w - x), 1, 'rgba(180, 190, 200, 0.22)');
    p.r(x, Math.min(h - 1, y + bh - 1), Math.min(bw, w - x), 1, 'rgba(0, 0, 0, 0.5)');
  }

  for (var k = 0; k < 3; k++) {
    var rx = 3 + ri(rnd, Math.max(1, w - 8));
    var ry = 2 + ri(rnd, Math.max(1, h - 10));
    p.r(rx, ry, 1, 6 + ri(rnd, 8), '#6a3a1e');
    p.r(rx, ry, 1, 1, '#a86a3a');
  }

  for (var d = 0; d < 14; d++) p.r(ri(rnd, w), ri(rnd, h), 1, 1, 'rgba(120, 118, 110, 0.5)');
};

var propCache = {};

// Главный электрощиток (этап: визуал). Настенный шкаф 104×56 на северной стене Центрального поста.
// Только внешний вид: гнездо предохранителя пустое, взаимодействия и механики нет.
PROP_TYPES.fusebox = function (p, w, h, rnd) {
  var INK = '#050607', Y = '#b0902d', K = '#0b0c0e', i, j, x, y;

  function hazard(hx, hy, hw, hh, wear) {          // жёлто-чёрная полоса, часть краски стёрта
    for (j = 0; j < hh; j++) {
      for (i = 0; i < hw; i++) {
        var on = ((i + j) % 8) < 4;
        var c = on ? Y : K;
        if (on && j === 0) c = '#c9a73b';
        if (rnd() < wear) c = on ? '#6b5a22' : '#3a434a';
        p.r(hx + i, hy + j, 1, 1, c);
      }
    }
  }

  function led(lx, ly, lit, cracked) {              // красный индикатор 3×3 с шайбой
    if (lit) p.r(lx - 2, ly - 2, 7, 7, 'rgba(210, 40, 30, 0.1)');
    p.r(lx - 1, ly - 1, 5, 5, INK);
    p.r(lx, ly, 3, 3, lit ? '#d2352c' : '#4a1613');
    if (lit) p.r(lx, ly, 1, 1, '#ff8a70');
    else p.r(lx + 2, ly + 2, 1, 1, '#2a0d0b');
    if (cracked) { p.r(lx, ly + 2, 1, 1, '#0b0c0e'); p.r(lx + 1, ly + 1, 1, 1, '#9aa6a7'); p.r(lx + 2, ly, 1, 1, '#0b0c0e'); }
  }

  function screw(sx, sy) { p.r(sx, sy, 2, 2, '#1a2025'); p.r(sx, sy, 1, 1, '#8a959b'); }

  // --- Корпус: крышка сверху, лицевая сторона, тёмная боковина справа, цоколь ---
  p.r(0, 0, w, h, INK);
  p.r(1, 1, w - 2, 4, '#3d4750');                   // верхняя грань (виден верх шкафа)
  p.r(1, 1, w - 2, 1, '#6f7c85');
  p.r(1, 4, w - 2, 1, '#151a1e');
  p.r(1, 5, w - 4, 45, '#2d343a');                  // лицевая панель
  p.r(1, 5, 1, 45, '#56636d');
  p.r(w - 3, 5, 2, 45, '#171c20');                  // правая боковина в тени
  p.r(w - 4, 5, 1, 45, '#10151a');
  p.r(1, 50, w - 2, 1, '#2a3036');                  // цоколь
  p.r(1, 51, w - 2, 3, '#151a1e');

  // Кабельные вводы в стену сверху.
  [[15, 7], [82, 7]].forEach(function (c) {
    p.r(c[0], 0, c[1], 5, '#12171a');
    p.r(c[0] + 1, 0, 1, 5, '#3a444c');
    p.r(c[0] - 1, 3, c[1] + 2, 1, '#4d5963');
    p.r(c[0] - 1, 4, c[1] + 2, 1, '#0b0d0f');
  });
  p.r(52, 0, 2, 4, '#0b0d0f');                      // оборванный провод
  p.r(52, 3, 1, 1, '#8a5c34');

  // Дверца: рама, плоскость, фаски, петли слева.
  p.r(4, 7, 91, 39, '#0b0d10');
  p.r(5, 8, 89, 37, '#363f46');
  p.r(5, 8, 89, 1, '#5e6c76');
  p.r(5, 8, 1, 37, '#4a5760');
  p.r(5, 44, 89, 1, '#1b2126');
  p.r(93, 8, 1, 37, '#1b2126');
  p.r(2, 12, 3, 6, '#0b0d10'); p.r(2, 12, 2, 1, '#8a959b'); p.r(3, 13, 1, 4, '#4d5963');
  p.r(2, 34, 3, 6, '#0b0d10'); p.r(2, 34, 2, 1, '#8a959b'); p.r(3, 35, 1, 4, '#4d5963');

  // Износ под панелями: подтёки ржавчины, выбитая краска, царапины.
  for (i = 0; i < 4; i++) {
    x = 10 + ri(rnd, 80); y = 17;
    var len = 4 + ri(rnd, 8);
    p.r(x, y, 1, len, '#35221a');
    p.r(x, y + len, 1, 1, '#5a3a22');
  }
  for (i = 0; i < 26; i++) {
    x = 7 + ri(rnd, 85); y = 17 + ri(rnd, 26);
    p.r(x, y, 1 + ri(rnd, 2), 1, i % 3 ? '#7b878e' : '#1b2126');
  }
  for (i = 0; i < 7; i++) {                         // диагональные царапины
    x = 8 + ri(rnd, 78); y = 17 + ri(rnd, 22);
    var n = 4 + ri(rnd, 6);
    for (j = 0; j < n; j++) p.r(x + j, y + j, 1, 1, j % 4 === 3 ? '#1b2126' : '#8a959b');
  }

  // Предупреждающая полоса сверху дверцы.
  p.r(7, 9, 85, 8, INK);
  hazard(8, 10, 83, 6, 0.1);

  // --- Левый блок: три автомата ---
  p.r(8, 20, 28, 19, INK);
  p.r(9, 21, 26, 17, '#222a30');
  p.r(9, 21, 26, 1, '#46525b');
  for (i = 0; i < 3; i++) {
    x = 12 + i * 8;
    var up = i !== 1;
    p.r(x, 23, 6, 13, INK);
    p.r(x + 1, 24, 4, 11, '#0f1316');
    var ly = up ? 24 : 30;
    p.r(x + 1, ly, 4, 5, '#8f9aa0');
    p.r(x + 1, ly, 4, 1, '#c4ccd0');
    p.r(x + 1, ly + 4, 4, 1, '#4d5963');
    if (!up) p.r(x + 1, ly + 2, 4, 1, '#a02a24');
    p.r(x + 2, 22, 2, 1, up ? '#2e6b4d' : '#6a1d19');
  }
  screw(10, 22); screw(32, 22);

  // --- Центральный блок: ПУСТОЕ гнездо предохранителя ---
  p.r(38, 18, 24, 21, INK);
  p.r(39, 19, 22, 19, '#1d2328');
  p.r(39, 19, 22, 1, '#46525b');
  p.r(39, 19, 1, 19, '#38414a');
  p.r(41, 21, 18, 14, '#050607');                   // ниша
  p.r(42, 22, 16, 12, '#0a0d0f');
  p.r(42, 22, 16, 2, '#030405');
  p.r(43, 25, 3, 7, '#5a3a22');                     // латунные контакты-зажимы
  p.r(43, 25, 3, 1, '#c79a5a');
  p.r(54, 25, 3, 7, '#5a3a22');
  p.r(54, 25, 3, 1, '#c79a5a');
  p.r(46, 28, 1, 1, '#2a3036'); p.r(53, 28, 1, 1, '#2a3036');
  p.r(47, 33, 6, 1, '#151a1e');                     // пыль на дне гнезда
  p.r(48, 31, 1, 1, '#1d2328');
  screw(40, 20); screw(58, 20); screw(40, 35); screw(58, 35);
  p.r(41, 36, 7, 1, '#6f7c85'); p.r(50, 36, 9, 1, '#4d5963');   // маркировка гнезда

  // --- Правый блок: индикаторы и переключатели ---
  p.r(64, 20, 28, 19, INK);
  p.r(65, 21, 26, 17, '#222a30');
  p.r(65, 21, 26, 1, '#46525b');
  led(68, 23, true); led(75, 23, false); led(82, 23, true, false); led(88, 23, true, true);
  p.circ(72, 32, 4, INK);                           // поворотный переключатель
  p.circ(72, 32, 3, '#7b858b');
  p.circ(72, 32, 1, '#2a3036');
  p.r(72, 29, 1, 3, '#a02a24');
  [80, 85].forEach(function (tx, k) {               // два малых тумблера
    p.r(tx, 28, 4, 8, INK);
    p.r(tx + 1, 29, 2, 6, '#0f1316');
    p.r(tx + 1, k ? 33 : 29, 2, 3, '#aab3b8');
  });
  p.r(90, 28, 1, 1, '#6a1d19');
  screw(66, 22); screw(88, 35);

  // Фиксирующая ручка справа и замок.
  p.r(87, 41, 6, 3, INK);
  p.r(88, 41, 4, 1, '#8f9aa0');
  p.r(94, 20, 2, 12, INK);
  p.r(94, 20, 1, 11, '#aab3b8');
  p.r(94, 22, 2, 1, '#4d5963');

  // Табличка «ВЫСОКОЕ НАПРЯЖЕНИЕ» и вентиляционные прорези.
  p.r(38, 40, 24, 5, INK);
  p.r(39, 41, 22, 3, '#7d2b25');
  p.r(40, 42, 4, 1, '#d8d0bf'); p.r(46, 42, 6, 1, '#d8d0bf'); p.r(54, 42, 5, 1, '#d8d0bf');
  p.r(41, 41, 1, 1, '#a0a89f');
  for (i = 0; i < 3; i++) { p.r(9, 41 + i, 23, 1, i === 1 ? '#0f1316' : '#1b2126'); }
  for (i = 0; i < 3; i++) { p.r(65, 41 + i, 18, 1, i === 1 ? '#0f1316' : '#1b2126'); }

  // Повреждение: оторванный угол дверцы, видна тёмная полость и провод.
  p.r(85, 39, 9, 7, '#363f46');
  p.r(86, 40, 8, 6, INK);
  p.r(88, 41, 6, 5, '#020303');
  p.r(85, 38, 3, 1, '#8f9aa0'); p.r(84, 39, 2, 1, '#6f7c85');   // загнутая кромка
  p.r(91, 43, 1, 3, '#8a5c34'); p.r(92, 45, 1, 1, '#c79a5a');
  p.r(87, 44, 2, 1, '#2a3036');

  // Вмятина у верхнего правого угла и скол краски на торце.
  p.r(w - 7, 1, 5, 3, '#4a555e');
  p.r(w - 6, 2, 4, 1, '#232a30');
  p.r(w - 2, 0, 2, 3, INK);
  p.r(w - 5, 4, 3, 1, '#0b0d0f');

  // Диагональный блик по дверце.
  for (i = 0; i < 6; i++) p.r(18 + i * 11, 9, 5, 36, 'rgba(255, 255, 255, 0.025)');

  // Цоколь: жёлто-чёрная полоса.
  hazard(2, 51, w - 4, 3, 0.08);
  p.r(2, 54, w - 4, 1, INK);

  // Подтёк масла/ржавчины на цоколе.
  p.r(24, 50, 1, 1, '#5a3a22'); p.r(70, 50, 2, 1, '#35221a');
};

// Неисправный электрощиток реакторной (этап: визуал). Корпус 48×56 с открытой дверцей и одним крупным
// предохранителем на двух заклёпках. Только внешний вид: извлечения предохранителя и взаимодействия нет.
PROP_TYPES.faultbox = function (p, w, h, rnd) {
  var INK = '#050607', Y = '#b0902d', K = '#0b0c0e', i, j, x, y;

  function hazard(hx, hy, hw, hh, wear) {
    for (j = 0; j < hh; j++) {
      for (i = 0; i < hw; i++) {
        var on = ((i + j) % 8) < 4;
        var c = on ? Y : K;
        if (on && j === 0) c = '#c9a73b';
        if (rnd() < wear) c = on ? '#6b5a22' : '#3a434a';
        p.r(hx + i, hy + j, 1, 1, c);
      }
    }
  }

  // Корпус: верхняя грань, лицевая сторона, тёмная боковина справа, цоколь.
  p.r(0, 0, w, h, INK);
  p.r(1, 1, w - 2, 4, '#3a444c');
  p.r(1, 1, w - 2, 1, '#667580');
  p.r(1, 4, w - 2, 1, '#151a1e');
  p.r(1, 5, w - 2, 45, '#2a3036');
  p.r(w - 3, 5, 2, 45, '#171c20');
  p.r(w - 4, 5, 1, 45, '#10151a');

  // Жёлто-чёрная полоса над проёмом.
  p.r(8, 5, 37, 5, INK);
  hazard(9, 6, 35, 3, 0.12);

  // Проём: нутро шкафа.
  p.r(9, 10, 35, 39, '#0a0d0f');
  p.r(10, 11, 33, 37, '#14191d');
  p.r(10, 11, 33, 2, '#07090a');
  p.r(10, 11, 2, 37, '#0b0e10');
  p.r(43, 11, 1, 37, '#232a30');
  p.r(10, 47, 33, 1, '#1d2328');

  // Открытая дверца слева: сорвана с одной петли, нижний угол оторван.
  p.r(1, 7, 8, 43, INK);
  p.r(2, 8, 6, 41, '#3c464e');
  p.r(2, 8, 1, 41, '#66747e');
  p.r(7, 9, 1, 39, '#161b1f');
  hazard(3, 14, 4, 28, 0.15);
  p.r(8, 14, 2, 4, INK); p.r(8, 14, 1, 1, '#aab3b8');
  p.r(8, 38, 2, 4, INK); p.r(9, 40, 1, 1, '#4d5963');
  p.r(1, 44, 4, 6, INK);
  p.r(2, 43, 3, 1, '#8f9aa0');
  p.r(3, 47, 1, 2, '#8a5c34');
  for (i = 0; i < 9; i++) p.r(2 + ri(rnd, 5), 9 + ri(rnd, 34), 1, 1, i % 2 ? '#8a959b' : '#1b2126');

  // Клеммы и подводящие жилы.
  [[12, 18], [36, 18], [12, 41], [36, 41]].forEach(function (c) {
    p.r(c[0], c[1], 5, 4, '#2a3036');
    p.r(c[0], c[1], 5, 1, '#8f9aa0');
    p.r(c[0] + 1, c[1] + 2, 3, 1, '#0b0d0f');
  });
  p.r(16, 19, 4, 1, '#8a5c34');
  p.r(32, 19, 4, 1, '#8a5c34');
  p.r(16, 42, 4, 1, '#5a3a22');
  // Оборванная жила справа внизу и подпалины вокруг клеммы.
  p.r(32, 42, 2, 1, '#8a5c34'); p.r(34, 43, 1, 3, '#8a5c34'); p.r(34, 46, 1, 1, '#c79a5a');
  p.r(35, 37, 7, 1, '#0b0d0f'); p.r(36, 38, 5, 1, '#1b1d1f');
  p.r(37, 24, 4, 3, '#0b0d0f'); p.r(38, 26, 3, 2, '#1b1d1f'); p.r(40, 22, 1, 2, '#0b0d0f');

  // Верхний и нижний зажимы держателя.
  p.r(17, 14, 18, 3, '#0b0d0f'); p.r(18, 14, 16, 1, '#4d5963');
  p.r(17, 44, 18, 3, '#0b0d0f'); p.r(18, 44, 16, 1, '#4d5963');

  // Предохранитель: латунные колпаки и керамический корпус.
  p.r(19, 17, 14, 4, '#7a5230');
  p.r(19, 17, 14, 1, '#c79a5a');
  p.r(19, 20, 14, 1, '#35221a');
  p.r(19, 40, 14, 4, '#7a5230');
  p.r(19, 40, 14, 1, '#c79a5a');
  p.r(19, 43, 14, 1, '#35221a');
  p.r(20, 21, 12, 19, '#a89c82');
  p.r(21, 21, 2, 19, '#cfc4a8');
  p.r(29, 21, 3, 19, '#6e644e');
  p.r(20, 28, 12, 6, '#d8d0bf');                    // бирка
  p.r(20, 29, 12, 1, '#a02a24');
  p.r(22, 31, 8, 1, '#4a4a42'); p.r(22, 33, 5, 1, '#6e644e');
  p.r(20, 21, 12, 3, '#1e1c18');                    // копоть сверху
  p.r(24, 24, 2, 4, '#2a2824'); p.r(30, 24, 2, 2, '#3a362e');
  p.r(27, 35, 1, 1, INK); p.r(28, 36, 1, 1, INK); p.r(28, 37, 1, 2, INK); p.r(26, 38, 1, 1, '#1e1c18');  // трещина

  // Две заклёпки: верхняя и нижняя.
  [[26, 19], [26, 42]].forEach(function (c) {
    p.circ(c[0], c[1], 2, INK);
    p.circ(c[0], c[1], 1, '#aab3b8');
    p.r(c[0] - 1, c[1] - 1, 1, 1, '#eef2f3');
    p.r(c[0] + 1, c[1] + 1, 1, 1, '#4d5963');
  });

  // Индикаторы: один мёртвый, один слабо тлеет.
  p.r(36, 13, 2, 2, '#3a100e');
  p.r(40, 13, 2, 2, '#c8322a'); p.r(40, 13, 1, 1, '#ff8a70');

  // Маркировка в нижнем левом углу проёма.
  p.r(12, 45, 4, 2, '#85712f'); p.r(12, 45, 4, 1, '#b0902d');

  // Износ: подтёки ржавчины, царапины, сколы, вмятина.
  for (i = 0; i < 3; i++) {
    x = 12 + ri(rnd, 30); y = 11;
    var len = 5 + ri(rnd, 9);
    p.r(x, y, 1, len, '#35221a'); p.r(x, y + len, 1, 1, '#5a3a22');
  }
  p.r(44, 6, 1, 12, '#35221a'); p.r(44, 18, 1, 2, '#5a3a22');
  for (i = 0; i < 5; i++) {
    x = (i % 2 ? 11 : 36) + ri(rnd, 3); y = 22 + ri(rnd, 14);
    var n = 3 + ri(rnd, 3);
    for (j = 0; j < n; j++) p.r(x + j, y + j, 1, 1, j % 4 === 3 ? '#1b2126' : '#5e6c76');
  }
  p.r(w - 7, 1, 5, 3, '#4a555e'); p.r(w - 6, 2, 4, 1, '#232a30');
  p.r(w - 2, 0, 2, 3, INK); p.r(w - 5, 4, 3, 1, '#0b0d0f');
  p.r(10, 3, 4, 1, '#8a959b'); p.r(16, 2, 1, 2, '#1b2126');

  // Цоколь: жёлто-чёрная полоса.
  p.r(1, 50, w - 2, 1, '#2a3036');
  p.r(1, 51, w - 2, 3, '#151a1e');
  hazard(2, 51, w - 4, 3, 0.1);
  p.r(2, 54, w - 4, 1, INK);
  p.r(30, 50, 1, 1, '#5a3a22'); p.r(12, 50, 2, 1, '#35221a');
};

function propCanvas(o) {
  var c = propCache[o.id];
  if (c) return c;

  c = document.createElement('canvas');
  c.width = o.w;
  c.height = o.h;
  var g = c.getContext('2d');
  PROP_TYPES[o.type](propCtx(g), o.w, o.h, mulberry32(hashStr(o.id)));
  propCache[o.id] = c;
  return c;
}

// ---- Стены, двери, лампы (этап 3.5.1) ----

// Расстояние плитки стены до ближайшего пола: 1 и 2 — видимая стена, 3 — чёрная пустота за ней.
function buildDistGrid() {
  var d = [];
  var ty, tx, dy, dx;

  for (ty = 0; ty < ROWS; ty++) {
    var row = [];
    for (tx = 0; tx < COLS; tx++) row.push(grid[ty][tx] === 0 ? 0 : 3);
    d.push(row);
  }

  function near(x, y, v) {
    for (var oy = -1; oy <= 1; oy++) {
      for (var ox = -1; ox <= 1; ox++) {
        var nx = x + ox;
        var ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        if (d[ny][nx] === v) return true;
      }
    }
    return false;
  }

  for (ty = 0; ty < ROWS; ty++) {
    for (tx = 0; tx < COLS; tx++) {
      if (d[ty][tx] === 3 && near(tx, ty, 0)) d[ty][tx] = 1;
    }
  }

  for (ty = 0; ty < ROWS; ty++) {
    for (tx = 0; tx < COLS; tx++) {
      if (d[ty][tx] === 3 && near(tx, ty, 1)) d[ty][tx] = 2;
    }
  }

  return d;
}

function noise2(x, y) {
  var h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function isFloorTile(tx, ty) {
  return !solidTile(tx, ty);
}

function inLegacyTile(tx, ty) {
  return tx * TILE < LEGACY.w && ty * TILE < LEGACY.h;
}

// Крошечный пиксельный шрифт 3×5 для табличек.
var GLYPHS = {
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'], D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'], G: ['011', '100', '101', '101', '011'],
  I: ['111', '010', '010', '010', '111'], L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'], N: ['110', '101', '101', '101', '101'],
  O: ['010', '101', '101', '101', '010'], R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'], T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'], V: ['101', '101', '101', '101', '010'],
  Y: ['101', '101', '010', '010', '010']
};

function drawSign(g, x, y, text) {
  var w = text.length * 4 - 1 + 6;
  g.fillStyle = '#050607';
  g.fillRect(x - 1, y - 1, w + 2, 11);
  g.fillStyle = '#14171a';
  g.fillRect(x, y, w, 9);
  g.fillStyle = '#4a3d18';
  g.fillRect(x, y, w, 1);
  g.fillRect(x, y + 8, w, 1);
  g.fillStyle = '#2a2f35';
  g.fillRect(x + 1, y + 1, 1, 1);
  g.fillRect(x + w - 2, y + 1, 1, 1);

  for (var i = 0; i < text.length; i++) {
    var gl = GLYPHS[text.charAt(i)];
    if (!gl) continue;

    for (var r = 0; r < 5; r++) {
      for (var c = 0; c < 3; c++) {
        if (gl[r].charAt(c) === '1') {
          g.fillStyle = '#b0903a';
          g.fillRect(x + 3 + i * 4 + c, y + 2 + r, 1, 1);
        }
      }
    }
  }
}

// ---- Лампы ----
var LAMPS = [];

function nearDoor(x, y, pad) {
  for (var i = 0; i < DOORS.length; i++) {
    var d = DOORS[i];
    if (x >= d.x - pad && x <= d.x + d.w + pad && y >= d.y - pad && y <= d.y + d.h + pad) return true;
  }
  return false;
}

function addLamp(x, y, kind, flicker) {
  LAMPS.push({ x: x, y: y, k: kind, f: !!flicker, ph: (hashStr(x + ':' + y) % 628) / 100 });
}

function buildLamps() {
  var i, k;

  // Красная аварийная лампа у каждого дверного проёма (с одной из сторон).
  for (i = 0; i < DOORS.length; i++) {
    var d = DOORS[i];
    var side = i % 2 ? 1 : 0;
    d.lamp = side;

    if (d.o === 'h') addLamp(side ? d.x + d.w + 3 : d.x - 3, d.y + 16, 'red', false);
    else addLamp(d.x + 16, side ? d.y + d.h + 3 : d.y - 3, 'red', false);
  }

  // Рабочее освещение в помещениях: две лампы под северной стеной, одна мерцает.
  for (i = 0; i < AREAS.length; i++) {
    var a = AREAS[i];
    if (a.kind !== 'room') continue;

    var fr = [0.22, 0.5, 0.78];
    for (k = 0; k < fr.length; k++) {
      var lx = Math.round(a.x + a.w * fr[k]);
      var ly = a.y - 4;
      if (nearDoor(lx, ly, 24)) continue;
      addLamp(lx, ly, 'warm', k === 1);
    }
  }

  // Коридоры: лампы вдоль стен.
  var x, y;
  for (x = 160; x < 1540; x += 208) {
    if (nearDoor(x, 636, 24)) continue;
    addLamp(x, 636, (x / 208 | 0) % 3 === 0 ? 'red' : 'warm', (x / 208 | 0) % 4 === 1);
  }

  for (y = 112; y < 620; y += 208) addLamp(957, y, y % 3 ? 'warm' : 'red', y > 300);
  for (y = 800; y < 1060; y += 200) addLamp(877, y, 'warm', true);
}

var glowSprites = null;

function makeGlow(rgb, step) {
  var c = document.createElement('canvas');
  c.width = 24;
  c.height = 24;
  var g = c.getContext('2d');

  for (var k = 0; k < 7; k++) {
    g.fillStyle = 'rgba(' + rgb + ', ' + step + ')';
    g.beginPath();
    g.arc(12, 12, 11.5 - k * 1.6, 0, Math.PI * 2);
    g.fill();
  }

  return c;
}

function drawLamps(ctx, t) {
  if (!glowSprites) {
    glowSprites = {
      red: makeGlow('210, 34, 26', 0.05),
      warm: makeGlow('196, 156, 74', 0.035)
    };
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (var i = 0; i < LAMPS.length; i++) {
    var l = LAMPS[i];
    var a;
    var size;

    if (l.k === 'red') {
      a = 0.42 + 0.46 * (0.5 + 0.5 * Math.sin(t * 3 + l.ph));
      size = 112;
    } else {
      a = 0.62;
      if (l.f && Math.sin(t * 17 + l.ph) * Math.sin(t * 5.3 + l.ph) > 0.8) a = 0.12;
      size = 168;
    }

    ctx.globalAlpha = a;
    ctx.drawImage(glowSprites[l.k], Math.round(l.x - size / 2), Math.round(l.y - size / 2), size, size);
  }

  ctx.restore();
}

// ---- Стены ----
function buildWalls() {
  var dist = buildDistGrid();
  var c = document.createElement('canvas');
  c.width = WIDTH;
  c.height = HEIGHT;
  var g = c.getContext('2d');
  var img = g.createImageData(WIDTH, HEIGHT);
  var data = img.data;
  var ty, tx, py, px_;

  for (ty = 0; ty < ROWS; ty++) {
    for (tx = 0; tx < COLS; tx++) {
      if (dist[ty][tx] === 0) continue;

      var d = dist[ty][tx];
      var fN = isFloorTile(tx, ty - 1);
      var fS = isFloorTile(tx, ty + 1);
      var fW = isFloorTile(tx - 1, ty);
      var fE = isFloorTile(tx + 1, ty);

      for (py = 0; py < 16; py++) {
        for (px_ = 0; px_ < 16; px_++) {
          var X = tx * 16 + px_;
          var Y = ty * 16 + py;
          var n = noise2(X, Y);
          var sh = n < 0.07 ? -4 : (n > 0.94 ? 4 : 0);
          var r, gg, b;

          if (d === 3) {
            r = 4; gg = 5; b = 6;
          } else if (d === 2) {
            r = 16 + sh; gg = 18 + sh; b = 21 + sh;
          } else if (fN) {
            // Лицевая сторона стены: рёбра, светлая кромка сверху, тёмная тень снизу.
            if (py === 0) { r = 74; gg = 82; b = 91; }
            else if (py === 1) { r = 47; gg = 53; b = 60; }
            else if (py === 14) { r = 18; gg = 21; b = 26; }
            else if (py === 15) { r = 10; gg = 12; b = 14; }
            else if (px_ % 4 === 0) { r = 26; gg = 30; b = 35; }
            else if (px_ % 4 === 1) { r = 43; gg = 50; b = 57; }
            else { r = 35; gg = 41; b = 48; }

            r += sh; gg += sh; b += sh;
            if (px_ === 0 && tx % 2 === 0) { r = 14; gg = 16; b = 19; }
          } else {
            // Верхняя плоскость стены.
            r = 27 + sh; gg = 30 + sh; b = 34 + sh;
            if (px_ === 0 || py === 0) { r = 20; gg = 23; b = 26; }
          }

          if (d === 1) {
            if (fW && px_ === 0) { r = 58; gg = 65; b = 73; }
            if (fE && px_ === 15) { r = 12; gg = 14; b = 17; }
            if (fS && py === 15) { r = 66; gg = 74; b = 83; }
            if (fS && py === 14) { r = 14; gg = 16; b = 19; }
          }

          var o = (Y * WIDTH + X) * 4;
          data[o] = r;
          data[o + 1] = gg;
          data[o + 2] = b;
          data[o + 3] = 255;
        }
      }
    }
  }

  g.putImageData(img, 0, 0);

  var rnd = mulberry32(3502);
  var i;

  // Тень на полу у основания стен.
  for (ty = 0; ty < ROWS; ty++) {
    for (tx = 0; tx < COLS; tx++) {
      if (dist[ty][tx] !== 0) continue;
      var x = tx * 16;
      var y = ty * 16;

      if (solidTile(tx, ty - 1)) {
        px(g, x, y, 16, 2, 'rgba(0, 0, 0, 0.36)');
        px(g, x, y + 2, 16, 2, 'rgba(0, 0, 0, 0.24)');
        px(g, x, y + 4, 16, 2, 'rgba(0, 0, 0, 0.13)');
        px(g, x, y + 6, 16, 2, 'rgba(0, 0, 0, 0.05)');
      }
      if (solidTile(tx - 1, ty)) {
        px(g, x, y, 2, 16, 'rgba(0, 0, 0, 0.26)');
        px(g, x + 2, y, 2, 16, 'rgba(0, 0, 0, 0.14)');
        px(g, x + 4, y, 2, 16, 'rgba(0, 0, 0, 0.06)');
      }
      if (solidTile(tx + 1, ty)) {
        px(g, x + 14, y, 2, 16, 'rgba(0, 0, 0, 0.22)');
        px(g, x + 12, y, 2, 16, 'rgba(0, 0, 0, 0.10)');
      }
      if (solidTile(tx, ty + 1)) {
        px(g, x, y + 14, 16, 2, 'rgba(0, 0, 0, 0.18)');
        px(g, x, y + 12, 16, 2, 'rgba(0, 0, 0, 0.08)');
      }
    }
  }

  // Детали на стенах новых помещений (прежнюю комнату оформляет environment.js).
  for (ty = 0; ty < ROWS; ty++) {
    for (tx = 0; tx < COLS; tx++) {
      if (dist[ty][tx] !== 1 || inLegacyTile(tx, ty)) continue;

      var X0 = tx * 16;
      var Y0 = ty * 16;
      var face = isFloorTile(tx, ty - 1);
      var roll = rnd();

      if (face) {
        if (roll < 0.10) {
          // Электрощиток.
          px(g, X0 + 2, Y0 + 3, 12, 10, '#050607');
          px(g, X0 + 3, Y0 + 4, 10, 8, '#2d343a');
          px(g, X0 + 3, Y0 + 4, 10, 1, '#56636d');
          px(g, X0 + 11, Y0 + 6, 1, 4, '#98a3aa');
          px(g, X0 + 5, Y0 + 6, 2, 2, rnd() < 0.5 ? '#7d2b25' : '#2e6b4d');
        } else if (roll < 0.19) {
          // Вентиляционная решётка.
          px(g, X0 + 2, Y0 + 4, 12, 8, '#050607');
          for (i = 0; i < 4; i++) px(g, X0 + 3, Y0 + 5 + i * 2, 10, 1, '#262d33');
        } else if (roll < 0.30) {
          // Потёки ржавчины.
          for (i = 0; i < 3; i++) {
            px(g, X0 + 2 + randInt(rnd, 0, 11), Y0 + 2, 1, randInt(rnd, 4, 11), 'rgba(110, 62, 30, 0.45)');
          }
        } else if (roll < 0.34) {
          // Пробоина.
          px(g, X0 + 5, Y0 + 5, 6, 5, '#050607');
          px(g, X0 + 4, Y0 + 6, 1, 3, 'rgba(0,0,0,0.6)');
          px(g, X0 + 11, Y0 + 4, 1, 3, 'rgba(0,0,0,0.6)');
          px(g, X0 + 6, Y0 + 10, 3, 1, 'rgba(120,128,136,0.4)');
        }
      } else if (isFloorTile(tx, ty + 1) && roll < 0.22) {
        // Кабель-канал по верхней плоскости стены.
        var len = randInt(rnd, 2, 4);
        px(g, X0, Y0 + 7, len * 16, 3, '#0d0f11');
        px(g, X0, Y0 + 7, len * 16, 1, '#3a424a');
        for (i = 1; i < len * 4; i++) px(g, X0 + i * 4, Y0 + 6, 1, 5, '#050607');
      }
    }
  }

  // Таблички с названиями помещений.
  for (i = 0; i < AREAS.length; i++) {
    var a = AREAS[i];
    if (!a.sign) continue;
    drawSign(g, a.sx, a.sy !== undefined ? a.sy : a.y - 12, a.sign);
  }

  // Корпуса ламп (свечение рисуется отдельно, каждый кадр).
  for (i = 0; i < LAMPS.length; i++) {
    var l = LAMPS[i];
    g.fillStyle = '#050607';
    g.fillRect(l.x - 4, l.y - 2, 8, 5);
    g.fillStyle = '#20262b';
    g.fillRect(l.x - 3, l.y - 1, 6, 3);
    g.fillStyle = l.k === 'red' ? '#d2402f' : '#d8c07a';
    g.fillRect(l.x - 2, l.y, 4, 1);
  }

  return c;
}

// ---- Двери ----
// Дверной проём всегда открыт: рамы стоят в стене по обе стороны, на полу — порог с разметкой.
function buildDoor(d) {
  var M = 8;
  var horizontal = d.o === 'h';
  var L = horizontal ? d.w : d.h;
  var D = horizontal ? d.h : d.w;
  var c = document.createElement('canvas');
  c.width = horizontal ? L + M * 2 : D;
  c.height = horizontal ? D : L + M * 2;
  var g = c.getContext('2d');

  function P(u, v, len, dep, col) {
    g.fillStyle = col;
    if (horizontal) g.fillRect(u, v, len, dep);
    else g.fillRect(v, u, dep, len);
  }

  // Металлический порог и жёлто-чёрные полосы по краям проёма.
  P(M, 0, L, D, 'rgba(8, 10, 12, 0.38)');
  for (var u = 0; u < L; u += 4) {
    var yel = (u / 4) % 2 === 0;
    var col = yel ? 'rgba(133, 113, 47, 0.78)' : 'rgba(10, 10, 10, 0.80)';
    P(M + u, 0, 4, 3, col);
    P(M + u, D - 3, 4, 3, col);
  }
  P(M, 3, L, 1, 'rgba(150, 160, 170, 0.10)');
  P(M, D - 4, L, 1, 'rgba(0, 0, 0, 0.35)');

  // Дверные рамы.
  var posts = [M - 6, M + L];
  for (var i = 0; i < 2; i++) {
    var pu = posts[i];
    P(pu, 0, 6, D, '#050607');
    P(pu + 1, 0, 4, D, '#2a3036');
    P(pu + 1, 0, 1, D, '#4a535c');
    P(pu + 4, 0, 1, D, '#0e1012');
    P(pu + 2, 3, 2, 2, '#7b8790');
    P(pu + 2, D - 5, 2, 2, '#7b8790');
    P(pu + 1, 8, 4, 2, '#85712f');
    P(pu + 1, D - 10, 4, 2, '#85712f');
  }

  // Корпус красной лампы на одной из рам.
  var lampU = d.lamp ? M + L + 1 : M - 5;
  P(lampU, D / 2 - 3, 4, 6, '#14090a');
  P(lampU + 1, D / 2 - 2, 2, 4, '#c23a2c');

  return c;
}

var doorCanvases = null;

function drawDoors(ctx) {
  if (!doorCanvases) {
    doorCanvases = [];
    for (var i = 0; i < DOORS.length; i++) doorCanvases.push(buildDoor(DOORS[i]));
  }

  for (var k = 0; k < DOORS.length; k++) {
    var d = DOORS[k];
    if (d.o === 'h') ctx.drawImage(doorCanvases[k], d.x - 8, d.y);
    else ctx.drawImage(doorCanvases[k], d.x, d.y - 8);
  }
}

var wallCanvas = null;

function roomAt(x, y) {
  for (var i = 0; i < AREAS.length; i++) {
    var a = AREAS[i];
    if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) return a;
  }
  return null;
}

// ---- Отрисовка и экспорт ----

buildLamps();

function draw(ctx, camera) {
  if (!ctx) return;

  if (!floorCanvas) {
    floorCanvas = buildFloor();
  }

  if (!wallCanvas) {
    wallCanvas = buildWalls();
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

    if (PROP_TYPES[o.type]) {
      ctx.drawImage(propCanvas(o), o.x, o.y);
      continue;
    }

    var col = OBSTACLE_COLORS[o.type] || OBSTACLE_COLORS.crate;
    drawRectBlock(ctx, o, col.fill, col.edge);
  }

  // Этап 3.4.2: детали на ящиках, колоннах и барьере.
  drawEnvironment(ctx, 'props');

  // Этап 3.5.1: стены станции (рисунок строится из той же сетки, что и коллизии).
  ctx.drawImage(wallCanvas, 0, 0);

  // Этап 3.4.2: трубы, щитки и кабель-каналы на стенах прежней комнаты.
  drawEnvironment(ctx, 'walls');

  drawDoors(ctx);

  drawLamps(ctx, (window.performance && performance.now ? performance.now() : Date.now()) / 1000);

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

  // Этап 3.5.1: планировка станции.
  rooms: AREAS,
  doors: DOORS,
  legacyRoom: LEGACY,
  spawn: SPAWN,
  roomAt: roomAt,
  isSolidTile: solidTile,

  walls: walls,
  obstacles: obstacles,
  colliders: colliders,

  draw: draw
};

})();
