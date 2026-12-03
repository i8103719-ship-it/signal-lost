/* Локализация RU/EN: словарь + применение к элементам с data-i18n */
(function (S) {
  'use strict';
  const D = {
    ru: {
      'menu.new': 'Новая игра', 'menu.continue': 'Продолжить', 'menu.settings': 'Настройки',
      'menu.credits': 'Авторы', 'menu.exit': 'Выход', 'back': 'Назад',
      'set.title': 'Настройки', 'set.lang': 'Язык', 'set.sound': 'Звук', 'set.volume': 'Громкость',
      'on': 'Вкл', 'off': 'Выкл',
      'new.title': 'Новая игра', 'new.text': 'Скоро',
      'cont.title': 'Продолжить', 'cont.text': 'Сохранений пока нет',
      'cred.title': 'Авторы',
      'cred.text': 'SIGNAL LOST — 2D-хоррор на выживание с видом сверху. Сектор 09, связь потеряна. Этап 1: главное меню. Сделано на HTML5, CSS3, JavaScript и Canvas.',
      'exit.title': 'Выход', 'exit.text': 'В браузерной версии выход недоступен. Просто закройте вкладку.',
      'rotate': 'Поверните устройство горизонтально'
    },
    en: {
      'menu.new': 'New game', 'menu.continue': 'Continue', 'menu.settings': 'Settings',
      'menu.credits': 'Credits', 'menu.exit': 'Exit', 'back': 'Back',
      'set.title': 'Settings', 'set.lang': 'Language', 'set.sound': 'Sound', 'set.volume': 'Volume',
      'on': 'On', 'off': 'Off',
      'new.title': 'New game', 'new.text': 'Coming soon',
      'cont.title': 'Continue', 'cont.text': 'No saved games yet',
      'cred.title': 'Credits',
      'cred.text': 'SIGNAL LOST — a 2D top-down survival horror. Sector 09, connection lost. Stage 1: main menu. Built with HTML5, CSS3, JavaScript and Canvas.',
      'exit.title': 'Exit', 'exit.text': 'Exit is not available in the browser version. Just close the tab.',
      'rotate': 'Rotate your device to landscape'
    }
  };
  let lang = 'ru';
  S.i18n = {
    t: k => (D[lang] && D[lang][k]) || k,
    apply(root = document) {
      const els = [...root.querySelectorAll('[data-i18n]')];
      if (root.dataset && root.dataset.i18n) els.push(root);
      els.forEach(e => { e.textContent = this.t(e.dataset.i18n); });
    },
    setLang(l) {
      if (!D[l]) return;
      lang = l;
      document.documentElement.lang = l;
      this.apply();
    }
  };
})(window.SL = window.SL || {});
