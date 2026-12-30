// Render the studio's actual layers once at build time. Hover playback needs no WebGL.
import { openPage } from '../browser.mjs';
import { art, num, simplifyPath } from '../svg.mjs';
import { submit } from '../../../name-tags/core/index.js';
import { CORNERS_STYLE } from '../../../name-tags/presets.js';

const SIDE = 8;
const SIZE = 288;
const period = 6;

async function sculpture() {
  const { page, close } = await openPage('lasercutter/logo/');
  try {
    return await page.evaluate(
      ({ side, size }) => {
        const { LogoWorkshop, RP3D } = /** @type {any} */ (window);
        LogoWorkshop.setView('exploded');
        const { meshes } = LogoWorkshop.getScene();
        const c = document.createElement('canvas');
        c.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px`;
        document.body.append(c);
        const viewer = RP3D.create(c, { background: [0, 0, 0, 0], ground: false, pixelRatio: 1 });
        viewer.setScene(meshes);
        const sheet = document.createElement('canvas');
        sheet.width = sheet.height = side * size;
        const ctx = sheet.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        for (let i = 0; i < side * side; i++) {
          const t = (1 - Math.cos((Math.PI * i) / (side * side - 1))) / 2;
          viewer.setOffsets(Object.fromEntries(meshes.map((m) => [m.id, (m.offset || [0, 0, 0]).map((x) => x * t)])));
          viewer.setState({
            target: [0, 94 - 6 * t, 0],
            yaw: -0.39 - 0.68 * t,
            pitch: 0.22 + 0.09 * t,
            distance: 415 + 125 * t,
            orthographic: false,
          });
          viewer.render();
          ctx.drawImage(c, (i % side) * size, Math.floor(i / side) * size, size, size);
        }
        viewer.destroy();
        return sheet.toDataURL('image/webp', 0.89);
      },
      { side: SIDE, size: SIZE },
    );
  } finally {
    await close();
  }
}

function nameTag() {
  const tray = {
    name: 'preview',
    page_in: [2.5, 1.4],
    cell_in: [2.5, 1.4],
    grid: [1, 1],
    first_center_in: [1.25, 0.7],
    spacing_in: [0, 0],
  };
  const { sheets } = submit({
    names: ['Ada Lovelace'],
    style: CORNERS_STYLE,
    decoration: 'corners',
    corners: { style: 'rails' },
    tray,
  });
  const engraving = [...sheets[0].svg.matchAll(/<path [^>]*fill="#000000"[^>]*? d="([^"]+)"/g)]
    .map(([, d]) => simplifyPath(d, (x, y) => [x, y], 0.08))
    .join('');
  if (!engraving) throw new Error('Missing corner tag');
  return `<svg class="lc-tag" x="288" width="302" height="288" viewBox="-5 -5 250 149">
    <defs><clipPath id="lasercutter-etch"><rect class="lc-reveal" width="240" height="135"/></clipPath></defs>
    <rect width="240" height="134" rx="12" y="5" fill="#976543"/>
    <rect width="240" height="134" rx="12" fill="#ebc28f"/>
    <path d="${engraving}" fill="#4c2a1d" fill-rule="evenodd" clip-path="url(#lasercutter-etch)"/>
    <path class="lc-laser" d="M0 5v124" stroke="#fff9d8" stroke-width="4" opacity="0"/>
  </svg>`;
}

export async function build() {
  const tag = nameTag();
  const atlas = await sculpture();
  const steps = 2 * (SIDE * SIDE - 1);
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const f = Math.min(i, steps - i);
    return `${num((i * 100) / steps, 4)}%{transform:translate(${-(f % SIDE) * SIZE}px,${-Math.floor(f / SIDE) * SIZE}px)}`;
  });
  return art({
    name: 'lasercutter',
    width: 600,
    height: 288,
    period,
    body: `<svg class="lc-model" width="288" height="288" overflow="hidden" viewBox="0 0 ${SIZE} ${SIZE}">
      <defs><clipPath id="lasercutter-frame"><rect width="${SIZE}" height="${SIZE}"/></clipPath></defs>
      <g clip-path="url(#lasercutter-frame)"><image width="${SIZE * SIDE}" height="${SIZE * SIDE}" href="${atlas}"/></g>
    </svg>${tag}`,
    loop: `& .lc-model image {animation:lasercutter-assembly ${period}s step-end infinite}
@keyframes lasercutter-assembly {${frames.join('')}}
& .lc-reveal {animation:lasercutter-reveal ${period}s ease-in-out infinite}
& .lc-laser {animation:lasercutter-laser ${period}s ease-in-out infinite}
@keyframes lasercutter-reveal {0%,12%,78%,100%{transform:scaleX(1)} 30%,36%{transform:scaleX(0)}}
@keyframes lasercutter-laser {0%,30%{opacity:0} 36%{transform:translateX(0);opacity:1}78%{transform:translateX(240px);opacity:1}79%,100%{transform:translateX(240px);opacity:0}}`,
  });
}
