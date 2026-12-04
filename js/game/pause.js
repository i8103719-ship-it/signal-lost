// js/game/pause.js
// SIGNAL LOST — этапы 2.5.1–2.5.2: интерфейс паузы (кнопка PAUSE, панель с кнопками RESUME и MAIN MENU).
//
// Сам модуль игру не останавливает: всю логику паузы ведёт SL.game (pause / resume / isPaused).
// Здесь только DOM и кнопки. Состояние берётся из SL.game, поэтому рассинхронизации нет.
// MAIN MENU (этап 2.5.2) сама ничего не останавливает: она вызывает SL.menu.exitToMenu(),
// а тот — SL.game.stop() и возвращает меню и фон.
//
// API:
//   SL.pause.sync() — привести кнопку и панель в соответствие с состоянием SL.game.
//                     Её вызывает сама игра при start / stop / pause / resume.
//
// DOM создаётся один раз при первом запуске игры, обработчики вешаются тоже один раз.
// Escape обрабатывает menu.js (единственный keydown-обработчик Escape в проекте) — он вызывает SL.game.togglePause().
// Стили — game.css (раздел «Этап 2.5.1»). Обычный скрипт, без ES-модулей.

(function (S) {
  'use strict';

  // Файл подключён повторно — оставляем первый экземпляр, иначе были бы две кнопки и двойные обработчики.
  if (S.pause && typeof S.pause.sync === 'function') {
    if (window.console && console.warn) console.warn('SL.pause уже подключён: повторная загрузка pause.js пропущена');
    return;
  }

  var LABEL = {
    pause: 'PAUSE',
    title: 'PAUSED',
    sub: 'SECTOR 09 // SYSTEM HALTED',
    resume: 'RESUME',
    menu: 'MAIN MENU',
    hint: '[ ESC ]'
  };

  var built = false;
  var btn = null;        // кнопка PAUSE (правый верхний угол)
  var panel = null;      // затемнённая панель паузы
  var resumeBtn = null;  // кнопка RESUME
  var menuBtn = null;    // кнопка MAIN MENU (под RESUME)

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function clickSound() {
    try {
      if (S.audio && typeof S.audio.click === 'function') S.audio.click();
    } catch (err) { /* звук необязателен */ }
  }

  function onPausePress() {
    clickSound();
    if (btn) btn.blur();                       // фокус не должен «залипать» на кнопке
    if (S.game && typeof S.game.pause === 'function') S.game.pause();
  }

  function onResumePress() {
    clickSound();
    if (S.game && typeof S.game.resume === 'function') S.game.resume();
  }

  // Призрачный клик. Тап срабатывает по pointerup, и в этот момент мы уже меняем экран: кнопки паузы пропадают,
  // на их месте появляется главное меню. Chrome на Android определяет цель click заново, уже после pointerup,
  // поэтому следующий за тапом click попал бы в кнопку меню под пальцем (SETTINGS, CREDITS…).
  // Гасим click'и рядом с точкой тапа (заодно и случайный двойной тап) ровно 400 мс, затем защита снимается сама.
  var ghostGuardOn = false;
  function swallowGhostClick(pt) {
    if (ghostGuardOn || !pt) return;
    ghostGuardOn = true;
    var timer = 0;
    function done() {
      ghostGuardOn = false;
      window.removeEventListener('click', onClick, true);
      clearTimeout(timer);
    }
    function onClick(e) {
      var near = Math.abs(e.clientX - pt.x) < 40 && Math.abs(e.clientY - pt.y) < 40;
      if (!near) return;                       // тап в другом месте экрана — не наш
      e.stopImmediatePropagation();
      e.preventDefault();
    }
    window.addEventListener('click', onClick, true);
    timer = setTimeout(done, 400);
  }

  // MAIN MENU: выход из игры в главное меню. Работает только на паузе — кнопка на другой панели недоступна.
  // tapPoint — координаты тапа, если нажатие пришло от касания / мыши (для гашения призрачного click).
  function onMenuPress(tapPoint) {
    var g = S.game;
    if (!g || typeof g.isPaused !== 'function' || !g.isPaused()) return;   // защита от случайного вызова вне паузы
    swallowGhostClick(tapPoint);
    clickSound();
    if (menuBtn) menuBtn.blur();
    if (S.menu && typeof S.menu.exitToMenu === 'function') S.menu.exitToMenu();
    else if (typeof g.stop === 'function') g.stop();                       // запасной путь, если menu.js не загружен
  }

  // Нажатие кнопки по pointerup, а не по click. Пока второй палец держит джойстик,
  // браузер (Chrome на Android) не создаёт click для тапа первым пальцем — а именно так игрок и жмёт PAUSE.
  // Срабатывает, если палец отпущен над кнопкой (можно отвести палец и отменить нажатие).
  // Клавиатура (Enter / Space) даёт click с detail === 0 — его обрабатываем отдельно, без двойного срабатывания.
  // fn получает { x, y } точки отпускания пальца; от клавиатуры — без аргументов.
  function bindPress(node, fn) {
    var downId = null;
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      downId = e.pointerId;
    });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerId !== downId) return;
      downId = null;
      var r = node.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) fn({ x: e.clientX, y: e.clientY });
    });
    node.addEventListener('pointercancel', function () { downId = null; });
    node.addEventListener('click', function (e) {
      if (e.detail === 0) fn();
    });
  }

  function build() {
    if (built) return true;
    if (!document.body) return false;

    // Кнопка PAUSE
    btn = el('button', 'sl-pause-btn');
    btn.type = 'button';
    btn.id = 'sl-pause-btn';
    btn.appendChild(el('span', 'sl-pause-btn__icon'));
    btn.appendChild(el('span', 'sl-pause-btn__label', LABEL.pause));
    btn.firstChild.setAttribute('aria-hidden', 'true');

    // Панель паузы
    panel = el('div', 'sl-pause');
    panel.id = 'sl-pause';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('aria-labelledby', 'sl-pause-title');

    var card = el('div', 'sl-pause__card');
    var title = el('div', 'sl-pause__title', LABEL.title);
    title.id = 'sl-pause-title';
    card.appendChild(title);
    card.appendChild(el('div', 'sl-pause__sub', LABEL.sub));
    card.appendChild(el('div', 'sl-pause__line'));

    resumeBtn = el('button', 'sl-pause__resume', LABEL.resume);
    resumeBtn.type = 'button';
    card.appendChild(resumeBtn);

    menuBtn = el('button', 'sl-pause__menu', LABEL.menu);
    menuBtn.type = 'button';
    card.appendChild(menuBtn);
    card.appendChild(el('div', 'sl-pause__hint', LABEL.hint));
    panel.appendChild(card);

    bindPress(btn, onPausePress);
    bindPress(resumeBtn, onResumePress);
    bindPress(menuBtn, onMenuPress);
    // Касания и клики по панели не должны доходить до игры и браузера.
    panel.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(btn);
    document.body.appendChild(panel);
    built = true;
    return true;
  }

  function sync() {
    var g = S.game;
    var running = !!(g && typeof g.isRunning === 'function' && g.isRunning());
    var paused = running && typeof g.isPaused === 'function' && g.isPaused();

    if (!running && !built) return;            // игра не запускалась — интерфейс не нужен
    if (!build()) return;

    // PAUSE видна только пока игра идёт; на паузе и вне игры скрыта.
    btn.classList.toggle('is-on', running && !paused);
    panel.classList.toggle('is-on', paused);
    panel.setAttribute('aria-hidden', paused ? 'false' : 'true');

    if (paused) {
      // Фокус на RESUME: с клавиатуры продолжить можно Enter / Space.
      try { resumeBtn.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    } else {
      var a = document.activeElement;
      if (a === resumeBtn || a === menuBtn || a === btn) a.blur();
    }
  }

  S.pause = { sync: sync };
})(window.SL = window.SL || {});
