/* Меню: переключение панелей и обработка кнопок. Запуск игры и возврат в меню.
   Этап 3.1: CONTINUE запускает игру из сохранения (SL.save), выход в меню сохраняет прогресс */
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
  const SAVE_ERR = {
    ru: 'Сохранение повреждено или несовместимо. Начните новую игру.',
    en: 'The save is damaged or incompatible. Start a new game.'
  };
  let current = 'panel-menu';
  let playing = false;                         // игра запущена: повторный запуск запрещён
  let introOn = false;                         // идёт вступительная сцена (SL.intro): игра ещё не начата

  function show(id) {
    current = id;
    document.querySelectorAll('.panel').forEach(p => {
      const on = p.id === id;
      p.classList.toggle('active', on);
      p.setAttribute('aria-hidden', String(!on));
    });
    if (id === 'panel-menu') refreshContinue();
  }
  // CONTINUE доступна только при корректном сохранении. Кнопка остаётся нажимаемой:
  // без сохранения клик показывает прежнее сообщение «Сохранений пока нет».
  function refreshContinue() {
    const b = $('[data-action="continue"]');
    if (!b) return;
    let ok = false;
    try { ok = !!(S.save && S.save.exists()); } catch (e) { ok = false; }
    b.classList.toggle('is-disabled', !ok);
    b.setAttribute('aria-disabled', String(!ok));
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
  function showError(msgs, titleKey) {
    const lang = S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru';
    $('#info-title').dataset.i18n = titleKey || 'new.title';
    delete $('#info-text').dataset.i18n;       // текст задаём вручную, чтобы i18n его не перезаписал
    S.i18n.apply($('#panel-info'));
    $('#info-text').textContent = (msgs || ERR)[lang];
    show('panel-info');
  }

  // Меню целиком (логотип, панели, фон, эффекты) скрывается inline-стилем: HTML и CSS не меняются
  function setMenuVisible(on) {
    document.querySelectorAll('#app, #bg, .fx').forEach(el => { el.style.display = on ? '' : 'none'; });
  }

  // mode: 'new' (по умолчанию) — новая игра, 'continue' — загрузка сохранения.
  function startGame(mode) {
    if (playing) return;                       // защита от повторного запуска
    playing = true;
    const resume = mode === 'continue';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    hidePanels();
    let ok = false, badSave = false;
    try {
      if (resume) {
        // Игрок ставится на сохранённое место ДО запуска: тогда игра не берёт стартовую позицию.
        badSave = !(S.save && S.save.apply());
      } else if (S.player && typeof S.player.reset === 'function') {
        S.player.reset();                      // новая игра всегда с начала
      }
      ok = !badSave && !!S.game && typeof S.game.start === 'function' && S.game.start() !== false &&
        (typeof S.game.isRunning !== 'function' || S.game.isRunning());
    } catch (err) {
      console.error('[SL.menu] Ошибка запуска игры:', err);
      try { S.game.stop(); } catch (e) { /* игра не успела запуститься */ }
    }
    if (!ok) {
      playing = false;
      try { if (S.player && S.player.reset) S.player.reset(); } catch (e) { /* ничего не восстанавливаем */ }
      setMenuVisible(true);
      refreshContinue();
      if (badSave) showError(SAVE_ERR, 'cont.title');
      else showError();
      return;
    }
    setMenuVisible(false);
    if (S.background && S.background.stop) S.background.stop();   // фон не крутится под игрой
    if (!resume) {
      // Новый прогресс: старое сохранение заменяется свежим (игрок уже размещён на старте).
      try { if (S.save) S.save.newGame(); } catch (err) { console.error('[SL.menu] Ошибка сохранения:', err); }
    }
  }

  // Новая игра: сначала вступительная сцена; игра запускается только после её кнопки ПРОДОЛЖИТЬ.
  // Если сцена недоступна или упала — игра запускается сразу, как раньше.
  function beginNew() {
    if (playing || introOn) return;
    if (!S.intro || typeof S.intro.play !== 'function') { startGame('new'); return; }
    introOn = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    let shown = false;
    try {
      shown = S.intro.play(function () { introOn = false; startGame('new'); }) !== false;
    } catch (err) {
      console.error('[SL.menu] Ошибка вступительной сцены:', err);
    }
    if (!shown) { introOn = false; startGame('new'); }
  }

  // Выход из игры в главное меню (этап 2.5.2). Вызывается кнопкой MAIN MENU из pause.js.
  // Повторные вызовы безопасны: после первого playing === false.
  function exitGame() {
    if (!playing) return;
    playing = false;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    // Прогресс сохраняется ДО остановки игры: stop() сбрасывает игрока. Само сохранение при выходе не удаляется.
    try { if (S.save) S.save.save('menu'); } catch (err) { console.error('[SL.menu] Ошибка сохранения:', err); }
    // Игра, Canvas, джойстик и интерфейс паузы останавливаются и убираются внутри SL.game.stop().
    try { S.game.stop(); } catch (err) { console.error('[SL.menu] Ошибка остановки игры:', err); }
    setMenuVisible(true);                                          // логотип, панели, фон, эффекты
    if (S.background && S.background.start) S.background.start();  // фон снова анимируется (повторный start() безопасен)
    show('panel-menu');
  }

  S.menu = {
    exitToMenu: exitGame,
    init() {
      refreshContinue();
      window.addEventListener('sl:save-changed', refreshContinue);   // сохранение создано / удалено
      window.addEventListener('storage', refreshContinue);           // изменено в другой вкладке
      document.addEventListener('click', e => {
        const b = e.target.closest('[data-action]');
        if (!b) return;
        S.audio.click();
        const a = b.dataset.action;
        if (a === 'new') beginNew();
        else if (a === 'continue') {
          if (S.save && S.save.exists()) startGame('continue');
          else showInfo('continue');           // сохранения нет — прежнее сообщение
        }
        else if (a === 'back') show('panel-menu');
        else if (a === 'settings') show('panel-settings');
        else if (INFO[a]) showInfo(a);
      });
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || introOn) return;   // вступительную сцену Escape не пропускает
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
