// js/game/environment.js
// SIGNAL LOST — этап 3.4.2: окружение SECTOR 09 (вид сверху, pixel art).
//
// Кабели, трубы, крепления, технические панели, следы ремонта, мелкий мусор и предупреждающая маркировка.
// Только картинка: у декораций нет коллизий, они не регистрируются как объекты взаимодействия
// и не читают ввод, сохранения или игровой цикл.
//
// Пол здесь не рисуется — им занимается world.js (этап 3.4.1).
//
// Подключение: world.draw() вызывает SL.environment.draw(ctx, слой) в трёх местах (один вызов на слой):
//   'ground' — после пола, ПОД препятствиями (кабели и мусор уходят «под» ящики, консоль, генератор);
//   'props'  — после препятствий (детали на ящиках, колоннах, барьере);
//   'walls'  — после стен (трубы, кабель-каналы, щитки на стенах).
//
// Каждый слой рисуется один раз в отдельный холст; в кадре — по одному drawImage на слой.
// Все случайные величины идут от фиксированных seed: рисунок одинаков при каждом запуске.
// Math.random здесь не используется.

(function () {
'use strict';

window.SL = window.SL || {};

// Запасные размеры на случай, если SL.world ещё не готов.
var FALLBACK_W = 960;
var FALLBACK_H = 640;
var FALLBACK_WALL = 32;

// Палитра: графит и металл. Цветные акценты — только тусклые и мелкие.
var C = {
  ink:   '#0b0d0f',
  g1:    '#171b1f',
  g2:    '#1f2429',
  g3:    '#2a3036',
  g4:    '#38414a',
  g5:    '#4d5963',
  g6:    '#6f7c85',
  g7:    '#98a5ab',

  rust:   '#5a3a22',
  rustLo: '#35221a',
  rustHi: '#7a5230',

  cu:    '#8a5c34',
  cuLo:  '#5a3a22',
  wire:  '#8d9498',

  hazY:   '#85712f',
  hazYLo: '#5f5122',
  hazK:   '#0b0c0e',

  tape:   '#14171a',
  tapeHi: '#262b30',

  cabGray:   { body: '#2d343a', hi: '#56636d', lo: '#151a1e' },
  cabRed:    { body: '#4a2420', hi: '#7a3a33', lo: '#26110f' },
  cabBlue:   { body: '#233444', hi: '#41607a', lo: '#101a24' },
  cabYellow: { body: '#5f5222', hi: '#8c7a38', lo: '#2e2610' },

  ledRed:   '#7d2b25',
  ledGreen: '#2e6b4d',
  ledAmber: '#8a6a28',

  shadow:  'rgba(0, 0, 0, 0.38)',
  shadowS: 'rgba(0, 0, 0, 0.28)'
};

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ri(rnd, a, b) {
  return a + Math.floor(rnd() * (b - a + 1));
}

// ---------------------------------------------------------------------------
// Базовые примитивы
// ---------------------------------------------------------------------------

function R(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function P(g, x, y, color) {
  g.fillStyle = color;
  g.fillRect(x, y, 1, 1);
}

function makeCanvas(w, h) {
  var c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Объекты, внутри прямоугольников которых окружение ничего не рисует.
var PROTECTED = ['lockers', 'generator', 'console'];

// Реестр размещённых элементов (для проверок и будущих этапов, например освещения).
var items = [];

function note(layer, kind, x, y, w, h) {
  items.push({ layer: layer, kind: kind, x: x, y: y, w: w, h: h });
}

function world() {
  return window.SL.world || {};
}

function ob(id) {
  var list = world().obstacles || [];

  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }

  return null;
}

// ---------------------------------------------------------------------------
// Кабели
// ---------------------------------------------------------------------------

function line(x0, y0, x1, y1, out) {
  var dx = Math.abs(x1 - x0);
  var dy = Math.abs(y1 - y0);
  var sx = x0 < x1 ? 1 : -1;
  var sy = y0 < y1 ? 1 : -1;
  var err = dx - dy;
  var x = x0;
  var y = y0;

  for (;;) {
    var last = out[out.length - 1];
    if (!last || last[0] !== x || last[1] !== y) out.push([x, y]);
    if (x === x1 && y === y1) break;

    var e2 = err * 2;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx)  { err += dx; y += sy; }
  }
}

// Путь по опорным точкам. wob — лёгкая «провисающая» кривизна на длинных участках.
function trace(pts, rnd, wob) {
  var out = [];

  for (var i = 0; i < pts.length - 1; i++) {
    var a = pts[i];
    var b = pts[i + 1];
    var dx = b[0] - a[0];
    var dy = b[1] - a[1];
    var len = Math.max(Math.abs(dx), Math.abs(dy));
    var steps = Math.max(1, Math.floor(len / 16));
    var prev = [a[0], a[1]];

    for (var s = 1; s <= steps; s++) {
      var t = s / steps;
      var x = Math.round(a[0] + dx * t);
      var y = Math.round(a[1] + dy * t);

      if (s < steps && wob) {
        var off = Math.round((rnd() * 2 - 1) * wob);
        if (Math.abs(dx) >= Math.abs(dy)) y += off;
        else x += off;
      }

      line(prev[0], prev[1], x, y, out);
      prev = [x, y];
    }
  }

  return out;
}

// Кабель: тень, тело, тёмная нижняя кромка, светлая верхняя. Возвращает путь.
function cable(g, pts, kind, w, rnd, wob) {
  var path = trace(pts, rnd, wob || 0);
  var i, p;

  for (i = 0; i < path.length; i++) {
    p = path[i];
    R(g, p[0] + 1, p[1] + 2, w, w, C.shadow);
  }

  for (i = 0; i < path.length; i++) {
    p = path[i];
    R(g, p[0], p[1], w, w, kind.body);
  }

  for (i = 0; i < path.length; i++) {
    p = path[i];
    P(g, p[0] + w - 1, p[1] + w - 1, kind.lo);
  }

  for (i = 0; i < path.length; i++) {
    p = path[i];
    P(g, p[0], p[1], kind.hi);
  }

  return path;
}

function travelHorizontal(path, i) {
  var a = path[Math.max(0, i - 2)];
  var b = path[Math.min(path.length - 1, i + 2)];
  return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
}

// Обмотка изолентой.
function tapeWrap(g, path, from, n, w) {
  for (var i = from; i < from + n && i < path.length; i++) {
    var p = path[i];
    R(g, p[0] - 1, p[1] - 1, w + 2, w + 2, ((i >> 1) & 1) ? C.tape : C.tapeHi);
  }

  var p0 = path[from];
  var p1 = path[Math.min(path.length - 1, from + n - 1)];
  if (p0) P(g, p0[0] - 1, p0[1] - 1, C.g5);
  if (p1) P(g, p1[0] - 1, p1[1] - 1, C.g5);
}

// Скоба-держатель поперёк кабеля.
function clamp(g, path, i, w) {
  var p = path[i];
  if (!p) return;

  if (travelHorizontal(path, i)) {
    R(g, p[0], p[1] - 2, 4, w + 4, C.ink);
    R(g, p[0] + 1, p[1] - 1, 2, w + 2, C.g4);
    P(g, p[0] + 1, p[1] - 1, C.g6);
    P(g, p[0] + 2, p[1] + (w >> 1), C.g1);
  } else {
    R(g, p[0] - 2, p[1], w + 4, 4, C.ink);
    R(g, p[0] - 1, p[1] + 1, w + 2, 2, C.g4);
    P(g, p[0] - 1, p[1] + 1, C.g6);
    P(g, p[0] + (w >> 1), p[1] + 2, C.g1);
  }
}

// Соединительная муфта на кабеле.
function coupler(g, path, i, w) {
  var p = path[i];
  if (!p) return;

  if (travelHorizontal(path, i)) {
    R(g, p[0] - 1, p[1] - 2, 9, w + 4, C.ink);
    R(g, p[0], p[1] - 1, 7, w + 2, C.g4);
    R(g, p[0], p[1] - 1, 7, 1, C.g6);
    R(g, p[0] + 3, p[1] - 1, 1, w + 2, C.ink);
    R(g, p[0] + 5, p[1] - 1, 1, w + 2, C.g2);
  } else {
    R(g, p[0] - 2, p[1] - 1, w + 4, 9, C.ink);
    R(g, p[0] - 1, p[1], w + 2, 7, C.g4);
    R(g, p[0] - 1, p[1], 1, 7, C.g6);
    R(g, p[0] - 1, p[1] + 3, w + 2, 1, C.ink);
    R(g, p[0] - 1, p[1] + 5, w + 2, 1, C.g2);
  }
}

// Подпалина вокруг повреждения.
function scorch(g, rnd, cx, cy, rx, ry) {
  for (var y = -ry; y <= ry; y++) {
    for (var x = -rx; x <= rx; x++) {
      var d = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry));

      if (d < 0.55) {
        if (rnd() < 0.8) P(g, cx + x, cy + y, 'rgba(0, 0, 0, 0.45)');
      } else if (d < 1) {
        if (rnd() < 0.4) P(g, cx + x, cy + y, rnd() < 0.5 ? 'rgba(0, 0, 0, 0.3)' : 'rgba(34, 24, 14, 0.28)');
      }
    }
  }
}

