/* Игровой персонаж: пиксельный спрайт 32×32 (техник в тёмной форме, с рюкзаком).
Рисуется программно через Canvas. Лист: 4 кадра ходьбы × 4 направления.
Использование: SL.playerSprite.draw(ctx, 'down'|'left'|'right'|'up', кадр 0..3, x, y)
При масштабировании у контекста отключить сглаживание (imageSmoothingEnabled = false). */
(function (S) {
'use strict';
const N = 32, FR = 4, ROW = { down: 0, left: 1, right: 2, up: 3 };
const C = {
line: '#07080a', suit: '#262d36', suitHi: '#3a4552', suitLo: '#171c22', strap: '#14171b',
pack: '#51442f', packLo: '#2f281b', skin: '#b98f72', skinLo: '#8d664e', hair: '#16181d',
boot: '#0d0e10', glove: '#2a2f36', stripe: '#b8651f', led: '#46e08f'
};
const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function body(g, dir, i) {                       // dir: down | up | left (right — зеркало left)
const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const s = [0, 1, 0, -1][i], T = 11 + (i % 2 ? 0 : -1), hy = T - 9;   // s — фаза шага, T — верх корпуса
if (dir === 'left') {
const fx = 15 - 3 * s, nx = 14 + 3 * s, ax = 14 - 2 * s;
r(fx, 20, 3, 8, C.suitLo); r(fx - 1, 26, 4, 2, C.boot);                       // дальняя нога
r(nx, 20, 3, 8, C.suit); r(nx - 1, 26, 4, 2, C.boot);                         // ближняя нога
r(19, T + 1, 5, 8, C.pack); r(23, T + 1, 1, 8, C.packLo);                     // рюкзак за спиной
r(12, T, 8, 10, C.suit); r(12, T, 8, 2, C.suitHi); r(12, T + 7, 8, 1, C.suitLo);
r(ax, T + 1, 3, 8, C.suitHi); r(ax, T + 3, 3, 1, C.stripe); r(ax, T + 7, 3, 2, C.glove);
r(12, hy, 9, 5, C.hair); r(11, hy + 4, 5, 5, C.skin); r(16, hy + 4, 5, 5, C.hair);
r(16, hy + 6, 2, 2, C.skinLo); r(12, hy + 6, 1, 1, C.line); r(12, hy + 2, 2, 1, C.led);
g.clearRect(12, hy, 1, 1);
return;
}
const front = dir === 'down', lh = 7 + 2 * s, rh = 7 - 2 * s;
if (front) { r(10, T - 2, 12, 4, C.pack); r(9, T, 1, 7, C.packLo); r(22, T, 1, 7, C.packLo); }  // рюкзак виден за плечами
r(12, 20, 4, lh, C.suitLo); r(12, 20 + lh - 2, 4, 2, C.boot);
r(17, 20, 4, rh, C.suit); r(17, 20 + rh - 2, 4, 2, C.boot);
r(10, T, 12, 10, C.suit); r(10, T, 12, 2, C.suitHi); r(10, T + 7, 12, 1, C.suitLo);
if (front) { r(12, T, 1, 7, C.strap); r(19, T, 1, 7, C.strap); r(15, T + 3, 2, 1, C.led); }  // лямки, индикатор
else {                                                                                        // рюкзак со спины
r(11, T, 10, 10, C.pack); r(11, T + 4, 10, 1, C.packLo); r(13, T + 5, 6, 3, C.packLo);
r(11, T + 9, 10, 1, C.packLo); r(15, T + 2, 2, 1, C.stripe);
}
[[6, -2 * s], [23, 2 * s]].forEach(([x, a]) => {                                              // руки машут навстречу ногам
r(x, T + 1 + a, 3, 8, C.suitHi); r(x, T + 3 + a, 3, 1, C.stripe); r(x, T + 7 + a, 3, 2, C.glove);
});
if (front) {
r(11, hy, 10, 5, C.hair); r(11, hy + 4, 10, 1, C.suitHi); r(12, hy + 5, 8, 4, C.skin);
r(11, hy + 6, 1, 2, C.skinLo); r(20, hy + 6, 1, 2, C.skinLo); r(12, hy + 8, 8, 1, C.skinLo);
r(13, hy + 6, 2, 1, C.line); r(17, hy + 6, 2, 1, C.line); r(15, hy + 2, 2, 1, C.led);
} else { r(11, hy, 10, 9, C.hair); r(13, hy + 1, 6, 1, C.suitHi); r(12, hy + 7, 8, 2, C.skinLo); }
g.clearRect(11, hy, 1, 1); g.clearRect(20, hy, 1, 1);                                         // скруглённая макушка
}

function outline(k) {                            // тёмный контур в 1 px вокруг фигуры
const d = k.getImageData(0, 0, N, N), a = d.data, o = new Uint8ClampedArray(a);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
const i = (y * N + x) * 4;
if (a[i + 3]) continue;
if ((x > 0 && a[i - 1]) || (x < N - 1 && a[i + 7]) || (y > 0 && a[i - N * 4 + 3]) || (y < N - 1 && a[i + N * 4 + 3])) {
o[i] = 7; o[i + 1] = 8; o[i + 2] = 10; o[i + 3] = 255;
}
}
k.putImageData(new ImageData(o, N, N), 0, 0);
}

const sheet = mk(N * FR, N * 4), sg = sheet.getContext('2d');
const tmp = mk(N, N), tg = tmp.getContext('2d', { willReadFrequently: true });
Object.keys(ROW).forEach(dir => {
for (let i = 0; i < FR; i++) {
const x = i * N, y = ROW[dir] * N;
tg.clearRect(0, 0, N, N);
body(tg, dir === 'right' ? 'left' : dir, i);
outline(tg);
sg.fillStyle = 'rgba(0,0,0,.38)';                                        // тень под ногами
sg.fillRect(x + 9, y + 27, 14, 3); sg.fillRect(x + 11, y + 26, 10, 1); sg.fillRect(x + 11, y + 30, 10, 1);
if (dir === 'right') { sg.save(); sg.translate(x + N, y); sg.scale(-1, 1); sg.drawImage(tmp, 0, 0); sg.restore(); }
else sg.drawImage(tmp, x, y);
}
});

S.playerSprite = {
size: N, frames: FR, rows: ROW, sheet,
draw(ctx, dir, frame, x, y) {
ctx.drawImage(sheet, (frame % FR) * N, (ROW[dir] || 0) * N, N, N, Math.round(x), Math.round(y), N, N);
}
};
})(window.SL = window.SL || {});
