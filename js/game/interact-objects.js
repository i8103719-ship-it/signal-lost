// js/game/interact-objects.js
// SIGNAL LOST — этап 3.2: ВРЕМЕННЫЕ объекты для проверки системы взаимодействия.
//
// Две заглушки на уже существующих препятствиях SECTOR 09 (шкафчик теперь настоящий — головоломка в item-pickups.js). Настоящие двери, записки, предметы и терминалы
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
      label: { ru: 'Открыть электрощиток', en: 'Open electrical panel' },
      msg: { ru: 'Терминал не отвечает. Нет сигнала.', en: 'Terminal is not responding. No signal.' }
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
      onInteract: function (ctx) {
        // ВРЕМЕННО: терминал открывает интерфейс мини-игры «Стабилизация напряжения» (js/game/voltage-ui.js), пока нет настоящего щитка.
        if (d.id === 'demo-terminal' && S.voltage && typeof S.voltage.open === 'function') { S.voltage.open(); return; }
        ctx.say(d.msg);
      }
    });
  });
})(window.SL = window.SL || {});
