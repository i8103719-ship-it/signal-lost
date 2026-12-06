// js/game/generator-ui.js
// SIGNAL LOST — пульт запуска генератора: интерфейс и механика, часть 1/2 (подготовка и ручной запуск двигателя)
// и часть 2/2 (стабилизация оборотов, 120 секунд работы, автоотключение, сохранение времени запуска).
//
// Механика (этап «Генератор 1/2»):
//   1. Подготовка. Три действия СТРОГО по порядку: (1) открыть топливный клапан, (2) включить питание, (3) повернуть
//      зажигание в положение START. У каждого переключателя два состояния. Неверное действие (например, питание до клапана)
//      даёт предупреждение, рычаг «дёргается», а уже выполненные действия НЕ сбрасываются. Выполненный рычаг фиксируется
//      во включённом положении. Когда выполнены все три, кнопка ЗАПУСК ДВИГАТЕЛЯ (START ENGINE) разблокируется.
//   2. Ручной запуск. Первое нажатие кнопки начинает попытку, на неё даётся 20 секунд. Каждое касание — толчок стартёра;
//      обороты зависят от ритма касаний (интервал между касаниями):
//        < FAST_MS (260 мс)      — слишком быстро: толчок пропадает, нарастает «неустойчивость»; два быстрых касания подряд —
//                                  двигатель чихает (стрелка дрожит, обороты падают, толчки не действуют, пока не успокоится);
//        FAST_MS … GOOD_MAX_MS (650 мс) — верный ритм: полный толчок;
//        GOOD_MAX_MS … SLOW_MS (900 мс) — слабый толчок (30 %);
//        > SLOW_MS               — слишком медленно: толчка нет, обороты сами падают.
//      Обороты постоянно «тянет вниз» (трение), поэтому нужен ровный ритм. Попытка удалась, как только стрелка входит в
//      рабочую (зелёную) зону тахометра и двигатель не чихает. Не вышло за 20 с — «ЗАПУСК НЕ УДАЛСЯ», повторяется только этот
//      этап (рычаги остаются). Закрыли пульт или свернули приложение посреди попытки — попытка отменяется, рычаги остаются.
//   3. После успеха двигатель «работает» на холостых в рабочей зоне, кнопка запуска блокируется. Дальше (часть 2/2) генератор
//      подключается к станции — это здесь НЕ реализовано, свет и рубильник не затрагиваются.
//   Состояние (рычаги, «двигатель запущен») сохраняется в SL.save, секция 'generator'; при новой игре / остановке игры сбрасывается.
//
// Часть 2/2 (добавлено поверх части 1, ничего не заменено):
//   4. Стабилизация. После успешного ручного запуска (фаза 'stabilize') обороты «плавают»: на них действует медленный дрейф и
//      качка. Игрок удерживает кнопки ПОДАЧА ТОПЛИВА ▲ / ▼ и должен держать стрелку в зелёной зоне 3 секунды ПОДРЯД. Вышла стрелка
//      из зоны — прогресс сбрасывается (повторяется только этот этап, рычаги и ручной запуск не трогаются). Успех — надпись
//      GENERATOR ONLINE, фаза 'running'. Закрыли пульт или свернули приложение посреди стабилизации — прогресс обнуляется.
//   5. Работа. Генератор работает ровно 120 секунд (RUN_SECONDS). Время запуска хранится как метка Date.now() (onlineAt), остаток
//      считается по текущему времени — поэтому переходы между комнатами, пауза и перезагрузка страницы таймер не сбрасывают.
//      Оставшееся время видно в пульте (ЖК-табло) и на экране игры (бейдж под рюкзаком). По истечении генератор сам выключается:
//      звук двигателя прекращается, рычаги сбрасываются, рубильник (SL.powerSwitch) переводится в ВЫКЛ, свет гаснет. Чтобы запустить
//      снова, нужно пройти всю процедуру заново. Если время вышло, пока игра была закрыта, это обрабатывается при загрузке.
//      Терминал распределения электричества — отдельная будущая механика; здесь он НЕ реализован.
//   Сохранение: секция 'generator' теперь { valve, power, ignition, started, onlineAt }; старые сохранения читаются (started без onlineAt → этап стабилизации).
//
// Что на экране: индикатор топлива, тахометр со стрелкой и цветными зонами (серая — холод, жёлтая — разгон, зелёная — рабочая,
// красная — перегрузка), три рычага, кнопка запуска (заблокирована — серая с замком), метроном-подсказка ритма у кнопки,
// сообщения-предупреждения поверх тахометра, ЖК-таймер 00:20, кнопка ВЫХОД (≥ 44 px). Только касания, RU / EN.
//
// Открытие: через существующую систему взаимодействия (SL.interact). Модуль сам регистрирует объект на препятствии
// 'generator' (координаты из SL.world.obstacles) и заменяет им временную заглушку 'demo-generator' из interact-objects.js.
// Пока пульт открыт, игра на паузе, панель PAUSED скрыта (body.sl-gn-open).
//
// API (всё прежнее сохранено, добавлено помеченное «новое»):
//   SL.generator.open(opts)         — открыть пульт. true, если открылся. opts: { preview: true, onStarted: fn }
//   SL.generator.close()            — закрыть (кнопка ВЫХОД). true, если состояние изменилось
//   SL.generator.isOpen()
//   SL.generator.pressSwitch(id)    — новое: действие игрока над рычагом 'valve' | 'power' | 'ignition' с проверкой порядка. true — принято
//   SL.generator.pressStart()       — новое: касание кнопки запуска (начать попытку / толчок стартёра). true — принято
//   SL.generator.phase()            — новое: 'prep' | 'ready' | 'crank' | 'fail' | 'stabilize' | 'running'
//   SL.generator.isOnline()         — часть 2/2: генератор работает и подаёт питание (идёт 120-секундный отсчёт)
//   SL.generator.remaining()        — часть 2/2: оставшееся время работы, секунды (0, если не работает)
//   SL.generator.setFeedInput(dir, on) — часть 2/2: подача топлива при стабилизации: dir 'up' | 'down' (удержание)
//   SL.generator.isStarted()        — новое: двигатель запущен (часть 1 пройдена)
//   SL.generator.setFuel(v)         — уровень топлива, 0…1 (только вид)
//   SL.generator.setRpm(v)          — обороты, 0…layout().rpmMax (только вид)
//   SL.generator.setTimer(sec)      — время попытки, 0…layout().trialSeconds (только вид)
//   SL.generator.setSwitch(id, on)  — «сырая» установка рычага без проверки порядка (для предпросмотра и тестов)
//   SL.generator.setStartPressed(b) — вид кнопки запуска
//   SL.generator.layout()           — { rpmMax, redline, workZone: [lo, hi], trialSeconds, switches, order, rhythm: { fastMs, goodMaxMs, slowMs } }
//   SL.generator.state()            — { open, fuel, rpm, timer, switches, startPressed, phase, started, locked, unstable, rhythm, step }
//   SL.generator.sync() / render()  — вызывает SL.game / обновляет тексты
// События window: 'sl:generator-online' (генератор вышел в сеть), 'sl:generator-off' ({ reason: 'timeout' }), 'sl:generator' ({ open }), 'sl:generator-control' ({ control, value }) — 'valve' | 'power' | 'ignition' (boolean)
//   или 'start' (нажата / отпущена), новые: 'sl:generator-phase' ({ phase }) и 'sl:generator-started' (двигатель запущен).
// Стили — generator.css. Обычный скрипт, без ES-модулей. Тексты RU / EN — из настроек.