// Оборванный конец кабеля. (x, y) — последняя клетка тела, dir — куда смотрит торец.
function fray(g, rnd, x, y, dir, w, kind) {
  var dx = dir === 'e' ? 1 : (dir === 'w' ? -1 : 0);
  var dy = dir === 's' ? 1 : (dir === 'n' ? -1 : 0);
  var px = -dy;
  var py = dx;
  var j, t;

  // Рваный срез изоляции.
  for (j = 0; j < w; j++) {
    var bx = dx > 0 ? x + w : (dx < 0 ? x - 1 : x + j);
    var by = dy > 0 ? y + w : (dy < 0 ? y - 1 : y + j);
    if (rnd() < 0.7) P(g, bx, by, kind.lo);
  }

  // Жилы разной длины, чуть разведённые в стороны.
  for (j = 0; j < w; j++) {
    var sx = dx > 0 ? x + w : (dx < 0 ? x - 1 : x + j);
    var sy = dy > 0 ? y + w : (dy < 0 ? y - 1 : y + j);
    var len = ri(rnd, 2, 5);
    var drift = rnd() < 0.5 ? -1 : 1;

    for (t = 0; t < len; t++) {
      var d = t >= (len >> 1) ? drift : 0;
      P(g, sx + dx * (t + 1) + px * d, sy + dy * (t + 1) + py * d, (j % 2) ? C.cu : C.wire);
    }

    P(g, sx + dx * (len + 1) + px * drift, sy + dy * (len + 1) + py * drift, C.cuLo);
  }
}

// ---------------------------------------------------------------------------
// Корпуса, панели, маркировка
// ---------------------------------------------------------------------------

// Щиток / распределительная коробка. Рисуется строго внутри (x, y, w, h).
// o.handle: сторона ручки ('e', 'w', 'n', 's'), o.leds: цвета ламп, o.ajar: приоткрытая дверца.
function cabinet(g, x, y, w, h, o) {
  o = o || {};

  R(g, x + 2, y + 2, w, h, C.shadow);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g3);
  R(g, x + 1, y + 1, w - 2, 1, C.g5);
  R(g, x + 1, y + 1, 1, h - 2, C.g4);
  R(g, x + w - 2, y + 1, 1, h - 2, C.g2);
  R(g, x + 1, y + h - 2, w - 2, 1, C.g1);

  // Дверца с кромкой.
  var dw = w - 6;
  var dh = h - 6;
  R(g, x + 3, y + 3, dw, dh, C.g1);
  R(g, x + 4, y + 4, dw - 2, dh - 2, o.ajar ? C.ink : C.g3);

  if (o.ajar) {
    // Дверца открыта: внутри темно, видны клеммы и оборванные жилы.
    R(g, x + 5, y + 5, dw - 4, 2, C.g1);

    for (var k = 0; k < Math.floor((dw - 6) / 5); k++) {
      R(g, x + 6 + k * 5, y + 8, 3, 3, C.g4);
      P(g, x + 7 + k * 5, y + 9, C.ink);
    }

    P(g, x + 8, y + 12, C.cu);
    P(g, x + 9, y + 13, C.wire);
    P(g, x + 14, y + 12, C.cu);
  } else {
    R(g, x + 4, y + 4, dw - 2, 1, C.g4);

    // Вентиляционные прорези.
    var slits = Math.min(3, Math.floor((dh - 6) / 6));
    for (var s = 0; s < slits; s++) {
      R(g, x + 6, y + 6 + s * 2, dw - 6, 1, C.g1);
    }
  }

  // Ручка.
  var hd = o.handle || 'e';

  if (!o.ajar) {
    if (hd === 'e' || hd === 'w') {
      var hx = hd === 'e' ? x + w - 7 : x + 5;
      var hy = y + (h >> 1) - 3;
      R(g, hx, hy, 2, 7, C.ink);
      R(g, hx, hy, 1, 6, C.g6);
    } else {
      var hx2 = x + (w >> 1) - 3;
      var hy2 = hd === 's' ? y + h - 7 : y + 5;
      R(g, hx2, hy2, 7, 2, C.ink);
      R(g, hx2, hy2, 6, 1, C.g6);
    }
  }

  // Лампы: тусклые, 2×2.
  var leds = o.leds || [];
  for (var l = 0; l < leds.length; l++) {
    var lx = x + 6 + l * 4;
    var ly = y + h - 8;
    R(g, lx - 1, ly - 1, 4, 4, C.ink);
    R(g, lx, ly, 2, 2, leds[l]);
  }

  // Крепёж по углам.
  var bolts = [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]];
  for (var b = 0; b < bolts.length; b++) {
    R(g, bolts[b][0], bolts[b][1], 2, 2, C.g1);
    P(g, bolts[b][0], bolts[b][1], C.g6);
  }

  // Потёртость: пара светлых царапин и подтёк ржавчины.
  var cx = x + 5 + ((w * 7) % Math.max(1, w - 12));
  P(g, cx, y + 5, C.g6);
  P(g, cx + 1, y + 6, C.g5);
  R(g, x + w - 6, y + h - 6, 1, 3, C.rustLo);
  P(g, x + w - 6, y + h - 4, C.rust);
}

// Диагональная предупреждающая полоса. wear — доля выбитых пикселей (стёртая краска).
function hazard(g, rnd, x, y, w, h, wear) {
  for (var j = 0; j < h; j++) {
    for (var i = 0; i < w; i++) {
      if (rnd() < wear) continue;

      var stripe = (((i + j) >> 2) & 1) === 0;
      var col;

      if (stripe) col = rnd() < 0.3 ? C.hazYLo : C.hazY;
      else col = C.hazK;

      P(g, x + i, y + j, col);
    }
  }

  R(g, x, y, w, 1, 'rgba(0, 0, 0, 0.45)');
  R(g, x, y + h - 1, w, 1, 'rgba(0, 0, 0, 0.45)');
}

// Табличка с предупреждением, привинченная к стене.
function warnPlate(g, rnd, x, y, w, h) {
  R(g, x + 1, y + 1, w, h, C.shadow);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g3);
  hazard(g, rnd, x + 2, y + 2, w - 4, h - 4, 0.12);
  P(g, x + 1, y + 1, C.g6);
  P(g, x + w - 2, y + 1, C.g6);
  P(g, x + 1, y + h - 2, C.g1);
  P(g, x + w - 2, y + h - 2, C.g1);
}

// Вентиляционная решётка.
function vent(g, x, y, w, h) {
  R(g, x + 1, y + 1, w, h, C.shadow);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g2);

  for (var k = 0; k < h - 3; k += 2) {
    R(g, x + 2, y + 2 + k, w - 4, 1, C.g1);
    R(g, x + 2, y + 3 + k, w - 4, 1, C.g4);
  }

  P(g, x + 1, y + 1, C.g6);
}

