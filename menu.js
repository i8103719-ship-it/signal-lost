/* Меню: переключение панелей и обработка кнопок */
(function (S) {
  'use strict';
  const $ = s => document.querySelector(s);
  const INFO = {
    new: ['new.title', 'new.text'],
    continue: ['cont.title', 'cont.text'],
    credits: ['cred.title', 'cred.text'],
    exit: ['exit.title', 'exit.text']
  };
  let current = 'panel-menu';

  function show(id) {
    current = id;
    document.querySelectorAll('.panel').forEach(p => {
      const on = p.id === id;
      p.classList.toggle('active', on);
      p.setAttribute('aria-hidden', String(!on));
    });
  }
  function showInfo(action) {
    $('#info-title').dataset.i18n = INFO[action][0];
    $('#info-text').dataset.i18n = INFO[action][1];
    S.i18n.apply($('#panel-info'));
    show('panel-info');
  }

  S.menu = {
    init() {
      document.addEventListener('click', e => {
        const b = e.target.closest('[data-action]');
        if (!b) return;
        S.audio.click();
        const a = b.dataset.action;
        if (a === 'back') show('panel-menu');
        else if (a === 'settings') show('panel-settings');
        else if (INFO[a]) showInfo(a);
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && current !== 'panel-menu') show('panel-menu'); });
    }
  };
})(window.SL = window.SL || {});
