
/* Точка входа: порядок инициализации модулей */
(function (S) {
  'use strict';

  document.addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('DOMContentLoaded', () => {
    if (S.settings) S.settings.init();
    if (S.input && typeof S.input.init === 'function') {
      S.input.init();
    }
    if (S.menu) S.menu.init();
    if (S.background) S.background.start();
  });
})(window.SL = window.SL || {});
