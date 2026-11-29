export const norm = ({
    r0,
    c0,
    r1,
    c1
}) => ({
    r0: Math.min(r0, r1),
    c0: Math.min(c0, c1),
    r1: Math.max(r0, r1),
    c1: Math.max(c0, c1)
});

const alpha = n => {           // 0→A, 1→B … 25→Z, 26→AA …
  let s = '';
  do { s = String.fromCharCode(65 + (n % 26)) + s;
       n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
};

export function panelName(state, i) {
  return state.aliases[i] || (state.labelMode === 'alpha' ? alpha(i) : String(i + 1));
}

export const b36 = n => n.toString(36);

export function encodeLayout(state) {
    /* rows.cols|r0c0r1c1;r0c0r1c1;…|alias1,alias2…  (all base-36). A rectangle with a
       coordinate of 36 or more, two base-36 digits, is written with dots: r0.c0.r1.c1. */

    const gridPart =
        b36(state.rows) + '.' + b36(state.cols) +
        ( state.aspect ? '.' + b36(Math.round(state.aspect * 1000)) : '' );

    const rects = state.rects
        .map(r => {
            const n = norm(r);
            const digits = [n.r0, n.c0, n.r1, n.c1].map(b36);
            return digits.join(digits.every(d => d.length === 1) ? '' : '.');
        })
        .join(';');

    const aliases = state.aliases
        .map(encodeURIComponent) // protect spaces, commas…
        .join(',');

    return (
        gridPart + '|' +
        rects + '|' +
        aliases // may be empty
    );
}

const i36 = s => typeof s === 'string' && /^[0-9a-z]+$/.test(s) ? parseInt(s, 36) : NaN;

/* One rectangle of a link: four base-36 digits, or r0.c0.r1.c1 (see encodeLayout). */
function decodeRect(s) {
    const parts = s.includes('.') ? s.split('.') : s.length === 4 ? [...s] : [];
    const [r0, c0, r1, c1] = parts.map(i36);
    return parts.length === 4 && [r0, c0, r1, c1].every(Number.isInteger) ? { r0, c0, r1, c1 } : null;
}

/* The inverse of encodeLayout: { rows, cols, aspect, rects, aliases }, or null when the
   text is not a layout. */
export function decodeLayout(str) {
    const [grid, rectPart = '', aliasPart = ''] = str.split('|');
    const [rowsB36, colsB36, aspectB36] = grid.split('.');
    const rows = i36(rowsB36);
    const cols = i36(colsB36);
    if (!rows || !cols) return null;
    const aspect = aspectB36 ? i36(aspectB36) / 1000 : null;
    const rects = rectPart ? rectPart.split(';').map(decodeRect) : [];
    if (rects.includes(null)) return null;
    const aliases = aliasPart ? aliasPart.split(',').map(decodeURIComponent) : [];
    return { rows, cols, aspect, rects, aliases };
}