// Напольная сервисная плита.
function hatch(g, rnd, x, y, w, h) {
  R(g, x - 1, y - 1, w + 2, h + 2, '#050607');
  R(g, x, y, w, h, C.g2);

  for (var j = 1; j < h - 1; j += 3) {
    for (var i = 1 + ((j / 3) & 1) * 2; i < w - 1; i += 4) {
      P(g, x + i, y + j, C.g3);
    }
  }

  R(g, x, y, w, 1, C.g4);
  R(g, x, y, 1, h, C.g4);
  R(g, x, y + h - 1, w, 1, C.g1);
  R(g, x + w - 1, y, 1, h, C.g1);

  // Углубление под ручку и болты.
  R(g, x + (w >> 1) - 3, y + (h >> 1) - 1, 6, 2, C.ink);
  R(g, x + (w >> 1) - 3, y + (h >> 1) + 1, 6, 1, C.g4);

  var bolts = [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]];
  for (var b = 0; b < bolts.length; b++) {
    R(g, bolts[b][0], bolts[b][1], 2, 2, C.ink);
    P(g, bolts[b][0], bolts[b][1], C.g6);
  }

  // Пара царапин.
  P(g, x + 3 + ri(rnd, 0, w - 8), y + 4, C.g5);
  P(g, x + 4 + ri(rnd, 0, w - 8), y + h - 5, C.g5);
}

// Кабельный мостик через проход (кабели лежат под ним).
function cableRamp(g, x, y, w, h) {
  R(g, x + 1, y + 2, w, h, C.shadow);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g3);

  // Скосы по краям, плоская верхняя часть.
  R(g, x + 1, y + 1, 3, h - 2, C.g4);
  R(g, x + w - 4, y + 1, 3, h - 2, C.g2);
  R(g, x + 4, y + 1, w - 8, h - 2, C.g3);
  R(g, x + 4, y + 1, w - 8, 1, C.g5);

  // Рёбра сцепления.
  for (var j = 4; j < h - 3; j += 3) {
    R(g, x + 5, y + j, w - 10, 1, C.g2);
  }

  // Стёртые тусклые метки по углам.
  R(g, x + 1, y + 1, 2, 2, C.hazYLo);
  R(g, x + w - 3, y + h - 3, 2, 2, C.hazYLo);
  P(g, x + 1, y + 1, C.hazY);
}

// ---------------------------------------------------------------------------
// Трубы
// ---------------------------------------------------------------------------

var PIPE_INNER = [C.g6, C.g5, C.g4, C.g3, C.g2];

// Труба сверху: контур, градиент от света к тени, блики и редкая ржавчина.
function pipe(g, rnd, x, y, len, th, vert) {
  var k, i;

  // Тень на стене.
  if (vert) R(g, x + th, y + 1, 2, len, C.shadowS);
  else R(g, x + 1, y + th, len, 2, C.shadowS);

  for (k = 0; k < th; k++) {
    var col;

    if (k === 0 || k === th - 1) {
      col = C.ink;
    } else {
      var idx = Math.floor((k - 1) / Math.max(1, th - 3) * PIPE_INNER.length);
      col = PIPE_INNER[Math.min(PIPE_INNER.length - 1, idx)];
    }

    if (vert) R(g, x + k, y, 1, len, col);
    else R(g, x, y + k, len, 1, col);
  }

  if (th < 4) return;

  var dashes = Math.floor(len / 28);
  for (i = 0; i < dashes; i++) {
    var p = 4 + Math.floor(rnd() * Math.max(1, len - 12));
    var l = 2 + Math.floor(rnd() * 4);

    if (vert) R(g, x + 1, y + p, 1, l, C.g7);
    else R(g, x + p, y + 1, l, 1, C.g7);
  }

  var rusts = Math.floor(len / 36);
  for (i = 0; i < rusts; i++) {
    var rp = 4 + Math.floor(rnd() * Math.max(1, len - 10));
    var rk = 2 + Math.floor(rnd() * Math.max(1, th - 4));
    var rl = 1 + Math.floor(rnd() * 3);

    if (vert) {
      R(g, x + rk, y + rp, 1, rl, C.rustLo);
      P(g, x + rk, y + rp, C.rust);
    } else {
      R(g, x + rp, y + rk, rl, 1, C.rustLo);
      P(g, x + rp, y + rk, C.rust);
    }
  }
}

// Фланец на трубе (pos — координата вдоль трубы, start — начало трубы поперёк).
function flange(g, pos, start, th, vert) {
  if (vert) {
    R(g, start - 2, pos, th + 4, 4, C.ink);
    R(g, start - 1, pos + 1, th + 2, 2, C.g4);
    R(g, start - 1, pos + 1, th + 2, 1, C.g6);
    P(g, start - 1, pos + 2, C.g1);
    P(g, start + th, pos + 2, C.g1);
  } else {
    R(g, pos, start - 2, 4, th + 4, C.ink);
    R(g, pos + 1, start - 1, 2, th + 2, C.g4);
    R(g, pos + 1, start - 1, 1, th + 2, C.g6);
    P(g, pos + 2, start - 1, C.g1);
    P(g, pos + 2, start + th, C.g1);
  }
}

// Хомут-кронштейн, прижимающий трубы к стене.
function strap(g, x, y, w, h) {
  R(g, x + 1, y + 1, w, h, C.shadowS);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g4);
  R(g, x + 1, y + 1, w - 2, 1, C.g6);
  P(g, x + 1, y + 2, C.g1);
  P(g, x + w - 2, y + h - 3, C.g1);
}

// Ремонтный хомут с заплатой и сварным швом.
function repairClamp(g, rnd, x, y, w, h) {
  R(g, x + 1, y + 2, w, h, C.shadow);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g5);
  R(g, x + 1, y + 1, w - 2, 1, C.g7);
  R(g, x + 1, y + h - 2, w - 2, 1, C.g3);

  // Сварной шов — неровная строчка.
  for (var i = 2; i < w - 2; i++) {
    P(g, x + i, y + (h >> 1) + ((i & 1) ? 0 : 1) - 1, (i % 3) ? C.g3 : C.g6);
  }

  var bolts = [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]];
  for (var b = 0; b < bolts.length; b++) {
    R(g, bolts[b][0], bolts[b][1], 2, 2, C.ink);
    P(g, bolts[b][0], bolts[b][1], C.g7);
  }

  P(g, x + ri(rnd, 3, w - 4), y + 1, C.rustHi);
}

// Открытый (оборванный) торец трубы. side: 'r' — труба уходит влево от среза, 'l' — вправо.
function openEnd(g, x, y, th, side) {
  var ex = side === 'r' ? x : x - 3;
  R(g, ex, y, 3, th, C.ink);
  R(g, ex + (side === 'r' ? 0 : 2), y + 1, 1, th - 2, C.g6);
  R(g, ex + 1, y + 1, 1, th - 2, '#050607');
  R(g, ex, y + th, 3, 2, C.shadowS);
}

// Подтёки ржавчины по стене.
function rustStreaks(g, rnd, x, y, n, maxLen) {
  for (var i = 0; i < n; i++) {
    var sx = x + i * 3 + ri(rnd, 0, 2);
    var len = ri(rnd, 3, maxLen);
    R(g, sx, y, 1, len, C.rustLo);
    R(g, sx, y, 1, Math.max(1, len >> 1), C.rust);
    if (rnd() < 0.4) P(g, sx, y + len, C.rustHi);
  }
}

// Угловое колено трубы.
function elbow(g, x, y, th) {
  R(g, x, y, th, th, C.ink);
  R(g, x + 1, y + 1, th - 2, th - 2, C.g4);
  R(g, x + 1, y + 1, th - 2, 1, C.g6);
  R(g, x + 1, y + 1, 1, th - 2, C.g5);
  R(g, x + th - 2, y + 1, 1, th - 2, C.g2);
  R(g, x + 1, y + th - 2, th - 2, 1, C.g2);
  P(g, x + 2, y + 2, C.g1);
  P(g, x + th - 3, y + th - 3, C.g1);
}

// ---------------------------------------------------------------------------
// Мелкий мусор и детали оборудования
// ---------------------------------------------------------------------------

