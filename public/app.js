const STATUSES = ['Wishlist', 'Applied', 'Interview', 'Offer', 'Rejected'];
const COLORS = { Wishlist: '#7b8494', Applied: '#3567a8', Interview: '#c78a00', Offer: '#23864f', Rejected: '#c8384f' };

const $ = (sel, el = document) => el.querySelector(sel);
const state = {
  token: localStorage.getItem('jt_token'),
  user: JSON.parse(localStorage.getItem('jt_user') || 'null'),
  apps: [],
  view: 'board',
  editingId: null,
  mode: 'login'
};
let charts = [];

/* ---------- helpers ---------- */
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const toInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const slug = (s) => s.toLowerCase();

function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.className = 'toast'), 2600);
}

async function api(path, options = {}) {
  const res = await fetch('/api' + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: 'Bearer ' + state.token } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token) { logout(); }
  if (!res.ok) throw new Error(data.message || 'Request failed');
  return data;
}

function followUpInfo(a) {
  if (!a.followUpDate || !['Applied', 'Interview'].includes(a.status)) return '';
  const days = Math.ceil((new Date(a.followUpDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days < 0) return `<span class="due late">Follow-up ${-days}d overdue</span>`;
  if (days <= 3) return `<span class="due">Follow up ${days === 0 ? 'today' : 'in ' + days + 'd'}</span>`;
  return `<span>Follow up ${fmt(a.followUpDate)}</span>`;
}

/* ---------- auth ---------- */
function setMode(mode) {
  state.mode = mode;
  const reg = mode === 'register';
  $('#authTitle').textContent = reg ? 'Create your account' : 'Log in';
  $('#authSubmit').textContent = reg ? 'Create account' : 'Log in';
  $('#authSwitchText').textContent = reg ? 'Already have an account?' : 'New here?';
  $('#authSwitch').textContent = reg ? 'Log in' : 'Create an account';
  $('#nameRow').classList.toggle('hidden', !reg);
  $('#authForm [name=password]').autocomplete = reg ? 'new-password' : 'current-password';
  $('#authError').textContent = '';
}

$('#authSwitch').onclick = () => setMode(state.mode === 'login' ? 'register' : 'login');

$('#authForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = { email: f.get('email'), password: f.get('password') };
  if (state.mode === 'register') body.name = f.get('name');
  try {
    const data = await api('/auth/' + state.mode, { method: 'POST', body });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('jt_token', data.token);
    localStorage.setItem('jt_user', JSON.stringify(data.user));
    e.target.reset();
    start();
  } catch (err) {
    $('#authError').textContent = err.message;
  }
};

function logout() {
  localStorage.removeItem('jt_token');
  localStorage.removeItem('jt_user');
  state.token = null;
  state.user = null;
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
}
$('#logoutBtn').onclick = logout;

/* ---------- views ---------- */
function setView(view) {
  state.view = view;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#toolbar').classList.toggle('hidden', view === 'dashboard');
  refresh();
}
document.querySelectorAll('.nav-btn').forEach((b) => (b.onclick = () => setView(b.dataset.view)));

async function refresh() {
  charts.forEach((c) => c.destroy());
  charts = [];
  try {
    if (state.view === 'dashboard') return renderDashboard(await api('/applications/stats'));
    const params = new URLSearchParams({ sort: $('#sortBy').value });
    if ($('#search').value.trim()) params.set('search', $('#search').value.trim());
    if ($('#statusFilter').value) params.set('status', $('#statusFilter').value);
    state.apps = (await api('/applications?' + params)).applications;
    state.view === 'board' ? renderBoard() : renderList();
  } catch (err) {
    toast(err.message, true);
  }
}

function cardHtml(a) {
  return `
    <article class="card" draggable="true" data-id="${a._id}">
      <strong>${esc(a.company)}</strong>
      <div class="role">${esc(a.role)}</div>
      <div class="meta">
        ${a.location ? `<span>${esc(a.location)}</span>` : ''}
        ${a.appliedDate ? `<span>Applied ${fmt(a.appliedDate)}</span>` : ''}
        ${followUpInfo(a)}
      </div>
      <div class="row">
        <button class="mini" data-edit="${a._id}">Edit</button>
        <button class="mini del" data-del="${a._id}">Delete</button>
      </div>
    </article>`;
}

function renderBoard() {
  const filtered = $('#statusFilter').value;
  const cols = STATUSES.filter((s) => !filtered || s === filtered);
  $('#view').innerHTML = `<div class="board" style="grid-template-columns:repeat(${cols.length},minmax(210px,1fr))">` +
    cols.map((s) => {
      const items = state.apps.filter((a) => a.status === s);
      return `<section class="column col-${slug(s)}" data-status="${s}">
        <h3>${s}<span>${items.length}</span></h3>
        ${items.map(cardHtml).join('') || ''}
      </section>`;
    }).join('') + '</div>';

  if (!state.apps.length) {
    $('#view').insertAdjacentHTML('afterbegin', `<p class="empty">No applications match. Add one, or clear your search.</p>`);
  }
  bindActions();
  bindDragAndDrop();
}

function renderList() {
  if (!state.apps.length) {
    $('#view').innerHTML = `<p class="empty">No applications yet. Add your first one to start tracking.</p>`;
    return;
  }
  $('#view').innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>Company</th><th>Role</th><th>Status</th><th>Applied</th><th>Follow-up</th><th></th></tr></thead>
    <tbody>${state.apps.map((a) => `
      <tr>
        <td><strong>${esc(a.company)}</strong><div style="color:var(--muted);font-size:13px">${esc(a.location || '')}</div></td>
        <td>${esc(a.role)}</td>
        <td><span class="chip s-${slug(a.status)}">${a.status}</span></td>
        <td>${fmt(a.appliedDate)}</td>
        <td>${followUpInfo(a) || fmt(a.followUpDate)}</td>
        <td><button class="mini" data-edit="${a._id}">Edit</button><button class="mini del" data-del="${a._id}">Delete</button></td>
      </tr>`).join('')}
    </tbody></table></div>`;
  bindActions();
}

function renderDashboard(s) {
  $('#view').innerHTML = `
    <div class="stats">
      <div class="stat"><b>${s.total}</b><span>Total applications</span></div>
      <div class="stat"><b>${s.active}</b><span>Active (applied or interviewing)</span></div>
      <div class="stat"><b>${s.byStatus.Interview}</b><span>Interviews</span></div>
      <div class="stat"><b>${s.byStatus.Offer}</b><span>Offers</span></div>
      <div class="stat"><b>${s.responseRate}%</b><span>Response rate</span></div>
    </div>
    <div class="panels">
      <div class="panel"><h3>Where applications stand</h3><canvas id="statusChart"></canvas></div>
      <div class="panel"><h3>Applications per month</h3><canvas id="monthChart"></canvas></div>
      <div class="panel"><h3>Follow-ups due</h3>
        ${s.followUps.length
          ? `<ul class="followups">${s.followUps.map((f) => `<li><span><strong>${esc(f.company)}</strong><br><small>${esc(f.role)}</small></span>${followUpInfo({ ...f, status: 'Applied' })}</li>`).join('')}</ul>`
          : `<p class="empty" style="padding:16px">Nothing due in the next 3 days.</p>`}
      </div>
    </div>`;

  if (!window.Chart) return;
  const labels = STATUSES.filter((x) => s.byStatus[x] > 0);
  if (labels.length) {
    charts.push(new Chart($('#statusChart'), {
      type: 'doughnut',
      data: { labels, datasets: [{ data: labels.map((x) => s.byStatus[x]), backgroundColor: labels.map((x) => COLORS[x]), borderWidth: 2 }] },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '62%' }
    }));
  } else {
    $('#statusChart').replaceWith(Object.assign(document.createElement('p'), { className: 'empty', textContent: 'Add an application to see this chart.' }));
  }
  charts.push(new Chart($('#monthChart'), {
    type: 'bar',
    data: { labels: s.monthly.map((m) => m.label), datasets: [{ data: s.monthly.map((m) => m.count), backgroundColor: '#0e8a8c', borderRadius: 4 }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  }));
}

/* ---------- actions ---------- */
function bindActions() {
  document.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openModal(b.dataset.edit)));
  document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => remove(b.dataset.del)));
}

function bindDragAndDrop() {
  document.querySelectorAll('.card').forEach((card) => {
    card.ondragstart = (e) => { e.dataTransfer.setData('text/plain', card.dataset.id); card.classList.add('dragging'); };
    card.ondragend = () => card.classList.remove('dragging');
  });
  document.querySelectorAll('.column').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
    col.ondragleave = () => col.classList.remove('over');
    col.ondrop = async (e) => {
      e.preventDefault();
      col.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain');
      const app = state.apps.find((a) => a._id === id);
      if (!app || app.status === col.dataset.status) return;
      try {
        await api(`/applications/${id}/status`, { method: 'PATCH', body: { status: col.dataset.status } });
        toast(`Moved to ${col.dataset.status}`);
        refresh();
      } catch (err) { toast(err.message, true); }
    };
  });
}

async function remove(id) {
  const app = state.apps.find((a) => a._id === id);
  if (!confirm(`Delete the ${app ? app.company : ''} application? This can't be undone.`)) return;
  try {
    await api('/applications/' + id, { method: 'DELETE' });
    toast('Application deleted');
    refresh();
  } catch (err) { toast(err.message, true); }
}

/* ---------- modal ---------- */
const modal = $('#modal');
const form = $('#appForm');

function openModal(id = null) {
  state.editingId = id;
  form.reset();
  $('#formError').textContent = '';
  $('#modalTitle').textContent = id ? 'Edit application' : 'Add application';
  const hist = $('#history');
  hist.classList.add('hidden');

  if (id) {
    const a = state.apps.find((x) => x._id === id);
    ['company', 'role', 'status', 'location', 'source', 'salary', 'jobUrl', 'notes'].forEach((k) => (form.elements[k].value = a[k] || ''));
    form.elements.appliedDate.value = toInput(a.appliedDate);
    form.elements.followUpDate.value = toInput(a.followUpDate);
    if (a.timeline && a.timeline.length) {
      hist.innerHTML = '<b>Status history</b><ol>' + a.timeline.map((t) => `<li>${t.status}, ${fmt(t.date)}</li>`).join('') + '</ol>';
      hist.classList.remove('hidden');
    }
  } else {
    form.elements.status.value = 'Applied';
    form.elements.appliedDate.value = toInput(new Date());
  }
  modal.showModal();
}

$('#addBtn').onclick = () => openModal();
$('#cancelBtn').onclick = () => modal.close();

form.onsubmit = async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(form));
  if (!body.company.trim() || !body.role.trim()) {
    $('#formError').textContent = 'Company and role are required.';
    return;
  }
  try {
    if (state.editingId) {
      await api('/applications/' + state.editingId, { method: 'PUT', body });
      toast('Changes saved');
    } else {
      await api('/applications', { method: 'POST', body });
      toast('Application added');
    }
    modal.close();
    refresh();
  } catch (err) {
    $('#formError').textContent = err.message;
  }
};

/* ---------- toolbar ---------- */
let searchTimer;
$('#search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(refresh, 300); };
$('#statusFilter').onchange = refresh;
$('#sortBy').onchange = refresh;

/* ---------- start ---------- */
function start() {
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#userName').textContent = state.user ? state.user.name : '';
  setView('board');
}

(function init() {
  $('#statusFilter').insertAdjacentHTML('beforeend', STATUSES.map((s) => `<option>${s}</option>`).join(''));
  form.elements.status.innerHTML = STATUSES.map((s) => `<option>${s}</option>`).join('');
  if (state.token) start();
  else { $('#auth').classList.remove('hidden'); setMode('login'); }
})();
