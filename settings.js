/* Настройки: язык, звук, громкость. Хранятся в localStorage */
(function (S) {
  'use strict';
  const KEY = 'signalLost.settings', $ = s => document.querySelector(s);
  const st = { lang: 'ru', volume: 70, sound: true };
  try {
    const o = JSON.parse(localStorage.getItem(KEY)) || {};
    if (o.lang === 'ru' || o.lang === 'en') st.lang = o.lang;
    if (Number.isFinite(o.volume)) st.volume = Math.min(100, Math.max(0, o.volume));
    if (typeof o.sound === 'boolean') st.sound = o.sound;
  } catch (e) { /* хранилище недоступно — настройки по умолчанию */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };

  function render() {
    S.i18n.setLang(st.lang);
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === st.lang));
    $('#volume').value = st.volume;
    $('#volume').disabled = !st.sound;
    $('#volume-val').textContent = st.volume + '%';
    const b = $('#sound');
    b.classList.toggle('on', st.sound);
    b.dataset.i18n = st.sound ? 'on' : 'off';
    S.i18n.apply(b);
    if (S.audio) S.audio.update();
  }

  S.settings = {
    get: () => st,
    init() {
      document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { st.lang = b.dataset.lang; save(); render(); }));
      $('#volume').addEventListener('input', e => { st.volume = +e.target.value; save(); render(); });
      $('#sound').addEventListener('click', () => { st.sound = !st.sound; save(); render(); });
      render();
    }
  };
})(window.SL = window.SL || {});
