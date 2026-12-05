/* ScopeLedger domain logic. Browser global + CommonJS, with no dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScopeLogic = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CURRENCIES = ['USD', 'EUR', 'GBP', 'ILS'];
  const MAX_TASKS = 100;
  const MAX_BYTES = 250000;
  const bytes = value => new TextEncoder().encode(value).length;
  function text(value, label, limit, required) {
    if (typeof value !== 'string') throw new Error(label + ' must be text.');
    const clean = value.trim();
    if (required && !clean) throw new Error(label + ' is required.');
    if (clean.length > limit) throw new Error(label + ' must be ' + limit + ' characters or fewer.');
    return clean;
  }
  function number(value, label, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      throw new Error(label + ' must be a number from ' + min + ' to ' + max + '.');
    }
    if (Math.abs(value * 100 - Math.round(value * 100)) > 0.0000001) {
      throw new Error(label + ' can have at most two decimal places.');
    }
    return value;
  }
  function validateProject(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Choose a ScopeLedger project JSON file.');
    if (input.schemaVersion !== 1) throw new Error('This file version is not supported. Use a ScopeLedger version 1 file.');
    if (!CURRENCIES.includes(input.currency)) throw new Error('Currency must be USD, EUR, GBP or ILS.');
    if (!['essential', 'complete', 'custom'].includes(input.scenario)) throw new Error('Unknown scope scenario.');
    if (!Array.isArray(input.tasks) || input.tasks.length > MAX_TASKS) throw new Error('A project can contain up to 100 tasks.');
    const seen = new Set();
    const tasks = input.tasks.map((t, i) => {
      if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error('Task ' + (i + 1) + ' is invalid.');
      const id = text(t.id, 'Task ID', 80, true);
      if (seen.has(id)) throw new Error('Task IDs must be unique.');
      seen.add(id);
      if (typeof t.optional !== 'boolean' || typeof t.included !== 'boolean') throw new Error('Task inclusion must be true or false.');
      if (!Array.isArray(t.criteria) || t.criteria.length > 20) throw new Error('Each task can have up to 20 acceptance criteria.');
      return { id, title: text(t.title, 'Task title', 120, true), hours: number(t.hours, 'Task hours', 0.25, 1000),
        criteria: t.criteria.map(c => text(c, 'Acceptance criterion', 500, true)), optional: t.optional, included: t.included };
    });
    // Preset names must describe their actual inclusion state, including imported files.
    const presetMatches = input.scenario === 'essential' ? tasks.every(t => t.included === !t.optional)
      : input.scenario === 'complete' ? tasks.every(t => t.included) : true;
    const project = { schemaVersion: 1, name: text(input.name, 'Project name', 100, true),
      brief: text(input.brief, 'Project brief', 500, false), currency: input.currency,
      rate: number(input.rate, 'Hourly rate', 0.01, 10000), buffer: number(input.buffer, 'Buffer', 0, 100),
      scenario: presetMatches ? input.scenario : 'custom', tasks };
    // Reserve the limit against the actual pretty-printed export, not JS character count.
    if (bytes(JSON.stringify(project, null, 2)) > MAX_BYTES) {
      throw new Error('The project is larger than 250 KB. Shorten its criteria or split the work into another project.');
    }
    return project;
  }
  function quote(project) {
    const included = project.tasks.filter(t => t.included);
    const hours = included.reduce((sum, t) => sum + Math.round(t.hours * 100), 0) / 100;
    const lines = included.map(t => ({ id: t.id, costMinor: lineCostMinor(t.hours, project.rate) }));
    const baseMinor = lines.reduce((sum, t) => sum + t.costMinor, 0);
    const bufferMinor = Math.floor((baseMinor * Math.round(project.buffer * 100) + 5000) / 10000);
    const gaps = included.filter(t => t.criteria.length === 0);
    return { hours, count: included.length, baseMinor, bufferMinor, totalMinor: baseMinor + bufferMinor,
      lines, gaps, ready: included.length > 0 && gaps.length === 0 };
  }
  function lineCostMinor(hours, rate) {
    // Validated inputs have at most two decimals. Integer arithmetic preserves half-cent ties.
    return Math.floor((Math.round(hours * 100) * Math.round(rate * 100) + 50) / 100);
  }
  function setScenario(project, scenario) {
    if (!['essential', 'complete', 'custom'].includes(scenario)) throw new Error('Unknown scope scenario.');
    return { ...project, scenario, tasks: project.tasks.map(t => ({ ...t,
      included: scenario === 'complete' ? true : scenario === 'essential' ? !t.optional : t.included })) };
  }
  function money(minor, currency) {
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
  }
  function csvCell(value) {
    let s = String(value);
    // Spreadsheet formula injection protection, including whitespace/control prefixes.
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function toCSV(project) {
    const q = quote(project);
    const rows = [['Project', 'Scenario', 'Task', 'Included', 'Optional', 'Hours', 'Rate', 'Currency', 'Task estimate', 'Acceptance criteria']];
    project.tasks.forEach(t => rows.push([project.name, project.scenario, t.title, t.included ? 'Yes' : 'No', t.optional ? 'Yes' : 'No', t.hours, project.rate, project.currency,
      t.included ? (lineCostMinor(t.hours, project.rate) / 100).toFixed(2) : '0.00', t.criteria.join('\n')]));
    rows.push([], ['Included hours', q.hours], ['Base estimate', (q.baseMinor / 100).toFixed(2), project.currency],
      ['Buffer percent', project.buffer], ['Buffer amount', (q.bufferMinor / 100).toFixed(2), project.currency],
      ['Total estimate', (q.totalMinor / 100).toFixed(2), project.currency]);
    return '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  }
  function parseJSON(raw) {
    if (typeof raw !== 'string' || bytes(raw) > MAX_BYTES) throw new Error('Choose a JSON file smaller than 250 KB.');
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { throw new Error('This is not valid JSON. Choose a project exported by ScopeLedger.'); }
    return validateProject(parsed);
  }
  function sample() {
    return { schemaVersion: 1, name: 'A thoughtful portfolio', brief: 'A focused portfolio site with selected work, a clear introduction and an easy way to get in touch.',
      currency: 'USD', rate: 40, buffer: 15, scenario: 'essential', tasks: [
        { id: 'scope', title: 'Structure & content outline', hours: 2, included: true, optional: false,
          criteria: ['Page sections and navigation are documented.', 'Final copy and image requirements are listed.'] },
        { id: 'build', title: 'Responsive page build', hours: 8, included: true, optional: false,
          criteria: ['Layout works from 360 px to wide desktop screens.', 'Work samples and contact links are keyboard accessible.'] },
        { id: 'contact', title: 'Contact form integration', hours: 3, included: true, optional: false,
          criteria: [] },
        { id: 'qa', title: 'Accessibility & browser review', hours: 3.5, included: true, optional: false,
          criteria: ['Keyboard order, labels and text contrast are checked.', 'Primary flows are reviewed in two browser engines.'] },
        { id: 'analytics', title: 'Privacy-friendly analytics', hours: 1.5, included: false, optional: true,
          criteria: ['Only the agreed page events are tracked.', 'Privacy copy describes the chosen analytics setup.'] }
      ] };
  }
  return { CURRENCIES, MAX_TASKS, validateProject, quote, lineCostMinor, setScenario, money, toCSV, parseJSON, sample, csvCell };
}));
