// js/game/inventory-ui.js
// SIGNAL LOST — этап 3.7: визуальный интерфейс инвентаря (рюкзак + панель).
//
// Данные и правила не меняются: предметы — SL.items, содержимое — SL.inventory, иконки — SL.pickups.drawIcon.
// Здесь только интерфейс:
//   - кнопка рюкзака в правом верхнем углу, прямо под кнопкой PAUSE; на ней число предметов «занято/всего»;
//   - панель: заголовок со счётчиком, кнопка закрытия, сетка слотов 2×3 и описание выбранного предмета
//     (иконка, название, тип, количество, описание);
//   - пока панель открыта, игра стоит на паузе (SL.game.pause / resume): движение и ввод остановлены,
//     панель паузы PAUSED при этом не показывается (класс body.sl-bag-open, стили — inventory.css).
//
// Управление: касание рюкзака, касание ячейки (выбор предмета), крестик. Для компьютера: клавиша I — открыть / закрыть,
// Escape закрывает панель (меню.js при этом паузу не переключает).
// Нажатия обрабатываются по pointerup, как в pause.js: касание вторым пальцем при зажатом джойстике не теряется.
//
// API:
//   SL.inventoryUI.open() / close() / toggle()  — true, если состояние изменилось
//   SL.inventoryUI.isOpen()
//   SL.inventoryUI.select(i)                    — выбрать ячейку (0…CAPACITY-1)
//   SL.inventoryUI.sync()                       — привести интерфейс в соответствие с игрой
//                                                 (его вызывает SL.inventory.sync на start / stop / pause / resume)
//   SL.inventoryUI.render()                     — перерисовать слоты и описание
// Этап 3.9: для предмета с действием «использовать» (SL.items.canUse, например батарейка) в описании появляется кнопка
// «Использовать» — она вызывает SL.inventory.use(id); результат (сообщение) показывается под описанием.
// Языки RU / EN берутся из настроек. Стили — inventory.css. Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр (иначе две кнопки и двойные обработчики).
  if (S.inventoryUI && typeof S.inventoryUI.open === 'function') {
    if (window.console && console.warn) console.warn('SL.inventoryUI уже подключён: повторная загрузка пропущена');
    return;
  }

  var TXT = {
    ru: {
      bag: 'Рюкзак', title: 'ИНВЕНТАРЬ', close: 'Закрыть',
      pick: 'Выберите предмет', pickDesc: 'Коснитесь ячейки, чтобы увидеть описание.',
      empty: 'Пусто', emptyDesc: 'Ячейка свободна.', type: 'Тип', qty: 'Количество', use: 'Использовать'
    },
    en: {
      bag: 'Backpack', title: 'INVENTORY', close: 'Close',
      pick: 'Select an item', pickDesc: 'Tap a slot to see its description.',
      empty: 'Empty', emptyDesc: 'The slot is free.', type: 'Type', qty: 'Quantity', use: 'Use'
    }
  };
  var TYPE = {
    ru: { key: 'Ключ', power: 'Питание', medical: 'Медицина', component: 'Деталь', code: 'Код' },
    en: { key: 'Key', power: 'Power', medical: 'Medical', component: 'Component', code: 'Code' }
  };

  var ICON = 12;            // размер иконки предмета в пикселях (рисует SL.pickups.drawIcon)
  var BAG_W = 14, BAG_H = 14;

  var ui = null;            // созданные DOM-узлы
  var isOpen = false;
  var selected = 0;
  var status = null;        // сообщение о результате «Использовать» ({ ru, en } или null), очищается при смене выбора

  function lang() {
    try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; }
  }
  function T() { return TXT[lang()]; }
  function capacity() { return S.inventory ? S.inventory.CAPACITY : 6; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function clickSound() {
    try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ }
  }

  // Нажатие по pointerup над узлом; клавиатура (Enter / Space) даёт click с detail === 0.
  function press(node, fn) {
    var downId = null;
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      downId = e.pointerId;
    });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerId !== downId) return;
      downId = null;
      var r = node.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) fn();
    });
    node.addEventListener('pointercancel', function () { downId = null; });
    node.addEventListener('click', function (e) { if (e.detail === 0) fn(); });
  }

  // Пиксельный рюкзак 14×14 для кнопки.
  function drawBag(g) {
    function r(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    g.clearRect(0, 0, BAG_W, BAG_H);
    r(5, 0, 4, 2, '#8a929a');                 // ручка
    r(4, 1, 1, 2, '#8a929a'); r(9, 1, 1, 2, '#8a929a');
    r(2, 2, 10, 11, '#000');                  // контур
    r(3, 3, 8, 9, '#8f1a22');                 // корпус
    r(3, 3, 8, 3, '#b3202a');                 // клапан
    r(3, 6, 8, 1, '#4a0d12');
    r(6, 5, 2, 3, '#e0b23a');                 // застёжка
    r(4, 9, 6, 3, '#5f1218');                 // карман
    r(4, 9, 6, 1, '#c1121f');
    r(0, 5, 2, 6, '#000'); r(12, 5, 2, 6, '#000');   // боковые карманы
    r(0, 6, 1, 4, '#5f1218'); r(13, 6, 1, 4, '#5f1218');
  }

  // ---- Построение ----

  function build() {
    if (ui) return true;
    if (!document.body || !S.inventory) return false;

    // Кнопка рюкзака
    var btn = el('button', 'sl-bag-btn');
    btn.type = 'button';
    btn.id = 'sl-bag-btn';
    var bagCv = el('canvas', 'sl-bag-btn__icon');
    bagCv.width = BAG_W; bagCv.height = BAG_H;
    bagCv.setAttribute('aria-hidden', 'true');
    drawBag(bagCv.getContext('2d'));
    var count = el('span', 'sl-bag-btn__count');
    btn.appendChild(bagCv);
    btn.appendChild(count);

    // Панель
    var panel = el('div', 'sl-bag');
    panel.id = 'sl-bag';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-hidden', 'true');

    var card = el('div', 'sl-bag__card');
    var head = el('div', 'sl-bag__head');
    var title = el('div', 'sl-bag__title');
    var headCount = el('div', 'sl-bag__count');
    var closeBtn = el('button', 'sl-bag__close', '×');
    closeBtn.type = 'button';
    head.appendChild(title);
    head.appendChild(headCount);
    head.appendChild(closeBtn);

    var body = el('div', 'sl-bag__body');
    var grid = el('div', 'sl-bag__grid');
    var slots = [];
    for (var i = 0; i < capacity(); i++) {
      (function (idx) {
        var b = el('button', 'sl-bag__slot');
        b.type = 'button';
        var cv = el('canvas', 'sl-bag__icon');
        cv.width = ICON; cv.height = ICON;
        cv.setAttribute('aria-hidden', 'true');
        b.appendChild(cv);
        grid.appendChild(b);
        slots.push({ btn: b, cv: cv });
        press(b, function () { clickSound(); api.select(idx); });
      })(i);
    }

    var detail = el('div', 'sl-bag__detail');
    var pic = el('div', 'sl-bag__pic');
    var picCv = el('canvas');
    picCv.width = ICON; picCv.height = ICON;
    picCv.setAttribute('aria-hidden', 'true');
    pic.appendChild(picCv);
    var info = el('div', 'sl-bag__info');
    var name = el('div', 'sl-bag__name');
    var meta = el('div', 'sl-bag__meta');
    var desc = el('div', 'sl-bag__desc');
    info.appendChild(name);
    info.appendChild(meta);
    info.appendChild(desc);
    var useBtn = el('button', 'sl-bag__use');
    useBtn.type = 'button';
    var statusEl = el('div', 'sl-bag__status');
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    info.appendChild(useBtn);
    info.appendChild(statusEl);
    detail.appendChild(pic);
    detail.appendChild(info);

    body.appendChild(grid);
    body.appendChild(detail);
    card.appendChild(head);
    card.appendChild(body);
    panel.appendChild(card);

    press(btn, function () { clickSound(); api.open(); });
    press(closeBtn, function () { clickSound(); api.close(); });
    press(useBtn, function () { clickSound(); api.useSelected(); });
    panel.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(btn);
    document.body.appendChild(panel);

    ui = {
      btn: btn, count: count, panel: panel, title: title, headCount: headCount, closeBtn: closeBtn,
      slots: slots, picCv: picCv, pic: pic, name: name, meta: meta, desc: desc,
      useBtn: useBtn, status: statusEl
    };
    return true;
  }

  // ---- Отрисовка содержимого ----

  function render() {
    if (!ui || !S.inventory) return;
    var t = T();
    var list = S.inventory.list();
    var cap = capacity();

    ui.btn.setAttribute('aria-label', t.bag + ' ' + list.length + '/' + cap);
    ui.count.textContent = list.length + '/' + cap;
    ui.btn.classList.toggle('is-max', list.length >= cap);

    ui.title.textContent = t.title;
    ui.headCount.textContent = list.length + ' / ' + cap;
    ui.closeBtn.setAttribute('aria-label', t.close);

    if (selected < 0 || selected >= cap) selected = 0;

    for (var i = 0; i < ui.slots.length; i++) {
      var s = ui.slots[i];
      var item = list[i] || null;
      var g = s.cv.getContext('2d');
      g.clearRect(0, 0, ICON, ICON);
      if (item && S.pickups && S.pickups.drawIcon) S.pickups.drawIcon(g, item, 0, 0);
      s.btn.classList.toggle('is-full', !!item);
      s.btn.classList.toggle('is-sel', i === selected);
      s.btn.setAttribute('aria-pressed', i === selected ? 'true' : 'false');
      s.btn.setAttribute('aria-label', item ? S.items.name(item) : t.empty);
    }

    // Описание выбранной ячейки
    var sel = list[selected] || null;
    var pg = ui.picCv.getContext('2d');
    pg.clearRect(0, 0, ICON, ICON);
    ui.pic.classList.toggle('is-empty', !sel);
    if (sel) {
      if (S.pickups && S.pickups.drawIcon) S.pickups.drawIcon(pg, sel, 0, 0);
      var d = S.items.get(sel);
      ui.name.textContent = S.items.name(sel);
      ui.meta.textContent = '';
      var l1 = el('div', 'sl-bag__line', t.type + ': ' + (TYPE[lang()][d.type] || d.type));
      var l2 = el('div', 'sl-bag__line', t.qty + ': ×' + S.inventory.count(sel));
      ui.meta.appendChild(l1);
      ui.meta.appendChild(l2);
      ui.desc.textContent = S.items.desc(sel);
    } else {
      ui.name.textContent = list.length ? t.empty : t.pick;
      ui.meta.textContent = '';
      ui.desc.textContent = list.length ? t.emptyDesc : t.pickDesc;
    }

    // Кнопка «Использовать» — только у предметов с действием; сообщение о результате — под ней.
    var usable = !!(sel && S.items.canUse && S.items.canUse(sel));
    ui.useBtn.textContent = t.use;
    ui.useBtn.classList.toggle('is-show', usable);
    ui.useBtn.disabled = !usable;
    ui.status.textContent = status ? (status[lang()] || status.ru || status.en || '') : '';
  }

  // ---- Состояние ----

  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }

  // Единственное место, где классы и видимость приводятся в соответствие с игрой.
  function sync() {
    var run = running();
    var pau = run && paused();
    if (run && !ui) build();
    if (isOpen && !(run && pau)) isOpen = false;         // игру остановили или возобновили снаружи — панель закрывается
    if (!ui) return;

    ui.btn.classList.toggle('is-on', run && !pau);
    ui.panel.classList.toggle('is-on', isOpen);
    ui.panel.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-bag-open', isOpen);   // прячет панель паузы (inventory.css)
    if (!isOpen) {
      var a = document.activeElement;
      if (a && ui && (a === ui.closeBtn || a === ui.btn || a.classList.contains('sl-bag__slot'))) a.blur();
    }
    render();
  }

  function firstFilled() {
    return S.inventory && S.inventory.size() > 0 ? 0 : 0;   // выбор по умолчанию — первая ячейка
  }

  var api = {
    open: function () {
      if (isOpen || !running() || paused()) return false;
      if (!ui && !build()) return false;
      isOpen = true;                                     // до pause(): sync внутри pause() покажет панель
      var ok = game().pause();
      if (ok === false) { isOpen = false; return false; }
      selected = firstFilled();
      status = null;
      render();
      try { ui.closeBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      isOpen = false;                                    // до resume(): sync внутри resume() скроет панель
      if (running() && paused()) game().resume();
      sync();
      return true;
    },
    toggle: function () { return isOpen ? api.close() : api.open(); },
    isOpen: function () { return isOpen; },
    select: function (i) {
      if (typeof i !== 'number' || i < 0 || i >= capacity() || Math.floor(i) !== i) return false;
      selected = i;
      status = null;
      render();
      return true;
    },
    // Использовать выбранный предмет (кнопка «Использовать»). Возвращает результат SL.inventory.use или null.
    useSelected: function () {
      if (!isOpen || !S.inventory || !S.inventory.use) return null;
      var item = S.inventory.list()[selected] || null;
      if (!item || !(S.items.canUse && S.items.canUse(item))) return null;
      var res = S.inventory.use(item);
      status = res.msg;
      render();
      return res;
    },
    sync: sync,
    render: render
  };

  // Клавиатура (компьютер): Escape закрывает панель до menu.js, I открывает и закрывает.
  window.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    if (isOpen && e.key === 'Escape') {
      e.stopImmediatePropagation();
      e.preventDefault();
      api.close();
    } else if (e.code === 'KeyI' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isOpen || (running() && !paused())) { e.preventDefault(); api.toggle(); }
    }
  }, true);

  window.addEventListener('sl:inventory-changed', function () { if (ui) render(); });

  S.inventoryUI = api;
  if (window.console && console.info) console.info('[SL] интерфейс инвентаря 3.7 загружен');
})(window.SL = window.SL || {});
