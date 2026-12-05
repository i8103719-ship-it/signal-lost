// js/game/items.js
// SIGNAL LOST — этап 3.6: описание предметов и базовый инвентарь (без интерфейса).
//
// Модуль ничего не рисует и не размещает на карте: определения предметов (SL.items) и
// список подобранных предметов (SL.inventory). Размещение на карте, отрисовка и подбор — js/game/item-pickups.js.
//
// Определение предмета (SL.items.DEFS):
//   { id: 'keycard', type: 'key', name: { ru, en }, desc: { ru, en } }
//   id   — уникальный идентификатор (строка, латиница);
//   type — вид предмета: 'key' (ключи), 'power' (питание), 'medical' (лечение),
//          'component' (детали), 'code' (коды и данные).
//
// SL.items:
//   TYPES                 — список допустимых типов
//   get(id)               — копия определения или null
//   has(id)               — существует ли такой предмет
//   list()                — массив id в порядке объявления
//   name(id) / desc(id)   — текст на текущем языке (settings.lang; по умолчанию ru)
//   registerUse(id, fn)   — этап 3.9: действие «использовать» для предмета (его подключает модуль-владелец, например фонарик).
//                           fn(id) возвращает true (применено), false (не применено) или { ok, msg: { ru, en } }.
//   canUse(id)            — есть ли у предмета действие «использовать»
//
// SL.inventory (слоты; один предмет — один слот, стопок нет):
//   CAPACITY              — число слотов
//   add(id)               — положить; false, если предмета нет в списке или инвентарь заполнен
//   remove(id)            — убрать один предмет; false, если его нет
//   has(id) / count(id)   — есть ли и сколько штук
//   list()                — копия: массив id в порядке подбора
//   size() / isFull() / isEmpty()
//   clear()               — очистить
//   use(id)               — этап 3.9: использовать предмет (только пока игра идёт). Применено → предмет убирается из инвентаря
//                           и делается автосохранение. Возвращает { ok, msg } (msg — { ru, en } или null)
//   sync()                — сбрасывает инвентарь, когда игра остановлена (вызывает SL.game вместе с остальными sync)
// Событие window 'sl:inventory-changed' ({ detail: { items: [...] } }) — после любого изменения.
//
// Сохранения: секция 'inventory' ({ items: [id, …] }) через SL.save.register. Пустой инвентарь секцию не пишет,
// формат сохранения для старых записей не меняется. Неизвестные id и лишние предметы при загрузке отбрасываются.
// Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр.
  if (S.items && S.inventory) {
    if (window.console && console.warn) console.warn('SL.items уже подключён: повторная загрузка items.js пропущена');
    return;
  }

  var CAPACITY = 6;
  var TYPES = ['key', 'power', 'medical', 'component', 'code'];

  var DEFS = [
    {
      id: 'keycard', type: 'key',
      name: { ru: 'Ключ-карта', en: 'Keycard' },
      desc: {
        ru: 'Магнитная карта доступа с красной полосой. Открывает защищённые двери станции.',
        en: 'A magnetic access card with a red stripe. Opens secured station doors.'
      }
    },
    {
      id: 'paperclip', type: 'key',
      name: { ru: 'Скрепка', en: 'Paperclip' },
      desc: {
        ru: 'Тонкая стальная скрепка. Хватит, чтобы поддеть простой замок.',
        en: 'A thin steel paperclip. Might be enough to pick a simple lock.'
      }
    },
    {
      id: 'battery', type: 'power',
      name: { ru: 'Батарейка', en: 'Battery' },
      desc: {
        ru: 'Мощный элемент питания. Заряд ещё держится.',
        en: 'A heavy-duty power cell. It still holds a charge.'
      }
    },
    {
      id: 'medkit', type: 'medical',
      name: { ru: 'Аптечка', en: 'Medkit' },
      desc: {
        ru: 'Белый футляр с бинтами, антисептиком и шприцем-тюбиком.',
        en: 'A white case with bandages, antiseptic and an injector.'
      }
    },
    {
      id: 'fuse', type: 'component',
      name: { ru: 'Предохранитель', en: 'Fuse' },
      desc: {
        ru: 'Керамический предохранитель на высокий ток. Подойдёт для силового щитка.',
        en: 'A high-current ceramic fuse. Fits a power panel.'
      }
    },
    {
      id: 'access_code', type: 'code',
      name: { ru: 'Код доступа', en: 'Access code' },
      desc: {
        ru: 'Мятый листок с кодом от терминала. Часть цифр стёрта.',
        en: 'A crumpled note with a terminal code. Some digits are worn off.'
      }
    }
  ];

  var byId = Object.create(null);
  DEFS.forEach(function (d) { byId[d.id] = d; });

  function lang() {
    try {
      return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru';
    } catch (e) {
      return 'ru';
    }
  }

  function copyDef(d) {
    return {
      id: d.id,
      type: d.type,
      name: { ru: d.name.ru, en: d.name.en },
      desc: { ru: d.desc.ru, en: d.desc.en }
    };
  }

  var useHandlers = Object.create(null);   // id → function (id): действие «использовать» (этап 3.9)

  S.items = {
    TYPES: TYPES.slice(),
    get: function (id) { return byId[id] ? copyDef(byId[id]) : null; },
    has: function (id) { return typeof id === 'string' && !!byId[id]; },
    list: function () { return DEFS.map(function (d) { return d.id; }); },
    name: function (id) { return byId[id] ? byId[id].name[lang()] : ''; },
    desc: function (id) { return byId[id] ? byId[id].desc[lang()] : ''; },
    registerUse: function (id, fn) {
      if (!byId[id] || typeof fn !== 'function') return false;
      useHandlers[id] = fn;
      return true;
    },
    canUse: function (id) { return typeof id === 'string' && typeof useHandlers[id] === 'function'; }
  };

  // ---- Инвентарь ----

  var slots = [];
  var saveRegistered = false;

  function changed() {
    try {
      window.dispatchEvent(new CustomEvent('sl:inventory-changed', { detail: { items: slots.slice() } }));
    } catch (e) { /* необязательно */ }
  }

  function add(id) {
    if (!S.items.has(id)) return false;
    if (slots.length >= CAPACITY) return false;
    slots.push(id);
    changed();
    return true;
  }

  function remove(id) {
    var i = slots.indexOf(id);
    if (i < 0) return false;
    slots.splice(i, 1);
    changed();
    return true;
  }

  function count(id) {
    var n = 0;
    for (var i = 0; i < slots.length; i++) if (slots[i] === id) n++;
    return n;
  }

  // Использование предмета (этап 3.9). Правила самого действия — в обработчике, который подключил модуль-владелец.
  function use(id) {
    var g = S.game;
    var running = !!(g && typeof g.isRunning === 'function' && g.isRunning());
    var fn = useHandlers[id];
    if (!running || typeof fn !== 'function' || slots.indexOf(id) < 0) return { ok: false, msg: null };

    var res;
    try {
      res = fn(id);
    } catch (err) {
      console.error('[SL.inventory] Ошибка использования «' + id + '»:', err);
      return { ok: false, msg: null };
    }
    var ok = res === true || !!(res && typeof res === 'object' && res.ok);
    var msg = res && typeof res === 'object' && res.msg ? res.msg : null;
    if (ok) {
      remove(id);
      // Предмет израсходован, эффект применён — фиксируем сразу, чтобы перезагрузка не вернула батарейку при новом заряде.
      try { if (S.save && typeof S.save.autosave === 'function') S.save.autosave('use'); } catch (e) { /* сохранение не критично */ }
    }
    return { ok: ok, msg: msg };
  }

  function clear() {
    if (!slots.length) return;
    slots = [];
    changed();
  }

  function sync() {
    var g = S.game;
    var running = !!(g && typeof g.isRunning === 'function' && g.isRunning());
    if (!running) clear();                         // игра остановлена: новая партия начнётся с пустого инвентаря
    tryRegisterSave();
    if (S.inventoryUI && typeof S.inventoryUI.sync === 'function') S.inventoryUI.sync();   // панель слотов (inventory-ui.js)
  }

  // ---- Сохранения (этап 3.1) ----

  function getState() {
    if (!slots.length) return undefined;           // пусто — секция в записи не появляется
    return { items: slots.slice() };
  }

  function setState(d) {
    var next = [];
    if (d && typeof d === 'object' && Array.isArray(d.items)) {
      for (var i = 0; i < d.items.length && next.length < CAPACITY; i++) {
        if (S.items.has(d.items[i])) next.push(d.items[i]);
      }
    }
    slots = next;
    changed();
  }

  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') {
      saveRegistered = !!S.save.register('inventory', { get: getState, set: setState });
    }
  }

  S.inventory = {
    CAPACITY: CAPACITY,
    add: add,
    remove: remove,
    has: function (id) { return slots.indexOf(id) >= 0; },
    count: count,
    list: function () { return slots.slice(); },
    size: function () { return slots.length; },
    isFull: function () { return slots.length >= CAPACITY; },
    isEmpty: function () { return !slots.length; },
    clear: clear,
    use: use,
    sync: sync
  };

  tryRegisterSave();
})(window.SL = window.SL || {});
