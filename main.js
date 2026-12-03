/* Точка входа: порядок инициализации модулей */
(function (S) {
  'use strict';
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('DOMContentLoaded', () => {
    S.settings.init();
    S.menu.init();
    S.background.start();
  });
})(window.SL);