function bolt(g, x, y) {
  R(g, x + 1, y + 1, 2, 2, C.shadow);
  R(g, x, y, 2, 2, C.g5);
  P(g, x, y, C.g7);
  P(g, x + 1, y + 1, C.g3);
}

function nut(g, x, y) {
  R(g, x + 1, y + 1, 3, 3, C.shadow);
  R(g, x, y, 3, 3, C.g5);
  P(g, x, y, C.g7);
  P(g, x + 1, y + 1, C.ink);
}

// Осколок металла: диагональная полоска.
function shard(g, x, y, len, dir) {
  for (var i = 0; i < len; i++) {
    var px = x + i;
    var py = y + (dir > 0 ? (i >> 1) : -(i >> 1));
    P(g, px + 1, py + 1, C.shadow);
    P(g, px, py, i < 2 ? C.g4 : C.g6);
    if (i % 2) P(g, px, py + 1, C.g3);
  }
}

// Гнутая пластина с заклёпками.
function scrapPlate(g, x, y, w, h) {
  R(g, x + 1, y + 2, w, h, C.shadow);
  R(g, x, y, w, h, C.ink);
  R(g, x + 1, y + 1, w - 2, h - 2, C.g4);
  R(g, x + 1, y + 1, w - 2, 1, C.g6);
  R(g, x + 1, y + h - 2, w - 2, 1, C.g2);
  P(g, x + 2, y + 2, C.ink);
  P(g, x + w - 3, y + h - 3, C.ink);
  // Отогнутый угол.
  R(g, x + w - 4, y, 4, 3, C.g2);
  P(g, x + w - 3, y + 1, C.g5);
}

// Кронштейн-уголок.
function bracketL(g, x, y) {
  R(g, x + 1, y + 1, 7, 7, C.shadow);
  R(g, x, y, 7, 2, C.g5);
  R(g, x, y, 2, 7, C.g5);
  R(g, x, y, 7, 1, C.g7);
  R(g, x + 1, y + 2, 1, 5, C.g3);
  R(g, x + 2, y + 1, 5, 1, C.g3);
  P(g, x + 4, y, C.ink);
  P(g, x, y + 4, C.ink);
}

// Обломок трубы. Лёгкий излом по длине.
function pipeFragment(g, rnd, x, y, len, th) {
  var half = len >> 1;
  var parts = [[x, y, half], [x + half, y + 1, len - half]];

  for (var p = 0; p < parts.length; p++) {
    var px = parts[p][0];
    var py = parts[p][1];
    var pl = parts[p][2];

    R(g, px + 1, py + th, pl, 2, C.shadow);

    for (var k = 0; k < th; k++) {
      var col;

      if (k === 0 || k === th - 1) col = C.ink;
      else col = PIPE_INNER[Math.min(PIPE_INNER.length - 1, Math.floor((k - 1) / Math.max(1, th - 3) * PIPE_INNER.length))];

      R(g, px, py + k, pl, 1, col);
    }
  }

  // Рваные торцы и ржавчина на сломе.
  R(g, x, y + 1, 2, th - 2, '#050607');
  P(g, x, y + 1, C.rustHi);
  P(g, x, y + th - 2, C.rust);
  R(g, x + len - 2, y + 2, 2, th - 2, '#050607');
  P(g, x + len - 1, y + 2, C.rustHi);

  // Блики.
  R(g, x + 4, y + 1, 5, 1, C.g7);
  R(g, x + half + 5, y + 2, 4, 1, C.g7);

  for (var i = 0; i < 4; i++) {
    P(g, x + 6 + ri(rnd, 0, len - 12), y + 2 + ri(rnd, 0, th - 4), C.rust);
  }
}

// Гаечный ключ.
function wrench(g, x, y) {
  R(g, x + 1, y + 2, 14, 4, C.shadow);
  // Рукоять.
  R(g, x + 5, y + 1, 10, 3, C.ink);
  R(g, x + 5, y + 1, 10, 2, C.g5);
  R(g, x + 5, y + 1, 10, 1, C.g7);
  // Головка с зевом.
  R(g, x, y - 1, 6, 6, C.ink);
  R(g, x + 1, y, 4, 4, C.g5);
  R(g, x + 1, y, 4, 1, C.g7);
  R(g, x + 1, y + 1, 2, 2, C.ink);
}

// Моток кабеля.
function spool(g, x, y, r, kind) {
  var dy, dx;

  for (dy = -r; dy <= r; dy++) {
    for (dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r + 1) P(g, x + dx + 1, y + dy + 2, C.shadow);
    }
  }

  for (dy = -r; dy <= r; dy++) {
    for (dx = -r; dx <= r; dx++) {
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > r + 0.5) continue;

      var col;
      if (d < 1.6) col = C.ink;
      else if (d < 2.6) col = C.g1;
      else col = (Math.floor(d) % 2) ? kind.body : kind.lo;

      P(g, x + dx, y + dy, col);
    }
  }

  P(g, x - r + 2, y - 2, kind.hi);
  P(g, x - 1, y - r + 1, kind.hi);
  P(g, x, y - r + 1, kind.hi);
}

// Вентильный маховик.
function valveWheel(g, x, y) {
  var r = 5;
  var dy, dx;

  for (dy = -r; dy <= r; dy++) {
    for (dx = -r; dx <= r; dx++) {
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= r + 0.5) P(g, x + dx + 1, y + dy + 2, C.shadow);
    }
  }

  for (dy = -r; dy <= r; dy++) {
    for (dx = -r; dx <= r; dx++) {
      var dd = Math.sqrt(dx * dx + dy * dy);
      if (dd > r - 0.6 && dd <= r + 0.5) P(g, x + dx, y + dy, (dx + dy < 0) ? C.g6 : C.g4);
    }
  }

  R(g, x - r + 1, y, r * 2 - 1, 1, C.g5);
  R(g, x, y - r + 1, 1, r * 2 - 1, C.g5);
  R(g, x - 1, y - 1, 3, 3, C.g3);
  P(g, x, y, C.ink);
  P(g, x - 1, y - 1, C.g6);
}

// Элемент питания.
function battery(g, x, y) {
  R(g, x + 1, y + 2, 6, 10, C.shadow);
  R(g, x, y, 6, 10, C.ink);
  R(g, x + 1, y + 1, 4, 8, C.g3);
  R(g, x + 1, y + 1, 1, 8, C.g5);
  R(g, x + 2, y - 1, 2, 1, C.g6);
  R(g, x + 1, y + 4, 4, 2, C.hazYLo);
}

// Плата от оборудования.
function board(g, x, y) {
  R(g, x + 1, y + 2, 10, 7, C.shadow);
  R(g, x, y, 10, 7, C.ink);
  R(g, x + 1, y + 1, 8, 5, '#17261f');
  R(g, x + 2, y + 2, 3, 2, C.ink);
  R(g, x + 6, y + 2, 2, 3, C.ink);
  R(g, x + 1, y + 5, 8, 1, '#25412f');
  P(g, x + 1, y + 1, '#25412f');
  P(g, x + 5, y + 3, C.hazYLo);
  P(g, x + 2, y + 4, C.g5);
  P(g, x + 8, y + 1, C.g5);
}

// Рулон изоленты.
function tapeRoll(g, x, y) {
  var dy, dx;

  for (dy = -4; dy <= 4; dy++) {
    for (dx = -4; dx <= 4; dx++) {
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 4.5) P(g, x + dx + 1, y + dy + 2, C.shadow);
    }
  }

  for (dy = -4; dy <= 4; dy++) {
    for (dx = -4; dx <= 4; dx++) {
      var dd = Math.sqrt(dx * dx + dy * dy);
      if (dd > 4.5) continue;

      if (dd < 1.8) P(g, x + dx, y + dy, C.ink);
      else if (dd < 2.7) P(g, x + dx, y + dy, C.g4);
      else P(g, x + dx, y + dy, (dx + dy < 0) ? C.tapeHi : C.tape);
    }
  }

  P(g, x - 3, y - 2, C.g5);
  P(g, x - 2, y - 3, C.g5);
}

// ---------------------------------------------------------------------------
// Слой 'ground': всё, что лежит на полу и должно уходить ПОД препятствия
// ---------------------------------------------------------------------------