(function (S) {
  'use strict';

  if (S.generator && typeof S.generator.open === 'function') {
    if (window.console && console.warn) console.warn('SL.generator уже подключён: повторная загрузка пропущена');
    return;
  }

  var TXT = {
    ru: {
      title: 'ГЕНЕРАТОР · ПУЛЬТ ЗАПУСКА', exit: 'ВЫХОД', exitLabel: 'Закрыть пульт генератора',
      fuel: 'ТОПЛИВО', low: 'МАЛО', rpm: 'ОБОРОТЫ', rpmUnit: 'ОБ/МИН', trial: 'ИСПЫТАНИЕ', ctrl: 'УПРАВЛЕНИЕ',
      valve: 'КЛАПАН ТОПЛИВА', power: 'ПИТАНИЕ', ignition: 'ЗАЖИГАНИЕ · START', start: 'ЗАПУСК ДВИГАТЕЛЯ', startLabel: 'Запуск двигателя',
      startLocked: 'Запуск двигателя (заблокирован)', startRun: 'ЗАПУЩЕН',
      on: 'вкл', off: 'выкл', ignOn: 'START', ignOff: 'выкл',
      sPrep: 'ПОДГОТОВКА', sReady: 'ГОТОВ К ЗАПУСКУ', sCrank: 'ЗАПУСК', sFail: 'ДВИГАТЕЛЬ ЗАГЛОХ', sRun: 'ДВИГАТЕЛЬ ЗАПУЩЕН',
      rIdle: 'ЖМИТЕ В РИТМЕ', rGood: 'РИТМ ВЕРНЫЙ', rSlow: 'СЛИШКОМ МЕДЛЕННО', rWeak: 'СЛАБЫЙ ТОЛЧОК', rFast: 'СЛИШКОМ БЫСТРО', rUnstable: 'ЧИХАЕТ',
      wValve: 'Сначала откройте топливный клапан!', wPower: 'Сначала включите питание!',
      wLocked: 'Запуск заблокирован. Сначала подготовьте генератор.', wDone: 'Это действие уже выполнено.', wRunning: 'Двигатель уже работает.',
      wAbort: 'Запуск прерван.',
      readyTitle: 'ПОДГОТОВКА ЗАВЕРШЕНА', readySub: 'Запуск двигателя разблокирован.',
      okTitle: 'ДВИГАТЕЛЬ ЗАПУЩЕН', okSub: 'Обороты в рабочей зоне.',
      failTitle: 'ЗАПУСК НЕ УДАЛСЯ', failSub: 'Обороты не вышли в рабочую зону. Жмите ЗАПУСК ДВИГАТЕЛЯ снова.',
      sStab: 'СТАБИЛИЗАЦИЯ', sOnline: 'GENERATOR ONLINE', stabLabel: 'СТАБИЛЬНОСТЬ', runLabel: 'ОСТАЛОСЬ', feedLabel: 'ПОДАЧА ТОПЛИВА',
      feedUp: 'БОЛЬШЕ', feedDn: 'МЕНЬШЕ', feedUpLabel: 'Увеличить подачу топлива', feedDnLabel: 'Уменьшить подачу топлива',
      rStabIn: 'В ЗОНЕ', rStabOut: 'ВНЕ ЗОНЫ',
      stabSub: 'Держите стрелку в зелёной зоне 3 секунды подряд. Регулируйте подачу топлива.',
      wOut: 'Обороты вышли из зоны. Прогресс сброшен.', wStab: 'Сначала стабилизируйте обороты.',
      onlineTitle: 'GENERATOR ONLINE', onlineSub: 'Питание подаётся на станцию.',
      offTitle: 'ГЕНЕРАТОР ОСТАНОВЛЕН', offSub: 'Питание отключено. Для запуска пройдите процедуру заново.',
      hudName: 'ГЕНЕРАТОР', toastOff: 'Генератор остановился. Электропитание отключено.'
    },
    en: {
      title: 'GENERATOR · START CONSOLE', exit: 'EXIT', exitLabel: 'Close the generator console',
      fuel: 'FUEL', low: 'LOW', rpm: 'ENGINE SPEED', rpmUnit: 'RPM', trial: 'TRIAL', ctrl: 'CONTROLS',
      valve: 'FUEL VALVE', power: 'POWER', ignition: 'IGNITION · START', start: 'START ENGINE', startLabel: 'Start the engine',
      startLocked: 'Start the engine (locked)', startRun: 'RUNNING',
      on: 'on', off: 'off', ignOn: 'START', ignOff: 'off',
      sPrep: 'PREPARATION', sReady: 'READY TO START', sCrank: 'CRANKING', sFail: 'ENGINE STALLED', sRun: 'ENGINE RUNNING',
      rIdle: 'TAP IN RHYTHM', rGood: 'GOOD RHYTHM', rSlow: 'TOO SLOW', rWeak: 'WEAK CRANK', rFast: 'TOO FAST', rUnstable: 'SPUTTERING',
      wValve: 'Open the fuel valve first!', wPower: 'Turn the power on first!',
      wLocked: 'Start is locked. Prepare the generator first.', wDone: 'That step is already done.', wRunning: 'The engine is already running.',
      wAbort: 'Start attempt aborted.',
      readyTitle: 'PREPARATION COMPLETE', readySub: 'Engine start unlocked.',
      okTitle: 'ENGINE RUNNING', okSub: 'Engine speed is in the working zone.',
      failTitle: 'START FAILED', failSub: 'Engine speed did not reach the working zone. Press START ENGINE again.',
      sStab: 'STABILIZING', sOnline: 'GENERATOR ONLINE', stabLabel: 'STABILITY', runLabel: 'TIME LEFT', feedLabel: 'FUEL FEED',
      feedUp: 'MORE', feedDn: 'LESS', feedUpLabel: 'Increase the fuel feed', feedDnLabel: 'Decrease the fuel feed',
      rStabIn: 'IN ZONE', rStabOut: 'OUT OF ZONE',
      stabSub: 'Keep the needle in the green zone for 3 seconds in a row. Adjust the fuel feed.',
      wOut: 'Engine speed left the zone. Progress reset.', wStab: 'Stabilize the engine speed first.',
      onlineTitle: 'GENERATOR ONLINE', onlineSub: 'Power is being supplied to the station.',
      offTitle: 'GENERATOR STOPPED', offSub: 'Power is off. Go through the start procedure again.',
      hudName: 'GENERATOR', toastOff: 'The generator has stopped. Electrical power is off.'
    }
  };

  var ORDER = ['valve', 'power', 'ignition'];          // порядок подготовки: клапан → питание → зажигание
  var SWITCHES = ORDER;
  var RPM_MAX = 4000;
  var REDLINE = 3000;                       // красная зона тахометра: от этих оборотов и выше
  var WORK_LO = 1800, WORK_HI = 2800;       // рабочая (зелёная) зона: достичь её — задача запуска
  var COLD_HI = 1000;                       // до этих оборотов шкала серая («холодный» двигатель), дальше — жёлтая разгонная
  var IDLE_RPM = 2200;                      // обороты запущенного двигателя на холостых (внутри рабочей зоны)
  var TRIAL_SECONDS = 20;                   // время на попытку запуска

  // Ритм касаний кнопки запуска (миллисекунды между касаниями) и «физика» оборотов
  var FAST_MS = 260, GOOD_MAX_MS = 650, SLOW_MS = 900;
  var TAP_GAIN = 170;                       // прибавка оборотов за верный толчок (первый толчок — 70 %, слабый — 30 %)
  var DRAG = 0.12;                          // трение: доля оборотов, теряемая за секунду
  var IDLE_DECAY = 420;                     // обороты/с — дополнительное падение, если толчков давно нет (дольше SLOW_MS)
  var FAST_PENALTY = 0.34;                  // «неустойчивость» за слишком быстрое касание
  var UNSTABLE_ON = 0.5, UNSTABLE_OFF = 0.2;// порог чихания и порог, когда двигатель успокаивается
  var UNSTABLE_DECAY = 0.45;                // неустойчивость спадает за секунду
  var UNSTABLE_DRAG = 900;                  // обороты/с — падение оборотов, пока двигатель чихает
  var SAVE_KEY = 'generator';
  var FUEL_DEFAULT = 0.4;                   // вид по умолчанию (значение временное, его задаст механика части 2)
  var LOW_FUEL = 0.25;                      // ниже — горит красная лампа «МАЛО»
  var SEGMENTS = 12;
  // Часть 2/2: стабилизация и работа
  var STAB_SECONDS = 3;                     // сколько секунд подряд стрелка должна быть в зелёной зоне
  var RUN_SECONDS = 120;                    // ровно столько генератор работает после успешной стабилизации
  var FEED_RATE = 0.8;                      // скорость изменения подачи топлива при удержании кнопки, доля шкалы в секунду
  var FEED_LO = 1100, FEED_HI = 3500;       // обороты, к которым стремится двигатель при подаче 0 и 1 (0,5 → 2300 — середина зелёной зоны)
  var RPM_LAG = 0.3;                        // инерция двигателя, с
  var TICK_MS = 200;                        // фоновая проверка таймера (работает и при паузе, и при закрытом пульте)

  var F_W = 40, F_H = 108;                  // шкала топлива, «пиксели арта»
  var T_W = 112, T_H = 108;                 // тахометр
  var S_W = 36, S_H = 64;                   // переключатель
  var B_W = 60, B_H = 60;                   // кнопка запуска

  var ui = null, isOpen = false, current = null;
  var fuel = FUEL_DEFAULT, rpm = 0, timerSec = TRIAL_SECONDS, startDown = false;
  var sw = { valve: false, power: false, ignition: false };
  var phase = 'prep';                       // 'prep' | 'ready' | 'crank' | 'fail' | 'running'
  var hasStarted = false;                   // двигатель запущен (сохраняется)
  var swPos = { valve: 0, power: 0, ignition: 0 };   // положение рычага на экране 0…1: плавно догоняет sw (анимация)
  var rpmShown = 0, rpmDrawn = -1;          // обороты на стрелке (с дрожью) и последние нарисованные
  var tapAge = 0, lastTap = 0, instab = 0, unstable = false, rhythm = 'idle';
  var raf = 0, lastT = 0, msgTimer = 0, lastMsg = null, saveRegistered = false;
  var onlineAt = 0;                         // Date.now() момента выхода в сеть; 0 — генератор не работает (сохраняется)
  var stab = 0, stabT = 0, feed = 0.5, zoneIn = false, noise = [0, 0, 0, 0], feedIn = { up: false, down: false };
  var pendingCut = false;                   // время вышло, пока игра была закрыта: при первом тике отключить питание
  var hud = null, hudVal = null, hudName = null, tickTimer = 0;


  function lang() { try { return S.settings && S.settings.get().lang === 'en' ? 'en' : 'ru'; } catch (e) { return 'ru'; } }
  function T() { return TXT[lang()]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function setText(node, v) { if (node.textContent !== v) node.textContent = v; }
  function clickSound() { try { if (S.audio && typeof S.audio.click === 'function') S.audio.click(); } catch (e) { /* звук необязателен */ } }
  function clunkSound() { try { if (S.audio && typeof S.audio.clunk === 'function') S.audio.clunk(); else clickSound(); } catch (e) { /* звук необязателен */ } }
  function emitControl(control, value) {
    try { window.dispatchEvent(new CustomEvent('sl:generator-control', { detail: { control: control, value: value } })); } catch (e) { /* необязательно */ }
  }

  // Нажатие по pointerup над узлом (как в voltage-ui.js); click с detail === 0 — доступность (клавиатура).
  function press(node, fn) {
    var downId = null;
    node.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button !== 0) return; downId = e.pointerId; });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerId !== downId) return;
      downId = null;
      var r = node.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) fn();
    });
    node.addEventListener('pointercancel', function () { downId = null; });
    node.addEventListener('click', function (e) { if (e.detail === 0) fn(); });
  }

  // Звуки пульта (методы добавлены в js/audio.js); если метода нет — тихо пропускаем.
  function snd(name, a) { try { if (S.audio && typeof S.audio[name] === 'function') S.audio[name](a); } catch (e) { /* звук необязателен */ } }

  // ---------------------------------------------------------------------
  // Арт (Canvas, низкое разрешение, image-rendering: pixelated)
  // ---------------------------------------------------------------------
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  function dith(x, y, v) { return v * 16 > BAYER[y & 3][x & 3]; }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function size(cv, w, h) { if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h; return cv.getContext('2d'); }

  // Глифы 3×5: цифры тахометра, E / F шкалы топлива, I / O рычагов.
  var GL = {
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
    '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'],
    'E': ['111', '100', '111', '100', '111'], 'F': ['111', '100', '111', '100', '100'],
    'I': ['111', '010', '010', '010', '111'], 'O': ['111', '101', '101', '101', '111']
  };
  function glyph(g, x, y, ch, c, s) {
    var rows = GL[ch], r, k;
    s = s || 1;
    for (r = 0; r < 5; r++) for (k = 0; k < 3; k++) if (rows[r].charAt(k) === '1') rect(g, x + k * s, y + r * s, s, s, c);
  }

  // Металлическая плата с фаской и заклёпками по углам.
  function plate(g, w, h, rivets) {
    var x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) rect(g, x, y, 1, 1, dith(x, y, 0.35 - y / h * 0.3) ? '#2c333b' : '#1b1f24');
    rect(g, 0, 0, w, 1, '#000'); rect(g, 0, h - 1, w, 1, '#000'); rect(g, 0, 0, 1, h, '#000'); rect(g, w - 1, 0, 1, h, '#000');
    rect(g, 1, 1, w - 2, 1, '#434c56'); rect(g, 1, 1, 1, h - 2, '#434c56');
    rect(g, 1, h - 2, w - 2, 1, '#08090b'); rect(g, w - 2, 1, 1, h - 2, '#08090b');
    if (rivets) rivets.forEach(function (p) {
      rect(g, p[0] - 1, p[1] - 1, 3, 3, '#000'); rect(g, p[0], p[1], 1, 1, '#8d97a1'); rect(g, p[0] + 1, p[1] + 1, 1, 1, '#4a525b');
    });
  }

  // 1. Индикатор топлива: сегментная шкала снизу вверх (красные — мало, жёлтые — середина, зелёные — полный бак).
  var SEG_ON = ['#ff3b30', '#e0a030', '#3ddc6a'], SEG_OFF = ['#2a0c0e', '#2b210c', '#0d2a16'];
  function segKind(i) { return i < 4 ? 0 : (i < 8 ? 1 : 2); }
  function drawFuel(cv) {
    var g = size(cv, F_W, F_H), i, lit = Math.round(clamp(fuel, 0, 1) * SEGMENTS);
    plate(g, F_W, F_H, [[4, 4], [F_W - 5, 4], [4, F_H - 5], [F_W - 5, F_H - 5]]);
    rect(g, 12, 9, 16, 90, '#000'); rect(g, 13, 10, 14, 88, '#050607');
    for (i = 0; i < SEGMENTS; i++) {
      var y = 13 + (SEGMENTS - 1 - i) * 7, k = segKind(i), on = i < lit;
      rect(g, 15, y, 10, 6, on ? SEG_ON[k] : SEG_OFF[k]);
      if (on) { rect(g, 15, y, 10, 1, 'rgba(255,255,255,.35)'); rect(g, 15, y + 5, 10, 1, 'rgba(0,0,0,.35)'); }
    }
    for (i = 0; i <= 4; i++) {                                                      // засечки справа и слева
      var ty = 15 + i * 21; rect(g, 29, ty, 6, 1, i % 2 ? '#535d69' : '#a8b0b9'); rect(g, 7, ty, 4, 1, '#535d69');
    }
    glyph(g, 3, 13, 'F', '#a8b0b9'); glyph(g, 3, 86, 'E', '#ff3b30');
    for (i = 0; i < 90; i += 2) rect(g, 14, 10 + i, 1, 1, 'rgba(255,255,255,.12)');   // блик стекла
  }

  // 5. Тахометр: циферблат 0…4 (×1000 об/мин), цветные зоны, стрелка.
  //    Неподвижная часть (плата, стекло, дуга зон, риски) и верхний слой (цифры, ступица) рисуются один раз в запасные холсты,
  //    а на каждый кадр остаётся только стрелка — так тахометр не тормозит при частых касаниях.
  var A0 = 210, SWEEP = 240;                                                         // начало шкалы и её размах, градусы
  function rpmAngle(v) { return (A0 - clamp(v, 0, RPM_MAX) / RPM_MAX * SWEEP) * Math.PI / 180; }
  var tachBase = null, tachTop = null;
  function layer(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // Цвет дуги для оборотов v: серая (холод) → жёлтая (разгон) → зелёная (рабочая) → жёлтая → красная.
  function zoneColor(v, x, y) {
    if (v >= REDLINE) return dith(x, y, 0.7) ? '#ff3b30' : '#b3202a';
    if (v >= WORK_LO && v <= WORK_HI) return dith(x, y, 0.75) ? '#3ddc6a' : '#1f9a46';
    if (v < COLD_HI) return '#4a525b';
    return dith(x, y, 0.65) ? '#e0a030' : '#9a6c1c';
  }
  function buildTach() {
    var cx = T_W / 2, cy = 54, x, y, i;
    tachBase = layer(T_W, T_H); tachTop = layer(T_W, T_H);
    var g = tachBase.getContext('2d');
    plate(g, T_W, T_H, [[5, 5], [T_W - 6, 5], [5, T_H - 6], [T_W - 6, T_H - 6]]);
    for (y = 0; y < T_H; y++) {
      for (x = 0; x < T_W; x++) {
        var dx = x + 0.5 - cx, dy = cy - (y + 0.5), r = Math.sqrt(dx * dx + dy * dy);
        if (r > 50) continue;
        if (r > 48) { rect(g, x, y, 1, 1, dith(x, y, 0.5 + dx / 200) ? '#8d97a1' : '#535d69'); continue; }
        if (r > 46) { rect(g, x, y, 1, 1, '#0b0d0f'); continue; }
        rect(g, x, y, 1, 1, dith(x, y, r / 46 * 0.25) ? '#0d1013' : '#05070a');         // стекло циферблата
        var a = Math.atan2(dy, dx) * 180 / Math.PI;
        if (a < -90) a += 360;
        if (a < A0 - SWEEP || a > A0 || r < 40 || r > 44) continue;                     // дуга шкалы
        rect(g, x, y, 1, 1, zoneColor((A0 - a) / SWEEP * RPM_MAX, x, y));
      }
    }
    for (i = 0; i <= 16; i++) {                                                         // риски: крупные — каждые 1000 об/мин
      var an = (A0 - i / 16 * SWEEP) * Math.PI / 180, major = i % 4 === 0, r0 = major ? 30 : 33, t, v = i * 250;
      for (t = r0; t <= 38; t++) {
        rect(g, Math.round(cx + Math.cos(an) * t - 0.5), Math.round(cy - Math.sin(an) * t - 0.5), 1, 1,
          v >= REDLINE ? '#ff6a5e' : (v >= WORK_LO && v <= WORK_HI ? '#7dffa0' : (major ? '#e4e9ee' : '#7d8895')));
      }
    }
    var h = tachTop.getContext('2d');                                                   // верхний слой: цифры 0…4 (×1000) и ступица — поверх стрелки
    for (i = 0; i <= 4; i++) {
      var ag = (A0 - i / 4 * SWEEP) * Math.PI / 180;
      glyph(h, Math.round(cx + Math.cos(ag) * 21 - 3), Math.round(cy - Math.sin(ag) * 21 - 5), String(i), i * 1000 >= REDLINE ? '#ff6a5e' : '#c9d1d8', 2);
    }
    rect(h, cx - 5, cy - 5, 10, 10, '#000'); rect(h, cx - 4, cy - 4, 8, 8, '#3a424b');   // ступица
    rect(h, cx - 4, cy - 4, 8, 1, '#8d97a1'); rect(h, cx - 4, cy - 4, 1, 8, '#8d97a1'); rect(h, cx - 1, cy - 1, 2, 2, '#0b0d0f');
  }
  function drawTach(cv) {
    var g = size(cv, T_W, T_H), cx = T_W / 2, cy = 54, i, x, ny;
    if (!tachBase) buildTach();
    g.drawImage(tachBase, 0, 0);
    // стрелка: чёрный контур + красное тело, хвост за ступицей
    var na = rpmAngle(rpmShown), len = 36, tail = -7;
    for (i = tail; i <= len; i++) {
      x = Math.round(cx + Math.cos(na) * i - 0.5); ny = Math.round(cy - Math.sin(na) * i - 0.5);
      rect(g, x - 1, ny - 1, 3, 3, '#000');
    }
    for (i = tail; i <= len; i++) {
      x = Math.round(cx + Math.cos(na) * i - 0.5); ny = Math.round(cy - Math.sin(na) * i - 0.5);
      rect(g, x, ny, 1, 1, i < 0 ? '#7a1018' : '#ff3b30');
    }
    g.drawImage(tachTop, 0, 0);
  }

  // 2–4. Тумблер: металлическая плата, паз, рычаг (вверх — ВКЛ, вниз — ВЫКЛ), метки I / O.
  //      pos — положение рычага 0…1 (0 — вниз, 1 — вверх): при переключении рычаг плавно движется, поэтому рисуется в промежуточных положениях.
  function drawSwitch(cv, pos) {
    var g = size(cv, S_W, S_H), px = 18, py = 32, on = pos >= 0.5, tipY = Math.round(50 - 36 * clamp(pos, 0, 1)), y, y0, y1;
    plate(g, S_W, S_H, [[4, 4], [S_W - 5, 4], [4, S_H - 5], [S_W - 5, S_H - 5]]);
    rect(g, 14, 8, 8, 48, '#000'); rect(g, 15, 9, 6, 46, '#050607'); rect(g, 15, 55, 6, 1, '#3a424b');   // паз
    glyph(g, 25, 11, 'I', on ? '#e4e9ee' : '#535d69'); glyph(g, 25, 48, 'O', on ? '#535d69' : '#ff6a5e');
    y0 = Math.min(py, tipY); y1 = Math.max(py, tipY);
    for (y = y0; y <= y1; y++) {                                                       // стержень
      rect(g, px - 3, y, 6, 1, '#000');
      rect(g, px - 2, y, 1, 1, '#e4e9ee'); rect(g, px - 1, y, 2, 1, '#8d97a1'); rect(g, px + 1, y, 1, 1, '#535d69');
    }
    rect(g, px - 6, tipY - 4, 12, 9, '#000');                                          // головка
    rect(g, px - 5, tipY - 3, 10, 7, on ? '#ff3b30' : '#8a1620');
    rect(g, px - 5, tipY - 3, 10, 1, on ? '#ffb3a8' : '#c8404a'); rect(g, px - 5, tipY - 3, 1, 7, on ? '#ffb3a8' : '#c8404a');
    rect(g, px - 5, tipY + 3, 10, 1, '#5a0c12');
    rect(g, px - 5, py - 4, 10, 9, '#000'); rect(g, px - 4, py - 3, 8, 7, '#3a424b');   // шарнир (поверх стержня)
    rect(g, px - 4, py - 3, 8, 1, '#8d97a1'); rect(g, px - 1, py - 1, 2, 2, '#0b0d0f');
  }

  // 6. Кнопка запуска: жёлто-чёрное предупреждающее кольцо и большая красная кнопка (нажатая — темнее и «утоплена»).
  //    Заблокированная — серая, с замком посередине.
  function drawStart(cv, down, locked) {
    var g = size(cv, B_W, B_H), cx = B_W / 2, cy = B_H / 2, x, y;
    g.clearRect(0, 0, B_W, B_H);
    for (y = 0; y < B_H; y++) {
      for (x = 0; x < B_W; x++) {
        var dx = x + 0.5 - cx, dy = y + 0.5 - cy, r = Math.sqrt(dx * dx + dy * dy), c = null;
        if (r > 29) continue;
        if (r > 27) c = '#000';
        else if (r > 23) c = ((x + y) >> 2) & 1 ? (locked ? '#3b3f45' : '#85712f') : '#0b0c0e';   // предупреждающие полосы
        else if (r > 21) c = '#000';
        else if (locked) c = r > 19.5 ? '#101214' : (dx + dy < -2 ? (dith(x, y, 0.5) ? '#2f343a' : '#2a2e33') : '#1f2327');
        else {
          var rr = down ? r + 1.5 : r;
          if (rr > 19.5) c = '#2a0a0d';                                               // фаска кнопки
          else if (down) c = (dx + dy < 0 && dith(x, y, 0.4)) ? '#a01822' : (dx + dy > 6 ? '#5a0c12' : '#8a141d');
          else if (dx + dy < -14 && dith(x, y, 0.8)) c = '#ff6a5e';
          else if (dx + dy < -2) c = dith(x, y, 0.6) ? '#ff3b30' : '#d82a2a';
          else c = dx + dy > 10 ? (dith(x, y, 0.5) ? '#7a1018' : '#8f1620') : '#b3202a';
        }
        if (c) rect(g, x, y, 1, 1, c);
      }
    }
    if (locked) {                                                                     // замок: дужка и корпус
      rect(g, cx - 5, cy - 11, 10, 2, '#000'); rect(g, cx - 5, cy - 11, 2, 8, '#000'); rect(g, cx + 3, cy - 11, 2, 8, '#000');
      rect(g, cx - 4, cy - 10, 8, 1, '#8d97a1'); rect(g, cx - 4, cy - 10, 1, 7, '#8d97a1'); rect(g, cx + 3, cy - 10, 1, 7, '#535d69');
      rect(g, cx - 8, cy - 4, 16, 13, '#000'); rect(g, cx - 7, cy - 3, 14, 11, '#6b7480');
      rect(g, cx - 7, cy - 3, 14, 1, '#aab3bd'); rect(g, cx - 7, cy + 7, 14, 1, '#3a424b');
      rect(g, cx - 1, cy, 2, 4, '#0b0d0f');
    } else if (!down) { rect(g, cx - 10, cy - 11, 5, 2, '#ffd6d0'); rect(g, cx - 12, cy - 9, 2, 2, '#ffd6d0'); }   // блик
  }

  // ---------------------------------------------------------------------
  // Интерфейс
  // ---------------------------------------------------------------------
  // Кнопка «удерживать»: пока хотя бы один палец на кнопке, подача меняется (см. setFeedInput).
  function holdButton(btn, dir) {
    var ids = {};
    function count() { var n = 0, k; for (k in ids) if (ids[k]) n++; return n; }
    btn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      ids[e.pointerId] = true;
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* не критично: сработает pointerleave */ }
      api.setFeedInput(dir, true);
    });
    function up(e) {
      if (!ids[e.pointerId]) return;
      delete ids[e.pointerId];
      if (!count()) api.setFeedInput(dir, false);
    }
    btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up); btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function build() {
    if (ui) return true;
    if (!document.body) return false;

    var root = el('div', 'sl-gn');
    root.id = 'sl-generator';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-hidden', 'true');
    root.setAttribute('aria-labelledby', 'sl-gn-title');

    var alarm = el('div', 'sl-gn__alarm'); alarm.setAttribute('aria-hidden', 'true');
    var card = el('div', 'sl-gn__card');

    // заголовок: лампы, название, статус, таймер испытания, ВЫХОД
    var head = el('div', 'sl-gn__head');
    var lamps = el('div', 'sl-gn__lamps'); lamps.setAttribute('aria-hidden', 'true');
    lamps.appendChild(el('i', 'sl-gn__bulb')); lamps.appendChild(el('i', 'sl-gn__bulb is-b'));
    var titles = el('div', 'sl-gn__titles');
    var title = el('div', 'sl-gn__title'); title.id = 'sl-gn-title';
    var statusRow = el('div', 'sl-gn__statusrow');
    var statusLamp = el('i', 'sl-gn__slamp'); statusLamp.setAttribute('aria-hidden', 'true');
    var status = el('span', 'sl-gn__status');
    statusRow.appendChild(statusLamp); statusRow.appendChild(status);
    titles.appendChild(title); titles.appendChild(statusRow);
    var timerBox = el('div', 'sl-gn__timer');
    var timerLabel = el('div', 'sl-gn__tlabel');
    var timerVal = el('div', 'sl-gn__tval');
    timerBox.appendChild(timerLabel); timerBox.appendChild(timerVal);
    var exitBtn = el('button', 'sl-gn__exit'); exitBtn.type = 'button';
    var exitX = el('span', 'sl-gn__exit-x', '×'); exitX.setAttribute('aria-hidden', 'true');
    var exitText = el('span', 'sl-gn__exit-text');
    exitBtn.appendChild(exitX); exitBtn.appendChild(exitText);
    head.appendChild(lamps); head.appendChild(titles); head.appendChild(timerBox); head.appendChild(exitBtn);

    // тело: топливо | тахометр | управление
    var body = el('div', 'sl-gn__body');

    var fuelBox = el('section', 'sl-gn__panel sl-gn__fuel');
    var fuelTop = el('div', 'sl-gn__ptop');
    var fuelLabel = el('span', 'sl-gn__label');
    var fuelLamp = el('i', 'sl-gn__lowlamp'); fuelLamp.setAttribute('aria-hidden', 'true');
    fuelTop.appendChild(fuelLabel); fuelTop.appendChild(fuelLamp);
    var fuelFrame = el('div', 'sl-gn__frame');
    var fuelCv = el('canvas', 'sl-gn__cv'); fuelCv.setAttribute('role', 'img');
    fuelFrame.appendChild(fuelCv);
    var fuelRow = el('div', 'sl-gn__readrow');
    var fuelVal = el('span', 'sl-gn__read');
    var fuelLow = el('span', 'sl-gn__lowtext');
    fuelRow.appendChild(fuelVal); fuelRow.appendChild(fuelLow);
    fuelBox.appendChild(fuelTop); fuelBox.appendChild(fuelFrame); fuelBox.appendChild(fuelRow);

    var rpmBox = el('section', 'sl-gn__panel sl-gn__rpm');
    var rpmTop = el('div', 'sl-gn__ptop');
    var rpmLabel = el('span', 'sl-gn__label');
    rpmTop.appendChild(rpmLabel);
    var rpmFrame = el('div', 'sl-gn__frame');
    var rpmCv = el('canvas', 'sl-gn__cv'); rpmCv.setAttribute('role', 'img');
    var msg = el('div', 'sl-gn__msg'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');   // сообщение поверх тахометра
    var msgTitle = el('div', 'sl-gn__msgt'), msgSub = el('div', 'sl-gn__msgs');
    msg.appendChild(msgTitle); msg.appendChild(msgSub);
    rpmFrame.appendChild(rpmCv); rpmFrame.appendChild(msg);
    var rpmRow = el('div', 'sl-gn__readrow is-center');
    var rpmVal = el('span', 'sl-gn__read');
    var rpmUnit = el('span', 'sl-gn__unit');
    rpmRow.appendChild(rpmVal); rpmRow.appendChild(rpmUnit);
    var prog = el('div', 'sl-gn__prog'); prog.setAttribute('aria-hidden', 'true');          // часть 2/2: прогресс стабилизации
    var progFill = el('i', 'sl-gn__pfill'); prog.appendChild(progFill);
    rpmBox.appendChild(rpmTop); rpmBox.appendChild(rpmFrame); rpmBox.appendChild(rpmRow); rpmBox.appendChild(prog);

    var ctrlBox = el('section', 'sl-gn__panel sl-gn__ctrl');
    var ctrlTop = el('div', 'sl-gn__ptop');
    var ctrlLabel = el('span', 'sl-gn__label');
    ctrlTop.appendChild(ctrlLabel);
    var sws = el('div', 'sl-gn__sws');
    var swEls = {};
    SWITCHES.forEach(function (id) {
      var b = el('button', 'sl-gn__sw'); b.type = 'button';
      b.setAttribute('role', 'switch'); b.setAttribute('data-sw', id);
      var lamp = el('i', 'sl-gn__swlamp'); lamp.setAttribute('aria-hidden', 'true');
      var cv = el('canvas', 'sl-gn__swcv'); cv.setAttribute('aria-hidden', 'true');
      var name = el('span', 'sl-gn__swname');
      b.appendChild(lamp); b.appendChild(cv); b.appendChild(name);
      sws.appendChild(b);
      swEls[id] = { btn: b, lamp: lamp, cv: cv, name: name };
      press(b, function () { api.pressSwitch(id); });                  // звук, проверка порядка и анимация — внутри pressSwitch
    });
    var startWrap = el('div', 'sl-gn__startwrap');
    var startBtn = el('button', 'sl-gn__start'); startBtn.type = 'button';
    var startCv = el('canvas', 'sl-gn__startcv'); startCv.setAttribute('aria-hidden', 'true');
    var startText = el('span', 'sl-gn__starttext');
    var beat = el('i', 'sl-gn__beat'); beat.setAttribute('aria-hidden', 'true');   // метроном: подсказка верного ритма во время запуска
    startBtn.appendChild(startCv); startBtn.appendChild(startText);
    startWrap.appendChild(startBtn); startWrap.appendChild(beat);
    // Часть 2/2: подача топлива (видна только при стабилизации; рычаги и кнопка запуска на это время скрыты)
    var feedBox = el('div', 'sl-gn__feed');
    var feedUpBtn = el('button', 'sl-gn__fbtn is-up'); feedUpBtn.type = 'button';
    var feedUpTxt = el('span', 'sl-gn__fbtn-t'); feedUpBtn.appendChild(el('span', 'sl-gn__fbtn-a', '▲')); feedUpBtn.appendChild(feedUpTxt);
    var feedDnBtn = el('button', 'sl-gn__fbtn is-dn'); feedDnBtn.type = 'button';
    var feedDnTxt = el('span', 'sl-gn__fbtn-t'); feedDnBtn.appendChild(el('span', 'sl-gn__fbtn-a', '▼')); feedDnBtn.appendChild(feedDnTxt);
    var feedMeter = el('div', 'sl-gn__fmeter'); feedMeter.setAttribute('aria-hidden', 'true');
    var feedFill = el('i', 'sl-gn__ffill'); feedMeter.appendChild(feedFill);
    feedBox.appendChild(feedUpBtn); feedBox.appendChild(feedMeter); feedBox.appendChild(feedDnBtn);
    holdButton(feedUpBtn, 'up'); holdButton(feedDnBtn, 'down');
    ctrlBox.appendChild(ctrlTop); ctrlBox.appendChild(sws); ctrlBox.appendChild(startWrap); ctrlBox.appendChild(feedBox);

    // Кнопка запуска: каждое касание (pointerdown) — толчок стартёра; пока палец держит — вид «нажата».
    // Касаться можно двумя пальцами по очереди: вид «нажата» снимается, когда отпущены все пальцы.
    var downIds = {};
    function downCount() { var n = 0, k; for (k in downIds) if (downIds[k]) n++; return n; }
    startBtn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      downIds[e.pointerId] = true;
      try { startBtn.setPointerCapture(e.pointerId); } catch (err) { /* не критично: сработает pointerleave */ }
      if (api.pressStart()) api.setStartPressed(true, true);
    });
    function startUp(e) {
      if (!downIds[e.pointerId]) return;
      delete downIds[e.pointerId];
      if (!downCount()) api.setStartPressed(false, true);
    }
    startBtn.addEventListener('pointerup', startUp); startBtn.addEventListener('pointercancel', startUp);
    startBtn.addEventListener('lostpointercapture', startUp); startBtn.addEventListener('pointerleave', startUp);
    startBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    startBtn.addEventListener('keydown', function (e) {                           // доступность: Enter / пробел = одно касание
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (e.repeat) return;
      if (api.pressStart()) { api.setStartPressed(true, true); setTimeout(function () { api.setStartPressed(false, true); }, 140); }
    });

    body.appendChild(fuelBox); body.appendChild(rpmBox); body.appendChild(ctrlBox);
    card.appendChild(head); card.appendChild(body);
    root.appendChild(alarm); root.appendChild(card);

    press(exitBtn, function () { clickSound(); api.close(); });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.body.appendChild(root);
    ui = {
      root: root, title: title, status: status, statusLamp: statusLamp, exitBtn: exitBtn, exitText: exitText, timerLabel: timerLabel, timerVal: timerVal,
      fuelLabel: fuelLabel, fuelLamp: fuelLamp, fuelCv: fuelCv, fuelVal: fuelVal, fuelLow: fuelLow,
      rpmLabel: rpmLabel, rpmCv: rpmCv, rpmVal: rpmVal, rpmUnit: rpmUnit, msg: msg, msgTitle: msgTitle, msgSub: msgSub,
      ctrlLabel: ctrlLabel, feedUpBtn: feedUpBtn, feedDnBtn: feedDnBtn, feedUpTxt: feedUpTxt, feedDnTxt: feedDnTxt, feedFill: feedFill, progFill: progFill, sw: swEls, startBtn: startBtn, startCv: startCv, startText: startText, beat: beat
    };
    return true;
  }

  function fmtTime(s) {
    var n = Math.max(0, Math.ceil(s)), m = Math.floor(n / 60), r = n % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  // ---- Вспомогательное состояние ----
  function stepsDone() { var n = 0; ORDER.forEach(function (id) { if (sw[id]) n++; }); return n; }
  function allDone() { return stepsDone() === ORDER.length; }
  function nextStep() { for (var i = 0; i < ORDER.length; i++) if (!sw[ORDER[i]]) return ORDER[i]; return null; }
  function isPreview() { return !!(current && current.preview); }
  function startLocked() { return phase === 'prep' || phase === 'stabilize' || phase === 'running'; }
  function remaining() { return onlineAt ? clamp(RUN_SECONDS - (Date.now() - onlineAt) / 1000, 0, RUN_SECONDS) : 0; }

  // ---- Отрисовка ----
  function paintFuel() {
    if (!ui) return;
    var t = T(), pct = Math.round(clamp(fuel, 0, 1) * 100), low = fuel < LOW_FUEL;
    drawFuel(ui.fuelCv);
    setText(ui.fuelVal, pct + '%');
    setText(ui.fuelLow, low ? t.low : '');
    ui.fuelLamp.classList.toggle('is-on', low);
    ui.fuelCv.setAttribute('aria-label', t.fuel + ': ' + pct + '%');
  }
  function paintRpm(force) {
    if (!ui) return;
    if (!force && Math.abs(rpmShown - rpmDrawn) < 0.5) return;           // стрелка не сдвинулась — не перерисовываем
    rpmDrawn = rpmShown;
    drawTach(ui.rpmCv);
    var v = String(Math.round(rpm));
    setText(ui.rpmVal, v);
    if (force) ui.rpmCv.setAttribute('aria-label', T().rpm + ': ' + v + ' ' + T().rpmUnit);
  }
  function paintTimer() {
    if (!ui) return;
    var t = T(), lbl, val, left = 0;
    if (phase === 'running') { left = remaining(); lbl = t.runLabel; val = fmtTime(left); }
    else if (phase === 'stabilize') { lbl = t.stabLabel; val = stab.toFixed(1) + ' / ' + STAB_SECONDS.toFixed(1); }
    else { lbl = t.trial; val = fmtTime(timerSec); }
    setText(ui.timerLabel, lbl);
    setText(ui.timerVal, val);
    ui.timerVal.classList.toggle('is-low', phase === 'running' && left <= 10);
    ui.progFill.style.width = Math.round(clamp(stab / STAB_SECONDS, 0, 1) * 100) + '%';
    ui.progFill.classList.toggle('is-in', zoneIn);
  }
  function paintFeed() { if (ui) ui.feedFill.style.height = Math.round(clamp(feed, 0, 1) * 100) + '%'; }
  function paintSwitch(id) {
    if (!ui) return;
    var t = T(), e = ui.sw[id], on = sw[id];
    drawSwitch(e.cv, swPos[id]);
    e.btn.classList.toggle('is-on', on);
    e.lamp.classList.toggle('is-on', on);
    e.btn.setAttribute('aria-checked', on ? 'true' : 'false');
    e.btn.setAttribute('aria-label', t[id] + ': ' + (on ? (id === 'ignition' ? t.ignOn : t.on) : (id === 'ignition' ? t.ignOff : t.off)));
  }
  function paintStart() {
    if (!ui) return;
    var t = T(), lk = startLocked();
    drawStart(ui.startCv, startDown && !lk, lk);
    ui.startBtn.classList.toggle('is-down', startDown && !lk);
    ui.startBtn.classList.toggle('is-locked', lk);
    ui.startBtn.setAttribute('aria-disabled', lk ? 'true' : 'false');
    ui.startBtn.setAttribute('aria-label', lk && phase !== 'running' ? t.startLocked : t.startLabel);
    setText(ui.startText, phase === 'running' ? t.startRun : t.start);
  }

  var RK = { idle: 'rIdle', good: 'rGood', slow: 'rSlow', weak: 'rWeak', fast: 'rFast' };
  function paintStatus() {
    if (!ui) return;
    var t = T(), s;
    if (phase === 'prep') s = t.sPrep + ' · ' + stepsDone() + '/' + ORDER.length;
    else if (phase === 'ready') s = t.sReady;
    else if (phase === 'crank') s = t.sCrank + ' · ' + t[unstable ? 'rUnstable' : (lastTap !== null && tapAge * 1000 > SLOW_MS ? 'rSlow' : RK[rhythm])];
    else if (phase === 'fail') s = t.sFail;
    else if (phase === 'stabilize') s = t.sStab + ' · ' + (zoneIn ? t.rStabIn : t.rStabOut);
    else s = t.sOnline;
    setText(ui.status, s);
    setText(ui.ctrlLabel, phase === 'stabilize' ? t.feedLabel : t.ctrl);
    ui.root.classList.toggle('is-stab', phase === 'stabilize');
    ui.statusLamp.classList.toggle('is-ok', phase === 'running');
    ui.statusLamp.classList.toggle('is-ready', phase === 'ready');
    ui.root.classList.toggle('is-crank', phase === 'crank');
    ui.root.classList.toggle('is-unstable', phase === 'crank' && unstable);
    ui.beat.classList.toggle('is-on', phase === 'crank');
  }

  // Сообщение поверх тахометра (предупреждения, итог запуска). Тексты хранятся ключами — при смене языка перерисовываются.
  function renderMsg() {
    if (!ui) return;
    if (!lastMsg) { ui.msg.className = 'sl-gn__msg'; return; }
    var t = T();
    ui.msg.className = 'sl-gn__msg is-on is-' + lastMsg.kind;
    setText(ui.msgTitle, lastMsg.t ? t[lastMsg.t] : '');
    setText(ui.msgSub, lastMsg.s ? t[lastMsg.s] : '');
  }
  function hideMsg() { clearTimeout(msgTimer); msgTimer = 0; lastMsg = null; renderMsg(); }
  function showMsg(kind, tk, sk, ms) {
    clearTimeout(msgTimer); msgTimer = 0;
    lastMsg = { kind: kind, t: tk, s: sk };
    renderMsg();
    if (ms) msgTimer = setTimeout(hideMsg, ms);
  }

  function paintAll() {
    paintFuel(); paintRpm(true); paintTimer(); paintFeed(); paintStart(); paintStatus();
    SWITCHES.forEach(paintSwitch);
  }

  function render() {
    if (!ui) return;
    var t = T();
    setText(ui.title, t.title);
    setText(ui.exitText, t.exit);
    ui.exitBtn.setAttribute('aria-label', t.exitLabel);
    setText(ui.timerLabel, t.trial);
    setText(ui.fuelLabel, t.fuel);
    setText(ui.rpmLabel, t.rpm);
    setText(ui.rpmUnit, t.rpmUnit);
    setText(ui.ctrlLabel, t.ctrl);
    setText(ui.feedUpTxt, t.feedUp); setText(ui.feedDnTxt, t.feedDn);
    ui.feedUpBtn.setAttribute('aria-label', t.feedUpLabel); ui.feedDnBtn.setAttribute('aria-label', t.feedDnLabel);
    ui.startBtn.setAttribute('aria-label', t.startLabel);
    SWITCHES.forEach(function (id) { setText(ui.sw[id].name, t[id]); });
    renderMsg();
    paintAll();
  }

  // Короткая анимация «отказа» (рычаг дёргается) / «щелчка» (рычаг встал на место).
  function pulse(node, cls) {
    if (!node) return;
    node.classList.remove(cls);
    void node.offsetWidth;                                   // перезапуск CSS-анимации
    node.classList.add(cls);
    setTimeout(function () { node.classList.remove(cls); }, 460);
  }

  // ---- Состояние ----
  function game() { return S.game; }
  function running() { var g = game(); return !!(g && typeof g.isRunning === 'function' && g.isRunning()); }
  function paused() { var g = game(); return !!(g && typeof g.isPaused === 'function' && g.isPaused()); }
  function emit(open) { try { window.dispatchEvent(new CustomEvent('sl:generator', { detail: { open: open } })); } catch (e) { /* необязательно */ } }
  function emitPhase() { try { window.dispatchEvent(new CustomEvent('sl:generator-phase', { detail: { phase: phase } })); } catch (e) { /* необязательно */ } }

  function setPhase(p) {
    if (phase === p) return;
    phase = p;
    emitPhase();
    paintStart(); paintStatus();
  }

  // Сохранение: рычаги и «двигатель запущен» (SL.save, секция 'generator').
  function getState() { return { valve: sw.valve, power: sw.power, ignition: sw.ignition, started: hasStarted, onlineAt: onlineAt }; }
  function setState(d) {
    var o = d && typeof d === 'object' ? d : {};
    sw.valve = o.valve === true;
    sw.power = sw.valve && o.power === true;                 // защита от «невозможных» сохранений: порядок обязателен
    sw.ignition = sw.power && o.ignition === true;
    hasStarted = sw.ignition && o.started === true;
    // Время запуска: остаток считается по текущему времени, поэтому перезагрузка страницы таймер не обнуляет.
    var at = hasStarted && typeof o.onlineAt === 'number' && isFinite(o.onlineAt) && o.onlineAt > 0 ? o.onlineAt : 0;
    if (at && at > Date.now() + 5000) at = Date.now();                        // часы переведены назад: не даём больше 120 с
    if (at && (Date.now() - at) / 1000 >= RUN_SECONDS) {                      // 120 секунд истекли, пока игра была закрыта
      at = 0; hasStarted = false; sw.valve = sw.power = sw.ignition = false;
      pendingCut = true;                                                      // питание отключится при первом тике (когда игра запущена)
    }
    onlineAt = at;
    ORDER.forEach(function (id) { swPos[id] = sw[id] ? 1 : 0; });
    rpm = hasStarted ? IDLE_RPM : 0; rpmShown = rpm; rpmDrawn = -1; timerSec = TRIAL_SECONDS;
    instab = 0; unstable = false; tapAge = 0; lastTap = null; rhythm = 'idle'; resetStab();
    phase = onlineAt ? 'running' : (hasStarted ? 'stabilize' : (allDone() ? 'ready' : 'prep'));
    if (ui) paintAll();
  }
  function tryRegisterSave() {
    if (saveRegistered) return;
    if (S.save && typeof S.save.register === 'function') saveRegistered = !!S.save.register(SAVE_KEY, { get: getState, set: setState });
  }
  function saveNow(why) { if (isPreview()) return; try { if (S.save && typeof S.save.autosave === 'function') S.save.autosave(why); } catch (e) { /* сохранение не критично */ } }

  // Полный сброс: новая партия / предпросмотр. Рычаги выключены, двигатель остановлен.
  function fullReset() {
    var was = phase;
    sw.valve = sw.power = sw.ignition = false;
    swPos.valve = swPos.power = swPos.ignition = 0;
    hasStarted = false; phase = 'prep'; startDown = false; fuel = FUEL_DEFAULT; onlineAt = 0; pendingCut = false;
    rpm = 0; rpmShown = 0; rpmDrawn = -1; timerSec = TRIAL_SECONDS;
    instab = 0; unstable = false; tapAge = 0; lastTap = null; rhythm = 'idle'; resetStab();
    hideMsg();
    if (was !== 'prep') emitPhase();
    if (ui) paintAll();
  }
  // Сброс попытки запуска (рычаги и «запущен» не трогаем).
  function resetAttempt() {
    rpm = hasStarted ? IDLE_RPM : 0; rpmShown = rpm; rpmDrawn = -1; timerSec = TRIAL_SECONDS;
    instab = 0; unstable = false; tapAge = 0; lastTap = null; rhythm = 'idle'; resetStab();
    hideMsg();
  }
  // Сброс этапа стабилизации: прогресс 0, подача посередине, новые случайные «качки».
  function resetStab() {
    stab = 0; stabT = 0; feed = 0.5; zoneIn = false; feedIn.up = feedIn.down = false;
    noise = [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28];
  }
  // Попытку прервали (закрыли пульт, свернули приложение) или она провалилась и пульт закрыт: возвращаемся к «готов к запуску».
  // Стабилизация и работа фазу не меняют: двигатель уже запущен, этап стабилизации просто начнётся заново.
  function abortAttempt() {
    if (phase === 'crank' || phase === 'fail') phase = allDone() ? 'ready' : 'prep';
    resetAttempt();
    if (ui) paintAll();
    emitPhase();
  }

  // ---- Механика: попытка запуска ----
  function beginAttempt() {
    resetAttempt();
    setPhase('crank');
  }

  function crankTap(now) {
    var gain = 0, ms = lastTap === null ? null : now - lastTap;
    lastTap = now; tapAge = 0;
    if (ms === null) { rhythm = 'good'; gain = TAP_GAIN * 0.7; }                          // первый толчок: ритма ещё нет
    else if (ms < FAST_MS) { rhythm = 'fast'; instab = Math.min(1.2, instab + FAST_PENALTY); }   // слишком быстро: толчок пропал, двигатель «захлёбывается»
    else if (ms <= GOOD_MAX_MS) { rhythm = 'good'; gain = TAP_GAIN; }
    else if (ms <= SLOW_MS) { rhythm = 'weak'; gain = TAP_GAIN * 0.3; }
    else { rhythm = 'slow'; }                                                               // слишком медленно: обороты не набираются
    if (!unstable && instab >= UNSTABLE_ON) { unstable = true; snd('sputter'); }
    if (unstable) gain = 0;                                                                 // пока двигатель чихает, толчки не действуют
    rpm = clamp(rpm + gain, 0, RPM_MAX);
    rpmShown = rpm;
    snd('starter', clamp(rpm / WORK_LO, 0, 1));
    if (rpm >= WORK_LO && !unstable) engineStarted();
    else { paintStatus(); }
  }

  function stepCrank(dt) {
    tapAge += dt;
    rpm -= rpm * DRAG * dt;                                                                 // трение
    if (lastTap !== null && tapAge * 1000 > SLOW_MS) rpm -= IDLE_DECAY * dt;               // давно не было толчка
    instab = Math.max(0, instab - UNSTABLE_DECAY * dt);
    if (!unstable && instab >= UNSTABLE_ON) { unstable = true; snd('sputter'); }
    else if (unstable && instab < UNSTABLE_OFF) unstable = false;
    if (unstable) rpm -= UNSTABLE_DRAG * dt;                                                // чихающий двигатель теряет обороты
    rpm = clamp(rpm, 0, RPM_MAX);
    rpmShown = clamp(rpm + (unstable ? (Math.random() - 0.5) * 260 : (Math.random() - 0.5) * 16), 0, RPM_MAX);   // дрожь стрелки
    timerSec = Math.max(0, timerSec - dt);
    if (rpm >= WORK_LO && !unstable) engineStarted();
    else if (timerSec <= 0) failAttempt();
  }

  function engineStarted() {
    if (phase !== 'crank') return;
    var cb = current && !current.preview ? current.onStarted : null;
    hasStarted = true; unstable = false; instab = 0;
    resetStab();                                                                            // часть 2/2: дальше — стабилизация оборотов
    setPhase('stabilize');
    showMsg('ok', 'okTitle', 'stabSub', 4500);
    snd('engineStart');
    saveNow('generator');
    try { window.dispatchEvent(new CustomEvent('sl:generator-started')); } catch (e) { /* необязательно */ }
    if (cb) { try { cb(); } catch (err) { console.error('[SL.generator] Ошибка onStarted:', err); } }
  }

  function failAttempt() {
    if (phase !== 'crank') return;
    unstable = false; instab = 0;
    setPhase('fail');
    showMsg('fail', 'failTitle', 'failSub');
    snd('stall');
  }

  // ---- Часть 2/2: стабилизация оборотов ----
  function stepStab(dt) {
    stabT += dt;
    var dir = (feedIn.up ? 1 : 0) - (feedIn.down ? 1 : 0);
    if (dir) { feed = clamp(feed + dir * FEED_RATE * dt, 0, 1); paintFeed(); }
    // Возмущения: медленный дрейф и три качки разной частоты; в первые 0,8 с нарастают плавно.
    var k = Math.min(1, stabT / 0.8);
    var dist = k * (700 * Math.sin(stabT * 0.37 + noise[0]) + 300 * Math.sin(stabT * 1.46 + noise[1]) +
                    200 * Math.sin(stabT * 2.33 + noise[2]) + 100 * Math.sin(stabT * 4.8 + noise[3]));   // суммарно не больше ±1300 при запасе хода подачи ±1200
    var target = FEED_LO + feed * (FEED_HI - FEED_LO) + dist;
    rpm = clamp(rpm + (target - rpm) * (1 - Math.exp(-dt / RPM_LAG)), 0, RPM_MAX);
    rpmShown = clamp(rpm + (Math.random() - 0.5) * 28, 0, RPM_MAX);                         // дрожь стрелки (зона проверяется по rpm без дрожи)
    var inZ = rpm >= WORK_LO && rpm <= WORK_HI;
    if (inZ) {
      stab = Math.min(STAB_SECONDS, stab + dt);
      if (stab >= STAB_SECONDS) { zoneIn = true; goOnline(); return; }
    } else if (stab > 0) {                                                                  // вышла из зоны: прогресс сбрасывается
      stab = 0;
      showMsg('warn', 'wOut', null, 1600);
      snd('deny');
    }
    zoneIn = inZ;
  }

  // ---- Часть 2/2: работа 120 секунд, автоотключение ----
  function goOnline() {
    if (phase !== 'stabilize') return;
    onlineAt = Date.now();
    stab = STAB_SECONDS; zoneIn = true; feedIn.up = feedIn.down = false;
    setPhase('running');
    showMsg('ok', 'onlineTitle', 'onlineSub', 5000);
    snd('engine', true);
    saveNow('generator');
    try { window.dispatchEvent(new CustomEvent('sl:generator-online')); } catch (e) { /* необязательно */ }
    paintHud();
  }

  // Электропитание станции: пока единственный потребитель — рубильник Центрального поста (SL.powerSwitch).
  function cutPower() {
    var PS = S.powerSwitch;
    if (PS && typeof PS.isOn === 'function' && PS.isOn() && typeof PS.set === 'function') PS.set(false);
    snd('powerDown');
  }
  function toast(key) {
    try { if (S.interact && typeof S.interact.say === 'function') S.interact.say({ ru: TXT.ru[key], en: TXT.en[key] }, 4200); } catch (e) { /* сообщение необязательно */ }
  }

  // Время вышло: генератор выключается, звук прекращается, питание отключается, процедура начинается заново.
  function shutdown() {
    if (!onlineAt) return;
    onlineAt = 0; hasStarted = false; startDown = false;
    sw.valve = sw.power = sw.ignition = false;
    if (!isOpen) swPos.valve = swPos.power = swPos.ignition = 0;                            // при открытом пульте рычаги вернутся с анимацией
    resetStab(); instab = 0; unstable = false; lastTap = null; rhythm = 'idle'; timerSec = TRIAL_SECONDS;
    snd('engine', false);
    cutPower();
    phase = 'prep';
    emitPhase();
    if (isOpen) showMsg('fail', 'offTitle', 'offSub', 6000);
    else { rpm = 0; rpmShown = 0; rpmDrawn = -1; toast('toastOff'); }
    saveNow('generator');
    try { window.dispatchEvent(new CustomEvent('sl:generator-off', { detail: { reason: 'timeout' } })); } catch (e) { /* необязательно */ }
    if (ui) paintAll();
    paintHud();
  }

  // Бейдж с оставшимся временем на экране игры (под рюкзаком); пока открыт пульт, время видно на его табло.
  function paintHud() {
    var show = !!onlineAt && running() && !isOpen;
    if (!hud) {
      if (!show || !document.body) return;
      hud = el('div', 'sl-gn-hud'); hud.setAttribute('aria-hidden', 'true');
      hud.appendChild(el('i', 'sl-gn-hud__lamp'));
      hudName = el('span', 'sl-gn-hud__n'); hudVal = el('span', 'sl-gn-hud__v');
      hud.appendChild(hudName); hud.appendChild(hudVal);
      document.body.appendChild(hud);
    }
    hud.classList.toggle('is-on', show);
    if (!show) return;
    var left = remaining();
    setText(hudName, T().hudName);
    setText(hudVal, fmtTime(left));
    hud.classList.toggle('is-low', left <= 10);
  }

  // Фоновая проверка: работает при закрытом пульте, на паузе и при переходах между комнатами (время — по часам, не по кадрам).
  function tick() {
    if (!running()) { snd('engine', false); paintHud(); return; }
    if (pendingCut) {                                                                       // время вышло, пока игра была закрыта
      pendingCut = false;
      cutPower();
      toast('toastOff');
      saveNow('generator');
    }
    if (onlineAt && !isPreview() && remaining() <= 0) shutdown();
    snd('engine', !!onlineAt);                                                              // идемпотентно: поднимает звук после первого касания и после загрузки
    paintHud();
  }

  // ---- Цикл кадров: анимация рычагов, обороты, таймер ----
  function update(dt) {
    var i, id, target;
    for (i = 0; i < ORDER.length; i++) {
      id = ORDER[i]; target = sw[id] ? 1 : 0;
      if (swPos[id] !== target) {
        var d = dt > 0 ? dt / 0.16 : 1;                                                    // ход рычага ≈ 0,16 с
        swPos[id] = swPos[id] < target ? Math.min(target, swPos[id] + d) : Math.max(target, swPos[id] - d);
        paintSwitch(id);
      }
    }
    if (phase === 'crank') stepCrank(dt);
    else if (phase === 'stabilize') stepStab(dt);
    else if (phase === 'fail') { rpm = Math.max(0, rpm - 1600 * dt); rpmShown = rpm; }     // двигатель глохнет: стрелка падает
    else if (phase === 'running') {
      rpm += clamp(IDLE_RPM - rpm, -1500 * dt, 1500 * dt);                                 // выход на холостые
      rpmShown = rpm + Math.sin(performance.now() / 85) * 18;                              // лёгкая вибрация стрелки
    } else { rpm = Math.max(0, rpm - 1600 * dt); rpmShown = rpm; }                          // prep / ready: остановленный двигатель (после автоотключения стрелка падает)
    paintRpm();
    paintTimer();
    paintStatus();
  }
  function frame(t) {
    raf = 0;
    if (!isOpen) return;
    var dt = lastT ? Math.min(0.05, Math.max(0, (t - lastT) / 1000)) : 0;                 // свёрнутое приложение время попытки не тратит
    lastT = t;
    update(dt);
    if (isOpen && !raf) raf = requestAnimationFrame(frame);
  }
  function startLoop() { lastT = 0; if (!raf) raf = requestAnimationFrame(frame); }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; lastT = 0; }

  function sync() {
    var run = running(), pau = run && paused(), was = isOpen;
    if (isOpen && !(current && current.preview) && !(run && pau)) {                       // игру остановили или возобновили снаружи
      isOpen = false; current = null; stopLoop(); abortAttempt();
    }
    if (!run && !isOpen && (hasStarted || phase !== 'prep' || stepsDone() > 0)) fullReset();   // игра остановлена: новая партия — генератор снова холодный
    tryRegisterSave();
    if (!ui) return;
    ui.root.classList.toggle('is-on', isOpen);
    ui.root.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    document.body.classList.toggle('sl-gn-open', isOpen);
    if (!isOpen) { var a = document.activeElement; if (a && ui.root.contains(a)) a.blur(); }
    if (was && !isOpen) emit(false);
    paintHud();
  }

  // Приложение свернули посреди попытки: попытка отменяется (рычаги остаются), время не тратится.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'hidden' || !isOpen || (phase !== 'crank' && phase !== 'stabilize')) return;
    abortAttempt();
    showMsg('warn', 'wAbort', null, 2200);
  });

  var api = {
    open: function (opts) {
      if (isOpen) return false;
      var preview = !!(opts && opts.preview);
      if (!preview && (!running() || paused())) return false;
      if (!ui && !build()) return false;
      current = { preview: preview, onStarted: opts && typeof opts.onStarted === 'function' ? opts.onStarted : null };
      isOpen = true;                                          // до pause(): sync внутри pause() покажет экран
      if (!preview) {
        var ok = game().pause();
        if (ok === false) { isOpen = false; current = null; return false; }
        if (phase === 'crank' || phase === 'fail') abortAttempt(); else resetAttempt();   // каждое открытие — новая попытка; рычаги и «запущен» сохраняются
        ORDER.forEach(function (id) { swPos[id] = sw[id] ? 1 : 0; });
      } else {
        fullReset();                                          // предпросмотр: чистый пульт, ничего не сохраняется
      }
      render();
      sync();
      startLoop();
      emit(true);
      return true;
    },
    close: function () {
      if (!isOpen) return false;
      var wasPreview = !!(current && current.preview);
      isOpen = false; current = null;
      stopLoop();
      startDown = false;
      if (wasPreview) fullReset(); else abortAttempt();
      if (!wasPreview && running() && paused()) game().resume();
      sync();
      emit(false);
      return true;
    },
    isOpen: function () { return isOpen; },

    // Действие игрока над рычагом: проверка порядка «клапан → питание → зажигание».
    pressSwitch: function (id) {
      if (!isOpen || ORDER.indexOf(id) < 0) return false;
      var e = ui && ui.sw[id];
      if (sw[id]) {                                           // уже выполнено: рычаг зафиксирован, остальное не сбрасывается
        snd('click');
        showMsg('info', phase === 'running' ? 'wRunning' : 'wDone', null, 1800);
        return false;
      }
      var need = nextStep();
      if (id !== need) {                                      // неверный порядок: предупреждение, ничего не сбрасывается
        snd('deny');
        showMsg('warn', need === 'valve' ? 'wValve' : 'wPower', null, 2400);
        if (e) pulse(e.btn, 'is-deny');
        return false;
      }
      sw[id] = true;
      snd('toggle', true);
      if (e) { pulse(e.btn, 'is-flip'); startLoop(); paintSwitch(id); }
      emitControl(id, true);
      if (allDone()) { setPhase('ready'); showMsg('ok', 'readyTitle', 'readySub', 3000); }
      else { hideMsg(); paintStatus(); }
      saveNow('generator');
      return true;
    },

    // Касание кнопки запуска: заблокирована — предупреждение; готова — начинает попытку; во время попытки — толчок стартёра.
    pressStart: function () {
      if (!isOpen) return false;
      if (phase === 'running') { snd('click'); showMsg('info', 'wRunning', null, 1800); return false; }
      if (phase === 'stabilize') { snd('click'); showMsg('info', 'wStab', null, 1800); return false; }
      if (phase === 'prep') {
        snd('deny');
        showMsg('warn', 'wLocked', null, 2400);
        if (ui) pulse(ui.startBtn, 'is-deny');
        return false;
      }
      var now = performance.now();
      if (phase === 'ready' || phase === 'fail') beginAttempt();
      crankTap(now);
      return true;
    },

    phase: function () { return phase; },
    isStarted: function () { return hasStarted; },
    isOnline: function () { return !!onlineAt; },
    isPowered: function () { return !!onlineAt; },
    remaining: remaining,
    // Подача топлива при стабилизации: удержание «больше» / «меньше». true, если ввод принят.
    setFeedInput: function (dir, on) {
      if (dir !== 'up' && dir !== 'down') return false;
      on = !!on;
      if (on && (!isOpen || phase !== 'stabilize')) return false;
      feedIn[dir] = on;
      if (on) snd('click');
      return true;
    },
    setFuel: function (v) { if (isFinite(v)) { fuel = clamp(v, 0, 1); paintFuel(); } },
    setRpm: function (v) { if (isFinite(v)) { rpm = clamp(v, 0, RPM_MAX); rpmShown = rpm; paintRpm(true); } },
    setTimer: function (s) { if (isFinite(s)) { timerSec = clamp(s, 0, TRIAL_SECONDS); paintTimer(); } },
    // «Сырая» установка рычага без проверки порядка (предпросмотр, тесты). Из игры рычаги переключает pressSwitch().
    setSwitch: function (id, on, fromUser) {
      if (SWITCHES.indexOf(id) < 0) return false;
      on = !!on;
      if (sw[id] === on) return false;
      sw[id] = on;
      swPos[id] = on ? 1 : 0;
      paintSwitch(id);
      if (phase === 'prep' || phase === 'ready') setPhase(allDone() ? 'ready' : 'prep'); else paintStatus();
      if (fromUser) emitControl(id, on);
      return true;
    },
    setStartPressed: function (b, fromUser) {
      b = !!b;
      if (startDown === b) return false;
      startDown = b;
      paintStart();
      if (fromUser) emitControl('start', b);
      return true;
    },
    layout: function () {
      return {
        rpmMax: RPM_MAX, redline: REDLINE, workZone: [WORK_LO, WORK_HI], trialSeconds: TRIAL_SECONDS, stabSeconds: STAB_SECONDS, runSeconds: RUN_SECONDS,
        switches: SWITCHES.slice(), order: ORDER.slice(), rhythm: { fastMs: FAST_MS, goodMaxMs: GOOD_MAX_MS, slowMs: SLOW_MS }
      };
    },
    state: function () {
      return {
        open: isOpen, fuel: fuel, rpm: rpm, timer: timerSec,
        switches: { valve: sw.valve, power: sw.power, ignition: sw.ignition }, startPressed: startDown,
        phase: phase, started: hasStarted, locked: startLocked(), unstable: unstable, rhythm: rhythm, step: nextStep(),
        online: !!onlineAt, remaining: remaining(), onlineAt: onlineAt, stab: stab, feed: feed
      };
    },
    sync: sync,
    render: render
  };

  // ---- Открытие через систему взаимодействия: объект на препятствии «generator» ----
  function registerInteraction() {
    var I = S.interact, W = S.world;
    if (!I || typeof I.register !== 'function' || !W || !W.obstacles) return false;
    var r = null, i;
    for (i = 0; i < W.obstacles.length; i++) if (W.obstacles[i].id === 'generator') { r = W.obstacles[i]; break; }
    if (!r) return false;
    if (typeof I.unregister === 'function') I.unregister('demo-generator');    // временная заглушка «Осмотреть генератор» заменена настоящим объектом
    return I.register({
      id: 'generator-console',
      type: 'switch',
      x: r.x, y: r.y, w: r.w, h: r.h,
      label: { ru: 'Открыть пульт генератора', en: 'Open generator console' },
      onInteract: function () { return api.open(); }
    });
  }

  // Клавиатура (компьютер): Escape закрывает пульт до menu.js (тот при этом паузу не переключает).
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !isOpen || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    api.close();
  }, true);

  // Клавиатура (компьютер): стрелки вверх / вниз (или W / S) — подача топлива при стабилизации.
  function feedKey(e, on) {
    var d = e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' ? 'up' : (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S' ? 'down' : null);
    if (!d || !isOpen || (on && phase !== 'stabilize')) return;
    e.preventDefault();
    if (!e.repeat || !on) api.setFeedInput(d, on);
  }
  window.addEventListener('keydown', function (e) { feedKey(e, true); }, true);
  window.addEventListener('keyup', function (e) { feedKey(e, false); }, true);

  S.generator = api;
  tickTimer = setInterval(tick, TICK_MS);
  tryRegisterSave();                       // секция сохранения подключается сразу: SL.save.apply() вызывается до старта игры
  registerInteraction();
  if (window.console && console.info) console.info('[SL] интерфейс пульта генератора загружен');
})(window.SL = window.SL || {});
