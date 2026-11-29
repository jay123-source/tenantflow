(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const seed = {
    org: 'Fieldnote Studio', plan: 'Free plan', sent: 18, revenue: 2840000,
    businessEmail: 'hello@fieldnote.studio', businessPhone:'', businessAddress:'', currency: 'NGN', profileName: 'Justin K.',
    invoicePrefix:'INV',invoiceTerms:14,invoiceNote:'',remindersEnabled:false,
    preferences:{paymentUpdates:true,customerUpdates:true,teamUpdates:true},
    personalPrefs:{startPage:'dashboard',compactTables:false},
    invoices: [
      { id:'INV-2025-019', name:'Northern Goods', initials:'NG', date:'Jun 23, 2025', amount:425000, status:'Awaiting payment', tone:'amber' },
      { id:'INV-2025-018', name:'Olivia Studio', initials:'OS', date:'Jun 22, 2025', amount:180000, status:'Paid', tone:'green' },
      { id:'INV-2025-017', name:'Brightside Interiors', initials:'BI', date:'Jun 20, 2025', amount:320000, status:'Awaiting payment', tone:'blue' },
      { id:'INV-2025-016', name:'Maison Lune', initials:'ML', date:'Jun 18, 2025', amount:275000, status:'Overdue', tone:'violet' }
    ],
    customers:[
      {name:'Olivia Studio',email:'hello@oliviastudio.ng',invoices:8,value:1180000,active:'Today',initials:'OS',tone:'green'},
      {name:'Brightside Interiors',email:'studio@brightside.ng',invoices:6,value:940000,active:'Today',initials:'BI',tone:'blue'},
      {name:'Amaka Design Co.',email:'amaka@amakadesign.ng',invoices:5,value:675000,active:'Yesterday',initials:'AD',tone:'amber'},
      {name:'Northern Goods',email:'finance@northerngoods.ng',invoices:3,value:425000,active:'Jun 23, 2025',initials:'NG',tone:'violet'}
    ],
    members:[['JK','Justin K.','justin@fieldnote.studio','Owner','green'],['AO','Ada Okafor','ada@fieldnote.studio','Admin','amber'],['CM','Chidi Madu','chidi@fieldnote.studio','Member','blue'],['TO','Tomi Ojo','tomi@fieldnote.studio','Member','violet']],
    activity:[
      {title:'Invoice paid',detail:'INV-2025-018 · Olivia Studio',icon:'↗',tone:'activity-green',time:'2h ago'},
      {title:'New customer added',detail:'Brightside Interiors',icon:'＋',tone:'activity-blue',time:'5h ago'},
      {title:'Payment reminder sent',detail:'INV-2025-015 · Amaka Design Co.',icon:'◷',tone:'activity-amber',time:'Yesterday'},
      {title:'Invoice created',detail:'INV-2025-019 · Northern Goods',icon:'▤',tone:'activity-violet',time:'Yesterday'}
    ]
  };
  const orgKey = name => `tenantflow-demo:${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`;
  const loadOrg = name => {
    try { const saved = JSON.parse(localStorage.getItem(orgKey(name)) || 'null'); return saved ? {...structuredClone(seed),...saved,org:name} : {...structuredClone(seed),org:name,...(name==='Sunday Market'?{plan:'Free plan',sent:7,revenue:930000,invoices:[],customers:[],members:[['JK','Justin K.','justin@fieldnote.studio','Admin','green']] }:{})}; }
    catch { return {...structuredClone(seed),org:name}; }
  };
  let state = loadOrg('Fieldnote Studio');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const currencyCodes = {NGN:'en-NG',USD:'en-US',GBP:'en-GB'};
  const money = value => new Intl.NumberFormat(currencyCodes[state.currency] || 'en-NG',{style:'currency',currency:state.currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value)||0);
  const save = () => localStorage.setItem(orgKey(state.org),JSON.stringify(state));
  const initials = name => String(name).trim().split(/\s+/).map(part=>part[0]).join('').slice(0,2).toUpperCase();
  const toast = message => { const node=$('#toast'); node.textContent=message; node.classList.add('show'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>node.classList.remove('show'),2800); };
  const modal = content => { $('#modal-content').innerHTML=content; $('#modal').showModal(); const first=$('input,select,button:not(.modal-close)', $('#modal-content')); first?.focus(); };
  const closeModal = () => $('#modal').close();
  const avatar = (value,tone='green') => `<span class="customer-avatar ${esc(tone)}">${esc(value)}</span>`;
  const statusClass = status => status==='Paid'?'paid':status==='Overdue'?'overdue':'awaiting';
  const invoiceRow = invoice => `<tr><td>${esc(invoice.id)}</td><td><div class="customer-cell">${avatar(invoice.initials,invoice.tone)}<b>${esc(invoice.name)}</b></div></td><td>${esc(invoice.date)}</td><td>${money(invoice.amount)}</td><td><span class="status ${statusClass(invoice.status)}">${esc(invoice.status)}</span></td><td><button class="row-more" data-action="invoice-actions" data-id="${esc(invoice.id)}" aria-label="Actions for ${esc(invoice.id)}">···</button></td></tr>`;
  const activityRow = item => `<article class="activity-item"><div class="activity-avatar ${esc(item.tone)}">${esc(item.icon)}</div><div><b>${esc(item.title)}</b><p>${esc(item.detail)}</p></div><time>${esc(item.time||'Just now')}</time></article>`;
  const addActivity = (title,detail,icon,tone) => {
    const label=title.toLowerCase();
    const preference=label.includes('customer')?'customerUpdates':label.includes('teammate')||label.includes('member')?'teamUpdates':label.includes('created')&&label.includes('invoice')?'invoiceUpdates':label.includes('paid')||label.includes('overdue')||label.includes('payment')?'paymentUpdates':null;
    if(preference&&state.preferences?.[preference]===false)return;
    state.activity.unshift({title,detail,icon,tone,time:'Just now'}); state.activity=state.activity.slice(0,30);
  };

  function renderInvoices() {
    $('#invoice-rows').innerHTML=state.invoices.slice(0,4).map(invoiceRow).join('')||'<tr><td colspan="6">No invoices yet. Create your first one to get started.</td></tr>';
    renderInvoiceList();
    const outstanding=state.invoices.filter(i=>i.status!=='Paid').reduce((sum,i)=>sum+i.amount,0);
    $('#outstanding-value').textContent=money(outstanding);
    const openCount=state.invoices.filter(i=>i.status!=='Paid').length;
    $('#outstanding-count').textContent=`${openCount} invoice${openCount===1?'':'s'}`;
    $('#sent-value').textContent=state.sent;
    $('#usage-bar').style.width=`${Math.min(state.sent/(state.plan==='Free plan'?25:250)*100,100)}%`;
    $('#invoice-nav-count').textContent=state.invoices.length;
    $('.table-counter').textContent=String(state.invoices.length).padStart(2,'0');
    $('#tab-all').textContent=state.invoices.length;
    renderDashboardStats();
  }
  function renderInvoiceList() {
    const q=$('#invoice-search').value.trim().toLowerCase();
    const filter=$('.filter-tab.selected')?.dataset.filter||'all';
    const rows=state.invoices.filter(i=>(filter==='all'||i.status===filter)&&`${i.id} ${i.name} ${i.status}`.toLowerCase().includes(q));
    $('#all-invoice-rows').innerHTML=rows.map(invoiceRow).join('')||'<tr><td colspan="6">No invoices match these filters.</td></tr>';
    const counts={Paid:state.invoices.filter(i=>i.status==='Paid').length,'Awaiting payment':state.invoices.filter(i=>i.status==='Awaiting payment').length,Overdue:state.invoices.filter(i=>i.status==='Overdue').length};
    $$('.filter-tab').forEach(tab=>{const label=tab.childNodes[0]; if(label) label.textContent=tab.dataset.filter==='all'?'All invoices ':`${tab.dataset.filter} `; const count=tab.querySelector('span');if(count) count.textContent=tab.dataset.filter==='all'?state.invoices.length:counts[tab.dataset.filter]||0;});
  }
  function renderCustomers(search='') {
    const query=search.toLowerCase().trim();
    const rows=state.customers.filter(c=>`${c.name} ${c.email}`.toLowerCase().includes(query));
    $('#customer-rows').innerHTML=rows.map((c,index)=>`<tr><td><div class="customer-cell">${avatar(c.initials,c.tone)}<b>${esc(c.name)}</b></div></td><td>${esc(c.email)}</td><td>${c.invoices} invoices</td><td>${money(c.value)}</td><td>${esc(c.active)}</td><td><button class="row-more" data-action="customer-actions" data-email="${esc(c.email)}" aria-label="Actions for ${esc(c.name)}">···</button></td></tr>`).join('')||'<tr><td colspan="6">No customers match that search.</td></tr>';
    $('.table-caption').innerHTML=`${rows.length} customer${rows.length===1?'':'s'} <span>·</span> sorted by recent activity`;
    $('#customer-value').textContent=state.customers.length;
  }
  function renderTeam() {
    $('#team-list').innerHTML=state.members.map((member,index)=>`<div class="team-row">${avatar(member[0],member[4])}<div><b>${esc(member[1])}</b><small>${esc(member[2])}</small></div><span class="role-tag">${esc(member[3])}</span><button class="row-more" data-action="team-actions" data-index="${index}" aria-label="Manage ${esc(member[1])}">···</button></div>`).join('')||'<p class="empty-state">No team members yet. Invite someone to collaborate.</p>';
    const seats=state.members.length, cap=state.plan==='Free plan'?5:25;
    $('.team-summary strong').innerHTML=`${seats} <small>of ${cap} seats</small>`;
  }
  function renderActivity() { $('#activity-list').innerHTML=state.activity.slice(0,4).map(activityRow).join('')||'<p class="empty-state">No recent activity yet.</p>'; }
  function renderDashboardStats() {
    $('#revenue-value').textContent=money(state.revenue);
    $('#chart-total').textContent=money(state.revenue);
    $('.mini-avatars').innerHTML=state.customers.slice(0,3).map(c=>`<span>${esc(c.initials)}</span>`).join('')+`<span>+${Math.max(0,state.customers.length-3)}</span>`;
  }
  function updateOrg() {
    $('#org-name').textContent=state.org; $('.org-copy small').textContent=state.plan;
    $('#plan-name').textContent=state.plan; $('#business-input').value=state.org;
    $('#business-email').value=state.businessEmail; $('#currency-select').value=state.currency;
    $('#business-phone').value=state.businessPhone||''; $('#business-address').value=state.businessAddress||'';
    $('#invoice-prefix').value=state.invoicePrefix||'INV'; $('#invoice-terms').value=String(state.invoiceTerms||14);
    $('#invoice-note').value=state.invoiceNote||''; $('#reminders-enabled').checked=Boolean(state.remindersEnabled);
    $$('[data-pref]').forEach(input=>input.checked=state.preferences?.[input.dataset.pref]!==false);
    $('.breadcrumbs>span:first-child').textContent=state.org;
    $$('.subpage .date-line').forEach(el=>{if(el.textContent==='FIELDNOTE STUDIO')el.textContent=state.org.toUpperCase();});
    $('.profile-name b').textContent=state.profileName;
    $('.profile-name small').textContent=state.members[0]?.[3]||'Member';
    $('.top-avatar').textContent=initials(state.profileName);$('.profile-avatar').textContent=initials(state.profileName);
    document.body.classList.toggle('compact-tables',Boolean(state.personalPrefs?.compactTables));
    $('.team-caption').textContent=`Manage access to ${state.org}.`;
    $('.plan-card button').innerHTML=state.plan==='Free plan'?'Explore plans <span>↗</span>':'Manage plan <span>↗</span>';
    $('.team-summary .panel:nth-child(2) strong').innerHTML=`${state.members[0]?.[3]||'Member'} <small>your role</small>`;
    const paid=state.plan==='Free plan'?0:state.plan==='Starter'?4900:12900;
    $('.plan-price').innerHTML=`${money(paid)} <small>/ month</small>`;
    $('.plan-features').innerHTML=state.plan==='Free plan'?'<li>25 invoices per month</li><li>Up to 5 team members</li><li>Automated payment reminders</li>':state.plan==='Starter'?'<li>100 invoices per month</li><li>Up to 10 team members</li><li>Automated payment reminders</li>':'<li>Unlimited invoices</li><li>Up to 25 team members</li><li>Priority support and reminders</li>';
    $('.plan-card>b').textContent=state.plan==='Free plan'?'Make room to grow':`${state.plan} workspace`;
  }
  function renderAll() { updateOrg(); renderInvoices(); renderCustomers($('#customer-search').value); renderTeam(); renderActivity(); }
  function go(page) {
    $$('.page').forEach(el=>el.classList.toggle('hidden',el.id!==`page-${page}`));
    $$('.nav-item').forEach(a=>a.classList.toggle('active',a.dataset.page===page));
    const labels={dashboard:'Overview',invoices:'Invoices',customers:'Customers',team:'Team',settings:'Settings'};
    $('#crumb-current').textContent=labels[page]||'Overview'; location.hash=page; $('#sidebar').classList.remove('open');
  }
  function invoiceActions(id) {
    const item=state.invoices.find(invoice=>invoice.id===id);if(!item)return;
    modal(`<p class="date-line">${esc(item.id)}</p><h2>${esc(item.name)}</h2><p>${money(item.amount)} · ${esc(item.status)}</p><label>Invoice status<select id="status-select"><option ${item.status==='Awaiting payment'?'selected':''}>Awaiting payment</option><option ${item.status==='Paid'?'selected':''}>Paid</option><option ${item.status==='Overdue'?'selected':''}>Overdue</option></select></label><div class="modal-actions"><button type="button" class="button button-primary" data-action="save-invoice-status" data-id="${esc(id)}">Save status</button><button type="button" class="button button-quiet" data-action="delete-invoice" data-id="${esc(id)}">Delete invoice</button></div>`);
  }
  function createInvoice() {
    if(!state.customers.length){modal('<p class="date-line">NEW INVOICE</p><h2>Add a customer first</h2><p>Invoices need a customer. Add one, then come back here.</p><button type="button" class="button button-primary" data-action="modal-add-customer">Add customer</button>');return;}
    const due=new Date();due.setDate(due.getDate()+Number(state.invoiceTerms||14));
    modal(`<p class="date-line">NEW INVOICE</p><h2>Create an invoice</h2><p>Build a clear request for one of your customers.</p><label>Customer<select id="invoice-customer"><option value="">Choose a customer</option>${state.customers.map(c=>`<option>${esc(c.name)}</option>`).join('')}</select></label><label>Amount (${esc(state.currency)})<input id="invoice-amount" inputmode="decimal" type="number" min="0.01" step="0.01" placeholder="250000.00" required><small>Enter the amount including kobo or cents, if needed.</small></label><label>Due date<input id="invoice-due" type="date" value="${due.toISOString().slice(0,10)}"></label><p class="invoice-default-note">${esc(state.invoiceNote||'')}</p><button type="button" class="button button-primary" data-action="create-invoice-confirm">Create invoice</button>`);
  }
  function addCustomer() { modal('<p class="date-line">NEW CUSTOMER</p><h2>Add a customer</h2><p>Keep customer contacts and invoices together.</p><label>Customer name<input id="customer-name" placeholder="Business or person"></label><label>Email address<input id="customer-email" type="email" placeholder="hello@business.com"></label><button type="button" class="button button-primary" data-action="customer-confirm">Add customer</button>'); }
  function inviteMember() {
    if(state.members.length >= (state.plan==='Free plan'?5:state.plan==='Starter'?10:25)){toast('This workspace is at its seat limit. Choose a larger plan to add a teammate.');return;}
    modal('<p class="date-line">TEAM ACCESS</p><h2>Invite a teammate</h2><p>Invitations in this public preview are saved to this browser.</p><label>Work email<input type="email" id="invite-email" placeholder="teammate@business.com"></label><label>Workspace role<select id="invite-role"><option>Member</option><option>Admin</option></select></label><button type="button" class="button button-primary" data-action="invite-confirm">Add teammate</button>');
  }
  function upgrade() {
    modal(`<p class="date-line">PLAN & BILLING</p><h2>Choose your workspace plan</h2><p>Plan selection updates the demo only. No payment is collected.</p><div class="upgrade-options"><button class="upgrade-option" data-action="select-plan" data-plan="Starter"><b>Starter</b><strong>${money(4900)}</strong><small>100 invoices · 10 seats</small></button><button class="upgrade-option recommended" data-action="select-plan" data-plan="Growth"><b>Growth</b><strong>${money(12900)}</strong><small>Unlimited invoices · 25 seats</small></button></div><button type="button" class="button button-quiet" data-action="modal-close">Keep current plan</button>`);
  }
  function switchOrg() {
    modal(`<p class="date-line">WORKSPACE SWITCHER</p><h2>Choose a workspace</h2><p>Each sample workspace keeps its own demo data in this browser.</p><div class="org-menu"><button class="org-option" data-action="switch-org" data-org="Fieldnote Studio"><span class="org-avatar">F</span><span><b>Fieldnote Studio</b><small>Owner workspace</small></span></button><button class="org-option" data-action="switch-org" data-org="Sunday Market"><span class="org-avatar" style="background:#dce8e5;color:#365d58">S</span><span><b>Sunday Market</b><small>Admin workspace</small></span></button></div>`);
  }
  function profileMenu() {
    const member=state.members[0],role=member?.[3]||'Member',email=member?.[2]||'';
    modal(`<p class="date-line">YOUR ACCOUNT</p><div class="account-summary"><span class="account-avatar">${esc(initials(state.profileName))}</span><div><h2>${esc(state.profileName)}</h2><p>${esc(email)}</p></div><span class="role-tag">${esc(role)}</span></div><div class="account-workspace"><span class="org-avatar">${esc(initials(state.org)[0]||'W')}</span><span><small>ACTIVE WORKSPACE</small><b>${esc(state.org)}</b></span><span class="plan-chip">${esc(state.plan)}</span></div><div class="profile-menu"><button type="button" data-action="edit-profile"><span class="account-action-icon">◉</span><span><b>Edit profile</b><small>Name and work email</small></span><span class="account-arrow">›</span></button><button type="button" data-action="account-preferences"><span class="account-action-icon">⚙</span><span><b>Account preferences</b><small>Start page and table density</small></span><span class="account-arrow">›</span></button><button type="button" data-action="account-workspace-settings"><span class="account-action-icon">▤</span><span><b>Workspace settings</b><small>Business details and preferences</small></span><span class="account-arrow">›</span></button><button type="button" data-action="account-team"><span class="account-action-icon">♧</span><span><b>Team &amp; access</b><small>People in this workspace</small></span><span class="account-arrow">›</span></button><button type="button" data-action="switch-workspace"><span class="account-action-icon">⇄</span><span><b>Switch workspace</b><small>Choose another demo workspace</small></span><span class="account-arrow">›</span></button><button type="button" data-action="account-help"><span class="account-action-icon">?</span><span><b>Help &amp; preview info</b><small>Shortcuts and demo limits</small></span><span class="account-arrow">›</span></button></div><button type="button" class="account-reset" data-action="reset-demo">Restore sample workspace</button><p class="billing-note account-note">This preview keeps your demo data in this browser only.</p>`);
  }
  function accountPreferences() {
    const prefs=state.personalPrefs||{startPage:'dashboard',compactTables:false};
    modal(`<p class="date-line">YOUR ACCOUNT</p><h2>Account preferences</h2><p>Choose how TenantFlow opens and how much detail tables show.</p><label>Starting page<select id="start-page"><option value="dashboard" ${prefs.startPage==='dashboard'?'selected':''}>Overview</option><option value="invoices" ${prefs.startPage==='invoices'?'selected':''}>Invoices</option><option value="customers" ${prefs.startPage==='customers'?'selected':''}>Customers</option></select></label><label class="setting-check"><input id="compact-tables" type="checkbox" ${prefs.compactTables?'checked':''}><span><b>Compact table rows</b><small>Fit more invoices and customers on screen.</small></span></label><button class="button button-primary" type="button" data-action="save-account-preferences">Save preferences</button>`);
  }
  function accountHelp() {
    modal(`<p class="date-line">HELP &amp; PREVIEW INFO</p><h2>Quick navigation</h2><div class="shortcut-list"><div><kbd>G</kbd><span>then</span><kbd>O</kbd><b>Overview</b></div><div><kbd>G</kbd><span>then</span><kbd>I</kbd><b>Invoices</b></div><div><kbd>G</kbd><span>then</span><kbd>C</kbd><b>Customers</b></div><div><kbd>G</kbd><span>then</span><kbd>T</kbd><b>Team</b></div><div><kbd>G</kbd><span>then</span><kbd>S</kbd><b>Settings</b></div></div><p class="preview-info">This public preview stores records in this browser. Sign-in, shared team access, real billing and email delivery are not connected.</p><button type="button" class="button button-quiet" data-action="modal-close">Close</button>`);
  }
  function customerActions(email) {
    const customer=state.customers.find(item=>item.email===email);if(!customer)return;
    modal(`<p class="date-line">CUSTOMER</p><h2>${esc(customer.name)}</h2><p>${esc(customer.email)}</p><p>${customer.invoices} invoices · ${money(customer.value)} lifetime value</p><div class="modal-actions"><button type="button" class="button button-primary" data-action="customer-invoice" data-email="${esc(email)}">Create invoice</button><button type="button" class="button button-quiet" data-action="edit-customer" data-email="${esc(email)}">Edit details</button><button type="button" class="button button-quiet" data-action="delete-customer" data-email="${esc(email)}">Remove customer</button></div>`);
  }
  function activeCustomers() {
    const rows=state.customers.map(customer=>`<button type="button" class="active-customer-row" data-action="customer-actions" data-email="${esc(customer.email)}">${avatar(customer.initials,customer.tone)}<span class="active-customer-copy"><b>${esc(customer.name)}</b><small>${esc(customer.email)}</small></span><span class="active-customer-meta"><b>${esc(customer.active||'Recently active')}</b><small>${customer.invoices} invoice${customer.invoices===1?'':'s'} · ${money(customer.value)}</small></span><span class="active-customer-arrow" aria-hidden="true">›</span></button>`).join('');
    modal(`<p class="date-line">CUSTOMER OVERVIEW</p><h2>Active customers <span class="modal-count">${state.customers.length}</span></h2><p>Customers with activity in ${esc(state.org)}. Select one to view their details.</p><div class="active-customer-list">${rows||'<p class="empty-state">No customers yet. Add a customer to see them here.</p>'}</div><button type="button" class="button button-quiet" data-action="modal-close">Close</button>`);
  }
  function teamActions(index) {
    const member=state.members[index];if(!member)return;
    modal(`<p class="date-line">TEAM ACCESS</p><h2>${esc(member[1])}</h2><p>${esc(member[2])}</p><label>Workspace role<select id="member-role"><option ${member[3]==='Member'?'selected':''}>Member</option><option ${member[3]==='Admin'?'selected':''}>Admin</option><option ${member[3]==='Owner'?'selected':''}>Owner</option></select></label><div class="modal-actions"><button type="button" class="button button-primary" data-action="save-member-role" data-index="${index}">Save role</button>${member[3]==='Owner'?'':`<button type="button" class="button button-quiet" data-action="remove-member" data-index="${index}">Remove member</button>`}</div>`);
  }
  function exportCsv(type) {
    const fields=type==='invoices'?['id','name','date','amount','status']:['name','email','invoices','value','active'];
    const rows=state[type].map(row=>fields.map(key=>`"${String(row[key]??'').replace(/"/g,'""')}"`).join(','));
    const blob=new Blob([[fields.join(','),...rows].join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`${state.org.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${type}.csv`;link.click();URL.revokeObjectURL(url);toast(`${type==='invoices'?'Invoice':'Customer'} CSV exported`);
  }
  function exportWorkspace() {
    const payload={exportedAt:new Date().toISOString(),workspace:state.org,records:{invoices:state.invoices,customers:state.customers,team:state.members,activity:state.activity},settings:{businessEmail:state.businessEmail,businessPhone:state.businessPhone,businessAddress:state.businessAddress,currency:state.currency,invoicePrefix:state.invoicePrefix,invoiceTerms:state.invoiceTerms,invoiceNote:state.invoiceNote,remindersEnabled:state.remindersEnabled,preferences:state.preferences}};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`${state.org.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-workspace.json`;link.click();URL.revokeObjectURL(url);toast('Workspace backup downloaded');
  }
  function updateChart(months) {
    const six=[42,39,44,35,37,30],twelve=[48,53,44,57,49,60,52,42,47,31,35,18];
    const values=months===12?twelve:six, coords=values.map((v,i)=>[i*660/(values.length-1),v*2]);
    const d=coords.map((p,i)=>`${i?'L':'M'}${p[0]} ${p[1]}`).join(' ');
    $('.chart-line').setAttribute('d',d); $('.chart-area').setAttribute('d',`${d} L660 200 L0 200 Z`);
    const labels=months===12?['JUL','AUG','SEP','OCT','NOV','DEC','JAN','FEB','MAR','APR','MAY','JUN']:['JAN','FEB','MAR','APR','MAY','JUN'];
    $('.chart-x').innerHTML=labels.map(label=>`<span>${label}</span>`).join('');
    $('.chart').setAttribute('aria-label',`Illustrative revenue trend for the last ${months} months`);
    $('.chart-summary small').textContent=`illustrative ${months}-month trend`;
  }
  function notifications() {
    modal(`<p class="date-line">ACTIVITY</p><h2>Recent workspace activity</h2><p>Activity from ${esc(state.org)} in this browser demo.</p><div class="all-activity">${state.activity.length?state.activity.map(activityRow).join(''):'<p class="empty-state">You’re all caught up. New activity will appear here.</p>'}</div><button class="button button-quiet" type="button" data-action="modal-close">Close</button>`);
  }

  document.addEventListener('click',event=>{
    const action=event.target.closest('[data-action]')?.dataset.action;
    if(!action)return;
    const target=event.target.closest('[data-action]'), id=target.dataset.id;
    if(action==='invoice-actions')invoiceActions(id);
    if(action==='customer-actions')customerActions(target.dataset.email);
    if(action==='active-customers')activeCustomers();
    if(action==='team-actions')teamActions(Number(target.dataset.index));
    if(action==='modal-close')closeModal();
    if(action==='modal-add-customer'){closeModal();addCustomer();}
    if(action==='create-invoice-confirm'){
      const name=$('#invoice-customer').value,amount=Number($('#invoice-amount').value);
      if(!name||!amount||amount<1){toast('Choose a customer and enter a valid amount');return;}
      if(state.sent >= (state.plan==='Free plan'?25:state.plan==='Starter'?100:100000)){toast('Plan invoice limit reached. Explore a plan to continue.');return;}
      const customer=state.customers.find(c=>c.name===name),num=Math.max(0,...state.invoices.map(i=>Number(i.id.slice(-3))||0))+1,invoiceId=`${(state.invoicePrefix||'INV').toUpperCase()}-2026-${String(num).padStart(3,'0')}`;
      state.invoices.unshift({id:invoiceId,name,initials:customer.initials,date:new Date().toLocaleDateString('en-US',{month:'short',day:'2-digit',year:'numeric'}),dueDate:$('#invoice-due').value,note:state.invoiceNote||'',amount,status:'Awaiting payment',tone:customer.tone});state.sent++;
      addActivity('Invoice created',`${invoiceId} · ${name}`,'▤','activity-violet');if(state.remindersEnabled)addActivity('Payment reminder queued',`${invoiceId} · due ${$('#invoice-due').value}`,'◷','activity-amber');save();renderAll();closeModal();go('invoices');toast(state.remindersEnabled?`${invoiceId} created · demo reminder queued`:`${invoiceId} created`);
    }
    if(action==='save-invoice-status'){
      const invoice=state.invoices.find(i=>i.id===id);if(invoice){invoice.status=$('#status-select').value;if(invoice.status==='Paid')state.revenue+=invoice.amount;addActivity(`Invoice ${invoice.status.toLowerCase()}`,`${invoice.id} · ${invoice.name}`,'✓','activity-green');save();renderAll();closeModal();toast('Invoice status updated');}
    }
    if(action==='delete-invoice'){state.invoices=state.invoices.filter(i=>i.id!==id);save();renderAll();closeModal();toast('Invoice removed from this demo');}
    if(action==='customer-confirm'){
      const name=$('#customer-name').value.trim(),email=$('#customer-email').value.trim();if(!name||!email.includes('@')){toast('Enter a name and valid email');return;}
      if(state.customers.some(c=>c.email.toLowerCase()===email.toLowerCase())){toast('That email is already in this workspace');return;}
      state.customers.unshift({name,email,invoices:0,value:0,active:'Just added',initials:initials(name),tone:'green'});addActivity('New customer added',name,'＋','activity-blue');save();renderAll();closeModal();toast(`${name} added to customers`);
    }
    if(action==='customer-invoice'){const email=target.dataset.email,customer=state.customers.find(c=>c.email===email);closeModal();createInvoice();if(customer)$('#invoice-customer').value=customer.name;}
    if(action==='edit-customer'){
      const customer=state.customers.find(c=>c.email===target.dataset.email);if(!customer)return;
      modal(`<p class="date-line">CUSTOMER DETAILS</p><h2>Edit customer</h2><label>Customer name<input id="edit-customer-name" value="${esc(customer.name)}"></label><label>Email address<input id="edit-customer-email" type="email" value="${esc(customer.email)}"></label><button class="button button-primary" type="button" data-action="save-customer" data-email="${esc(customer.email)}">Save details</button>`);
    }
    if(action==='save-customer'){
      const customer=state.customers.find(c=>c.email===target.dataset.email),name=$('#edit-customer-name').value.trim(),email=$('#edit-customer-email').value.trim();if(!name||!email.includes('@')){toast('Enter a name and valid email');return;}
      if(customer){customer.name=name;customer.email=email;customer.initials=initials(name);customer.active='Just updated';addActivity('Customer details updated',name,'✎','activity-blue');save();renderAll();closeModal();toast('Customer details saved');}
    }
    if(action==='delete-customer'){
      const customer=state.customers.find(c=>c.email===target.dataset.email);if(customer){state.customers=state.customers.filter(c=>c!==customer);addActivity('Customer removed',customer.name,'−','activity-amber');save();renderAll();closeModal();toast('Customer removed from this demo');}
    }
    if(action==='invite-confirm'){
      const email=$('#invite-email').value.trim();if(!email.includes('@')){toast('Enter a valid email address');return;}if(state.members.some(m=>m[2].toLowerCase()===email.toLowerCase())){toast('That teammate is already in this workspace');return;}
      const name=email.split('@')[0].replace(/[._-]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());state.members.push([initials(name),name,email,$('#invite-role').value,'blue']);addActivity('Teammate added',email,'＋','activity-blue');save();renderAll();closeModal();toast(`Demo invitation recorded for ${email}`);
    }
    if(action==='select-plan'){state.plan=target.dataset.plan;save();renderAll();closeModal();toast(`${state.plan} selected · billing is simulated`);}
    if(action==='switch-org'){save();state=loadOrg(target.dataset.org);renderAll();closeModal();toast(`Switched to ${state.org}`);}
    if(action==='switch-workspace'){closeModal();switchOrg();}
    if(action==='edit-profile'){
      modal(`<p class="date-line">PROFILE</p><h2>Update profile</h2><label>Your name<input id="edit-profile-name" value="${esc(state.profileName)}"></label><label>Work email<input id="edit-profile-email" type="email" value="${esc(state.members[0]?.[2]||'justin@fieldnote.studio')}"></label><button class="button button-primary" type="button" data-action="save-profile">Save profile</button>`);
    }
    if(action==='save-profile'){const name=$('#edit-profile-name').value.trim(),email=$('#edit-profile-email').value.trim();if(!name||!email.includes('@')){toast('Enter your name and a valid email');return;}state.profileName=name;if(state.members[0]){state.members[0][1]=name;state.members[0][2]=email;state.members[0][0]=initials(name);}save();renderAll();closeModal();toast('Profile updated for this demo');}
    if(action==='reset-demo')modal(`<p class="date-line">WORKSPACE DATA</p><h2>Restore sample workspace?</h2><p>This replaces the saved ${esc(state.org)} records and preferences in this browser with the original demo data.</p><div class="modal-actions"><button type="button" class="button button-primary" data-action="confirm-profile-reset">Restore sample workspace</button><button type="button" class="button button-quiet" data-action="modal-close">Cancel</button></div>`);
    if(action==='confirm-profile-reset'){localStorage.removeItem(orgKey(state.org));const name=state.org;state=loadOrg(name);renderAll();closeModal();toast('Sample data restored for this workspace');}
    if(action==='confirm-settings-reset'){localStorage.removeItem(orgKey(state.org));const name=state.org;state=loadOrg(name);renderAll();closeModal();toast('Sample workspace restored');}
    if(action==='account-preferences')accountPreferences();
    if(action==='save-account-preferences'){state.personalPrefs={startPage:$('#start-page').value,compactTables:$('#compact-tables').checked};save();document.body.classList.toggle('compact-tables',state.personalPrefs.compactTables);closeModal();toast('Account preferences saved');}
    if(action==='account-workspace-settings'){closeModal();go('settings');}
    if(action==='account-team'){closeModal();go('team');}
    if(action==='account-help')accountHelp();
    if(action==='save-member-role'){
      const member=state.members[Number(target.dataset.index)];if(member){member[3]=$('#member-role').value;addActivity('Team member role updated',member[1],'♧','activity-blue');save();renderTeam();closeModal();toast('Workspace role updated in this demo');}
    }
    if(action==='remove-member'){state.members.splice(Number(target.dataset.index),1);save();renderTeam();closeModal();toast('Teammate removed from this demo');}
    if(action==='export-invoices')exportCsv('invoices');
    if(action==='export-customers')exportCsv('customers');
  });

  $$('.nav-item').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();go(link.dataset.page);}));
  $$('[data-goto]').forEach(button=>button.addEventListener('click',()=>go(button.dataset.goto)));
  $('#new-invoice').addEventListener('click',createInvoice);$('#new-invoice-alt').addEventListener('click',createInvoice);
  $('.customer-stat').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();activeCustomers();}});
  $('#org-switcher').addEventListener('click',switchOrg);$('#upgrade-small').addEventListener('click',upgrade);$('#upgrade-settings').addEventListener('click',upgrade);
  $('#invite-member').addEventListener('click',inviteMember);$('#new-customer').addEventListener('click',addCustomer);
  $('#mobile-menu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  $('.icon-button').addEventListener('click',notifications);
  $('.top-avatar').addEventListener('click',profileMenu);$('.brand').addEventListener('click',event=>{event.preventDefault();go('dashboard');});
  $$('.filter-tab').forEach(tab=>tab.addEventListener('click',()=>{$$('.filter-tab').forEach(item=>item.classList.toggle('selected',item===tab));renderInvoiceList();}));
  $('#invoice-search').addEventListener('input',renderInvoiceList);
  $('#customer-search').addEventListener('input',event=>renderCustomers(event.target.value));
  $('#chart-range').addEventListener('change',event=>updateChart(Number(event.target.value)));
  $('#save-settings').addEventListener('click',()=>{
    const name=$('#business-input').value.trim(),email=$('#business-email').value.trim();if(!name||!email.includes('@')){toast('Enter a workspace name and valid email');return;}
    const previous=state.org;state.org=name;state.businessEmail=email;state.businessPhone=$('#business-phone').value.trim();state.businessAddress=$('#business-address').value.trim();state.currency=$('#currency-select').value;
    if(previous!==name){localStorage.removeItem(orgKey(previous));}
    save();renderAll();toast('Workspace settings saved for this demo');
  });
  $('#save-preferences').addEventListener('click',()=>{
    const prefix=$('#invoice-prefix').value.trim().replace(/[^a-z0-9-]/gi,'').slice(0,8).toUpperCase();if(!prefix){toast('Enter a short invoice prefix');return;}
    state.invoicePrefix=prefix;state.invoiceTerms=Number($('#invoice-terms').value);state.invoiceNote=$('#invoice-note').value.trim();state.remindersEnabled=$('#reminders-enabled').checked;save();toast('Invoice defaults saved for this workspace');
  });
  $('#save-notifications').addEventListener('click',()=>{state.preferences=Object.fromEntries($$('[data-pref]').map(input=>[input.dataset.pref,input.checked]));save();toast('Notification preferences saved');});
  $('#export-workspace').addEventListener('click',exportWorkspace);
  $('#reset-workspace').addEventListener('click',()=>modal(`<p class="date-line">WORKSPACE DATA</p><h2>Restore sample data?</h2><p>This replaces this browser’s ${esc(state.org)} demo records and preferences with the original sample workspace.</p><div class="modal-actions"><button type="button" class="button button-primary" data-action="confirm-settings-reset">Restore sample data</button><button type="button" class="button button-quiet" data-action="modal-close">Keep my data</button></div>`));
  $('#all-activity').addEventListener('click',notifications);
  $('#modal-close').addEventListener('click',closeModal);
  $('#modal').addEventListener('click',event=>{if(event.target===$('#modal'))closeModal();});
  $('#modal-form').addEventListener('submit',event=>{if(event.submitter?.classList.contains('modal-close'))return;event.preventDefault();closeModal();});
  $('#today').textContent=new Intl.DateTimeFormat('en',{weekday:'long',month:'long',day:'numeric',year:'numeric'}).format(new Date()).toUpperCase();
  const pageNames=['dashboard','invoices','customers','team','settings'];
  const initial=location.hash.slice(1);renderAll();if(pageNames.includes(initial))go(initial);else if(pageNames.includes(state.personalPrefs?.startPage))go(state.personalPrefs.startPage);updateChart(Number($('#chart-range').value));
  let waitingForGo=false,shortcutTimeout;
  document.addEventListener('keydown',event=>{
    if(event.target.closest('input,textarea,select,[contenteditable="true"]')||$('#modal').open)return;
    if(event.key==='?'&&!event.ctrlKey&&!event.metaKey){event.preventDefault();accountHelp();return;}
    if(event.key.toLowerCase()==='g'&&!event.ctrlKey&&!event.metaKey){waitingForGo=true;clearTimeout(shortcutTimeout);shortcutTimeout=setTimeout(()=>waitingForGo=false,1200);return;}
    if(waitingForGo){const routes={o:'dashboard',i:'invoices',c:'customers',t:'team',s:'settings'};waitingForGo=false;clearTimeout(shortcutTimeout);if(routes[event.key.toLowerCase()]){event.preventDefault();go(routes[event.key.toLowerCase()]);}}
  });
  window.addEventListener('hashchange',()=>{
    const page=location.hash.slice(1);
    if(pageNames.includes(page)&&$(`#page-${page}`)?.classList.contains('hidden'))go(page);
  });
})();
