/* Вступительная сцена: аварийный терминал станции.
   Чёрный фон, красный текст, системный журнал медленно прокручивается вверх.
   После полной прокрутки появляется кнопка ПРОДОЛЖИТЬ / CONTINUE; до этого игру начать нельзя
   (пропуска нет). Нажатие закрывает сцену и вызывает переданную функцию — меню запускает игру.

   API:  SL.intro.play(onDone)  — показать сцену; onDone вызывается один раз после нажатия кнопки.
         SL.intro.isActive()    — сцена сейчас на экране.
   Тексты берутся из SL.i18n (ключи intro.*), язык — из настроек. Игровые системы не затрагиваются. */
(function (S) {
  'use strict';

  var SPEED = 0.11;          // скорость прокрутки: доли высоты экрана в секунду
  var END_AT = 0.45;         // где остановится последняя строка (доля высоты от верха)
  var active = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  function play(done) {
    if (active) return false;
    var t = function (k) { return S.i18n ? S.i18n.t(k) : k; };

    // ---- разметка ----
    var root = el('div', 'sl-intro');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', t('intro.title'));
    var hdr = el('div', 'sl-intro__hdr');
    hdr.appendChild(el('i', 'sl-intro__led'));
    hdr.appendChild(el('span', '', t('intro.hdr')));
    var viewport = el('div', 'sl-intro__viewport');
    var scroll = el('div', 'sl-intro__scroll');
    scroll.appendChild(el('h2', 'sl-intro__title', t('intro.title')));
    t('intro.text').split('\n').forEach(function (line) {
      scroll.appendChild(line ? el('div', 'sl-intro__line', line) : el('div', 'sl-intro__gap'));
    });
    scroll.appendChild(el('div', 'sl-intro__line sl-intro__cur', '> _'));
    viewport.appendChild(scroll);
    var bar = el('div', 'sl-intro__bar');
    var btn = el('button', 'sl-intro__btn', t('intro.continue'));
    btn.type = 'button';
    btn.disabled = true;                       // до конца прокрутки кнопка недоступна
    btn.setAttribute('aria-hidden', 'true');
    root.appendChild(viewport);
    root.appendChild(hdr);
    root.appendChild(bar);
    root.appendChild(btn);

    var st = {
      raf: 0, glitchT: 0, last: 0, traveled: 0, total: 1, speed: 1, h: 1,
      finished: false, closed: false
    };
    active = st;

    function measure() {
      var ratio = st.total ? st.traveled / st.total : 0;
      st.h = viewport.clientHeight || window.innerHeight || 360;
      var c = scroll.offsetHeight;
      st.total = Math.max(1, st.h * (1 - END_AT) + c);   // от нижнего края до остановки последней строки
      st.speed = st.h * SPEED;
      st.traveled = Math.min(st.total, ratio * st.total);
      place();
    }
    function place() {
      scroll.style.transform = 'translate3d(0,' + Math.round(st.h - st.traveled) + 'px,0)';
    }

    function finish() {
      if (st.finished) return;
      st.finished = true;
      btn.disabled = false;
      btn.removeAttribute('aria-hidden');
      btn.classList.add('is-shown');
    }

    function frame(ts) {
      if (st.closed) return;
      var dt = st.last ? Math.min(0.1, (ts - st.last) / 1000) : 0;   // скачок после паузы вкладки гасится
      st.last = ts;
      if (!st.finished) {
        st.traveled += st.speed * dt;
        if (st.traveled >= st.total) { st.traveled = st.total; finish(); }
        place();
      }
      st.raf = st.finished ? 0 : requestAnimationFrame(frame);
    }

    // ---- редкие помехи ----
    function glitchOnce(len) {
      bar.style.top = Math.round(Math.random() * 90) + '%';
      bar.style.height = (3 + Math.round(Math.random() * 9)) + 'px';
      root.classList.add('is-glitch');
      setTimeout(function () { root.classList.remove('is-glitch'); }, len);
    }
    function scheduleGlitch() {
      if (reduced()) return;
      st.glitchT = setTimeout(function () {
        if (st.closed) return;
        glitchOnce(110 + Math.random() * 120);
        if (Math.random() < 0.35) setTimeout(function () { if (!st.closed) glitchOnce(80); }, 260);
        scheduleGlitch();
      }, 2500 + Math.random() * 4500);
    }

    function close() {
      if (st.closed) return;
      st.closed = true;
      cancelAnimationFrame(st.raf);
      clearTimeout(st.glitchT);
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      if (root.parentNode) root.parentNode.removeChild(root);
      active = null;
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!st.finished || st.closed) return;
      if (S.audio && S.audio.click) S.audio.click();
      close();
      if (typeof done === 'function') done();
    });
    // Сцена не пропускается: касания по ней ничего не делают и не доходят до меню под ней.
    ['pointerdown', 'touchstart', 'touchmove', 'click'].forEach(function (ev) {
      root.addEventListener(ev, function (e) {
        e.stopPropagation();
        // preventDefault только на движении: на touchstart он отменил бы клик по кнопке
        if (ev === 'touchmove' && e.cancelable) e.preventDefault();
      }, { passive: false });
    });

    document.body.appendChild(root);
    measure();
    requestAnimationFrame(function () { root.classList.add('is-on'); });
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    scheduleGlitch();
    st.raf = requestAnimationFrame(frame);
    return true;
  }

  S.intro = {
    play: play,
    isActive: function () { return !!active; }
  };
})(window.SL = window.SL || {});
