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
// Флаг light: true — предмет «в темноте»: он виден, его можно подобрать и подсветить только в круге света фонарика
// (SL.flashlight.isLit — запрос к существующему свету, второй системы освещения нет).
//
// Первая головоломка (Центральный пост): скрепка (pickup-paperclip-hub, light) лежит на полу, а запертый шкафчик
// (obstacle 'lockers', id 'locker-main') открывается только со скрепкой в инвентаре; внутри — одна батарейка.
// Шкафчик доступен тоже только в свете фонарика. Скрепка расходуется при успешном взломе.
// Этап 3.10: взаимодействие с закрытым шкафчиком открывает экран взлома (SL.lockpick, js/game/lockpick-ui.js).
// Этап 3.11: на экране работает мини-игра; успех вызывает SL.lockpick.unlock() → шкафчик открывается и расходуется
// (once), поэтому мини-игра для него больше не запускается. Без скрепки в инвентаре экран не открывается.
// Этап 3.13: мини-игра — пять штифтов; после успешного взлома скрепка исчезает из инвентаря (она одна, повторный взлом невозможен).
// Этап 3.14: после успешного взлома дверца шкафчика анимированно открывается (рисуется здесь же, поверх карты, см. drawLocker);
// внутри на полке лежит батарейка. Она подбирается обычной кнопкой взаимодействия как once-объект 'locker-battery'
// (SL.inventory.add) и пропадает с полки. Состояние шкафчика и батарейки — это расходованные once-объекты
// 'locker-main' и 'locker-battery' в уже существующей секции 'interact'; после взлома и после подбора делается автосохранение.
// Использование батарейки (кнопка «Использовать» в инвентаре) — flashlight.js: заряд поднимается до 100 %.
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
    { id: 'pickup-paperclip-hub',    item: 'paperclip',   x: 440,  y: 424, light: true },   // Центральный пост, севернее шкафчиков (головоломка 1)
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

  // Освещена ли область фонариком. Нет модуля фонарика или он выключен — считаем, что света нет.
  function lit(x, y, w, h) {
    var F = S.flashlight;
    return !!(F && typeof F.isLit === 'function' && F.isLit(x, y, w, h));
  }

  function pickupLit(p) {
    var half = SIZE / 2;
    return lit(p.x - half, p.y - half, SIZE, SIZE);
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
      // В темноте предмет не находится: нет цели, нет подсказки, кнопка взаимодействия не готова.
      enabled: p.light ? function () { return pickupLit(p); } : undefined,
      label: function () {
        var n = nameOf(p.item);
        return { ru: 'Подобрать: ' + n.ru, en: 'Pick up: ' + n.en };
      },
      onInteract: function (ctx) {
        if (p.light && !pickupLit(p)) return false;      // вне света фонарика действие не выполняется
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

  // ---- Первая головоломка: запертый шкафчик с батарейкой ----

  // door — номер отсека (0…4 слева направо), дверца которого открывается; lootId — once-объект батарейки внутри.
  var LOCKER = { id: 'locker-main', obstacle: 'lockers', key: 'paperclip', loot: 'battery', lootId: 'locker-battery', door: 2 };
  var CELL_W = 32;                                     // ширина одного отсека в world.js (buildLockers)
  var OPEN_MS = 540;                                   // длительность открывания дверцы
  var LOOT_READY = 0.5;                                // с этой доли анимации батарейку уже можно взять

  function lockerRect() {
    var list = S.world && S.world.obstacles;
    if (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === LOCKER.obstacle) return { x: list[i].x, y: list[i].y, w: list[i].w, h: list[i].h };
      }
    }
    return { x: 480, y: 480, w: 160, h: 48 };          // запасные координаты (как в world.js)
  }

  // Отсек с батарейкой (прямоугольник в мировых координатах).
  function lockerCell() {
    var b = lockerRect();
    return { x: b.x + LOCKER.door * CELL_W, y: b.y, w: CELL_W, h: b.h };
  }

  function lockerLit() {
    var b = lockerRect();
    return lit(b.x, b.y, b.w, b.h);
  }

  var lockerUnlocked = false;                          // true только на время вызова из onUnlock (экран взлома → I.trigger)
  var openStart = null;                                // начало анимации открывания (мс); null — анимации нет

  function lockerOpened() { return I.isUsed(LOCKER.id); }
  function lootTaken() { return I.isUsed(LOCKER.lootId); }

  // 0 — закрыт, 1 — открыт. Загруженный из сохранения открытый шкафчик сразу полностью открыт (без анимации).
  function openProgress() {
    if (!lockerOpened()) { openStart = null; return 0; }
    if (openStart === null) return 1;
    var p = (now() - openStart) / OPEN_MS;
    if (p >= 1) { openStart = null; return 1; }
    return p < 0 ? 0 : p;
  }

  // Автосохранение сразу после действия. Откладываем на такт: once-объект помечается расходованным уже после onInteract.
  function saveSoon(why) {
    setTimeout(function () {
      try { if (S.save && typeof S.save.autosave === 'function') S.save.autosave(why); } catch (e) { /* сохранение не критично */ }
    }, 0);
  }

  (function registerLocker() {
    var b = lockerRect();
    if (!ITEMS.has(LOCKER.loot) || !ITEMS.has(LOCKER.key)) return;
    I.register({
      id: LOCKER.id,
      type: 'container',
      x: b.x, y: b.y, w: b.w, h: b.h,
      once: true,                                      // открыт — больше недоступен (состояние сохраняется в секции 'interact')
      label: { ru: 'Открыть шкафчик', en: 'Open locker' },
      enabled: lockerLit,                              // в темноте шкафчик не находится
      onInteract: function (ctx) {
        if (!lockerLit()) return false;                // вне света фонарика действие не выполняется

        // Закрытый шкафчик: нужна скрепка, иначе только сообщение. Со скрепкой открывается экран взлома: игра встаёт на паузу,
        // шкафчик остаётся закрытым (once не расходуется). Успех мини-игры вызывает SL.lockpick.unlock(): экран закрывается,
        // и действие повторяется с lockerUnlocked — шкафчик открыт и расходуется, повторного взлома не будет.
        var L = S.lockpick;
        if (!lockerUnlocked && L && typeof L.open === 'function') {
          if (!INV.has(LOCKER.key)) {
            ctx.say(pickMsg('Шкафчик заперт. Нужно что-то тонкое, вроде скрепки.',
                            'The locker is locked. You need something thin, like a paperclip.'));
            return false;
          }
          L.open({
            id: LOCKER.id,
            onUnlock: function () {
              lockerUnlocked = true;
              try { I.trigger(); } finally { lockerUnlocked = false; }
            }
          });
          return false;
        }

        // Запасной путь (экрана взлома нет) и открытие после взлома.
        if (!lockerUnlocked && !INV.has(LOCKER.key)) {
          ctx.say(pickMsg('Шкафчик заперт. Нужно что-то тонкое, вроде скрепки.',
                          'The locker is locked. You need something thin, like a paperclip.'));
          return false;                                // не открыт: once не расходуется
        }

        // Успешный взлом: скрепка исчезает, дверца открывается, батарейка остаётся на полке до подбора.
        INV.remove(LOCKER.key);
        openStart = now();
        ctx.say(pickMsg('Замок поддался.', 'The lock gives.'));
        saveSoon('locker');
        return true;                                   // шкафчик открыт и расходован
      }
    });

    // Батарейка на полке открытого шкафчика: обычный once-подбор в общий инвентарь.
    // Свет фонарика не нужен: иначе при севшем фонарике батарейку (единственный способ зарядить его) было бы не взять.
    var c = lockerCell();
    I.register({
      id: LOCKER.lootId,
      type: 'item',
      x: c.x, y: c.y, w: c.w, h: c.h,
      radius: RADIUS,
      priority: 1,
      once: true,
      enabled: function () { return lockerOpened() && openProgress() >= LOOT_READY; },
      label: function () {
        var n = nameOf(LOCKER.loot);
        return { ru: 'Подобрать: ' + n.ru, en: 'Pick up: ' + n.en };
      },
      onInteract: function (ctx) {
        if (!INV.add(LOCKER.loot)) {
          ctx.say(pickMsg('Инвентарь заполнен', 'Inventory is full'));
          return false;                                // батарейка остаётся на полке, once не расходуется
        }
        var n = nameOf(LOCKER.loot);
        ctx.say(pickMsg('Подобрано: ' + n.ru, 'Picked up: ' + n.en));
        saveSoon('locker-loot');
        return true;
      }
    });
  })();

  // ---- Рисунки предметов (пиксель-арт 12×12, рисуются прямоугольниками) ----

  function r(g, x, y, w, h, c) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }

  // Спрайт из строк (одна буква — один пиксель, '.' — пусто): удобно для мелких предметов.
  function grid(g, ox, oy, rows, pal) {
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < rows[y].length; x++) {
        var c = pal[rows[y].charAt(x)];
        if (c) r(g, ox + x, oy + y, 1, 1, c);
      }
    }
  }

  // (ox, oy) — левый верхний угол спрайта 12×12.
  var ART = {
    paperclip: function (g, ox, oy) {
      grid(g, ox + 2, oy, [
        '..kkkk..',
        '.khhhhk.',
        'khkkkksk',
        'khk..khk',
        'khk.kskk',
        'khk.khk.',
        'khk.khk.',
        'khk.khk.',
        'khk.khk.',
        'khkkkhk.',
        '.khhhsk.',
        '..kkkk..'
      ], { k: '#000', h: '#e4e9ee', s: '#8d97a1' });
    },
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

  // ---- Открытая дверца шкафчика (этап 3.14) ----
  // Палитра — как у шкафчиков в world.js (LK). Закрытый шкафчик рисует world.js; здесь поверх него рисуется только открывающийся отсек.
  var LKC = {
    line: '#080b0c', dark: '#141b1e', shade: '#1d2629', base: '#2a3538', mid: '#38464b',
    hi: '#586c73', spec: '#8ea2a8', amber: '#9a7a2c', led: '#3ddc6a', back: '#0b1012', ribs: '#10171a'
  };
  var DOOR_FRAMES = [32, 27, 21, 14, 9, 5];            // ширина видимой дверцы по кадрам (шаги — пиксельная анимация)
  var doorSprite = null, innerSprite = null;

  function spriteCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // Дверца отсека 32×31 (строки 14…44 отсека): рамка, филёнка, жалюзи, петли, ручка. Светодиод — зелёный (замок открыт).
  function buildDoor() {
    var c = spriteCanvas(32, 31), g = c.getContext('2d'), v;
    r(g, 0, 0, 32, 31, LKC.base);
    r(g, 1, 0, 30, 1, LKC.hi);
    r(g, 1, 1, 1, 29, LKC.mid);
    r(g, 30, 1, 1, 29, LKC.shade);
    r(g, 3, 3, 26, 26, LKC.shade);
    r(g, 4, 4, 24, 24, LKC.base);
    r(g, 3, 3, 26, 1, LKC.hi);
    r(g, 3, 3, 1, 26, LKC.hi);
    r(g, 3, 28, 26, 1, LKC.dark);
    r(g, 28, 4, 1, 25, LKC.dark);
    for (v = 0; v < 4; v++) {
      r(g, 8, 6 + v * 3, 14, 1, LKC.line);
      r(g, 8, 7 + v * 3, 14, 1, LKC.mid);
    }
    r(g, 1, 5, 2, 4, LKC.dark);
    r(g, 1, 24, 2, 4, LKC.dark);
    r(g, 1, 5, 1, 1, LKC.hi);
    r(g, 1, 24, 1, 1, LKC.hi);
    r(g, 6, 19, 8, 5, LKC.line);                       // скважина
    r(g, 7, 20, 6, 3, LKC.amber);
    r(g, 8, 21, 1, 1, LKC.line);
    r(g, 10, 20, 1, 2, LKC.line);
    r(g, 6, 15, 3, 2, LKC.line);                       // индикатор замка
    r(g, 7, 15, 1, 1, LKC.led);
    r(g, 23, 15, 3, 9, LKC.line);                      // ручка
    r(g, 24, 16, 1, 7, LKC.spec);
    r(g, 23, 15, 3, 1, LKC.hi);
    r(g, 22, 25, 5, 4, LKC.line);
    r(g, 23, 26, 3, 2, LKC.dark);
    r(g, 24, 26, 1, 1, LKC.spec);
    r(g, 20, 5, 6, 4, LKC.line);                       // табличка
    r(g, 21, 6, 4, 2, LKC.amber);
    r(g, 22, 6, 1, 2, LKC.line);
    r(g, 12, 12, 3, 1, LKC.spec);                      // царапины
    r(g, 13, 13, 2, 1, LKC.hi);
    r(g, 16, 25, 3, 1, LKC.spec);
    r(g, 0, 30, 32, 1, LKC.line);
    return c;
  }

  // Внутренность 32×31 (рисуется в отсек с отступом 2 px от рамки): тёмная ниша, рёбра, полка.
  function buildInner() {
    var c = spriteCanvas(32, 31), g = c.getContext('2d');
    r(g, 2, 1, 28, 29, LKC.back);
    r(g, 2, 1, 28, 3, LKC.line);                       // тень сверху
    r(g, 2, 1, 2, 29, LKC.dark);                       // левая стенка
    r(g, 29, 1, 1, 29, LKC.dark);
    r(g, 7, 4, 1, 17, LKC.ribs);                       // рёбра задней стенки
    r(g, 14, 4, 1, 17, LKC.ribs);
    r(g, 21, 4, 1, 17, LKC.ribs);
    r(g, 24, 8, 3, 1, LKC.dark);                       // крючок
    r(g, 25, 9, 1, 3, LKC.dark);
    r(g, 2, 21, 28, 1, LKC.hi);                        // полка
    r(g, 2, 22, 28, 2, LKC.mid);
    r(g, 2, 24, 28, 1, LKC.dark);
    r(g, 2, 25, 28, 4, LKC.line);                      // тень под полкой
    r(g, 5, 26, 4, 1, LKC.shade);
    r(g, 18, 27, 6, 1, LKC.shade);
    return c;
  }

  function drawLocker(ctx, cx, cy, t, sw, sh) {
    var p = openProgress();
    if (p <= 0) return;
    var cell = lockerCell();
    var sx = Math.round(cell.x - cx), sy = Math.round(cell.y - cy);
    if (sx < -40 || sy < -60 || sx > sw || sy > sh) return;

    var last = DOOR_FRAMES.length - 1;
    var f = p >= 1 ? last : Math.min(last, Math.floor(p * DOOR_FRAMES.length));
    if (f === 0) return;                               // первый кадр: ещё видна закрытая дверца из world.js

    if (!doorSprite) doorSprite = buildDoor();
    if (!innerSprite) innerSprite = buildInner();

    var top = sy + 14;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(innerSprite, sx, top);

    if (!lootTaken()) {                                // батарейка на полке (спрайт — тот же, что в инвентаре)
      var glow = 0.22 + 0.10 * Math.sin(t * 3);
      ctx.fillStyle = 'rgba(255, 59, 48, ' + (glow * 0.45).toFixed(2) + ')';
      ctx.fillRect(sx + 6, top + 2, 20, 20);
      ctx.fillStyle = 'rgba(255, 59, 48, ' + glow.toFixed(2) + ')';
      ctx.fillRect(sx + 8, top + 4, 16, 16);
      if (ART.battery) ART.battery(ctx, sx + 10, top + 9);
    }

    var w = DOOR_FRAMES[f];                            // дверца поворачивается на петлях (слева) и сужается
    ctx.drawImage(doorSprite, 0, 0, 32, 31, sx, top, w, 31);
    if (w < 32) {
      ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.5 * (1 - w / 32)).toFixed(2) + ')';   // поворот от света — темнее
      ctx.fillRect(sx, top, w, 31);
      ctx.fillStyle = LKC.spec;                        // светлая кромка свободного края
      ctx.fillRect(sx + w - 1, top + 1, 1, 29);
    }
  }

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
    drawLocker(ctx, cx, cy, t, sw, sh);                                          // открытая дверца шкафчика (этап 3.14)
    for (var i = 0; i < PLACEMENTS.length; i++) {
      var p = PLACEMENTS[i];
      if (I.isUsed(p.id)) continue;                                              // подобран — на карте его больше нет
      if (p.light && !pickupLit(p)) continue;                                    // вне света фонарика предмета не видно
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
    // Шкафчик первой головоломки: открыт ли, прогресс открывания 0…1, взята ли батарейка.
    locker: function () { return { open: lockerOpened(), progress: openProgress(), taken: lootTaken() }; },
    draw: draw
  };
})(window.SL = window.SL || {});
