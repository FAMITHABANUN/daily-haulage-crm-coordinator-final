import { $, E, activeUsers, refreshAll } from './api.js';

export function toast(message, kind = 'ok') {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

let onAfterSave = () => {};
let refreshFn = refreshAll;
export function setRenderCallback(fn) {
  onAfterSave = fn;
}
export function setRefreshCallback(fn) {
  refreshFn = fn;
}

export function dlg(html, onSave, onDelete = null, opts = {}) {
  const dialog = $('#dlg');
  const form = $('#frm');
  dialog.className = opts.wide ? 'wide' : '';

  form.innerHTML =
    html +
    `<p class="err" id="err" style="margin:10px 0 0"></p>
     <div class="bar" style="margin:14px 0 0">
       ${onSave ? `<button class="btn pri" type="submit">${E(opts.saveLabel || 'Save')}</button>` : ''}
       <button type="button" class="btn" id="cn">${onSave ? 'Cancel' : 'Close'}</button>
       <span style="flex:1"></span>
       ${onDelete ? '<button type="button" class="btn del" id="del">Delete</button>' : ''}
     </div>`;

  dialog.showModal();
  $('#cn').onclick = () => dialog.close();

  if (onSave) {
    form.onsubmit = async e => {
      e.preventDefault();
      const err = $('#err');
      err.textContent = '';
      try {
        const data = Object.fromEntries(new FormData(form));
        await onSave(data, form);
        dialog.close();
        if (!opts.skipRefresh) {
          await refreshFn();
          onAfterSave();
        }
        if (opts.successMessage) toast(opts.successMessage);
      } catch (ex) {
        err.textContent = ex.message || 'Failed to save';
      }
    };
  } else {
    form.onsubmit = e => {
      e.preventDefault();
      dialog.close();
    };
  }

  if (onDelete) {
    const btn = $('#del');
    btn.onclick = async () => {
      if (!btn.dataset.armed) {
        btn.dataset.armed = '1';
        btn.textContent = 'Click again to confirm delete';
        return;
      }
      try {
        await onDelete();
        dialog.close();
        await refreshFn();
        onAfterSave();
        toast('Deleted', 'ok');
      } catch (ex) {
        $('#err').textContent = ex.message || 'Delete failed';
      }
    };
  }

  if (opts.onMount) opts.onMount(form, dialog);
}

export async function downloadElementPdf(element, filename = 'Daily-Haulage-Document.pdf') {
  if (!window.html2pdf) {
    toast('PDF library unavailable; use Print and choose Save as PDF.', 'bad');
    return false;
  }
  const safeName = String(filename || 'Daily-Haulage-Document.pdf').replace(/[^\w.-]+/g, '-');
  const opt = {
    margin: [8, 8, 8, 8],
    filename: safeName.endsWith('.pdf') ? safeName : safeName + '.pdf',
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      scrollX: 0,
      scrollY: 0,
    },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] },
  };
  await window.html2pdf().set(opt).from(element).save();
  toast('PDF downloaded: ' + opt.filename);
  return true;
}

export function showPrintModal(title, sheetHtml, filename = 'Daily-Haulage-Document.pdf') {
  dlg(
    `<div class="bar" style="margin-bottom:10px">
       <h2 style="margin:0">${E(title)}</h2>
       <span style="flex:1"></span>
       <button type="button" class="btn pri" id="dlPdfBtn">Download PDF</button>
       <button type="button" class="btn" id="printNowBtn">Print</button>
     </div>
     <div id="print-area" class="dh-paper">${sheetHtml}</div>`,
    null,
    null,
    {
      wide: true,
      skipRefresh: true,
      onMount: form => {
        form.querySelector('#printNowBtn').onclick = () => window.print();
        const dlBtn = form.querySelector('#dlPdfBtn');
        dlBtn.onclick = async () => {
          dlBtn.disabled = true;
          dlBtn.textContent = 'Preparing PDF...';
          try {
            await downloadElementPdf(form.querySelector('#print-area'), filename);
          } catch (ex) {
            toast(ex.message || 'Could not generate PDF; use Print -> Save as PDF', 'bad');
          } finally {
            dlBtn.disabled = false;
            dlBtn.textContent = 'Download PDF';
          }
        };
      },
    }
  );
}

export function openDrawer(title, subtitle, html, onMount = null) {
  $('#drawerTitle').textContent = title;
  $('#drawerSub').textContent = subtitle || '';
  const body = $('#drawerBody');
  body.innerHTML = html;
  $('#drawerHost').hidden = false;
  if (onMount) onMount(body);
}

export function closeDrawer() {
  $('#drawerHost').hidden = true;
  $('#drawerBody').innerHTML = '';
}

export const opt = (items, selected) =>
  items
    .map(item => {
      const val = typeof item === 'object' ? item.value : item;
      const lbl = typeof item === 'object' ? item.label : item;
      return `<option value="${E(val)}" ${String(val) === String(selected ?? '') ? 'selected' : ''}>${E(lbl)}</option>`;
    })
    .join('');

export const fld = (name, label, value = '', type = 'text', cls = '', extra = '') =>
  `<label class="${cls}">${label}<input name="${name}" type="${type}" value="${E(value)}" ${extra}></label>`;

export const sel = (name, label, items, selected, cls = '', includeEmpty = '') =>
  `<label class="${cls}">${label}<select name="${name}">${includeEmpty ? `<option value="">${E(includeEmpty)}</option>` : ''}${opt(items, selected)}</select></label>`;

export const userSel = (name, selected, label = 'Assigned to', cls = '') =>
  `<label class="${cls}">${label}<select name="${name}"><option value="">Unassigned</option>${activeUsers()
    .map(u => `<option value="${u.id}" ${u.id == selected ? 'selected' : ''}>${E(u.name)}</option>`)
    .join('')}</select></label>`;

