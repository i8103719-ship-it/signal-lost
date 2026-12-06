/* Вступительная сцена: аварийный терминал станции.
   Чёрный экран → заголовок главы → красный текст ПЕЧАТАЕТСЯ символ за символом (слева направо,
   строка за строкой, без прокрутки). В конце печатаемой строки мигает курсор.
   После полного завершения текста появляется кнопка ПРОДОЛЖИТЬ / CONTINUE; до этого игру начать нельзя
   (пропуска нет). Нажатие закрывает сцену и вызывает переданную функцию — меню запускает игру.

   Весь текст сразу лежит в разметке, но ещё не напечатанная часть скрыта (visibility:hidden):
   так переносы слов не «прыгают» во время печати, а размер шрифта подбирается так,
   чтобы весь текст поместился на экран без прокрутки.

   API:  SL.intro.play(onDone)  — показать сцену; onDone вызывается один раз после нажатия кнопки.
         SL.intro.isActive()    — сцена сейчас на экране.
   Тексты берутся из SL.i18n (ключи intro.*), язык — из настроек. Игровые системы не затрагиваются. */
(function (S) {
  'use strict';

  var CPS = 36;             // скорость печати, символов в секунду
  var T_BLACK = 0.6;        // чёрный экран перед заголовком, с
  var T_TITLE = 1.0;        // пауза после появления заголовка, с
  var T_CURSOR = 0.6;       // курсор мигает до начала печати, с
  var T_LINE = 0.16;        // пауза в конце строки, с
  var T_GAP = 0.4;          // дополнительная пауза на пустой строке, с
  var T_BTN = 0.7;          // пауза между концом текста и появлением кнопки, с
  var MIN_PX = 8;           // нижний предел размера шрифта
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
    var page = el('div', 'sl-intro__page');
    var title = el('h2', 'sl-intro__title', t('intro.title'));
    var body = el('div', 'sl-intro__body');
    var items = [];
    t('intro.text').split('\n').forEach(function (line) {
      if (!line) {
        var g = el('div', 'sl-intro__gap');
        body.appendChild(g);
        items.push({ gap: true, el: g });
        return;
      }
      var d = el('div', 'sl-intro__line');
      var a = el('span', 'sl-intro__t');            // уже напечатано
      var r = el('span', 'sl-intro__r', line);      // ещё не напечатано (занимает место, но не видно)
      d.appendChild(a);
      d.appendChild(r);
      body.appendChild(d);
      items.push({ el: d, a: a, r: r, txt: line });
    });
    var cursor = el('span', 'sl-intro__cur is-idle');
    page.appendChild(title);
    page.appendChild(body);
    viewport.appendChild(page);
    var bar = el('div', 'sl-intro__bar');
    var btn = el('button', 'sl-intro__btn', t('intro.continue'));
    btn.type = 'button';
    btn.disabled = true;                       // до конца печати кнопка недоступна
    btn.setAttribute('aria-hidden', 'true');
    root.appendChild(viewport);
    root.appendChild(hdr);
    root.appendChild(bar);
    root.appendChild(btn);

    var st = {
      raf: 0, glitchT: 0, last: 0, stage: 0, wait: T_BLACK, acc: 0,
      li: 0, ci: 0, cur: null, idle: true, finished: false, closed: false
    };
    active = st;

    // ---- подбор размера шрифта: весь текст должен поместиться без прокрутки ----
    function fits(cols, px) {
      body.style.fontSize = px + 'px';
      body.style.columnCount = cols === 1 ? 'auto' : cols;   // 'auto' = без колонок (иначе лишний текст уехал бы вбок)
      return cols === 1
        ? body.scrollHeight <= body.clientHeight + 1
        : body.scrollWidth <= body.clientWidth + 1;
    }
    function largest(cols, maxPx) {
      if (fits(cols, maxPx)) return maxPx;
      var lo = MIN_PX, hi = maxPx;
      if (!fits(cols, lo)) return lo;
      for (var i = 0; i < 8; i++) {
        var mid = (lo + hi) / 2;
        if (fits(cols, mid)) lo = mid; else hi = mid;
      }
      return Math.floor(lo * 2) / 2;
    }
    function fit() {
      var H = window.innerHeight || 360, W = window.innerWidth || 640;
      var maxPx = Math.min(23, Math.max(13, H * 0.035));
      var f1 = largest(1, maxPx), cols = 1, px = f1;
      if (f1 < 13 && W >= 520) {                  // низкий экран (телефон в альбомной) — две колонки
        var f2 = largest(2, maxPx);
        if (f2 > f1) { cols = 2; px = f2; }
      }
      root.classList.toggle('is-cols2', cols === 2);
      fits(cols, px);
    }

    // ---- печать ----
    function paint(it) {
      it.a.textContent = it.txt.slice(0, st.ci);
      it.r.textContent = it.txt.slice(st.ci);
    }
    function moveCursor(it) {
      it.el.insertBefore(cursor, it.r);           // курсор стоит сразу за напечатанной частью
      st.cur = it;
    }
    function setIdle(v) {
      if (st.idle === v) return;
      st.idle = v;
      cursor.classList.toggle('is-idle', v);      // при печати курсор горит ровно, в паузах мигает
    }
    function finish() {
      st.finished = true;
      btn.disabled = false;
      btn.removeAttribute('aria-hidden');
      btn.classList.add('is-shown');
    }
    function firstText() {
      for (var i = 0; i < items.length; i++) if (!items[i].gap) return items[i];
      return null;
    }

    function step(avail) {
      for (var guard = 0; guard < 60; guard++) {
        if (st.wait > 0) {
          var u = Math.min(st.wait, avail);
          st.wait -= u; avail -= u;
          if (st.wait > 0) return;
        }
        if (st.stage === 0) {                      // чёрный экран кончился → заголовок
          root.classList.add('has-title');
          st.stage = 1; st.wait = T_TITLE;
          continue;
        }
        if (st.stage === 1) {                      // курсор появляется в начале первой строки
          var f = firstText();
          if (f) moveCursor(f);
          setIdle(true);
          st.stage = 2; st.wait = T_CURSOR; st.acc = 0;
          continue;
        }
        if (st.stage === 2) {                      // печать
          if (st.li >= items.length) {
            st.stage = 3; st.wait = T_BTN; setIdle(true);
            continue;
          }
          var it = items[st.li];
          if (it.gap) { st.li++; st.wait = T_GAP; continue; }
          if (st.cur !== it) moveCursor(it);
          st.acc += avail * CPS; avail = 0;
          var n = Math.min(Math.floor(st.acc), it.txt.length - st.ci);
          if (n < 1) return;
          st.acc -= n; st.ci += n;
          paint(it);
          setIdle(false);
          if (st.ci >= it.txt.length) {            // строка закончена → пауза, потом следующая
            st.li++; st.ci = 0; st.acc = 0; st.wait = T_LINE;
            setIdle(true);
            continue;
          }
          return;
        }
        if (st.stage === 3) {                      // весь текст напечатан → кнопка
          st.stage = 4;
          finish();
          return;
        }
        return;
      }
    }

    function frame(ts) {
      if (st.closed) return;
      var dt = st.last ? Math.min(0.1, (ts - st.last) / 1000) : 0;   // скачок после паузы вкладки гасится
      st.last = ts;
      step(dt);
      st.raf = st.stage >= 4 ? 0 : requestAnimationFrame(frame);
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
      window.removeEventListener('resize', fit);
      window.removeEventListener('orientationchange', fit);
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
    fit();
    requestAnimationFrame(function () { root.classList.add('is-on'); });
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    scheduleGlitch();
    st.raf = requestAnimationFrame(frame);
    return true;
  }

  S.intro = {
    play: play,
    isActive: function () { return !!active; }
  };
})(window.SL = window.SL || {});