function paintGround(g, env) {
  var rnd = mulberry32(31001);
  var gen = ob('generator');
  var con = ob('console');
  var lock = ob('lockers');
  var pa = ob('pillar-a');
  var pb = ob('pillar-b');
  var bar = ob('barrier');
  var i, path;

  var gray = C.cabGray;
  var red = C.cabRed;
  var blue = C.cabBlue;
  var yellow = C.cabYellow;

  // 2. Предупреждающая полоса у барьера: стёртая краска ограничительной линии.
  if (bar) {
    hazard(g, rnd, bar.x, bar.y + bar.h + 6, bar.w, 5, 0.22);
    note('ground', 'hazard-line', bar.x, bar.y + bar.h + 6, bar.w, 5);
  }

  // 3. Сервисные плиты у стен.
  hatch(g, rnd, 668, 574, 22, 14);
  note('ground', 'hatch', 668, 574, 22, 14);
  hatch(g, rnd, 60, 560, 22, 14);
  note('ground', 'hatch', 60, 560, 22, 14);

  // 4. Крупный обломок упавшей трубы (там, где на стене разрыв).
  pipeFragment(g, rnd, 600, 84, 38, 7);
  note('ground', 'pipe-fragment', 600, 84, 38, 8);
  rustStreaks(g, rnd, 604, 78, 8, 4);

  // 5. Мелкий мусор, детали оборудования, следы ремонта.
  bolt(g, 168, 172);
  bolt(g, 174, 177);
  nut(g, 163, 178);
  shard(g, 250, 152, 9, 1);
  board(g, 380, 164);
  scrapPlate(g, 402, 420, 14, 9);
  nut(g, 666, 388);
  bolt(g, 673, 393);
  wrench(g, 842, 436);
  spool(g, 330, 480, 7, gray);
  bracketL(g, 240, 556);
  shard(g, 96, 500, 8, -1);
  shard(g, 106, 506, 6, 1);
  bolt(g, 112, 498);
  valveWheel(g, 700, 532);
  battery(g, 880, 540);
  bolt(g, 902, 548);
  spool(g, 130, 568, 4, red);

  // Следы ремонта под хомутом на верхней трубе.
  bolt(g, 292, 52);
  scrapPlate(g, 300, 58, 10, 6);
  tapeRoll(g, 322, 60);

  note('ground', 'debris', 163, 172, 14, 9);
  note('ground', 'debris', 250, 152, 10, 6);
  note('ground', 'debris', 380, 164, 10, 7);
  note('ground', 'debris', 402, 420, 14, 9);
  note('ground', 'debris', 666, 388, 9, 6);
  note('ground', 'debris', 842, 436, 16, 7);
  note('ground', 'debris', 323, 473, 14, 14);
  note('ground', 'debris', 240, 556, 8, 8);
  note('ground', 'debris', 96, 494, 22, 18);
  note('ground', 'debris', 695, 527, 11, 12);
  note('ground', 'debris', 880, 538, 24, 12);
  note('ground', 'debris', 126, 564, 9, 9);
  note('ground', 'debris', 292, 52, 34, 14);

  // 6. Кабели ---------------------------------------------------------------
  // (в конце функции слой очищается внутри шкафчиков, генератора и терминала — см. PROTECTED)

  // Магистраль генератора → щиток на правой стене. Два кабеля идут параллельно, не пересекаясь.
  if (gen) {
    var gx = gen.x + 70;
    var gb = gen.y + gen.h;
    var rightX = env.W - 30;

    var trunkMain = cable(g, [[gx, gb], [gx, gb + 44], [gx + 34, gb + 44], [gx + 34, gb + 72], [rightX, gb + 72]], gray, 3, rnd, 0);
    var trunkRed = cable(g, [[gx - 6, gb], [gx - 6, gb + 50], [gx + 28, gb + 50], [gx + 28, gb + 78], [gx + 64, gb + 78]], red, 2, rnd, 0);

    // Вторая половина красного кабеля — после повреждённого участка.
    var trunkRedB = cable(g, [[gx + 82, gb + 78], [rightX, gb + 78]], red, 2, rnd, 0);

    clamp(g, trunkMain, 20, 3);
    clamp(g, trunkRed, 24, 2);
    coupler(g, trunkMain, 66, 3);
    tapeWrap(g, trunkMain, 112, 9, 3);
    clamp(g, trunkMain, trunkMain.length - 46, 3);
    clamp(g, trunkRedB, trunkRedB.length - 14, 2);

    // Обрыв красного кабеля с подпалиной.
    var endA = trunkRed[trunkRed.length - 1];
    var startB = trunkRedB[0];
    scorch(g, rnd, Math.round((endA[0] + startB[0]) / 2) + 1, endA[1] + 1, 11, 5);
    fray(g, rnd, endA[0], endA[1], 'e', 2, red);
    fray(g, rnd, startB[0], startB[1], 'w', 2, red);

    note('ground', 'cable', gx - 6, gb, rightX - gx + 12, 80);
  }

  // Консоль: питание из распределительной коробки на верхней стене.
  if (con) {
    var cx1 = con.x + 52;
    var topEdge = world().wallThickness || FALLBACK_WALL;

    var feedA = cable(g, [[cx1, topEdge - 8], [cx1, con.y]], gray, 3, rnd, 0);
    var fbx = con.x + con.w + 32;
    var fby = topEdge + 8;
    var feedB = cable(g, [[cx1 + 7, topEdge - 8], [cx1 + 7, topEdge + 14], [fbx, topEdge + 14]], blue, 2, rnd, 0);

    clamp(g, feedA, 14, 3);
    clamp(g, feedB, 12, 2);

    // Распределительная коробка на полу справа от консоли (вне зоны взаимодействия с ней).
    cabinet(g, fbx, fby, 22, 14, { handle: 's', leds: [C.ledGreen] });
    note('ground', 'floor-box', fbx, fby, 22, 14);

    // От коробки — старая линия, оборванная возле упавшей трубы.
    var dead = cable(g, [[fbx + 22, fby + 7], [fbx + 34, fby + 7], [fbx + 34, fby + 24], [fbx + 52, fby + 24]], yellow, 2, rnd, 0);
    var deadEnd = dead[dead.length - 1];
    clamp(g, dead, 10, 2);
    scorch(g, rnd, deadEnd[0] + 4, deadEnd[1] + 1, 9, 5);
    fray(g, rnd, deadEnd[0], deadEnd[1], 'e', 2, yellow);

    note('ground', 'cable', cx1, topEdge, con.w, 60);
  }

  // Левая стена → колонна A: два кабеля через кабельный мостик.
  if (pa) {
    var ly1 = pa.y + 28;
    var ly2 = pa.y + 36;
    var leftX = 28;

    var wireMain = cable(g, [[leftX, ly1 - 26], [70, ly1 - 26], [70, ly1 - 6], [190, ly1 - 6], [190, ly1], [pa.x - 2, ly1]], gray, 3, rnd, 0);
    var wireBlue = cable(g, [[leftX, ly1 - 18], [64, ly1 - 18], [64, ly1 + 2], [184, ly1 + 2], [184, ly2 + 2 - 2], [pa.x - 2, ly2]], blue, 2, rnd, 0);

    clamp(g, wireMain, 40, 3);
    clamp(g, wireBlue, 38, 2);
    coupler(g, wireMain, 112, 3);
    tapeWrap(g, wireMain, 186, 8, 3);

    // Мелкое повреждение изоляции на синем кабеле: оголённая медь и копоть.
    var nick = wireBlue[96];
    if (nick) {
      scorch(g, rnd, nick[0] + 1, nick[1] + 1, 6, 4);
      R(g, nick[0], nick[1], 3, 2, C.cuLo);
      P(g, nick[0] + 1, nick[1], C.cu);
      P(g, nick[0], nick[1] + 1, C.wire);
    }

    cableRamp(g, 232, ly1 - 12, 16, 28);
    note('ground', 'cable-ramp', 232, ly1 - 12, 16, 28);
    note('ground', 'cable', leftX, ly1 - 26, pa.x - leftX, 40);
  }

  // Нижняя стена → шкафчики: питание подводится снизу, по правому краю.
  if (lock) {
    var bx = lock.x + lock.w - 14;
    var by = env.H - (world().wallThickness || FALLBACK_WALL);

    var up1 = cable(g, [[bx - 26, by + 4], [bx - 26, by - 26], [bx, by - 26], [bx, lock.y + lock.h]], gray, 3, rnd, 0);
    var up2 = cable(g, [[bx - 20, by + 4], [bx - 20, by - 20], [bx + 6, by - 20], [bx + 6, lock.y + lock.h]], red, 2, rnd, 0);

    clamp(g, up1, 14, 3);
    clamp(g, up2, 12, 2);
    clamp(g, up1, up1.length - 18, 3);
    coupler(g, up1, 48, 3);

    note('ground', 'cable', bx - 26, lock.y + lock.h, 38, by - lock.y - lock.h);
  }

  // Колонна B: кабель выходит из-под колонны и обрывается.
  if (pb) {
    var pbx = pb.x + (pb.w >> 1) - 1;
    var pby = pb.y + pb.h - 4;
    var loose = cable(g, [[pbx, pby], [pbx, pby + 28], [pbx + 18, pby + 28]], gray, 3, rnd, 0);
    var le = loose[loose.length - 1];
    clamp(g, loose, 12, 3);
    scorch(g, rnd, le[0] + 6, le[1] + 1, 9, 6);
    fray(g, rnd, le[0], le[1], 'e', 3, gray);
    note('ground', 'cable', pbx, pby, 28, 32);
  }

  // Распределительная коробка у левой стены и питание к барьеру.
  if (bar) {
    var fx = 104;
    var fy = 470;
    cabinet(g, fx, fy, 22, 14, { handle: 'n', leds: [C.ledAmber] });
    note('ground', 'floor-box', fx, fy, 22, 14);

    var fromWall = cable(g, [[28, fy + 5], [fx, fy + 5]], gray, 3, rnd, 1);
    clamp(g, fromWall, 22, 3);

    var toBarrier = cable(g, [[fx + 10, fy], [fx + 10, fy - 40], [fx + 48, fy - 40], [fx + 48, bar.y + bar.h + 2]], blue, 2, rnd, 0);
    clamp(g, toBarrier, 18, 2);
    coupler(g, toBarrier, 58, 2);

    note('ground', 'cable', 28, bar.y + bar.h, fx + 58, fy - bar.y - bar.h);
  }

  // Кабели вдоль стен — прижаты скобами к основанию.
  var tw = world().wallThickness || FALLBACK_WALL;

  // Левая стена: от верхнего угла вниз до щитка.
  var wl = cable(g, [[tw + 4, tw + 28], [tw + 4, 224]], gray, 2, rnd, 0);
  for (i = 20; i < wl.length - 8; i += 40) clamp(g, wl, i, 2);
  coupler(g, wl, 96, 2);
  note('ground', 'cable', tw + 4, tw + 28, 3, 196);

  // Верхняя стена справа: тянется к генератору.
  if (gen) {
    var wt = cable(g, [[env.W - 40, tw + 6], [gen.x + 56, tw + 6], [gen.x + 56, gen.y - 2]], gray, 2, rnd, 0);
    for (i = 24; i < wt.length - 30; i += 44) clamp(g, wt, i, 2);
    coupler(g, wt, 128, 2);
    note('ground', 'cable', gen.x + 56, tw + 6, env.W - 40 - gen.x - 56, gen.y - tw - 6);
  }

  // Правая стена: между двумя щитками.
  var wr = cable(g, [[env.W - tw - 7, 284], [env.W - tw - 7, 424]], blue, 2, rnd, 0);
  for (i = 22; i < wr.length - 10; i += 38) clamp(g, wr, i, 2);
  coupler(g, wr, 70, 2);
  note('ground', 'cable', env.W - tw - 7, 284, 3, 140);

  // Нижняя стена: оборванный провод у подвешенного конца кабель-канала.
  var wb = cable(g, [[300, env.H - tw - 2], [300, env.H - tw - 12], [262, env.H - tw - 12]], yellow, 2, rnd, 0);
  var wbe = wb[wb.length - 1];
  clamp(g, wb, 6, 2);
  scorch(g, rnd, wbe[0] - 4, wbe[1] + 1, 8, 4);
  fray(g, rnd, wbe[0], wbe[1], 'w', 2, yellow);
  note('ground', 'cable', 252, env.H - tw - 14, 52, 14);

  // Шкафчики, генератор и терминал не трогаем: внутри их прямоугольников слой пола пуст.
  // Кабели заканчиваются ровно на границе прямоугольника.
  for (i = 0; i < PROTECTED.length; i++) {
    var pr = ob(PROTECTED[i]);
    if (pr) g.clearRect(pr.x, pr.y, pr.w, pr.h);
  }

}

