import {
  rowsEl, colsEl,
  showGridEl, squareEl, showIdxEl
} from './dom.js';
import { update }                from './controls.js';
import { syncURL, pastel }               from './helpers.js';

//define a color palette
export const PALETTE = Array.from({length:40}, (_,i) => pastel(i));

export const state = {

    //aesthetic parameters
    showGrid: showGridEl.checked,
    square: squareEl.checked,
    showIdx: showIdxEl.checked,

    //fundamental canvas parameters
    rows: +rowsEl.value,
    cols: +colsEl.value,
    rects: [],
    aliases: [],
    pool : [...PALETTE],
    colours : [],
    mode: 'idle',
    active: -1,
    
    //monitor parameters for user actions
    start: null,
    hover: null,
    past: [],
    future: [],
    aspect: null,
    cursorPos: { x: 0, y: 0 },
    focus : null, 
    stickyFocus : null,
    focusSource : null,
    prevFocus : null,
    labelMode : 'alpha',
    modalOpen: false,
    base: null,
    baseAll: null,
    grab: null,
    cloneFrom: null,
    cloneBase: null,

    //keyboard modifier keys
    shiftDown: false,
    altDown: false,
    ctrlDown: false,
    cmdDown: false,
    optDown: false,

    modDown: false,
    pwrDown: false,
    invDown: false,
  
    modLatch:false,
    pwrLatch:false,
    invLatch:false,

    modActive:false,
    pwrActive:false,
    invActive:false,

    //initial canvas welcome message
    hasEverHadRect: false,
    welcomeAlpha: 1,
    welcomeFading: false
};

/* ---------- history ---------- */
/* The undoable part of the state, as text. Edits that only learn whether they changed anything
   after mutating take it first and hand it to history(). */
export const snapshot = () => JSON.stringify({
    rows: state.rows,
    cols: state.cols,
    rects: state.rects,
    aliases : state.aliases,
    colours: state.colours,
    pool: state.pool
});

/* Record the state before an edit (by default the current state, so call it before mutating). */
export const history = (before = snapshot()) => {
    state.past.push(before);
    if (state.past.length > 100) state.past.shift();
    state.future.length = 0;
};

export const applySnap = snap => {
    const o = JSON.parse(snap);
    Object.assign(state, {
        rows: o.rows,
        cols: o.cols,
        rects: o.rects,
        aliases : o.aliases,
        colours: o.colours,
        pool : o.pool
    });
    rowsEl.value = o.rows;
    colsEl.value = o.cols;
    update();
    syncURL();
};