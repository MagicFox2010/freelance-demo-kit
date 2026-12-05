(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const labels = {new:'New',triaged:'Triaged',in_progress:'In progress',blocked:'Blocked',completed:'Completed',cancelled:'Cancelled'};
  const actions = {triaged:'Mark as triaged',in_progress:'Start work',blocked:'Mark as blocked',completed:'Complete request',cancelled:'Cancel request'};
  const fields = ['name','email','company','service','priority','message'];
  const state = {live:false,preview:null,selected:null,detail:null,offset:0,limit:20,listSeq:0,detailSeq:0,attempt:null,submitting:false};
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const statusTag = (status) => `<span class="status ${Object.hasOwn(labels,status) ? status : ''}">${escape(labels[status] || status)}</span>`;
  const date = (value, full=false) => new Intl.DateTimeFormat('en', {month:'short',day:'numeric',...(full ? {hour:'2-digit',minute:'2-digit'} : {})}).format(new Date(value));
  const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
  const endpoint = (path) => new URL(path,document.baseURI);

  async function api(path,options={}) {
    let response;
    try {
      response = await fetch(endpoint(path), {...options,signal:AbortSignal.timeout(10000),headers:{Accept:'application/json',...(options.body ? {'Content-Type':'application/json'} : {}),...options.headers}});
    } catch (_) {
      throw new Error('The local service did not respond. Check that it is running, then retry. Repeating a submission will not create a second request.');
    }
    let data;
    try { data = await response.json(); } catch (_) { throw new Error('The local service returned an unexpected response. Check the server and try again.'); }
    if (!response.ok) {
      const error = new Error(data.error?.message || 'The request could not be completed.');
      error.fields = data.error?.fields || {};
      error.code = data.error?.code;
      throw error;
    }
    return data;
  }

  let toastTimer;
  function toast(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden=true; },5000);
  }
  function showView(view) {
    for (const name of ['inbox','intake']) $(name+'-view').hidden = name !== view;
    document.querySelectorAll('.nav-button').forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle('active',active);
      if (active) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
    });
    document.title = `FormRelay — ${view === 'inbox' ? 'Request inbox' : 'Intake form'}`;
  }
  function showGuide() {
    $('run-guide').hidden=false;
    $('run-guide').scrollIntoView({block:'start',behavior:'auto'});
    $('guide-title').tabIndex=-1;
    $('guide-title').focus({preventScroll:true});
  }
  function setMode(live) {
    state.live=live;
    $('mode-banner').classList.toggle('live',live);
    $('mode-banner').replaceChildren();
    $('mode-banner').append(document.createTextNode(live ? 'Local demo · Requests stay on this computer. Use synthetic details only. No email is sent.' : 'Read-only preview · Explore synthetic requests. Run locally to submit, update and export. '));
    if (!live) {
      const button=document.createElement('button'); button.textContent='How to run'; button.addEventListener('click',showGuide); $('mode-banner').append(button);
    }
    $('connection-dot').classList.toggle('live',live);
    $('connection-label').textContent=live ? 'Local API connected' : 'Sample data preview';
    $('submit-request').disabled=!live;
    $('export-csv').disabled=!live; $('export-json').disabled=!live;
    $('form-mode-note').textContent=live ? 'Saved to your local workspace. You can safely retry the same submission.' : 'Preview only. Run the local service to submit this form.';
  }

  function previewList(query,status) {
    const all=state.preview.requests;
    const filtered=all.filter(row => (!status || row.status===status) && (!query || ['name','email','company','message'].some(field => row[field].toLowerCase().includes(query.toLowerCase()))));
    return {requests:filtered.slice(state.offset,state.offset+state.limit),total:filtered.length,counts:state.preview.counts};
  }
  async function loadList(preferredId) {
    const seq=++state.listSeq;
    const q=$('search').value.trim(), status=$('status-filter').value;
    $('refresh').disabled=true;
    $('list-error').hidden=true;
    $('request-rows').setAttribute('aria-busy','true');
    try {
      const data=state.live ? await api(`api/requests?${new URLSearchParams({q,status,limit:state.limit,offset:state.offset})}`) : previewList(q,status);
      if (seq!==state.listSeq) return;
      const totalAll=Object.values(data.counts).reduce((sum,n)=>sum+n,0);
      $('nav-count').textContent=totalAll;
      const active=(data.counts.triaged||0)+(data.counts.in_progress||0)+(data.counts.blocked||0);
      $('summary').innerHTML=`<strong>${totalAll}</strong> requests <span aria-hidden="true">·</span> <strong>${data.counts.new||0}</strong> new <span aria-hidden="true">·</span> <strong>${active}</strong> active`;
      const target=preferredId || (data.requests.some(row=>row.id===state.selected) ? state.selected : data.requests[0]?.id);
      state.selected=target || null;
      $('request-rows').innerHTML=data.requests.map(row=>`<tr class="${row.id===state.selected?'selected':''}" data-row="${escape(row.id)}"><td><button class="request-button" data-open="${escape(row.id)}" aria-label="Open ${escape(row.id)} from ${escape(row.company||row.name)}"><strong>${row.priority==='high'?'<i class="priority-mark" title="High priority" aria-label="High priority"></i>':''}${escape(row.company||row.name)}</strong><span>${escape(row.name)} <span aria-hidden="true" class="inline-separator">·</span> ${escape(row.id)}</span></button></td><td class="service-cell">${escape(row.service)}</td><td>${statusTag(row.status)}</td><td><button class="open-row" data-open="${escape(row.id)}" aria-label="Review ${escape(row.id)}">${arrow}</button></td></tr>`).join('');
      $('empty-state').hidden=data.requests.length!==0;
      $('page-count').textContent=data.total ? `${state.offset+1}–${state.offset+data.requests.length} of ${data.total} requests` : '0 requests';
      $('previous-page').disabled=state.offset===0;
      $('next-page').disabled=state.offset+state.limit>=data.total;
      if (target) await openRequest(target,false);
      else { state.detail=null; ++state.detailSeq; $('detail-panel').innerHTML='<div class="detail-placeholder"><h2>No request selected</h2><p>Clear your filters or submit a synthetic request to get started.</p></div>'; }
    } catch(error) {
      if (seq===state.listSeq) { $('list-error').textContent=error.message; $('list-error').hidden=false; }
    } finally {
      if(seq===state.listSeq){$('refresh').disabled=false;$('request-rows').setAttribute('aria-busy','false');}
    }
  }

  function renderDetail(data) {
    const r=data.request;
    const transitions=data.allowed_transitions || [];
    $('detail-panel').innerHTML=`<div class="detail-topline"><span>${escape(r.id)}</span>${statusTag(r.status)}</div><h2 id="detail-title" tabindex="-1">${escape(r.company||r.name)}</h2><p class="contact">${escape(r.name)}<br>${escape(r.email)}</p><dl class="detail-facts"><div><dt>Service</dt><dd>${escape(r.service)}</dd></div><div><dt>Priority</dt><dd>${escape(r.priority[0].toUpperCase()+r.priority.slice(1))}</dd></div><div><dt>Received</dt><dd>${escape(date(r.created_at))}</dd></div><div><dt>Record version</dt><dd>${r.version}</dd></div></dl><h3>The request</h3><p class="request-message">${escape(r.message)}</p><section class="detail-section" aria-labelledby="next-step-title"><h3 id="next-step-title">Next step</h3>${transitions.length?`<label class="audit-note-label">Note for the history <span class="optional">(optional)</span><textarea id="audit-note" maxlength="500" rows="2" placeholder="Add context for this change" ${state.live?'':'disabled'}></textarea></label><div class="next-step">${transitions.map(status=>`<button class="button ${status==='cancelled'?'danger':status==='triaged'||status==='in_progress'||status==='completed'?'primary':'secondary'}" data-transition="${escape(status)}" ${state.live?'':'disabled'}>${escape(actions[status])}</button>`).join('')}</div>`:'<p class="detail-note">This request is closed. Its history remains available for reference and export.</p>'}${!state.live?'<p class="detail-note">Status changes are available when running locally.</p>':''}<p id="transition-error" class="error-message" role="alert" hidden></p><button id="refresh-detail" class="text-button detail-refresh" hidden>Reload current version</button></section><section class="detail-section" aria-labelledby="history-title"><h3 id="history-title">Activity history <span class="history-count">(${data.events.length})</span></h3><ol class="history">${[...data.events].reverse().map(event=>`<li><strong>${event.kind==='created'?'Request received':event.kind==='duplicate_prevented'?'Duplicate linked':`${escape(labels[event.from_status]||event.from_status)} to ${escape(labels[event.to_status]||event.to_status)}`}</strong><time datetime="${escape(event.created_at)}">${escape(date(event.created_at,true))}</time>${event.note?`<p>${escape(event.note)}</p>`:''}</li>`).join('')}</ol></section>`;
  }
  async function openRequest(id,focus=true) {
    const seq=++state.detailSeq;
    state.selected=id;
    document.querySelectorAll('[data-row]').forEach(row=>row.classList.toggle('selected',row.dataset.row===id));
    $('detail-panel').setAttribute('aria-busy','true');
    try {
      const data=state.live ? await api(`api/requests/${encodeURIComponent(id)}`) : state.preview.details[id];
      if(seq!==state.detailSeq)return;
      if(!data)throw new Error('This sample request is unavailable.');
      state.detail=data;
      renderDetail(data);
      if(focus){$('detail-title').focus({preventScroll:true});if(matchMedia('(max-width:760px)').matches)$('detail-panel').scrollIntoView({block:'start'});}
    } catch(error) {
      if(seq===state.detailSeq){state.detail=null;$('detail-panel').innerHTML=`<p class="error-message" role="alert">${escape(error.message)}</p>`;}
    } finally {if(seq===state.detailSeq)$('detail-panel').setAttribute('aria-busy','false');}
  }
  async function transition(status) {
    if(!state.live||!state.detail)return;
    const r=state.detail.request, note=$('audit-note')?.value||'';
    const buttons=[...$('detail-panel').querySelectorAll('[data-transition]')];
    buttons.forEach(button=>button.disabled=true);
    $('transition-error').hidden=true;
    try {
      await api(`api/requests/${encodeURIComponent(r.id)}/status`,{method:'PATCH',body:JSON.stringify({status,expected_version:r.version,note})});
      await loadList(r.id);
      $('detail-title')?.focus({preventScroll:true});
      toast(`${r.id} moved to ${labels[status].toLowerCase()}.`);
    } catch(error) {
      if(state.selected!==r.id)return;
      const errorNode=$('transition-error');
      if(errorNode){errorNode.textContent=error.message;errorNode.hidden=false;}
      if(error.code==='version_conflict')$('refresh-detail').hidden=false;
      else buttons.forEach(button=>button.disabled=false);
    }
  }

  function clearFieldErrors(){fields.forEach(field=>{$(field).removeAttribute('aria-invalid');$(field+'-error').textContent='';});$('submit-error').hidden=true;}
  async function submitRequest(event) {
    event.preventDefault();
    if(!state.live||state.submitting)return;
    clearFieldErrors();
    if(!$('intake-form').reportValidity())return;
    const payload=Object.fromEntries(new FormData($('intake-form')));
    const serialized=JSON.stringify(payload);
    if(!state.attempt||state.attempt.serialized!==serialized)state.attempt={serialized,key:crypto.randomUUID()};
    state.submitting=true;fields.forEach(field=>$(field).disabled=true);$('fill-sample').disabled=true;$('submit-request').disabled=true;$('submit-request').textContent='Submitting…';$('submit-result').hidden=true;
    try {
      const result=await api('api/requests',{method:'POST',headers:{'Idempotency-Key':state.attempt.key},body:serialized});
      const heading=result.replayed?'Already received':result.deduplicated?'Identical request found':'Request received';
      const description=result.replayed?'Your safe retry returned the same record.':result.deduplicated?'This submission was linked to the existing record.':'Your request is saved in the local inbox.';
      $('submit-result').innerHTML=`<strong>${escape(heading)} · ${escape(result.request.id)}</strong><p>${escape(description)}</p><button type="button" class="text-button" data-result-id="${escape(result.request.id)}">Open in inbox</button><button type="button" class="text-button" id="retry-submission">Retry same submission</button><button type="button" class="text-button" id="start-another">Clear for a new request</button>`;
      $('submit-result').hidden=false;
      $('submit-result').scrollIntoView({block:'nearest'});
    } catch(error) {
      $('submit-error').textContent=error.message;$('submit-error').hidden=false;
      for(const [field,message] of Object.entries(error.fields||{}))if(fields.includes(field)){$(field).setAttribute('aria-invalid','true');$(field+'-error').textContent=message;}
      const invalid=fields.find(field=>$(field).getAttribute('aria-invalid')==='true');if(invalid)queueMicrotask(()=>$(invalid).focus());
    } finally {state.submitting=false;fields.forEach(field=>$(field).disabled=false);$('fill-sample').disabled=false;$('submit-request').disabled=false;$('submit-request').textContent='Submit request';}
  }
  async function exportData(kind) {
    if(!state.live)return;
    const button=$('export-'+kind);button.disabled=true;
    try {
      const response=await fetch(endpoint('api/export.'+kind),{signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw new Error('The export could not be created. Check the local server and retry.');
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement('a');link.href=url;link.download='formrelay-requests.'+kind;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      toast(`${kind.toUpperCase()} export prepared for download.`);
    } catch(error){$('list-error').textContent=error.message;$('list-error').hidden=false;}
    finally{button.disabled=false;}
  }

  document.addEventListener('click',event=>{
    const view=event.target.closest('[data-view]');if(view){showView(view.dataset.view);return;}
    const open=event.target.closest('[data-open]');if(open){openRequest(open.dataset.open);return;}
    const change=event.target.closest('[data-transition]');if(change){transition(change.dataset.transition);return;}
    const result=event.target.closest('[data-result-id]');if(result){showView('inbox');$('search').value='';$('status-filter').value='';state.offset=0;loadList(result.dataset.resultId);return;}
    if(event.target.closest('#retry-submission'))$('intake-form').requestSubmit();
    if(event.target.closest('#start-another')){$('intake-form').reset();state.attempt=null;$('submit-result').hidden=true;clearFieldErrors();$('message-count').textContent='0 / 3,000';$('name').focus();}
    if(event.target.closest('#refresh-detail'))openRequest(state.selected);
  });
  let searchTimer;
  $('search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.offset=0;loadList();},180);});
  $('status-filter').addEventListener('change',()=>{state.offset=0;loadList();});
  $('refresh').addEventListener('click',()=>loadList());
  $('clear-filters').addEventListener('click',()=>{$('search').value='';$('status-filter').value='';state.offset=0;loadList();});
  $('previous-page').addEventListener('click',()=>{state.offset=Math.max(0,state.offset-state.limit);loadList();});
  $('next-page').addEventListener('click',()=>{state.offset+=state.limit;loadList();});
  $('intake-form').addEventListener('submit',submitRequest);
  $('intake-form').addEventListener('input',()=>{$('submit-result').hidden=true;$('message-count').textContent=`${$('message').value.length.toLocaleString('en')} / 3,000`;});
  $('fill-sample').addEventListener('click',()=>{
    const sample={name:'Alex Taylor',email:'alex@example.test',company:'Sample Studio',service:'Automation',priority:'normal',message:'Create a request intake workflow that validates incoming details, keeps one record per submission and exports a clean CSV for review.'};
    fields.forEach(field=>$(field).value=sample[field]);state.attempt=null;clearFieldErrors();$('submit-result').hidden=true;$('message-count').textContent=`${sample.message.length} / 3,000`;$('name').focus();
  });
  $('export-csv').addEventListener('click',()=>exportData('csv'));$('export-json').addEventListener('click',()=>exportData('json'));
  $('show-guide').addEventListener('click',showGuide);$('close-guide').addEventListener('click',()=>{$('run-guide').hidden=true;$('show-guide').focus();});

  async function initialize() {
    let live=false;
    if(['localhost','127.0.0.1'].includes(location.hostname)) {
      try {const response=await fetch(endpoint('api/meta'),{signal:AbortSignal.timeout(1500)});const meta=await response.json();live=response.ok&&meta.app==='FormRelay'&&meta.mode==='local_demo';}catch(_){}
    }
    setMode(live);
    if(!live){
      try{const response=await fetch(endpoint('preview-data.json'));if(!response.ok)throw new Error();state.preview=await response.json();}
      catch(_){$('list-error').textContent='The sample data could not be loaded. Open this demo through a web server, or run the local service.';$('list-error').hidden=false;$('summary').textContent='Preview unavailable';$('refresh').disabled=true;return;}
    }
    await loadList();
  }
  initialize();
})();