// ---------------------------------------------------------------------------
// Слой 'props': детали на препятствиях (ящики, колонны, барьер)
// Консоль, генератор и шкафчики здесь НЕ трогаются.
// ---------------------------------------------------------------------------

function crateDetails(g, rnd, o, variant) {
  var x = o.x;
  var y = o.y;
  var w = o.w;
  var h = o.h;
  var big = w >= 48;
  var k;

  // Металлические угловые накладки.
  var cs = big ? 8 : 5;
  var corners = [[x, y, 1, 1], [x + w - cs, y, -1, 1], [x, y + h - cs, 1, -1], [x + w - cs, y + h - cs, -1, -1]];

  for (k = 0; k < corners.length; k++) {
    var c = corners[k];
    R(g, c[0], c[1], cs, cs, C.ink);
    R(g, c[0] + 1, c[1] + 1, cs - 2, cs - 2, C.g4);
    R(g, c[0] + 1, c[1] + 1, cs - 2, 1, C.g6);
    P(g, c[0] + (c[2] > 0 ? 1 : cs - 2), c[1] + (c[3] > 0 ? 1 : cs - 2), C.g1);
  }

  // Стяжные ленты с пряжкой.
  var bandPos = big ? (variant ? 40 : 24) : 13;
  var bandW = big ? 5 : 4;

  R(g, x + cs, y + bandPos, w - cs * 2, bandW, C.ink);
  R(g, x + cs, y + bandPos + 1, w - cs * 2, bandW - 2, C.g3);
  R(g, x + cs, y + bandPos + 1, w - cs * 2, 1, C.g5);

  var bx = x + (w >> 1) - 3;
  R(g, bx, y + bandPos - 1, 6, bandW + 2, C.ink);
  R(g, bx + 1, y + bandPos, 4, bandW, C.g5);
  R(g, bx + 1, y + bandPos, 4, 1, C.g7);
  R(g, bx + 2, y + bandPos + 2, 2, 1, C.g1);

  if (big) {
    var vPos = variant ? 14 : 44;
    R(g, x + vPos, y + cs, bandW, h - cs * 2, C.ink);
    R(g, x + vPos + 1, y + cs, bandW - 2, h - cs * 2, C.g3);
    R(g, x + vPos + 1, y + cs, 1, h - cs * 2, C.g5);

    // Трафарет маркировки: три стёртых тусклых бруска.
    var sx = x + (variant ? 38 : 12);
    var sy = y + (variant ? 8 : 40);

    for (k = 0; k < 3; k++) {
      if (rnd() < 0.85) {
        R(g, sx + k * 5, sy, 3, 7, C.hazYLo);
        R(g, sx + k * 5, sy, 3, 1, C.hazY);
      }
    }

    // Бирка.
    var tx = x + (variant ? 10 : 44);
    var ty = y + (variant ? 46 : 10);
    R(g, tx, ty, 12, 8, C.ink);
    R(g, tx + 1, ty + 1, 10, 6, C.g2);
    R(g, tx + 2, ty + 2, 6, 1, C.g5);
    R(g, tx + 2, ty + 4, 8, 1, C.g4);
    P(g, tx + 1, ty + 1, C.g6);
  }

  // Царапины по металлу.
  for (k = 0; k < (big ? 5 : 2); k++) {
    var qx = x + cs + ri(rnd, 0, w - cs * 2 - 4);
    var qy = y + cs + ri(rnd, 0, h - cs * 2 - 2);
    R(g, qx, qy, ri(rnd, 2, 4), 1, C.g5);
  }
}

