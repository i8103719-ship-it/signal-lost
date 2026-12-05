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
      'rotate': 'Поверните устройство горизонтально',
      'intro.hdr': 'Аварийный терминал // Сектор 09 // Связь: нет',
      'intro.title': 'ГЛАВА №1 — СЕКТОР 09',
      'intro.continue': 'ПРОДОЛЖИТЬ',
      'intro.text': '> СИСТЕМНЫЙ ЖУРНАЛ // АВАРИЙНЫЙ РЕЖИМ\n> СТАНЦИЯ: СЕКТОР 09\n> ПИТАНИЕ ОСНОВНОГО КОНТУРА: ОТКАЗ\n> ПЕРЕХОД НА РЕЗЕРВНЫЕ БАТАРЕИ... ВЫПОЛНЕНО\n\n> ВНЕШНЯЯ СВЯЗЬ: ПОТЕРЯНА\n> ПОСЛЕДНИЙ СИГНАЛ ПОЛУЧЕН 71 ЧАС НАЗАД\n> ПЕРЕКЛИЧКА ЭКИПАЖА НЕ ЗАВЕРШЕНА\n> ОТКЛИКОВ: 0\n\n> ШЛЮЗЫ ВНУТРЕННИХ ОТСЕКОВ ЗАБЛОКИРОВАНЫ\n> ДАТЧИКИ ДВИЖЕНИЯ ФИКСИРУЮТ ПЕРЕМЕЩЕНИЕ В КОРИДОРАХ\n> ИСТОЧНИК НЕ ОПОЗНАН\n\n> ВЫ ПРИШЛИ В СОЗНАНИЕ В ЖИЛОМ МОДУЛЕ\n> СВЕТ ОГРАНИЧЕН. ВРЕМЯ ОГРАНИЧЕНО\n> НАЙДИТЕ ВЫХОД. НАЙДИТЕ СВЯЗЬ\n\n> НЕ ЗАДЕРЖИВАЙТЕСЬ В ТЕМНОТЕ\n> КОНЕЦ ЗАПИСИ'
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
      'rotate': 'Rotate your device to landscape',
      'intro.hdr': 'Emergency terminal // Sector 09 // Link: none',
      'intro.title': 'CHAPTER 1 — SECTOR 09',
      'intro.continue': 'CONTINUE',
      'intro.text': '> SYSTEM LOG // EMERGENCY MODE\n> STATION: SECTOR 09\n> MAIN POWER LOOP: FAILURE\n> SWITCHING TO BACKUP BATTERIES... DONE\n\n> EXTERNAL LINK: LOST\n> LAST SIGNAL RECEIVED 71 HOURS AGO\n> CREW ROLL CALL INCOMPLETE\n> RESPONSES: 0\n\n> INNER COMPARTMENT HATCHES: LOCKED\n> MOTION SENSORS DETECT MOVEMENT IN THE CORRIDORS\n> SOURCE UNIDENTIFIED\n\n> YOU HAVE REGAINED CONSCIOUSNESS IN THE LIVING MODULE\n> LIGHT IS LIMITED. TIME IS LIMITED\n> FIND A WAY OUT. FIND A SIGNAL\n\n> DO NOT LINGER IN THE DARK\n> END OF RECORD'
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
