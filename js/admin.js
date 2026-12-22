import { sb, getRole, keyMissing, esc, fetchAll } from './supabase.js';
import { SETTINGS } from './config.js';

const $ = (id) => document.getElementById(id);
let employees = [];

document.title = `${SETTINGS.companyName} — Employees`;

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

// ---------------- auth ----------------
async function boot() {
  if (keyMissing) return $('keyBanner').classList.remove('hidden');
  let role = null;
  try { role = await getRole(); } catch (e) { console.error(e); }
  if (role === 'admin') return startApp();
  if (role === 'none') await sb.auth.signOut();
  $('loginView').classList.remove('hidden');
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginError').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
  if (error) return ($('loginError').textContent = error.message);
  if ((await getRole()) !== 'admin') {
    await sb.auth.signOut();
    return ($('loginError').textContent = 'This account is not an admin.');
  }
  $('loginView').classList.add('hidden');
  startApp();
});

$('logoutBtn').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

async function startApp() {
  $('app').classList.remove('hidden');
  sb.auth.getUser().then(({ data }) => { if (data?.user?.email) $('userEmail').textContent = data.user.email; });
  await Promise.all([loadEmployees(), loadPhotos()]);
  renderEmployees();
}

document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

// ---------------- data ----------------
async function loadEmployees() {
  employees = await fetchAll(() => sb.from('employees')
    .select('id, employee_no, full_name, department, position, active, consent_at, face_descriptors, has_photo')
    .order('full_name'));
}
const empById = (id) => employees.find((e) => e.id === id) || {};

// ---------------- photos (loaded once, kept in memory) ----------------
const photos = new Map();
let photosLoaded = null;
function loadPhotos() {
  photosLoaded ??= fetchAll(() => sb.from('employees').select('id, photo').eq('has_photo', true))
    .then((rows) => rows.forEach((r) => photos.set(r.id, r.photo)))
    .catch((e) => { console.error(e); photosLoaded = null; });
  return photosLoaded;
}
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avatar = (e, cls = 'thumb') => photos.get(e.id)
  ? `<img class="${cls}" src="${photos.get(e.id)}" alt="">`
  : `<div class="${cls === 'thumb' ? 'thumb-ini' : 'ini'}">${esc(initials(e.full_name))}</div>`;

// ---------------- employees ----------------
$('empSearch').addEventListener('input', renderEmployees);

let empFilter = 'active';
$('empFilters').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-f]'); if (!btn) return;
  empFilter = btn.dataset.f;
  document.querySelectorAll('#empFilters .kpi').forEach((k) => k.classList.toggle('active', k === btn));
  renderEmployees();
});

const inFilter = {
  active: (e) => e.active,
  inactive: (e) => !e.active,
  nophoto: (e) => e.active && !e.has_photo,
};

function renderEmployees() {
  $('kActive').textContent = employees.filter(inFilter.active).length;
  $('kInactive').textContent = employees.filter(inFilter.inactive).length;
  $('kNoPhoto').textContent = employees.filter(inFilter.nophoto).length;

  const q = $('empSearch').value.trim().toLowerCase();
  const list = employees.filter((e) => inFilter[empFilter](e)
    && (!q || [e.full_name, e.employee_no, e.department, e.position].join(' ').toLowerCase().includes(q)));
  $('empTable').innerHTML = `<thead><tr><th>Employee</th><th>Position</th><th>Department</th><th>Status</th><th></th></tr></thead><tbody>${
    list.map((e) => `<tr>
      <td><div class="emp-cell">${avatar(e)}<div><b>${esc(e.full_name)}</b><div class="sub">${esc(e.employee_no)}</div></div>${e.has_photo ? '' : ' <span class="pill warn">No photo</span>'}</div></td>
      <td>${esc(e.position || '—')}</td><td>${esc(e.department || '—')}</td>
      <td>${e.active ? '<span class="pill in">ACTIVE</span>' : '<span class="pill none">INACTIVE</span>'}</td>
      <td class="actions"><button class="btn sm" data-edit="${e.id}">Edit</button>
        <a class="btn sm" href="idcards.html?ids=${e.id}" target="_blank">ID card</a>
        ${e.face_descriptors?.length ? `<button class="btn sm danger" data-clear="${e.id}">Remove face data</button>` : ''}
        <button class="btn sm danger" data-delete="${e.id}">Delete</button></td></tr>`).join('')
    || `<tr><td colspan="5" class="empty">${employees.length ? 'No employees match.' : 'No employees yet — click “+ Add employee”.'}</td></tr>`}</tbody>`;
}

