// js/game/inventory-ui.js
// SIGNAL LOST — этап 3.6: панель инвентаря (6 слотов, левый верхний угол).
//
// Только показ: слоты не принимают касаний (джойстик и кнопка взаимодействия не страдают).
// Занятый слот рисует иконку предмета (SL.pickups.drawIcon), заполненный инвентарь подсвечивается.
// Панель видна, пока игра запущена (в том числе на паузе); данные берёт из SL.inventory,
// обновляется по событию 'sl:inventory-changed', показ и скрытие — через sync() (его вызывает SL.inventory.sync).
// Стили — game.css, раздел «Этап 3.6». Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  if (S.inventoryUI) return;

  var root = null;
  var slotEls = [];
  var ICON = 12;

  function lang() {
    try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; }
  }

  function build() {
    if (root || !document.body || !S.inventory) return !!root;
    root = document.createElement('div');
    root.className = 'sl-inv';
    root.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < S.inventory.CAPACITY; i++) {
      var slot = document.createElement('div');
      slot.className = 'sl-inv__slot';
      var cv = document.createElement('canvas');
      cv.width = ICON;
      cv.height = ICON;
      slot.appendChild(cv);
      root.appendChild(slot);
      slotEls.push({ slot: slot, cv: cv, item: null });
    }
    document.body.appendChild(root);
    return true;
  }

  function render() {
    if (!root || !S.inventory) return;
    var list = S.inventory.list();
    for (var i = 0; i < slotEls.length; i++) {
      var e = slotEls[i];
      var item = list[i] || null;
      if (e.item === item && e.lang === lang()) continue;
      e.item = item;
      e.lang = lang();
      var g = e.cv.getContext('2d');
      g.clearRect(0, 0, ICON, ICON);
      if (item && S.pickups && S.pickups.drawIcon) S.pickups.drawIcon(g, item, 0, 0);
      e.slot.classList.toggle('is-full', !!item);
      e.slot.title = item ? S.items.name(item) : '';
    }
    root.classList.toggle('is-max', S.inventory.isFull());
  }

  function sync() {
    var g = S.game;
    var running = !!(g && typeof g.isRunning === 'function' && g.isRunning());
    if (running && !root) build();
    if (!root) return;
    root.classList.toggle('is-on', running);
    render();
  }

  window.addEventListener('sl:inventory-changed', render);

  S.inventoryUI = { sync: sync, render: render };
})(window.SL = window.SL || {});
