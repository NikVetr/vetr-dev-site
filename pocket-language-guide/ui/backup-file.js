// Full backups and named cards each have a versioned reader. Only offer the
// exact UTF-8 bytes that the corresponding reader accepts.
import { MAX_PACKAGE_BYTES } from '../core/personal.js';
import { el } from './board-menu.js';
import { t } from './i18n.js';

/** @param {HTMLElement} status */
function tooLarge(status) {
  status.classList.add('speaker-refused');
  status.textContent = t('personal.tooLarge', { limit: String(MAX_PACKAGE_BYTES / 1024) });
}

/** @param {HTMLElement} status @param {unknown} error */
export function reportFailure(status, error) {
  status.classList.add('speaker-refused');
  status.replaceChildren(t('common.somethingWrong'), ' ',
    el('span', { lang: 'en', dir: 'ltr', text: error instanceof Error ? error.message : String(error) }));
}

/** Check the size before asking a phone to read the entire file.
 * @param {File} file @param {HTMLElement} status */
export async function readCopyFile(file, status) {
  if (file.size > MAX_PACKAGE_BYTES) return tooLarge(status);
  try { return await file.text(); }
  catch (error) { reportFailure(status, error); }
}

/** @param {unknown} data @param {string} name
 * @param {(text:string) => {ok:true} | {ok:false, problems:string[]}} read
 * @param {(blob:Blob, name:string) => void} save @param {HTMLElement} status */
export function saveCopyFile(data, name, read, save, status) {
  const text = JSON.stringify(data);
  const blob = new Blob([text], { type: 'application/json' });
  if (blob.size > MAX_PACKAGE_BYTES) return tooLarge(status);
  const checked = read(text);
  if (!checked.ok) {
    status.classList.add('speaker-refused');
    status.replaceChildren(t('personal.invalidCopy'), ' ',
      el('span', { lang: 'en', dir: 'ltr', text: checked.problems.join('; ') }));
    return;
  }
  status.classList.remove('speaker-refused');
  status.textContent = '';
  save(blob, name);
}
