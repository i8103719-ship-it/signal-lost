// js/game/interact-objects.js
// SIGNAL LOST — этап 3.2: ВРЕМЕННЫЕ объекты для проверки системы взаимодействия.
//
// Три заглушки на уже существующих препятствиях SECTOR 09. Настоящие двери, записки, предметы и терминалы
// появятся на следующих этапах: тогда этот файл удаляется (вместе с тегом <script> в index.html),
// а новые объекты регистрируются через SL.interact.register().
// Геометрия берётся из SL.world.obstacles по id, поэтому при переносе препятствий объекты не разъедутся.

(function (S) {
  'use strict';

  var I = S.interact;
  var W = S.world;
  if (!I || !W || !W.obstacles) return;

  function rect(id) {
    for (var i = 0; i < W.obstacles.length; i++) {
      if (W.obstacles[i].id === id) return W.obstacles[i];
    }
    return null;
  }

  var DEMO = [
    {
      id: 'demo-terminal',
      type: 'terminal',
      on: 'console',
      label: { ru: 'Открыть терминал', en: 'Access terminal' },
      msg: { ru: 'Терминал не отвечает. Нет сигнала.', en: 'Terminal is not responding. No signal.' }
    },
    {
      id: 'demo-locker',
      type: 'item',
      on: 'lockers',
      once: true,                                  // проверка расходуемых объектов и их сохранения
      label: { ru: 'Открыть шкафчик', en: 'Open locker' },
      msg: { ru: 'Шкафчик пуст.', en: 'The locker is empty.' }
    },
    {
      id: 'demo-generator',
      type: 'switch',
      on: 'generator',
      label: { ru: 'Осмотреть генератор', en: 'Inspect generator' },
      msg: { ru: 'Генератор молчит. Топлива нет.', en: 'The generator is silent. No fuel.' }
    }
  ];

  DEMO.forEach(function (d) {
    var r = rect(d.on);
    if (!r) return;
    I.register({
      id: d.id,
      type: d.type,
      x: r.x, y: r.y, w: r.w, h: r.h,
      label: d.label,
      once: !!d.once,
      onInteract: function (ctx) { ctx.say(d.msg); }
    });
  });
})(window.SL = window.SL || {});
