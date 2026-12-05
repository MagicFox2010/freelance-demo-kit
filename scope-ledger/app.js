(function () {
  'use strict';
  const L = window.ScopeLogic;
  const $ = id => document.getElementById(id);
  const storageKey = 'scopeledger.project.v1';
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hours = value => new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(value);
  let project = L.sample();
  let editingId = null;
  let pendingProject = null;
  let lastDeleted = null;
  let storageAvailable = true;
  let startupMessage = '';
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) project = L.parseJSON(saved);
  } catch (_) {
    storageAvailable = false;
    startupMessage = 'The saved project could not be read. The sample is open; load a JSON backup to recover your plan.';
  }
  function announce(message, undo = false) {
    $('notice-text').textContent = message;
    $('undo-button').hidden = !undo;
    $('notice').hidden = false;
  }
  function saveLocal() {
    try { localStorage.setItem(storageKey, JSON.stringify(project)); storageAvailable = true; }
    catch (_) { storageAvailable = false; }
  }
  function commit(next, message) {
    project = L.validateProject(next);
    saveLocal();
    render();
    if (message) announce(message + (storageAvailable ? '' : ' Browser storage is unavailable; save JSON to keep your changes.'));
  }
  function taskFocus(id, checkbox = false) {
    const target = [...$('tasks').querySelectorAll(checkbox ? '.task-check' : '.task-title')].find(el => el.dataset.id === id);
    if (target) target.focus(); else $('add-task').focus();
  }
  function render() {
    const q = L.quote(project);
    $('project-name').textContent = project.name;
    $('project-brief').textContent = project.brief || 'Add a short project brief in settings to keep the purpose clear.';
    $('sample-label').textContent = JSON.stringify(project) === JSON.stringify(L.sample()) ? 'Sample project' : 'Local project';
    $('save-state').textContent = storageAvailable ? 'Saved on this device' : 'Not saved in browser — use Save JSON';
    $('included-count').textContent = q.count + ' of ' + project.tasks.length + ' included';
    document.querySelectorAll('[data-scenario]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scenario === project.scenario)));
    $('scenario-note').textContent = { essential: 'Core work only. Optional tasks stay out of the estimate.', complete: 'Every task is included, with optional work in the total.', custom: 'Your own mix. Select the tasks you want to include.' }[project.scenario];
    $('tasks').innerHTML = project.tasks.length ? project.tasks.map(t => {
      const hasCriteria = t.criteria.length > 0;
      return '<article class="task-row' + (t.included ? '' : ' excluded') + '">' +
        '<input class="task-check" data-id="' + escape(t.id) + '" type="checkbox" ' + (t.included ? 'checked ' : '') + 'aria-label="Include ' + escape(t.title) + '">' +
        '<div class="task-content"><button class="task-title" data-id="' + escape(t.id) + '" aria-label="Edit ' + escape(t.title) + '">' + escape(t.title) + '</button>' +
        '<p class="task-detail">' + escape(hasCriteria ? t.criteria[0] : 'What does done look like? Add a clear acceptance criterion.') + '</p>' +
        '<div class="task-labels"><span class="task-tag' + (hasCriteria ? '' : ' warning') + '">' + (hasCriteria ? t.criteria.length + (t.criteria.length === 1 ? ' criterion' : ' criteria') : 'Needs criteria') + '</span>' +
        (t.optional ? '<span class="task-tag optional">Optional</span>' : '') + '</div></div>' +
        '<span class="task-hours">' + hours(t.hours) + ' h</span><span class="task-cost">' + (t.included ? L.money(L.lineCostMinor(t.hours, project.rate), project.currency) : 'Excluded') + '</span></article>';
    }).join('') : '<div class="empty-tasks"><h3>Start with one clear deliverable</h3><p>Add a task, estimate the effort and define what done means.</p><button class="button primary" id="empty-add">Add first task</button></div>';
    $('add-task').disabled = project.tasks.length >= L.MAX_TASKS;
    $('add-task-footer').disabled = project.tasks.length >= L.MAX_TASKS;
    $('scope-footnote').textContent = project.tasks.length >= L.MAX_TASKS ? 'This project has reached the 100-task limit.' : 'Select a task to edit its acceptance criteria.';
    $('rate-summary').textContent = L.money(Math.round(project.rate * 100), project.currency) + ' / hour';
    $('estimate-lines').innerHTML = q.lines.length ? q.lines.map(line => {
      const task = project.tasks.find(t => t.id === line.id);
      return '<div class="estimate-line"><span>' + escape(task.title) + '</span><span>' + L.money(line.costMinor, project.currency) + '</span></div>';
    }).join('') : '<p class="field-hint">Include a task to build your estimate.</p>';
    $('hours-summary').textContent = hours(q.hours) + ' h';
    $('buffer-summary').textContent = hours(project.buffer) + '%';
    $('base-total').textContent = L.money(q.baseMinor, project.currency);
    $('buffer-total').textContent = L.money(q.bufferMinor, project.currency);
    $('grand-total').textContent = L.money(q.totalMinor, project.currency);
    const review = document.querySelector('.scope-review');
    review.classList.toggle('ready', q.ready);
    $('review-heading').textContent = !q.count ? 'Choose the work to include' : q.gaps.length ? (q.gaps.length === 1 ? 'One detail to clarify' : q.gaps.length + ' details to clarify') : 'The scope has clear boundaries';
    $('review-description').textContent = !q.count ? 'Select one or more tasks. Your estimate updates as the scope takes shape.' : q.gaps.length ? 'Add acceptance criteria to ' + (q.gaps.length === 1 ? 'this task' : 'these tasks') + ' before sharing the scope.' : 'Every included task has acceptance criteria. Review the assumptions together before agreeing the work.';
    $('review-symbol').innerHTML = q.ready ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/></svg>' : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v1"/></svg>';
    $('review-actions').innerHTML = q.gaps.map(t => '<button class="text-button" data-edit="' + escape(t.id) + '">Clarify ' + escape(t.title) + '</button>').join('');
  }
  function numeric(id, label) {
    if ($(id).value.trim() === '') throw new Error(label + ' is required.');
    return Number($(id).value);
  }
  function showError(id, error) { $(id).textContent = error.message; $(id).hidden = false; }
  function openTask(id = null) {
    if (!id && project.tasks.length >= L.MAX_TASKS) { announce('A project can contain up to 100 tasks.'); return; }
    editingId = id;
    const t = project.tasks.find(t => t.id === id);
    $('task-dialog-title').textContent = t ? 'Edit task' : 'Add task';
    $('task-title').value = t ? t.title : '';
    $('task-hours').value = t ? t.hours : 1;
    $('task-optional').checked = t ? t.optional : false;
    $('task-criteria').value = t ? t.criteria.join('\n') : '';
    $('delete-task').hidden = !t;
    $('task-error').hidden = true;
    $('task-dialog').showModal();
    $('task-title').focus();
  }
  function openSettings(focusRate = false) {
    $('project-title-input').value = project.name;
    $('project-brief-input').value = project.brief;
    $('project-rate').value = project.rate;
    $('project-currency').value = project.currency;
    $('project-buffer').value = project.buffer;
    $('settings-error').hidden = true;
    $('settings-dialog').showModal();
    $(focusRate ? 'project-rate' : 'project-title-input').focus();
  }
  function download(content, filename, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function filename(extension) {
    const slug = project.name.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'project';
    return 'scopeledger-' + slug + '.' + extension;
  }
  function confirmReplace(next, title, description) {
    pendingProject = next;
    $('confirm-title').textContent = title;
    $('confirm-description').textContent = description;
    $('confirm-dialog').showModal();
    $('confirm-dialog').querySelector('[data-close]').focus();
  }
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => $(button.dataset.close).close()));
  document.querySelectorAll('[data-scenario]').forEach(button => button.addEventListener('click', () => commit(L.setScenario(project, button.dataset.scenario), button.textContent + ' scope selected.')));
  $('tasks').addEventListener('change', event => {
    if (!event.target.matches('.task-check')) return;
    const id = event.target.dataset.id;
    commit({ ...project, scenario: 'custom', tasks: project.tasks.map(t => t.id === id ? { ...t, included: event.target.checked } : t) }, 'Scope updated. Estimate: ' + L.money(L.quote({ ...project, tasks: project.tasks.map(t => t.id === id ? { ...t, included: event.target.checked } : t) }).totalMinor, project.currency) + '.');
    taskFocus(id, true);
  });
  $('tasks').addEventListener('click', event => {
    const title = event.target.closest('.task-title');
    if (title) openTask(title.dataset.id);
    if (event.target.closest('#empty-add')) openTask();
  });
  $('review-actions').addEventListener('click', event => {
    const button = event.target.closest('[data-edit]');
    if (button) { openTask(button.dataset.edit); $('task-criteria').focus(); }
  });
  $('add-task').addEventListener('click', () => openTask());
  $('add-task-footer').addEventListener('click', () => openTask());
  $('settings-button').addEventListener('click', () => openSettings());
  $('settings-nav').addEventListener('click', () => openSettings());
  $('rates-button').addEventListener('click', () => openSettings(true));
  $('about-button').addEventListener('click', () => $('about-dialog').showModal());
  $('task-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const existing = project.tasks.find(t => t.id === editingId);
      const optional = $('task-optional').checked;
      const task = { id: existing ? existing.id : 'task-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)),
        title: $('task-title').value, hours: numeric('task-hours', 'Estimated hours'), optional,
        included: project.scenario === 'essential' ? !optional : project.scenario === 'complete' ? true : existing ? existing.included : true,
        criteria: $('task-criteria').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) };
      const tasks = existing ? project.tasks.map(t => t.id === task.id ? task : t) : [...project.tasks, task];
      commit({ ...project, tasks }, existing ? 'Task updated.' : 'Task added.');
      $('task-dialog').close(); taskFocus(task.id);
    } catch (error) { showError('task-error', error); }
  });
  $('delete-task').addEventListener('click', () => {
    const index = project.tasks.findIndex(t => t.id === editingId);
    if (index < 0) return;
    lastDeleted = { task: project.tasks[index], index };
    commit({ ...project, tasks: project.tasks.filter(t => t.id !== editingId) });
    $('task-dialog').close(); $('add-task').focus();
    announce('“' + lastDeleted.task.title + '” deleted.', true);
  });
  $('undo-button').addEventListener('click', () => {
    if (!lastDeleted) return;
    if (project.tasks.length >= L.MAX_TASKS) { announce('Remove a task first; this project has reached the 100-task limit.'); return; }
    if (!project.tasks.some(t => t.id === lastDeleted.task.id)) {
      const tasks = [...project.tasks]; tasks.splice(Math.min(lastDeleted.index, tasks.length), 0, lastDeleted.task);
      commit({ ...project, tasks, scenario: 'custom' }, 'Task restored.'); taskFocus(lastDeleted.task.id);
    }
    lastDeleted = null; $('undo-button').hidden = true;
  });
  $('settings-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      commit({ ...project, name: $('project-title-input').value, brief: $('project-brief-input').value,
        rate: numeric('project-rate', 'Hourly rate'), currency: $('project-currency').value, buffer: numeric('project-buffer', 'Scope buffer') }, 'Project settings updated.');
      $('settings-dialog').close();
    } catch (error) { showError('settings-error', error); }
  });
  $('save-button').addEventListener('click', () => {
    download(JSON.stringify(project, null, 2), filename('json'), 'application/json'); announce('Project JSON download started.');
  });
  $('export-button').addEventListener('click', () => {
    download(L.toCSV(project), filename('csv'), 'text/csv;charset=utf-8'); announce('Estimate CSV download started.');
  });
  $('load-button').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 250000) throw new Error('Choose a JSON file smaller than 250 KB.');
      const next = L.parseJSON(await file.text());
      confirmReplace(next, 'Load this project?', '“' + next.name + '” has ' + next.tasks.length + ' tasks. Loading it will replace the current project on this device.');
    } catch (error) { announce(error.message + ' Your current project has not changed.'); }
  });
  $('reset-button').addEventListener('click', () => confirmReplace(L.sample(), 'Reset to the sample?', 'Your current project will be replaced with the illustrative portfolio project.'));
  $('confirm-replace').addEventListener('click', () => {
    if (!pendingProject) return;
    commit(pendingProject, 'Project loaded.'); pendingProject = null; lastDeleted = null;
    $('confirm-dialog').close(); $('main').focus();
  });
  $('confirm-dialog').addEventListener('close', () => { pendingProject = null; });
  $('dismiss-notice').addEventListener('click', () => { $('notice').hidden = true; });
  render();
  if (startupMessage) announce(startupMessage);
  else { saveLocal(); $('save-state').textContent = storageAvailable ? 'Saved on this device' : 'Not saved in browser — use Save JSON'; }
}());
