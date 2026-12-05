// js/game/power-switch.js
// SIGNAL LOST — этап 3.15: настенный электрический рубильник в Центральном посту (SL.world.rooms: 'hub').
//
// Один рубильник, только в этой комнате. Модуль не содержит своей системы освещения и своего взаимодействия:
//   • действие — объект SL.interact (кнопка взаимодействия, подсказка «Включить свет» / «Выключить свет»);
//   • свет — слой темноты SL.flashlight (addRoomLight / setRoomLight / setGlow): включённый рубильник вырезает
//     всю комнату из темноты (лампы, мягкий свет из дверных проёмов), фонарик работает как прежде;
//   • сохранение — секция 'power-switch' в SL.save ({ on }); после CONTINUE свет и рычаг сразу в сохранённом состоянии;
//   • звук — SL.audio.lever(on).
// Новая партия и выход в меню возвращают рубильник в положение ВЫКЛ.
//
// Рисунок (pixel art, вид спереди на северной стене): металлическая панель с болтами, дуга контактов, большой рычаг
// на шарнире, красный индикатор, значки O / I. Рычаг переключается за ~0,3 с с лёгким «отскоком». Пока комната тёмная,
// индикатор тускло светится и выделяется из темноты — рубильник можно найти и без фонарика.
//
// API:
//   SL.powerSwitch.isOn()       — включён ли рубильник (свет в комнате)
//   SL.powerSwitch.set(bool)    — переключить без звука и сообщения (true — состояние изменилось); для будущих систем (генератор, предохранитель)
//   SL.powerSwitch.toggle()     — как нажатие игроком: анимация, звук (true — переключено)
//   SL.powerSwitch.PANEL        — { x, y, w, h } панели в мировых координатах
//   Служебные (вызывает SL.game): draw(ctx, cam), sync()
// Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  var I = S.interact;
  var F = S.flashlight;
  var W = S.world;
  if (!I || !F || !W || !W.rooms) return;

  if (S.powerSwitch) {
    if (window.console && console.warn) console.warn('SL.powerSwitch уже подключён: повторная загрузка power-switch.js пропущена');
    return;
  }

  var OBJECT_ID = 'power-switch-hub';
  var LIGHT_ID = 'hub-main';
  var SAVE_KEY = 'power-switch';

  var PANEL = { x: 632, y: 1, w: 48, h: 30 };        // северная стена Центрального поста, между разрывом трубы и фланцем
  var PIVOT = { x: 24, y: 20 };                       // шарнир рычага (в координатах панели)
  var ROD = 13;                                       // длина рычага, px
  var SWING = 40;                                     // отклонение от вертикали, градусы (ВЫКЛ — влево, ВКЛ — вправо)
  var ANIM_MS = 320;

  var MSG_ON = { ru: 'Свет включён', en: 'Lights on' };
  var MSG_OFF = { ru: 'Свет выключен', en: 'Lights off' };

  // ---- Комната ----

  var hub = null;
  for (var i = 0; i < W.rooms.length; i++) if (W.rooms[i].id === 'hub') hub = W.rooms[i];
  if (!hub) return;

  // Светильники: сетка 3×2 под потолком. Радиусы перекрываются — освещена вся комната.
  function buildLamps() {
    var lamps = [];
    var xs = [hub.x + hub.w * 0.2, hub.x + hub.w * 0.5, hub.x + hub.w * 0.8];
    var ys = [hub.y + hub.h * 0.26, hub.y + hub.h * 0.74];
    for (var r = 0; r < ys.length; r++) {
      for (var c = 0; c < xs.length; c++) lamps.push({ x: Math.round(xs[c]), y: Math.round(ys[r]), r: 270 });
    }
    return lamps;
  }

  // Свет из дверных проёмов Центрального поста наружу (по карте W.doors, id начинается с 'd-hub').
  function buildSpills() {
    var out = [];
    var doors = W.doors || [];
    var REACH = 72;
    for (var k = 0; k < doors.length; k++) {
      var d = doors[k];
      if (String(d.id).indexOf('d-hub') !== 0) continue;
      var cx = d.x + d.w / 2, cy = d.y + d.h / 2;
      if (d.o === 'v') {
        var east = cx > hub.x + hub.w / 2;
        out.push({ x: east ? d.x : d.x - REACH + d.w, y: d.y, w: REACH, h: d.h, cx: east ? d.x : d.x + d.w, cy: cy, r: REACH + 8 });
      } else {
        var south = cy > hub.y + hub.h / 2;
        out.push({ x: d.x, y: south ? d.y : d.y - REACH + d.h, w: d.w, h: REACH, cx: cx, cy: south ? d.y : d.y + d.h, r: REACH + 8 });
      }
    }
    return out;
  }

  F.addRoomLight(LIGHT_ID, { x: hub.x, y: hub.y, w: hub.w, h: hub.h, lamps: buildLamps(), spills: buildSpills() });

  // ---- Состояние ----

  var on = false;
  var anim = { from: 0, to: 0, t0: -1e9 };            // положение рычага 0 (ВЫКЛ) … 1 (ВКЛ)
  var saveRegistered = false;

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  // Выход с лёгким перелётом: рычаг бьёт в контакт и чуть отскакивает назад.
  function easeOutBack(p) {
    var c1 = 1.3, c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  }

  function leverPos(t) {
    var p = (t - anim.t0) / ANIM_MS;
    if (p >= 1) return anim.to;
    if (p <= 0) return anim.from;
    return anim.from + (anim.to - anim.from) * easeOutBack(p);
  }

  function animating() { return now() - anim.t0 < ANIM_MS; }

  function apply(value, instant) {
    on = !!value;
    var cur = leverPos(now());
    anim.from = instant ? (on ? 1 : 0) : cur;
    anim.to = on ? 1 : 0;
    anim.t0 = instant ? -1e9 : now();
    F.setRoomLight(LIGHT_ID, on, !!instant);
  }

  function sound() {
    try {
      if (S.audio && typeof S.audio.lever === 'function') S.audio.lever(on);
    } catch (e) { /* звук необязателен */ }
  }

  function toggle() {
    if (animating()) return false;                    // рычаг ещё в движении
    apply(!on, false);
    sound();
    return true;
  }

  function set(value) {
    var v = !!value;
    if (v === on) return false;
    apply(v, false);
    return true;
  }

  // ---- Взаимодействие ----

  function voltageReady() { return !!(S.voltage && typeof S.voltage.open === 'function' && typeof S.voltage.isRepaired === 'function'); }
  // Провод повреждён, пока не пройдена мини-игра «Стабилизация напряжения» (js/game/voltage-ui.js).
  function wireDamaged() { return voltageReady() && !S.voltage.isRepaired(); }

  var MSG_REPAIRED = { ru: 'Провод восстановлен. Теперь можно включить свет.', en: 'The wire is repaired. Now you can turn on the lights.' };

  I.register({
    id: OBJECT_ID,
    type: 'switch',
    x: PANEL.x, y: 0, w: PANEL.w, h: 32,              // до нижнего края стены: игрок подходит вплотную
    radius: 30,
    cooldown: 450,
    label: function () {
      if (on) return { ru: 'Выключить свет', en: 'Turn off the lights' };
      // Пока провод повреждён, рубильник запускает мини-игру; после ремонта — обычный «Включить свет».
      if (wireDamaged()) return { ru: 'Стабилизировать напряжение', en: 'Stabilize voltage' };
      return { ru: 'Включить свет', en: 'Turn on the lights' };
    },
    onInteract: function (ctx) {
      if (!on && wireDamaged()) {
        // Провод повреждён: открывается мини-игра. Свет при её успехе САМ не включается — игрок переключает рубильник сам.
        return S.voltage.open({ onSuccess: function () { try { I.say(MSG_REPAIRED, 3200); } catch (e) { /* сообщение необязательно */ } } });
      }
      if (!toggle()) return false;
      ctx.say(on ? MSG_ON : MSG_OFF);
      return true;
    }
  });

  // ---- Рисунок ----

  var C = {
    ink: '#0b0d0f', g1: '#171b1f', g2: '#1f2429', g3: '#2a3036', g4: '#38414a', g5: '#4d5963', g6: '#6f7c85', g7: '#98a5ab',
    cu: '#8a5c34', cuHi: '#b07a45', hazY: '#85712f', hazK: '#0b0c0e',
    ledOff: '#3a1512', ledOffHi: '#5a1f1a', ledOn: '#ff3b30', ledOnHi: '#ffb3a8', ledRim: '#26110f',
    gripLo: '#0b0d0f', grip: '#1f2429', gripHi: '#4d5963', glyphOn: '#e8d9b0', glyphOff: '#3a4249'
  };

  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }

  // Линия в пикселях (Брезенхем): рычаг получается чёткой лесенкой, без сглаживания.
  function pxLine(g, x0, y0, x1, y1, c, ox, oy) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    var err = dx + dy;
    g.fillStyle = c;
    for (;;) {
      g.fillRect(ox + x0, oy + y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  // Глиф 3×5: 'O' или 'I'.
  function glyph(g, ox, oy, ch, c) {
    g.fillStyle = c;
    if (ch === 'O') {
      g.fillRect(ox, oy, 3, 1); g.fillRect(ox, oy + 4, 3, 1);
      g.fillRect(ox, oy + 1, 1, 3); g.fillRect(ox + 2, oy + 1, 1, 3);
    } else {
      g.fillRect(ox, oy, 3, 1); g.fillRect(ox, oy + 4, 3, 1); g.fillRect(ox + 1, oy + 1, 1, 3);
    }
  }

  function drawPanel(g, ox, oy, pos, t) {
    var x, y;
    rect(g, ox + 1, oy + 1, PANEL.w, PANEL.h, 'rgba(0,0,0,0.4)');              // тень на стене
    rect(g, ox, oy, PANEL.w, PANEL.h, C.ink);                                   // контур
    rect(g, ox + 1, oy + 1, PANEL.w - 2, PANEL.h - 2, C.g3);                    // плита
    rect(g, ox + 1, oy + 1, PANEL.w - 2, 1, C.g5);                              // фаска сверху и слева
    rect(g, ox + 1, oy + 1, 1, PANEL.h - 2, C.g5);
    rect(g, ox + 1, oy + PANEL.h - 2, PANEL.w - 2, 1, C.g1);                    // фаска снизу и справа
    rect(g, ox + PANEL.w - 2, oy + 1, 1, PANEL.h - 2, C.g1);

    // Болты по углам: шляпка и прорезь.
    var bolts = [[2, 2], [PANEL.w - 4, 2], [2, PANEL.h - 4], [PANEL.w - 4, PANEL.h - 4]];
    for (var b = 0; b < bolts.length; b++) {
      rect(g, ox + bolts[b][0], oy + bolts[b][1], 2, 2, C.g6);
      rect(g, ox + bolts[b][0] + 1, oy + bolts[b][1] + 1, 1, 1, C.g2);
    }

    // Верхняя полоса: значки O / I по краям, индикатор по центру.
    rect(g, ox + 6, oy + 3, PANEL.w - 12, 7, C.g1);
    rect(g, ox + 6, oy + 3, PANEL.w - 12, 1, C.ink);
    glyph(g, ox + 8, oy + 4, 'O', on ? C.glyphOff : C.glyphOn);
    glyph(g, ox + PANEL.w - 11, oy + 4, 'I', on ? C.glyphOn : C.glyphOff);

    // Красный индикатор в оправе. Включён — ярко и пульсирует, выключен — тёмный уголёк.
    rect(g, ox + PANEL.w / 2 - 3, oy + 3, 6, 7, C.ledRim);
    var pulse = on ? 0.5 + 0.5 * Math.sin(t / 380) : 0;
    rect(g, ox + PANEL.w / 2 - 2, oy + 4, 4, 5, on ? C.ledOn : C.ledOff);
    rect(g, ox + PANEL.w / 2 - 2, oy + 4, 2, 2, on ? C.ledOnHi : C.ledOffHi);
    if (on && pulse > 0.55) rect(g, ox + PANEL.w / 2, oy + 7, 2, 2, '#c9201a');

    // Дуга контактов: тёмное окно, клеммы слева (ВЫКЛ) и справа (ВКЛ).
    rect(g, ox + 5, oy + 11, PANEL.w - 10, 14, C.ink);
    rect(g, ox + 6, oy + 12, PANEL.w - 12, 12, C.g1);
    rect(g, ox + 6, oy + 12, PANEL.w - 12, 1, C.g2);
    for (x = 0; x < 2; x++) {
      var tx = x === 0 ? 10 : PANEL.w - 14;
      rect(g, ox + tx, oy + 12, 4, 4, C.g6);
      rect(g, ox + tx + 1, oy + 13, 2, 2, C.cu);
      rect(g, ox + tx + 1, oy + 13, 1, 1, C.cuHi);
    }

    // Основание шарнира.
    rect(g, ox + PIVOT.x - 4, oy + PIVOT.y - 3, 9, 7, C.ink);
    rect(g, ox + PIVOT.x - 3, oy + PIVOT.y - 2, 7, 5, C.g5);
    rect(g, ox + PIVOT.x - 3, oy + PIVOT.y - 2, 7, 1, C.g7);

    // Рычаг: стальная штанга из двух линий и красная рукоять.
    var a = (-SWING + 2 * SWING * pos) * Math.PI / 180;
    var tipX = PIVOT.x + Math.sin(a) * ROD;
    var tipY = PIVOT.y - Math.cos(a) * ROD;
    pxLine(g, PIVOT.x, PIVOT.y, tipX, tipY, C.g2, ox + 2, oy + 1);              // тень штанги
    pxLine(g, PIVOT.x, PIVOT.y, tipX, tipY, C.g4, ox + 1, oy);
    pxLine(g, PIVOT.x, PIVOT.y, tipX, tipY, C.g7, ox, oy);
    pxLine(g, PIVOT.x, PIVOT.y, tipX, tipY, C.g5, ox - 1, oy);
    var gx = Math.round(tipX), gy = Math.round(tipY);
    rect(g, ox + gx - 4, oy + gy - 4, 8, 8, C.ink);                             // рукоять: чёрная рифлёная резина в стальной втулке
    rect(g, ox + gx - 3, oy + gy - 3, 6, 6, C.grip);
    rect(g, ox + gx - 3, oy + gy - 3, 3, 2, C.gripHi);
    rect(g, ox + gx - 3, oy + gy + 1, 6, 1, C.g6);
    rect(g, ox + gx - 1, oy + gy - 1, 1, 3, C.gripLo);
    rect(g, ox + PIVOT.x - 1, oy + PIVOT.y - 2, 3, 3, C.g2);                    // болт шарнира поверх штанги

    // Предупреждающая полоса внизу.
    rect(g, ox + 6, oy + 26, PANEL.w - 12, 3, C.hazK);
    for (x = 0; x < PANEL.w - 12; x += 4) rect(g, ox + 6 + x, oy + 26, 2, 3, C.hazY);
  }

  function updateGlow(t) {
    // Светодиод светится в темноте, чтобы рубильник можно было найти без фонарика.
    var pulse = 0.5 + 0.5 * Math.sin(t / 520);
    F.setGlow('power-led', {
      x: PANEL.x + PANEL.w / 2, y: PANEL.y + 6,
      r: on ? 34 : 20 + pulse * 3,
      a: on ? 0.8 : 0.42 + pulse * 0.1
    });
  }

  function draw(ctx, cam) {
    if (!ctx) return;
    var cx = cam && isFinite(cam.x) ? cam.x : 0;
    var cy = cam && isFinite(cam.y) ? cam.y : 0;
    var t = now();
    updateGlow(t);
    var sx = Math.round(PANEL.x - cx), sy = Math.round(PANEL.y - cy);
    if (sx < -PANEL.w - 4 || sy < -PANEL.h - 4 || sx > window.innerWidth + 64 || sy > window.innerHeight + 64) return;
    ctx.save();
    drawPanel(ctx, sx, sy, leverPos(t), t);
    ctx.restore();
  }

  // ---- Жизненный цикл и сохранения ----

  function sync() {
    var g = S.game;
    var running = !!(g && typeof g.isRunning === 'function' && g.isRunning());
    if (!running && (on || anim.to !== 0)) apply(false, true);   // игра остановлена: новая партия — свет выключен
    tryRegisterSave();
  }

  function getState() { return { on: on }; }
  function setState(d) { apply(!!(d && typeof d === 'object' && d.on === true), true); }

  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') {
      saveRegistered = !!S.save.register(SAVE_KEY, { get: getState, set: setState });
    }
  }

  S.powerSwitch = {
    PANEL: { x: PANEL.x, y: PANEL.y, w: PANEL.w, h: PANEL.h },
    isOn: function () { return on; },
    set: set,
    toggle: toggle,
    draw: draw,
    sync: sync
  };

  tryRegisterSave();
})(window.SL = window.SL || {});
