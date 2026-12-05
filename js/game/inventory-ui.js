// js/game/inventory-ui.js
// SIGNAL LOST — этапы 3.6–3.9: интерфейс инвентаря (восстановлен в этапе 3.14).
//
// Данные не хранит: слоты, предметы и «использовать» — в js/game/items.js (SL.inventory / SL.items); здесь только DOM.
// Три части (стили — game.css «Этап 3.6» и inventory.css «Этап 3.7»):
//   1. Панель слотов .sl-inv — 6 ячеек в левом верхнем углу, показывает, что лежит в инвентаре. Касаний не принимает.
//   2. Кнопка рюкзака .sl-bag-btn — под кнопкой PAUSE, со счётчиком «занято/всего».
//   3. Экран инвентаря .sl-bag — сетка 2×3, описание выбранного предмета и кнопка «Использовать» (этап 3.9),
//      если у предмета есть действие (SL.items.canUse; сейчас — батарейка для фонарика).
// Пока экран открыт, игра стоит на паузе (SL.game.pause / resume), панель паузы не показывается (body.sl-bag-open).
// Escape и кнопка × закрывают экран. Иконки предметов рисует SL.pickups.drawIcon (item-pickups.js) — второго набора рисунков нет.
//
// API:
//   SL.inventoryUI.open()   — открыть экран (только когда игра идёт, не на паузе и не открыт экран взлома); true, если открылся
//   SL.inventoryUI.close()  — закрыть и вернуть игру; true, если состояние изменилось
//   SL.inventoryUI.isOpen() — открыт ли экран
//   SL.inventoryUI.sync()   — привести интерфейс в соответствие с игрой (вызывает SL.inventory.sync из SL.game)
// Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  if (S.inventoryUI && typeof S.inventoryUI.open === 'function') {
    if (window.console && console.warn) console.warn('SL.inventoryUI уже подключён: повторная загрузка inventory-ui.js пропущена');
    return;
  }

  var INV = S.inventory;
  var ITEMS = S.items;
  if (!INV || !ITEMS) return;

  var TXT = {
    ru: {
      bag: 'РЮКЗАК', bagLabel: 'Открыть инвентарь', title: 'ИНВЕНТАРЬ', close: 'Закрыть инвентарь',
      empty: 'ПУСТО', emptyDesc: 'Слот пуст. Предметы, которые вы найдёте, появятся здесь.', slot: 'Слот',
      type: 'ТИП', use: 'ИСПОЛЬЗОВАТЬ',
      types: { key: 'КЛЮЧ', power: 'ПИТАНИЕ', medical: 'МЕДИЦИНА', component: 'ДЕТАЛЬ', code: 'КОД И ДАННЫЕ' }
    },
    en: {
      bag: 'BAG', bagLabel: 'Open inventory', title: 'INVENTORY', close: 'Close inventory',
      empty: 'EMPTY', emptyDesc: 'The slot is empty. Items you find will appear here.', slot: 'Slot',
      type: 'TYPE', use: 'USE',
      types: { key: 'KEY', power: 'POWER', medical: 'MEDICAL', component: 'COMPONENT', code: 'CODE & DATA' }
    }
  };

  var ui = null;                // DOM-узлы
  var isOpen = false;
  var selected = -1;            // выбранный слот (индекс) или -1
  var status = '';              // сообщение под описанием (результат «Использовать»)

  function lang() {
    try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; }
  }
  function T() { return TXT[lang()]; }

  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }
  function lockpickOpen() { var L = S.lockpick; return !!(L && typeof L.isOpen === 'function' && L.isOpen()); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function clickSound() {
    try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ }
  }

  // Нажатие по pointerup над узлом (как в pause.js); клавиатура (Enter / Space) даёт click с detail === 0.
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

  // ---- Рисунки ----

  function iconCanvas(cls) {
    var c = el('canvas', cls);
    c.width = 12;
    c.height = 12;
    c.setAttribute('aria-hidden', 'true');
    return c;
  }

  function paintItem(c, id) {
    var g = c.getContext('2d');
    g.clearRect(0, 0, 12, 12);
    if (id && S.pickups && typeof S.pickups.drawIcon === 'function') S.pickups.drawIcon(g, id, 0, 0);
  }

  // Иконка рюкзака на кнопке (12×12).
  function paintBag(c) {
    var g = c.getContext('2d');
    function r(x, y, w, h, col) { g.fillStyle = col; g.fillRect(x, y, w, h); }
    g.clearRect(0, 0, 12, 12);
    r(4, 0, 4, 2, '#000'); r(5, 1, 2, 1, '#8a929a');          // ручка
    r(2, 2, 8, 10, '#000');                                      // корпус
    r(3, 3, 6, 8, '#6b5a3c');
    r(3, 3, 6, 1, '#8a7650');
    r(3, 6, 6, 1, '#000');                                       // клапан
    r(5, 7, 2, 2, '#b4812f');                                    // застёжка
    r(3, 10, 6, 1, '#3f3524');
  }

  // ---- Сборка DOM ----

  function build() {
    if (ui) return true;
    if (!document.body) return false;

    // 1. Панель слотов (без касаний)
    var hud = el('div', 'sl-inv');
    hud.id = 'sl-inv';
    hud.setAttribute('aria-hidden', 'true');
    var hudSlots = [];
    for (var i = 0; i < INV.CAPACITY; i++) {
      var hs = el('div', 'sl-inv__slot');
      hud.appendChild(hs);
      hudSlots.push({ node: hs, cv: null });
    }

    // 2. Кнопка рюкзака
    var btn = el('button', 'sl-bag-btn');
    btn.id = 'sl-bag-btn';
    btn.type = 'button';
    var btnIcon = iconCanvas('sl-bag-btn__icon');
    paintBag(btnIcon);
    var btnCount = el('span', 'sl-bag-btn__count');
    btn.appendChild(btnIcon);
    btn.appendChild(btnCount);
    press(btn, function () { clickSound(); api.open(); });

    // 3. Экран инвентаря
    var root = el('div', 'sl-bag');
    root.id = 'sl-bag';
    root.setAttribute('aria-hidden', 'true');
    var card = el('div', 'sl-bag__card');

    var head = el('div', 'sl-bag__head');
    var title = el('div', 'sl-bag__title');
    var count = el('div', 'sl-bag__count');
    var closeBtn = el('button', 'sl-bag__close', '×');
    closeBtn.type = 'button';
    head.appendChild(title);
    head.appendChild(count);
    head.appendChild(closeBtn);
    press(closeBtn, function () { clickSound(); api.close(); });

    var body = el('div', 'sl-bag__body');
    var grid = el('div', 'sl-bag__grid');
    var slots = [];
    for (var k = 0; k < INV.CAPACITY; k++) {
      (function (idx) {
        var b = el('button', 'sl-bag__slot');
        b.type = 'button';
        var cv = iconCanvas('sl-bag__icon');
        b.appendChild(cv);
        press(b, function () { selected = idx; status = ''; clickSound(); render(); });
        grid.appendChild(b);
        slots.push({ btn: b, cv: cv });
      })(k);
    }

    var detail = el('div', 'sl-bag__detail');
    var pic = el('div', 'sl-bag__pic');
    var picCv = iconCanvas('');
    pic.appendChild(picCv);
    var info = el('div', 'sl-bag__info');
    var name = el('div', 'sl-bag__name');
    var line = el('div', 'sl-bag__line');
    var desc = el('div', 'sl-bag__desc');
    var useBtn = el('button', 'sl-bag__use');
    useBtn.type = 'button';
    var st = el('div', 'sl-bag__status');
    st.setAttribute('role', 'status');
    st.setAttribute('aria-live', 'polite');
    info.appendChild(name);
    info.appendChild(line);
    info.appendChild(desc);
    info.appendChild(useBtn);
    info.appendChild(st);
    detail.appendChild(pic);
    detail.appendChild(info);
    press(useBtn, onUse);

    body.appendChild(grid);
    body.appendChild(detail);
    card.appendChild(head);
    card.appendChild(body);
    root.appendChild(card);

    document.body.appendChild(hud);
    document.body.appendChild(btn);
    document.body.appendChild(root);

    ui = {
      hud: hud, hudSlots: hudSlots, btn: btn, btnCount: btnCount,
      root: root, title: title, count: count, closeBtn: closeBtn, slots: slots,
      pic: pic, picCv: picCv, name: name, line: line, desc: desc, useBtn: useBtn, status: st
    };
    return true;
  }

  // ---- Отрисовка состояния ----

  function render() {
    if (!ui) return;
    var t = T();
    var list = INV.list();
    var cap = INV.CAPACITY;
    var full = list.length >= cap;

    // Панель слотов
    for (var i = 0; i < ui.hudSlots.length; i++) {
      var hs = ui.hudSlots[i];
      var id = list[i] || '';
      hs.node.classList.toggle('is-full', !!id);
      if (id) {
        if (!hs.cv) { hs.cv = iconCanvas(''); hs.node.appendChild(hs.cv); }
        if (hs.cv.getAttribute('data-id') !== id) { paintItem(hs.cv, id); hs.cv.setAttribute('data-id', id); }
        hs.cv.style.display = '';
      } else if (hs.cv) {
        hs.cv.style.display = 'none';
        hs.cv.setAttribute('data-id', '');
      }
    }
    ui.hud.classList.toggle('is-max', full);

    // Кнопка
    ui.btnCount.textContent = t.bag + ' ' + list.length + '/' + cap;
    ui.btn.classList.toggle('is-max', full);
    ui.btn.setAttribute('aria-label', t.bagLabel + ': ' + list.length + '/' + cap);

    // Экран
    ui.title.textContent = t.title;
    ui.count.textContent = list.length + '/' + cap;
    ui.closeBtn.setAttribute('aria-label', t.close);

    if (selected >= list.length) selected = list.length - 1;       // предмет ушёл (использован) — выбор сдвигается
    if (selected < 0 && list.length) selected = 0;

    for (var k = 0; k < ui.slots.length; k++) {
      var s = ui.slots[k];
      var sid = list[k] || '';
      s.btn.classList.toggle('is-full', !!sid);
      s.btn.classList.toggle('is-sel', k === selected);
      s.btn.setAttribute('aria-label', t.slot + ' ' + (k + 1) + ': ' + (sid ? ITEMS.name(sid) : t.empty));
      s.btn.setAttribute('aria-pressed', k === selected ? 'true' : 'false');
      s.cv.style.visibility = sid ? 'visible' : 'hidden';
      if (s.cv.getAttribute('data-id') !== sid) { paintItem(s.cv, sid); s.cv.setAttribute('data-id', sid); }
    }

    var cur = selected >= 0 ? list[selected] : '';
    ui.pic.classList.toggle('is-empty', !cur);
    paintItem(ui.picCv, cur);
    if (cur) {
      var def = ITEMS.get(cur);
      ui.name.textContent = ITEMS.name(cur);
      ui.line.textContent = t.type + ': ' + ((def && t.types[def.type]) || '—');
      ui.desc.textContent = ITEMS.desc(cur);
    } else {
      ui.name.textContent = t.empty;
      ui.line.textContent = '';
      ui.desc.textContent = t.emptyDesc;
    }
    var canUse = !!cur && ITEMS.canUse(cur);
    ui.useBtn.classList.toggle('is-show', canUse);
    ui.useBtn.textContent = t.use;
    ui.status.textContent = status;
  }

  // «Использовать» (этап 3.9). Правила — в обработчике предмета (батарейка → flashlight.js); результат показываем под описанием.
  function onUse() {
    var list = INV.list();
    var id = selected >= 0 ? list[selected] : '';
    if (!id || !ITEMS.canUse(id)) return;
    clickSound();
    var res = INV.use(id);
    var m = res && res.msg;
    status = m ? (m[lang()] || m.ru || m.en || '') : '';
    render();
  }

  // ---- Видимость и жизненный цикл ----

  function sync() {
    var run = running();
    var pau = run && paused();
    if (isOpen && !(run && pau)) { isOpen = false; status = ''; }    // игру остановили или возобновили снаружи — экран закрывается
    if (!ui && run) build();
    if (!ui) return;

    ui.hud.classList.toggle('is-on', run);
    ui.btn.classList.toggle('is-on', run && !pau);
    ui.root.classList.toggle('is-on', isOpen);
    ui.root.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-bag-open', isOpen);          // прячет панель паузы (inventory.css)
    if (!isOpen) {
      var a = document.activeElement;
      if (a && (a === ui.closeBtn || a === ui.btn || a === ui.useBtn || ui.root.contains(a))) a.blur();
    }
    render();
  }

  var api = {
    open: function () {
      if (isOpen || !running() || paused() || lockpickOpen()) return false;
      if (!ui && !build()) return false;
      isOpen = true;                                                // до pause(): sync внутри pause() покажет экран
      status = '';
      selected = INV.size() ? 0 : -1;
      var g = game();
      var ok = g && typeof g.pause === 'function' ? g.pause() : false;
      if (ok === false) { isOpen = false; return false; }
      sync();
      try { ui.closeBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      isOpen = false;                                               // до resume(): sync внутри resume() скроет экран
      status = '';
      var g = game();
      if (running() && paused() && g && typeof g.resume === 'function') g.resume();
      sync();
      return true;
    },
    isOpen: function () { return isOpen; },
    sync: sync
  };

  // Escape (компьютер) закрывает экран раньше menu.js: тот при этом паузу не переключает.
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !isOpen || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    api.close();
  }, true);

  // Любое изменение инвентаря (подбор, использование, загрузка сохранения) обновляет панели.
  window.addEventListener('sl:inventory-changed', function () { render(); });

  S.inventoryUI = api;
})(window.SL = window.SL || {});
