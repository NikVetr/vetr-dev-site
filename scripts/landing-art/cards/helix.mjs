// Two real strips from the editor, cut from opposite ends.
import { submit } from '../../../helix/core/index.js';
import { art, simplifyPath } from '../svg.mjs';

function strip(svg, id, y, colours) {
  const [, width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const k = 304 / Number(width);
  const paths = [...svg.matchAll(/<g [^>]+>(.*?)<\/g>/gs)].map(([, group], i) => {
    const d = [...group.matchAll(/<path d="([^"]+)"/g)]
      .map(([, path]) => simplifyPath(path, (x, y) => [8 + x * k, y * k], 0.06))
      .join('');
    return `<path fill="${colours[i]}" fill-rule="evenodd" d="${d}"/>`;
  });
  if (paths.length !== colours.length) throw new Error('Unexpected strand count');
  return `<g transform="translate(0 ${y - (Number(height) * k) / 2})" clip-path="url(#helix-${id})">${paths.join('')}</g>`;
}

export function build() {
  const dna = submit({ helix: { rotation: 90, turns: 3, frequency: 1.25 } }).svg;
  const braid = submit({ mode: 'braid', braid: { width: 13, twists: 3 } }).svg;
  return art({
    name: 'helix',
    width: 320,
    height: 112,
    period: 6,
    defs: `<clipPath id="helix-dna"><rect class="strand-reveal" width="320" height="64"/></clipPath>
    <clipPath id="helix-braid"><rect class="strand-reveal from-right" width="320" height="64"/></clipPath>`,
    body:
      strip(dna, 'dna', 29, ['var(--art-muted)', '#28958a', '#527bcc']) +
      strip(braid, 'braid', 86, ['#cc654b', '#28958a', '#d49637']),
    loop: `& .strand-reveal{animation:helix-strand 6s ease-in-out infinite}
& .from-right{transform-origin:320px 0; animation-delay:-3s}
@keyframes helix-strand{0%,54%,100%{transform:scaleX(1)} 68%,72%{transform:scaleX(0)}}`,
  });
}
