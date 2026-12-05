// js/game/item-pickups.js
// SIGNAL LOST — этап 3.6: предметы на карте SECTOR 09 и их подбор.
//
// Каждое размещение регистрируется в SL.interact как once-объект: ближайший предмет подсвечивается, кнопка
// взаимодействия показывает «Подобрать: …», действие кладёт предмет в SL.inventory.
//   - Подбор успешен → предмет в инвентаре, once-объект расходован: подсказка пропадает, рисунок с карты исчезает.
//   - Инвентарь заполнен → onInteract возвращает false: объект не расходуется, предмет остаётся на месте.
// Расходованные предметы сохраняются секцией 'interact' (interact.js), содержимое инвентаря — секцией 'inventory' (items.js).
//
// Добавить предмет на карту: строка в PLACEMENTS ({ id, item, x, y }; x, y — центр предмета в мировых координатах).
// Новые предметы (definitions) описываются в items.js.
//
// API:
//   SL.pickups.list()      — массив { id, item, x, y, taken } по всем размещениям
//   SL.pickups.isTaken(id) — подобран ли предмет этого размещения
//   SL.pickups.drawIcon(g, item, x, y) — рисует иконку предмета 12×12 (её использует inventory-ui.js)
//   Служебное (вызывает SL.game): draw(ctx, cam) — рисует нетронутые предметы между картой и игроком.
// Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  var I = S.interact;
  var ITEMS = S.items;
  var INV = S.inventory;
  if (!I || !ITEMS || !INV) return;

  if (S.pickups) {
    if (window.console && console.warn) console.warn('SL.pickups уже подключён: повторная загрузка item-pickups.js пропущена');
    return;
  }

  var SIZE = 16;               // сторона зоны предмета, px мира (область подсветки)
  var RADIUS = 26;             // дальность подбора от хитбокса игрока до края зоны

  // Центры предметов. Все точки лежат на свободном полу, не ближе 20 px от стен и препятствий.
  var PLACEMENTS = [
    { id: 'pickup-battery-hub',      item: 'battery',     x: 240,  y: 440 },   // Центральный пост, у барьера
    { id: 'pickup-keycard-hub',      item: 'keycard',     x: 700,  y: 540 },   // Центральный пост, юго-восток
    { id: 'pickup-access-code-lab',  item: 'access_code', x: 1200, y: 240 },   // Лаборатория, у стола
    { id: 'pickup-medkit-medical',   item: 'medkit',      x: 1344, y: 530 },   // Медицинский блок
    { id: 'pickup-fuse-generator',   item: 'fuse',        x: 260,  y: 880 }    // Генераторная
  ];

  function pickMsg(ru, en) { return { ru: ru, en: en }; }

  function nameOf(item) {
    var d = ITEMS.get(item);
    return d ? d.name : { ru: item, en: item };
  }

  function register(p) {
    if (!ITEMS.has(p.item)) return;
    var half = SIZE / 2;
    I.register({
      id: p.id,
      type: 'item',
      x: p.x - half,
      y: p.y - half,
      w: SIZE,
      h: SIZE,
      radius: RADIUS,
      once: true,
      label: function () {
        var n = nameOf(p.item);
        return { ru: 'Подобрать: ' + n.ru, en: 'Pick up: ' + n.en };
      },
      onInteract: function (ctx) {
        if (!INV.add(p.item)) {
          // Нет места: предмет остаётся на карте, once не расходуется.
          ctx.say(pickMsg('Инвентарь заполнен', 'Inventory is full'));
          return false;
        }
        var n = nameOf(p.item);
        ctx.say(pickMsg('Подобрано: ' + n.ru, 'Picked up: ' + n.en));
        return true;
      }
    });
  }

  PLACEMENTS.forEach(register);

  // ---- Рисунки предметов (пиксель-арт 12×12, рисуются прямоугольниками) ----

  function r(g, x, y, w, h, c) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }

  // (ox, oy) — левый верхний угол спрайта 12×12.
  var ART = {
    keycard: function (g, ox, oy) {
      r(g, ox + 1, oy + 3, 10, 7, '#000');
      r(g, ox + 2, oy + 4, 8, 5, '#9aa3ad');
      r(g, ox + 2, oy + 4, 8, 1, '#c9d0d8');
      r(g, ox + 2, oy + 5, 8, 2, '#b3202a');          // красная полоса
      r(g, ox + 3, oy + 8, 3, 1, '#4a525b');
      r(g, ox + 8, oy + 8, 1, 1, '#3ddc6a');          // светодиод
    },
    battery: function (g, ox, oy) {
      r(g, ox + 3, oy + 1, 6, 10, '#000');
      r(g, ox + 4, oy + 3, 4, 7, '#2b3138');
      r(g, ox + 5, oy, 2, 2, '#9aa3ad');              // контакт
      r(g, ox + 4, oy + 5, 4, 2, '#e0b23a');          // жёлтая метка
      r(g, ox + 4, oy + 8, 4, 2, '#3ddc6a');          // заряд
      r(g, ox + 4, oy + 3, 1, 7, '#444c55');
    },
    medkit: function (g, ox, oy) {
      r(g, ox + 1, oy + 2, 10, 9, '#000');
      r(g, ox + 2, oy + 3, 8, 7, '#d8dde2');
      r(g, ox + 4, oy, 4, 3, '#000');                 // ручка
      r(g, ox + 5, oy + 1, 2, 1, '#8a929a');
      r(g, ox + 5, oy + 4, 2, 5, '#c1121f');          // красный крест
      r(g, ox + 3, oy + 6, 6, 1, '#c1121f');
    },
    fuse: function (g, ox, oy) {
      r(g, ox + 4, oy + 1, 4, 10, '#000');
      r(g, ox + 5, oy + 3, 2, 6, '#d9cdb4');          // керамика
      r(g, ox + 3, oy + 1, 6, 2, '#b4812f');          // колпачки
      r(g, ox + 3, oy + 9, 6, 2, '#b4812f');
      r(g, ox + 5, oy + 5, 2, 1, '#e8452e');          // нить
    },
    access_code: function (g, ox, oy) {
      r(g, ox + 2, oy + 1, 8, 10, '#000');
      r(g, ox + 3, oy + 2, 6, 8, '#d9d2b8');          // бумага
      r(g, ox + 4, oy + 3, 4, 1, '#5b5546');
      r(g, ox + 4, oy + 5, 3, 1, '#5b5546');
      r(g, ox + 4, oy + 7, 4, 1, '#c1121f');          // цифры кода
      r(g, ox + 8, oy + 9, 1, 1, '#b3a98a');
    }
  };

  function now() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function draw(ctx, cam) {
    if (!ctx) return;
    var cx = cam && isFinite(cam.x) ? cam.x : 0;
    var cy = cam && isFinite(cam.y) ? cam.y : 0;
    var t = now() / 1000;
    var sw = window.innerWidth + 64, sh = window.innerHeight + 64;               // с запасом: зум ≥ 1, отсечение по экрану

    ctx.save();
    for (var i = 0; i < PLACEMENTS.length; i++) {
      var p = PLACEMENTS[i];
      if (I.isUsed(p.id)) continue;                                              // подобран — на карте его больше нет
      var sx = Math.round(p.x - cx), sy = Math.round(p.y - cy);
      if (sx < -32 || sy < -32 || sx > sw || sy > sh) continue;

      var bob = Math.round(Math.sin(t * 2.4 + i) * 1);                           // лёгкое покачивание
      var glow = 0.26 + 0.12 * Math.sin(t * 3 + i * 1.7);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';                                     // тень на полу
      ctx.fillRect(sx - 5, sy + 6, 10, 2);
      ctx.fillStyle = 'rgba(255, 59, 48, ' + (glow * 0.45).toFixed(2) + ')';     // широкий ореол — предмет заметен издалека
      ctx.fillRect(sx - 12, sy - 12 + bob, 24, 24);
      ctx.fillStyle = 'rgba(255, 59, 48, ' + glow.toFixed(2) + ')';              // красноватый ореол
      ctx.fillRect(sx - 8, sy - 8 + bob, 16, 16);

      var art = ART[p.item];
      if (art) art(ctx, sx - 6, sy - 6 + bob);
    }
    ctx.restore();
  }

  S.pickups = {
    SIZE: SIZE,
    list: function () {
      return PLACEMENTS.map(function (p) {
        return { id: p.id, item: p.item, x: p.x, y: p.y, taken: I.isUsed(p.id) };
      });
    },
    isTaken: function (id) { return I.isUsed(id); },
    // Рисунок предмета 12×12 на чужом холсте (для интерфейса инвентаря).
    drawIcon: function (g, item, x, y) { if (ART[item]) ART[item](g, x || 0, y || 0); },
    draw: draw
  };
})(window.SL = window.SL || {});