function pillarDetails(g, rnd, o, cableSide) {
  var x = o.x;
  var y = o.y;
  var w = o.w;
  var h = o.h;

  // Предупреждающая полоса по нижнему краю колонны.
  hazard(g, rnd, x + 2, y + h - 9, w - 4, 6, 0.15);

  // Угловые накладки.
  var corners = [[x + 2, y + 2], [x + w - 7, y + 2]];
  for (var k = 0; k < corners.length; k++) {
    R(g, corners[k][0], corners[k][1], 5, 5, C.ink);
    R(g, corners[k][0] + 1, corners[k][1] + 1, 3, 3, C.g4);
    P(g, corners[k][0] + 1, corners[k][1] + 1, C.g6);
  }

  // Кабель-канал уходит вверх: от края, где кабель входит, к центру, и узел «в потолок».
  var cx = x + (w >> 1);
  var cy = y + (h >> 1);

  if (cableSide === 'w') {
    R(g, x, cy - 2, cx - x, 5, C.ink);
    R(g, x, cy - 1, cx - x, 3, C.g3);
    R(g, x, cy - 1, cx - x, 1, C.g5);
    R(g, x + 6, cy - 3, 3, 7, C.ink);
    R(g, x + 7, cy - 2, 1, 5, C.g5);
  } else {
    R(g, cx - 2, cy, 5, y + h - cy, C.ink);
    R(g, cx - 1, cy, 3, y + h - cy, C.g3);
    R(g, cx - 1, cy, 1, y + h - cy, C.g5);
    R(g, cx - 3, y + h - 16, 7, 3, C.ink);
    R(g, cx - 2, y + h - 15, 5, 1, C.g5);
  }

  // Узел: небольшая коробка на центре колонны.
  R(g, cx - 5, cy - 5, 11, 11, C.ink);
  R(g, cx - 4, cy - 4, 9, 9, C.g4);
  R(g, cx - 4, cy - 4, 9, 1, C.g6);
  R(g, cx - 4, cy - 4, 1, 9, C.g5);
  R(g, cx - 3, cy - 3, 7, 7, C.g3);
  R(g, cx - 1, cy - 1, 3, 3, C.g1);
  P(g, cx, cy, C.g5);
  P(g, cx - 4, cy - 4, C.g7);
}

function barrierDetails(g, rnd, o) {
  var x = o.x;
  var y = o.y;
  var w = o.w;
  var h = o.h;

  // Сильно стёртая полоса поверх барьера.
  hazard(g, rnd, x + 6, y + 10, w - 12, 12, 0.34);

  // Опорные стойки по краям с болтами.
  var posts = [x + 2, x + w - 12];
  for (var k = 0; k < posts.length; k++) {
    R(g, posts[k], y + 3, 10, h - 6, C.ink);
    R(g, posts[k] + 1, y + 4, 8, h - 8, C.g4);
    R(g, posts[k] + 1, y + 4, 8, 1, C.g6);
    R(g, posts[k] + 1, y + 4, 1, h - 8, C.g5);
    R(g, posts[k] + 3, y + 8, 4, 4, C.g2);
    P(g, posts[k] + 4, y + 9, C.ink);
    R(g, posts[k] + 3, y + 17, 4, 4, C.g2);
    P(g, posts[k] + 4, y + 18, C.ink);
  }

  // Заплата с заклёпками на середине барьера.
  var mx = x + (w >> 1) - 9;
  R(g, mx, y + 6, 18, 20, C.ink);
  R(g, mx + 1, y + 7, 16, 18, C.g4);
  R(g, mx + 1, y + 7, 16, 1, C.g6);
  R(g, mx + 2, y + 9, 14, 14, C.g3);
  P(g, mx + 3, y + 10, C.g7);
  P(g, mx + 14, y + 10, C.g7);
  P(g, mx + 3, y + 21, C.g1);
  P(g, mx + 14, y + 21, C.g1);

  for (var s = 0; s < 4; s++) {
    P(g, mx + 6 + s * 2, y + 14 + (s % 2), C.g5);
  }
}

// Кабель, переброшенный через край ящика на пол (рисуется поверх ящика).
function crateCable(g, rnd, crate) {
  var gray = C.cabGray;
  var path = cable(g, [
    [crate.x + 12, crate.y + 8],
    [crate.x + 12, crate.y + 18],
    [crate.x - 6, crate.y + 18],
    [crate.x - 6, crate.y + 40],
    [crate.x - 20, crate.y + 40]
  ], gray, 3, rnd, 0);

  clamp(g, path, 8, 3);
  var end = path[path.length - 1];
  scorch(g, rnd, end[0] - 6, end[1] + 1, 7, 5);
  fray(g, rnd, end[0], end[1], 'w', 3, gray);
  note('props', 'cable', crate.x - 28, crate.y + 8, 40, 36);
}

function paintProps(g, env) {
  var rnd = mulberry32(32002);
  var crateA = ob('crate-a');
  var crateB = ob('crate-b');
  var crateC = ob('crate-c');
  var pa = ob('pillar-a');
  var pb = ob('pillar-b');
  var bar = ob('barrier');

  if (crateA) { crateDetails(g, rnd, crateA, 0); note('props', 'crate-detail', crateA.x, crateA.y, crateA.w, crateA.h); }
  if (crateB) { crateDetails(g, rnd, crateB, 0); note('props', 'crate-detail', crateB.x, crateB.y, crateB.w, crateB.h); }
  if (crateC) {
    crateDetails(g, rnd, crateC, 1);
    note('props', 'crate-detail', crateC.x, crateC.y, crateC.w, crateC.h);
    crateCable(g, rnd, crateC);
  }

  if (pa) { pillarDetails(g, rnd, pa, 'w'); note('props', 'pillar-detail', pa.x, pa.y, pa.w, pa.h); }
  if (pb) { pillarDetails(g, rnd, pb, 's'); note('props', 'pillar-detail', pb.x, pb.y, pb.w, pb.h); }
  if (bar) { barrierDetails(g, rnd, bar); note('props', 'barrier-detail', bar.x, bar.y, bar.w, bar.h); }

  // env не нужен, но сигнатура единая для всех слоёв.
  void env;
}

// ---------------------------------------------------------------------------
// Слой 'walls': трубы, кабель-каналы, щитки, решётки и таблички на стенах
// ---------------------------------------------------------------------------

