/* Меню: переключение панелей и обработка кнопок. Запуск игры и возврат в меню */
(function (S) {
  'use strict';
  const $ = s => document.querySelector(s);
  const INFO = {
    continue: ['cont.title', 'cont.text'],
    credits: ['cred.title', 'cred.text'],
    exit: ['exit.title', 'exit.text']
  };
  const ERR = {
    ru: 'Не удалось запустить игру. Обновите страницу и попробуйте снова.',
    en: 'Could not start the game. Reload the page and try again.'
  };
  let current = 'panel-menu';
  let playing = false;                         // игра запущена: повторный запуск запрещён

  function show(id) {
    current = id;
    document.querySelectorAll('.panel').forEach(p => {
      const on = p.id === id;
      p.classList.toggle('active', on);
      p.setAttribute('aria-hidden', String(!on));
    });
  }
  function hidePanels() {
    current = '';
    document.querySelectorAll('.panel').forEach(p => {
      p.classList.remove('active');
      p.setAttribute('aria-hidden', 'true');
    });
  }
  function showInfo(action) {
    $('#info-title').dataset.i18n = INFO[action][0];
    $('#info-text').dataset.i18n = INFO[action][1];
    S.i18n.apply($('#panel-info'));
    show('panel-info');
  }
  function showError() {
    const lang = S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru';
    $('#info-title').dataset.i18n = 'new.title';
    delete $('#info-text').dataset.i18n;       // текст задаём вручную, чтобы i18n его не перезаписал
    S.i18n.apply($('#panel-info'));
    $('#info-text').textContent = ERR[lang];
    show('panel-info');
  }

  // Меню целиком (логотип, панели, фон, эффекты) скрывается inline-стилем: HTML и CSS не меняются
  function setMenuVisible(on) {
    document.querySelectorAll('#app, #bg, .fx').forEach(el => { el.style.display = on ? '' : 'none'; });
  }

  function startGame() {
    if (playing) return;                       // защита от повторного запуска
    playing = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    hidePanels();
    let ok = false;
    try {
      ok = !!S.game && typeof S.game.start === 'function' && S.game.start() !== false &&
        (typeof S.game.isRunning !== 'function' || S.game.isRunning());
    } catch (err) {
      console.error('[SL.menu] Ошибка запуска игры:', err);
      try { S.game.stop(); } catch (e) { /* игра не успела запуститься */ }
    }
    if (!ok) {
      playing = false;
      setMenuVisible(true);
      showError();
      return;
    }
    setMenuVisible(false);
    if (S.background && S.background.stop) S.background.stop();   // фон не крутится под игрой
  }

  // Выход из игры в главное меню (этап 2.5.2). Вызывается кнопкой MAIN MENU из pause.js.
  // Повторные вызовы безопасны: после первого playing === false.
  function exitGame() {
    if (!playing) return;
    playing = false;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    // Игра, Canvas, джойстик и интерфейс паузы останавливаются и убираются внутри SL.game.stop().
    try { S.game.stop(); } catch (err) { console.error('[SL.menu] Ошибка остановки игры:', err); }
    setMenuVisible(true);                                          // логотип, панели, фон, эффекты
    if (S.background && S.background.start) S.background.start();  // фон снова анимируется (повторный start() безопасен)
    show('panel-menu');
  }

  S.menu = {
    exitToMenu: exitGame,
    init() {
      document.addEventListener('click', e => {
        const b = e.target.closest('[data-action]');
        if (!b) return;
        S.audio.click();
        const a = b.dataset.action;
        if (a === 'new') startGame();
        else if (a === 'back') show('panel-menu');
        else if (a === 'settings') show('panel-settings');
        else if (INFO[a]) showInfo(a);
      });
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (playing) {
          // Во время игры Escape ставит игру на паузу и снимает с неё (этап 2.5.1).
          // Выход в меню — кнопка MAIN MENU на панели паузы (SL.menu.exitToMenu).
          if (e.repeat) return;
          if (S.game && typeof S.game.togglePause === 'function') S.game.togglePause();
          else exitGame();
        } else if (current !== 'panel-menu') show('panel-menu');
      });
    }
  };
})(window.SL = window.SL || {});
