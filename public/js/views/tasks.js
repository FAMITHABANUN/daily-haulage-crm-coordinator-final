import { $, E, S, api, today, addd, isA, userName, statusClass, refreshAll } from '../api.js';
import { dlg, opt, fld, sel, userSel, toast } from '../ui.js';

let fStatus = '';

export function renderTasks(afterChange) {
  const t = today();
  const rows = S.tasks.filter(x => !fStatus || x.status === fStatus);

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Tasks &amp; Follow-up Actions</h1>
        <p class="sub">${isA() ? 'Assign and monitor operational & sales tasks across the team.' : 'Tasks assigned to you. Update status as you complete them.'}</p>
      </div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addTaskBtn">+ New Task</button>
      <select id="tfs"><option value="">All statuses</option>${opt(['Pending', 'In progress', 'Done'], fStatus)}</select>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Task</th>
            <th>Priority</th>
            <th>Assigned To</th>
            <th>Due Date</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(x => `
              <tr>
                <td><b>${E(x.title)}</b>${x.notes ? `<small>${E(x.notes)}</small>` : ''}</td>
                <td><span class="tag ${statusClass(x.priority || 'Normal')}">${E(x.priority || 'Normal')}</span></td>
                <td>${E(userName(x.user_id))}</td>
                <td class="${x.status !== 'Done' && x.due && x.due < t ? 'late' : ''}">${E(x.due || '-')}</td>
                <td><span class="tag ${statusClass(x.status)}">${E(x.status)}</span></td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    ${x.status !== 'Done' ? `<button class="btn sm ok" data-task-done="${x.id}">Mark Done</button>` : ''}
                    <button class="btn sm" data-task-edit="${x.id}">${isA() ? 'Edit' : 'Update'}</button>
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="6" class="empty">No tasks yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#addTaskBtn').onclick = () => editTask();
  $('#tfs').onchange = e => { fStatus = e.target.value; renderTasks(afterChange); };

  $('#m').querySelectorAll('[data-task-edit]').forEach(el => {
    el.onclick = () => editTask(Number(el.dataset.taskEdit));
  });
  $('#m').querySelectorAll('[data-task-done]').forEach(el => {
    el.onclick = async () => {
      await api('PUT', '/tasks/' + el.dataset.taskDone, { status: 'Done' });
      await refreshAll();
      toast('Task marked Done');
      if (afterChange) afterChange();
    };
  });
}

export function editTask(id = null) {
  const x = S.tasks.find(a => a.id === id) || {
    title: '', user_id: S.me.id, due: addd(1), status: 'Pending', priority: 'Normal', notes: '',
  };

  dlg(
    isA() || !id
      ? `<h2>${id ? 'Edit Task' : 'New Task'}</h2>
         <div class="f">
           ${fld('title', 'Task Title *', x.title, 'text', 'w', 'required')}
           ${isA() ? userSel('user_id', x.user_id, 'Assign To') : ''}
           ${sel('priority', 'Priority', ['Low', 'Normal', 'High', 'Urgent'], x.priority || 'Normal')}
           ${fld('due', 'Due Date', x.due, 'date')}
           ${sel('status', 'Status', ['Pending', 'In progress', 'Done'], x.status)}
           <label class="w">Notes<textarea name="notes" rows="2">${E(x.notes || '')}</textarea></label>
         </div>`
      : `<h2>${E(x.title)}</h2>
         <div class="f">
           ${sel('status', 'Status', ['Pending', 'In progress', 'Done'], x.status, 'w')}
           <label class="w">Notes<textarea name="notes" rows="2">${E(x.notes || '')}</textarea></label>
         </div>`,
    v => (id ? api('PUT', '/tasks/' + id, v) : api('POST', '/tasks', v)),
    isA() && id ? () => api('DELETE', '/tasks/' + id) : null,
    { successMessage: id ? 'Task updated' : 'Task created' }
  );
}