function paintWalls(g, env) {
  var rnd = mulberry32(33003);
  var W = env.W;
  var H = env.H;
  var T = env.T;
  var i;

  // --- Верхняя стена -------------------------------------------------------
  var tyPipe = 5;       // труба, толщина 8
  var tyCond = 16;      // кабель-канал, толщина 3

  var breakA = 590;     // разрыв трубы
  var breakB = 632;

  // Колена в углах.
  elbow(g, 4, tyPipe, 8);
  elbow(g, W - 12, tyPipe, 8);

  pipe(g, rnd, 12, tyPipe, breakA - 12, 8, false);
  pipe(g, rnd, breakB, tyPipe, W - 12 - breakB, 8, false);

  // Фланцы по трубе.
  var flanges = [88, 176, 264, 352, 440, 528, 684, 772, 860];
  for (i = 0; i < flanges.length; i++) flange(g, flanges[i], tyPipe, 8, false);

  // Хомуты к стене.
  var straps = [132, 220, 396, 484, 728, 816];
  for (i = 0; i < straps.length; i++) strap(g, straps[i], tyPipe - 2, 6, 12 + 3);

  // Оборванные концы трубы и подтёки под разрывом.
  openEnd(g, breakA, tyPipe, 8, 'r');
  openEnd(g, breakB, tyPipe, 8, 'l');
  rustStreaks(g, rnd, breakA + 2, tyPipe + 9, 14, 12);
  R(g, breakA + 6, tyPipe + 9, 30, 2, 'rgba(0, 0, 0, 0.3)');

  // Ремонтные хомуты: на трубе и у самого разрыва.
  repairClamp(g, rnd, 296, tyPipe - 2, 18, 12);
  repairClamp(g, rnd, breakA - 22, tyPipe - 2, 16, 12);

  // Кабель-канал.
  pipe(g, rnd, 22, tyCond, 418, 3, false);
  pipe(g, rnd, 478, tyCond, 162, 3, false);
  pipe(g, rnd, 676, tyCond, W - 22 - 676, 3, false);

  var condBrackets = [60, 140, 240, 330, 520, 590, 710, 800, 890];
  for (i = 0; i < condBrackets.length; i++) {
    R(g, condBrackets[i], tyCond - 1, 3, 5, C.ink);
    P(g, condBrackets[i] + 1, tyCond, C.g6);
  }

  // Распределительные коробки: целая над консолью и одна со вскрытой дверцей.
  cabinet(g, 440, 13, 36, 17, { handle: 's', leds: [C.ledGreen] });
  cabinet(g, 640, 13, 34, 17, { ajar: true });

  // Вентиляционная решётка и предупреждающая табличка.
  vent(g, 186, 20, 34, 9);
  warnPlate(g, rnd, 778, 19, 30, 10);

  // --- Левая стена ---------------------------------------------------------
  var lxPipe = 4;
  var lxCond = 14;

  // Щитки и участки трубы между ними.
  var segsL = [[12, 228], [278, 452], [488, H - 27]];
  for (i = 0; i < segsL.length; i++) {
    pipe(g, rnd, lxPipe, segsL[i][0], segsL[i][1] - segsL[i][0], 8, true);
  }

  elbow(g, lxPipe, H - 27, 8);

  var leftFlanges = [70, 150, 330, 400, 540];
  for (i = 0; i < leftFlanges.length; i++) flange(g, leftFlanges[i], lxPipe, 8, true);

  var leftStraps = [110, 190, 360, 430, 520, 570];
  for (i = 0; i < leftStraps.length; i++) strap(g, lxPipe - 2, leftStraps[i], 11 + 3, 6);

  repairClamp(g, rnd, 2, 378, 12, 18);

  pipe(g, rnd, lxCond, 22, 206, 3, true);
  pipe(g, rnd, lxCond, 282, 170, 3, true);

  // Щитки.
  cabinet(g, 3, 230, 27, 46, { handle: 'e', leds: [C.ledRed, C.ledGreen] });
  cabinet(g, 3, 454, 27, 30, { handle: 'e', leds: [C.ledAmber] });

  warnPlate(g, rnd, 17, 120, 12, 18);
  vent(g, 17, 300, 12, 22);

  // --- Правая стена --------------------------------------------------------
  var rxPipe = W - 12;
  var rxCond = W - 17;

  var segsR = [[12, 232], [280, 426], [472, H - 27]];
  for (i = 0; i < segsR.length; i++) {
    pipe(g, rnd, rxPipe, segsR[i][0], segsR[i][1] - segsR[i][0], 8, true);
  }

  elbow(g, rxPipe, H - 27, 8);

  var rightFlanges = [70, 160, 340, 520, 560];
  for (i = 0; i < rightFlanges.length; i++) flange(g, rightFlanges[i], rxPipe, 8, true);

  var rightStraps = [110, 200, 380, 500, 580];
  for (i = 0; i < rightStraps.length; i++) strap(g, rxPipe - 5, rightStraps[i], 11 + 3, 6);

  pipe(g, rnd, rxCond, 22, 214, 3, true);
  pipe(g, rnd, rxCond, 282, 140, 3, true);

  cabinet(g, W - 30, 238, 27, 40, { handle: 'w', leds: [C.ledRed, C.ledGreen] });
  cabinet(g, W - 30, 428, 27, 40, { handle: 'w', leds: [C.ledGreen] });

  warnPlate(g, rnd, W - 29, 150, 12, 18);
  vent(g, W - 29, 486, 12, 22);

  // --- Нижняя стена --------------------------------------------------------
  var byPipe = H - 27;  // труба, толщина 8
  var byCond = H - 16;  // кабель-канал, толщина 3

  var manL = 566;
  var manR = 636;

  pipe(g, rnd, 12, byPipe, manL - 12, 8, false);
  pipe(g, rnd, manR, byPipe, W - 12 - manR, 8, false);
  pipe(g, rnd, 22, byCond, manL - 22, 3, false);
  pipe(g, rnd, manR, byCond, W - 22 - manR, 3, false);

  var botFlanges = [70, 160, 250, 340, 430, 700, 790, 880];
  for (i = 0; i < botFlanges.length; i++) flange(g, botFlanges[i], byPipe, 8, false);

  var botStraps = [114, 206, 296, 386, 480, 746, 836];
  for (i = 0; i < botStraps.length; i++) strap(g, botStraps[i], byPipe - 2, 6, 15);

  repairClamp(g, rnd, 504, byPipe - 2, 18, 12);

  // Узел: щиток-коллектор в середине, с вводами труб по бокам.
  cabinet(g, manL + 2, H - 29, manR - manL - 4, 25, { handle: 'n', leds: [C.ledRed, C.ledGreen, C.ledAmber] });
  R(g, manL, byPipe + 1, 3, 6, C.g4);
  R(g, manR - 3, byPipe + 1, 3, 6, C.g4);
  valveWheel(g, 548, byPipe + 4);

  // Подвешенный оборванный кабель-канал у левой секции.
  openEnd(g, 300, byCond, 3, 'r');
  R(g, 300, byCond, 2, 8, C.g2);
  P(g, 301, byCond + 8, C.cu);

  vent(g, 372, H - 13, 34, 9);
  warnPlate(g, rnd, 196, H - 14, 30, 10);
  warnPlate(g, rnd, W - 140, H - 14, 24, 10);
}

// Этап 3.5.1: в стенах прежней комнаты появились дверные проёмы — трубы и щитки в них не рисуем.
function clearDoorways(g, doors) {
  if (!doors || !doors.length) return;

  g.save();
  g.globalCompositeOperation = 'destination-out';

  for (var i = 0; i < doors.length; i++) {
    var d = doors[i];
    g.fillRect(d.x, d.y, d.w, d.h);
  }

  g.restore();
}

// ---------------------------------------------------------------------------
// Сборка и вывод
// ---------------------------------------------------------------------------

var layers = null;
var broken = false;

function build() {
  var w = world();
  // Этап 3.5.1: декор оформляет прежнюю комнату (960×640) и остаётся на тех же координатах.
  // Слои рисуются только по её размеру — карта станции больше, но память не тратится на пустые холсты.
  var legacy = w.legacyRoom || null;
  var env = {
    W: legacy ? legacy.w : (w.width || FALLBACK_W),
    H: legacy ? legacy.h : (w.height || FALLBACK_H),
    T: w.wallThickness || FALLBACK_WALL
  };

  var out = {
    ground: makeCanvas(env.W, env.H),
    props:  makeCanvas(env.W, env.H),
    walls:  makeCanvas(env.W, env.H)
  };

  items.length = 0;

  paintGround(out.ground.getContext('2d'), env);
  paintProps(out.props.getContext('2d'), env);
  paintWalls(out.walls.getContext('2d'), env);
  clearDoorways(out.walls.getContext('2d'), w.doors);

  return out;
}

// Слои: 'ground' | 'props' | 'walls'. Любая ошибка отключает декор, но не ломает игру.
function draw(ctx, layer) {
  if (!ctx || broken) return;

  if (!layers) {
    try {
      layers = build();
    } catch (e) {
      broken = true;
      if (window.console && console.error) console.error('[SL.environment] Не удалось нарисовать окружение:', e);
      return;
    }
  }

  var c = layers[layer];
  if (c) ctx.drawImage(c, 0, 0);
}

// Сбросить кэш (для тестов и горячей перезагрузки).
function rebuild() {
  layers = null;
  broken = false;
}

window.SL.environment = {
  draw: draw,
  rebuild: rebuild,
  items: items,
  getLayers: function () {
    if (!layers && !broken) {
      try { layers = build(); } catch (e) { broken = true; }
    }
    return layers;
  }
};

})();