$('empTable').addEventListener('click', async (ev) => {
  const t = ev.target.dataset;
  if (t.edit) openEmpForm(empById(t.edit));
  if (t.delete) {
    const e = empById(t.delete);
    const typed = prompt(`Delete ${e.full_name} permanently?\n\nThis also deletes their photo and any old attendance records. It cannot be undone.\n(If they only resigned, click Cancel and use Edit → uncheck "Active" instead.)\n\nType their Employee ID (${e.employee_no}) to confirm:`);
    if (typed === null) return;
    if (typed.trim() !== e.employee_no) return alert('Employee ID did not match — nothing was deleted.');
    const { error } = await sb.from('employees').delete().eq('id', e.id);
    if (error) return alert(error.message);
    await loadEmployees(); renderEmployees(); toast(`${e.full_name} deleted`);
  }
  if (t.clear) {
    if (!confirm('Delete this employee\'s face data? It is no longer used by this app. This cannot be undone.')) return;
    const { error } = await sb.from('employees').update({ face_descriptors: [], consent_at: null }).eq('id', t.clear);
    if (error) return alert(error.message);
    await loadEmployees(); renderEmployees(); toast('Face data removed');
  }
});

$('addEmp').addEventListener('click', () => openEmpForm(null));

async function openEmpForm(e) {
  $('empDialogTitle').textContent = e ? 'Edit employee' : 'Add employee';
  $('empId').value = e?.id || ''; $('empNo').value = e?.employee_no || ''; $('empName').value = e?.full_name || '';
  $('empDept').value = e?.department || ''; $('empPos').value = e?.position || '';
  $('empActive').checked = e ? e.active : true; $('empError').textContent = '';
  stopEmpCam(); setPhoto(null);
  $('empDialog').showModal();
  if (e?.has_photo) {
    const { data } = await sb.from('employees').select('photo').eq('id', e.id).single();
    setPhoto(data?.photo || null);
  }
}

// ---------- ID photo (camera / upload) ----------
let photoData = null, camStream = null;
function setPhoto(data) {
  photoData = data;
  $('empPhotoImg').classList.toggle('hidden', !data);
  $('empPhotoNone').classList.toggle('hidden', !!data);
  if (data) $('empPhotoImg').src = data; else $('empPhotoImg').removeAttribute('src');
}
function stopEmpCam() {
  camStream?.getTracks().forEach((t) => t.stop()); camStream = null;
  $('empCam').classList.add('hidden'); $('snapBtn').classList.add('hidden'); $('camBtn').classList.remove('hidden');
}
// center-crop to a square and shrink to a small JPEG
function toSquareJpeg(source, w, h, mirror = false) {
  const side = Math.min(w, h), size = 360;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (mirror) { ctx.translate(size, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.85);
}
$('camBtn').addEventListener('click', async () => {
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (err) { return alert('Camera not available: ' + err.message); }
  const v = $('empCam'); v.srcObject = camStream; await v.play();
  $('empPhotoImg').classList.add('hidden'); $('empPhotoNone').classList.add('hidden');
  v.classList.remove('hidden'); $('snapBtn').classList.remove('hidden'); $('camBtn').classList.add('hidden');
});
$('snapBtn').addEventListener('click', () => {
  const v = $('empCam');
  setPhoto(toSquareJpeg(v, v.videoWidth, v.videoHeight, true));
  stopEmpCam();
});
$('photoFile').addEventListener('change', (ev) => {
  const f = ev.target.files[0]; if (!f) return;
  const img = new Image();
  img.onload = () => { setPhoto(toSquareJpeg(img, img.naturalWidth, img.naturalHeight)); URL.revokeObjectURL(img.src); };
  img.src = URL.createObjectURL(f);
  ev.target.value = '';
});
$('photoDel').addEventListener('click', () => { stopEmpCam(); setPhoto(null); });
$('empDialog').addEventListener('close', stopEmpCam);

$('empForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const row = {
    full_name: $('empName').value.trim(),
    department: $('empDept').value.trim() || null, position: $('empPos').value.trim() || null, active: $('empActive').checked,
    photo: photoData,
  };
  const id = $('empId').value;
  const { data: saved, error } = id
    ? await sb.from('employees').update(row).eq('id', id).select('id, employee_no').single()
    : await sb.from('employees').insert(row).select('id, employee_no').single();
  const newId = saved?.id;
  if (!error) { if (photoData) photos.set(newId, photoData); else photos.delete(newId); }
  if (error) return ($('empError').textContent = error.code === '23505' ? 'That Employee ID already exists.' : error.message);
  $('empDialog').close();
  await loadEmployees(); renderEmployees(); toast('Employee saved');
  if (!id && confirm(`Employee saved with ID ${saved.employee_no}. Open their ID card for printing now?`)) {
    const added = employees.find((x) => x.id === newId);
    if (added) window.open(`idcards.html?ids=${added.id}`, '_blank');
  }
});

boot();
