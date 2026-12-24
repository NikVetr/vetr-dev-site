import { legendList }          from './dom.js';
import { state, history }               from './state.js';
import { commitDelete } from './events.js';
import { norm, col, nameOf }   from './helpers.js';
import { syncURL, colorOf }             from './helpers.js';
import { update }              from './controls.js';
import { repaint }     from './canvas.js';
import { el }          from '../../shared/dom.js';

// A touch drag starts on the number so the rest of the legend stays scrollable.
function moveEntry(from, row, below) {
    let to = row + Number(below);
    if (from < to) to--;
    if (!Number.isInteger(from) || from < 0 || from >= state.rects.length || from === to) return;
    history();
    for (const items of [state.rects, state.aliases, state.colours]) {
        const [entry] = items.splice(from, 1);
        items.splice(to, 0, entry);
    }
    update();
    syncURL();
}

function belowMiddle(row, y) {
    const r = row.getBoundingClientRect();
    return y > r.top + r.height / 2;
}

export function legend() {
    legendList.innerHTML = '';
    state.rects.forEach((R0, i) => {
        const R = norm(R0);
        const li = document.createElement('div');
        
        li.className = 'legend-item';
        li.dataset.idx = String(i); // ← for dbl-click
        li.draggable = true; // enable dragging

        // Names and colours can come from a shared link or an imported file, so they go in
        // as text and a style property, never as markup.
        const swatch = el('div', { class: 'swatch' }, [i + 1]);
        swatch.style.background = colorOf(i);
        const del = el('button', { class: 'del' }, ['×']);
        del.onclick = () => {
            commitDelete(i, { strategy: 'preserve' });
        };
        li.append(
            swatch,
            el('div', { class: 'legend-name' }, [nameOf(i)]),
            el('small', { class: 'dim' }, [`rows ${R.r0+1}:${R.r1}, cols ${R.c0+1}:${R.c1}`]),
            del,
        );

        // Drag events
        li.addEventListener('dragstart', e => {
            e.dataTransfer.setData('text/plain', String(i));
            e.dataTransfer.effectAllowed = 'move';
            li.classList.add('dragging');
        });

        li.addEventListener('dragend', () => {
            li.classList.remove('dragging');
        });

        li.addEventListener('dragover', e => {
            e.preventDefault();                // must keep default cancelled

            // clear any previous hint classes
            li.classList.remove('dragover-above', 'dragover-below');

            li.classList.add(belowMiddle(li, e.clientY) ? 'dragover-below' : 'dragover-above');
        });

        const clearHint = el =>
            el.classList.remove('dragover-above','dragover-below');

        li.addEventListener('dragleave', () => {
            clearHint(li);
        });

        li.addEventListener('drop', e => {
            e.preventDefault();          // we handle the drop ourselves

            clearHint(li);
            const source = legendList.querySelector('.dragging');
            if (source) moveEntry(Number(source.getAttribute('data-idx')), i, belowMiddle(li, e.clientY));
        });

        swatch.addEventListener('pointerdown', e => {
            if (e.pointerType !== 'touch' || !e.isPrimary) return;
            swatch.setPointerCapture(e.pointerId);
            let target;
            const move = event => {
                if (target) clearHint(target);
                target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.legend-item');
                if (target) target.classList.add(belowMiddle(target, event.clientY) ? 'dragover-below' : 'dragover-above');
            };
            const finish = event => {
                swatch.removeEventListener('pointermove', move);
                swatch.removeEventListener('pointerup', finish);
                swatch.removeEventListener('pointercancel', finish);
                if (!target) return;
                clearHint(target);
                if (event.type === 'pointerup') moveEntry(i, Number(target.dataset.idx), belowMiddle(target, event.clientY));
            };
            swatch.addEventListener('pointermove', move);
            swatch.addEventListener('pointerup', finish);
            swatch.addEventListener('pointercancel', finish);
        });

        legendList.append(li);
    });
}

/* helper ─ toggle .focus on rows */
function highlight(idx){
  legendList.querySelectorAll('.legend-item')
            .forEach(el => el.classList.toggle('focus',
                                 +el.dataset.idx === idx));
}

/* pointer enters a legend row */
legendList.addEventListener('pointerover', e => {
  const row = e.target.closest('.legend-item');
  if (!row || row.contains(e.relatedTarget)) return;    // still inside row
  state.focus = +row.dataset.idx;
  highlight(state.focus);
  repaint();
});

/* pointer leaves that row (to anywhere else) */
legendList.addEventListener('pointerout', e => {
  const row = e.target.closest('.legend-item');
  if (!row || row.contains(e.relatedTarget)) return;    // moved within row
  state.focus = null;
  highlight(-1);                                        // clear all
  repaint();
});
