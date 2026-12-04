// js/game/save.js
// SIGNAL LOST — этап 3.1: система сохранений (localStorage).
//
// Что сохраняется сейчас (только то, что уже есть в проекте):
//   - позиция и направление игрока (SL.player.getState / setState);
//   - идентификатор игрового мира (SL.world.name — «SECTOR 09»);
//   - версия формата, время и причина сохранения.
// Предметов, дверей, терминалов, заданий и сюжета в проекте пока нет — поэтому их в сохранении тоже нет.
// Когда такие системы появятся, они подключаются через SL.save.register(), без правок этого файла.
//
// Формат записи (JSON в ключе 'signalLost.save'):
//   { v: 1, savedAt: <мс>, reason: 'pause', world: { id: 'SECTOR 09' },
//     player: { x, y, dir }, sections: { <имя>: <данные модуля> } }
//
// API:
//   SL.save.save(reason)   — сохранить прогресс; true/false. Не пишет при некорректном состоянии игры.
//   SL.save.load()         — прочитать и проверить сохранение; объект или null. Ничего не применяет и не бросает ошибок.
//   SL.save.exists()       — есть ли корректное, совместимое сохранение (повреждённое считается отсутствующим).
//   SL.save.delete()       — удалить сохранение.
//   SL.save.clear()        — удалить всё, что связано с сохранениями: слот и копию повреждённого сохранения.
//   SL.save.apply()        — load() + восстановить игрока и зарегистрированные секции (вызывать до SL.game.start()).
//   SL.save.newGame()      — новый прогресс: на месте старого сохранения пишется свежее (вызывать после SL.game.start()).
//   SL.save.autosave(why)  — автосохранение; пропускает запись, если с прошлого сохранения ничего не изменилось.
//   SL.save.canSave()      — можно ли сейчас сохранять.
//   SL.save.register(name, { get, set }) — подключить данные будущей системы (предметы, двери, задания…).
//   SL.save.init()         — подписка на закрытие вкладки и таймер автосохранения (вызывает main.js).
// После изменения сохранения на window приходит событие 'sl:save-changed' (меню обновляет кнопку CONTINUE).
// Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр, иначе были бы двойные таймеры и обработчики.
  if (S.save && typeof S.save.save === 'function') {
    if (window.console && console.warn) console.warn('SL.save уже подключён: повторная загрузка save.js пропущена');
    return;
  }

  // ---- Настройки ----
  var KEY = 'signalLost.save';          // текущее сохранение
  var BAD_KEY = 'signalLost.save.bad';  // копия повреждённого сохранения (создаётся перед его перезаписью)
  var VERSION = 1;                      // версия формата
  var AUTOSAVE_MS = 30000;              // периодическое автосохранение во время игры
  var POS_EPS = 0.01;                   // допуск при проверке позиции (плавающая точка)

  // migrations[n] переводит запись версии n в версию n + 1: function (old) { …; old.v = n + 1; return old; }
  // Пока формат один, список пуст. При смене формата поднять VERSION и добавить функцию сюда.
  var migrations = {};

  var sections = {};                    // имя → { get, set } — данные будущих систем
  var lastFingerprint = '';
  var timer = 0;
  var inited = false;
  var lastError = '';

  // ---- localStorage ----

  function storage() {
    try { return window.localStorage || null; } catch (e) { return null; }
  }

  function readRaw(key) {
    var st = storage();
    if (!st) return null;
    try { return st.getItem(key); } catch (e) { return null; }
  }

  function writeRaw(key, value) {
    var st = storage();
    if (!st) return false;
    try { st.setItem(key, value); return true; } catch (e) { return false; }   // переполнение, приватный режим
  }

  function removeRaw(key) {
    var st = storage();
    if (!st) return false;
    try { st.removeItem(key); return true; } catch (e) { return false; }
  }

  function notify() {
    try { window.dispatchEvent(new CustomEvent('sl:save-changed')); } catch (e) { /* необязательно */ }
  }

  // ---- Проверка записи ----

  function isNum(n) { return typeof n === 'number' && isFinite(n); }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  // Разбор строки: JSON → версия и миграции → структура → позиция внутри карты.
  // Возвращает { ok: true, data } или { ok: false, reason }.
  function parse(raw) {
    function fail(reason) { return { ok: false, reason: reason }; }

    if (typeof raw !== 'string' || !raw) return fail('empty');
    var o;
    try { o = JSON.parse(raw); } catch (e) { return fail('json'); }
    if (!isObj(o)) return fail('shape');

    var v = o.v;
    if (typeof v !== 'number' || Math.floor(v) !== v || v < 1) return fail('version');
    if (v > VERSION) return fail('newer-version');          // сохранение из более новой игры
    while (v < VERSION) {
      var step = migrations[v];
      if (typeof step !== 'function') return fail('no-migration');
      try { o = step(o); } catch (e) { return fail('migration'); }
      if (!isObj(o) || o.v !== v + 1) return fail('migration');
      v = o.v;
    }

    if (!isObj(o.player) || !isNum(o.player.x) || !isNum(o.player.y)) return fail('player');
    var dir = o.player.dir;
    if (dir !== 'up' && dir !== 'down' && dir !== 'left' && dir !== 'right') return fail('dir');
    if (!isObj(o.world) || typeof o.world.id !== 'string') return fail('world');
    if (S.world && S.world.name && o.world.id !== S.world.name) return fail('world-mismatch');
    if (o.sections === undefined) o.sections = {};
    if (!isObj(o.sections)) return fail('sections');

    var P = S.player;
    if (P && typeof P.isPositionValid === 'function' && !P.isPositionValid(o.player.x, o.player.y)) return fail('position');

    return { ok: true, data: o };
  }

  // ---- Снимок состояния ----

  // Нет игры, игрок не размещён или координаты сломаны — сохранять нельзя (иначе перезапишем хороший прогресс мусором).
  function currentPlayerState() {
    var P = S.player;
    if (!P || typeof P.getState !== 'function') return null;
    var p = P.getState();
    if (!p || !isNum(p.x) || !isNum(p.y)) return null;
    return p;
  }

  function canSave() {
    if (!storage()) return false;
    var g = S.game;
    if (!g || typeof g.isRunning !== 'function' || !g.isRunning()) return false;
    if (!S.world || !S.world.name) return false;
    return !!currentPlayerState();
  }

  function snapshot(reason) {
    var p = currentPlayerState();
    if (!p || !S.world || !S.world.name) return null;
    var sec = {};
    for (var name in sections) {
      if (!Object.prototype.hasOwnProperty.call(sections, name)) continue;
      try {
        var d = sections[name].get();
        if (d !== undefined) sec[name] = d;
      } catch (e) {
        console.error('[SL.save] Секция «' + name + '» не сохранена:', e);
      }
    }
    return {
      v: VERSION,
      savedAt: Date.now(),
      reason: String(reason || 'manual'),
      world: { id: S.world.name },
      player: { x: p.x, y: p.y, dir: p.dir },
      sections: sec
    };
  }

  // Содержимое без времени и причины — чтобы автосохранение не писало одно и то же.
  function fingerprint(snap) {
    return JSON.stringify([snap.world, snap.player, snap.sections]);
  }

  // ---- Запись ----

  function write(snap) {
    var json;
    try { json = JSON.stringify(snap); } catch (e) { lastError = 'stringify'; return false; }

    // Последняя защита: записываем только то, что сами же сможем прочитать.
    var check = parse(json);
    if (!check.ok) { lastError = 'refused:' + check.reason; return false; }

    // Если на месте лежит повреждённое сохранение — сохраняем его копию, прежде чем затереть.
    var prev = readRaw(KEY);
    if (prev && !parse(prev).ok) writeRaw(BAD_KEY, prev);

    if (!writeRaw(KEY, json)) { lastError = 'storage'; return false; }
    lastFingerprint = fingerprint(snap);
    lastError = '';
    notify();
    return true;
  }

  // ---- Публичный API ----

  function save(reason) {
    try {
      if (!canSave()) { lastError = 'bad-state'; return false; }
      var snap = snapshot(reason);
      return !!snap && write(snap);
    } catch (e) {
      console.error('[SL.save] Ошибка сохранения:', e);
      return false;
    }
  }

  function autosave(reason) {
    try {
      if (!canSave()) return false;
      var snap = snapshot(reason || 'auto');
      if (!snap) return false;
      if (fingerprint(snap) === lastFingerprint && readRaw(KEY) !== null) return true;   // ничего не изменилось
      return write(snap);
    } catch (e) {
      console.error('[SL.save] Ошибка автосохранения:', e);
      return false;
    }
  }

  function load() {
    try {
      var res = parse(readRaw(KEY));
      lastError = res.ok ? '' : 'load:' + res.reason;
      return res.ok ? res.data : null;
    } catch (e) {
      lastError = 'load:exception';
      return null;
    }
  }

  function exists() {
    try {
      var raw = readRaw(KEY);
      return !!raw && parse(raw).ok;
    } catch (e) {
      return false;
    }
  }

  function del() {
    var ok = removeRaw(KEY);
    lastFingerprint = '';
    notify();
    return ok;
  }

  function clear() {
    var a = removeRaw(KEY);
    var b = removeRaw(BAD_KEY);
    lastFingerprint = '';
    notify();
    return a && b;
  }

  // Восстановление: игрок и данные зарегистрированных секций. Вызывать ДО SL.game.start(),
  // тогда игрок не получает стартовую позицию и камера сразу встаёт на сохранённое место.
  function apply() {
    var d = load();
    if (!d) return false;
    var P = S.player;
    if (!P || typeof P.setState !== 'function' || !P.setState(d.player)) return false;
    for (var name in d.sections) {
      if (!Object.prototype.hasOwnProperty.call(d.sections, name)) continue;
      var reg = sections[name];
      if (!reg) continue;                      // модуль ещё не подключён — данные остаются в записи до следующего сохранения
      try { reg.set(d.sections[name]); } catch (e) { console.error('[SL.save] Секция «' + name + '» не восстановлена:', e); }
    }
    lastFingerprint = fingerprint(d);
    return true;
  }

  // Новая игра: на месте прежнего сохранения записывается свежее. Вызывать после SL.game.start().
  // Сначала НЕ удаляем: если запись не удастся (нет места, приватный режим), старое сохранение не пропадёт зря,
  // а повреждённое перед перезаписью уходит в копию (см. write()).
  function newGame() {
    return save('new');
  }

  function register(name, handlers) {
    if (typeof name !== 'string' || !name || name === '__proto__') return false;
    if (!handlers || typeof handlers.get !== 'function' || typeof handlers.set !== 'function') return false;
    sections[name] = { get: handlers.get, set: handlers.set };
    return true;
  }

  // ---- Автосохранение ----

  function init() {
    if (inited) return;
    inited = true;
    // Закрытие вкладки / браузера, сворачивание приложения на Android, блокировка экрана.
    window.addEventListener('pagehide', function () { autosave('hide'); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') autosave('hide');
    });
    // Страховка на случай, если браузер убьёт вкладку без событий.
    timer = setInterval(function () {
      var g = S.game;
      if (g && typeof g.isRunning === 'function' && g.isRunning() && !(typeof g.isPaused === 'function' && g.isPaused())) {
        autosave('timer');
      }
    }, AUTOSAVE_MS);
  }

  S.save = {
    VERSION: VERSION,
    KEY: KEY,
    save: save,
    load: load,
    exists: exists,
    delete: del,
    clear: clear,
    apply: apply,
    newGame: newGame,
    autosave: autosave,
    canSave: canSave,
    register: register,
    init: init,
    get lastError() { return lastError; }
  };
})(window.SL = window.SL || {});
               
