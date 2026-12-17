// A Web Awesome dialog in place of window.confirm(): askConfirm(text, {ok}) resolves to true or false.
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import '@awesome.me/webawesome/dist/components/button/button.js';
import { esc } from './util.js';

export function askConfirm(text, { title = 'Are you sure?', ok = 'OK', danger = true } = {}) {
  return new Promise(resolve => {
    const d = document.createElement('wa-dialog');
    d.label = title;
    d.innerHTML = `<p style="margin:0">${esc(text)}</p>
      <wa-button slot="footer" appearance="plain" data-a="no">Cancel</wa-button>
      <wa-button slot="footer" variant="${danger ? 'danger' : 'brand'}" data-a="yes">${esc(ok)}</wa-button>`;
    // answer at once (not after the closing animation); Escape, the close button or a click outside count as Cancel
    let answered = false;
    const answer = yes => { if (answered) return; answered = true; resolve(yes); };
    d.addEventListener('click', e => {
      const b = e.target.closest('wa-button[data-a]');
      if (!b) return;
      answer(b.dataset.a === 'yes');
      d.open = false;
    });
    d.addEventListener('wa-hide', e => { if (e.target === d) answer(false); });
    d.addEventListener('wa-after-hide', e => { if (e.target === d) d.remove(); });
    document.body.append(d);
    requestAnimationFrame(() => { d.open = true; });
  });
}
