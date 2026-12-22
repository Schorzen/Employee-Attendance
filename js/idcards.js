import { sb, getRole, esc } from './supabase.js';
import { SETTINGS } from './config.js';
import { cardToPng, makeZip, saveFile } from './cardexport.js?v=51';

const o = SETTINGS.org;
const sheet = document.getElementById('sheet');

const SEAL_BRGY = 'img/barangay-talisay-seal.png';
const SEAL_TOWN = 'img/santa-fe-seal.png';
const WAVE = (h, light) => `<svg class="wave" viewBox="0 0 200 ${h}" preserveAspectRatio="none" style="height:${h / 4}mm">
  <path d="M0 ${h * .38} C 40 ${h * .1}, 70 ${h * .62}, 110 ${h * .34} S 170 ${h * .12}, 200 ${h * .3} V ${h} H0Z" fill="${light}"/>
  <path d="M0 ${h * .55} C 45 ${h * .3}, 80 ${h * .8}, 125 ${h * .5} S 180 ${h * .32}, 200 ${h * .48} V ${h} H0Z" fill="#1F3A5F"/>
  <path d="M0 ${h * .75} C 50 ${h * .55}, 95 ${h * .95}, 140 ${h * .7} S 185 ${h * .6}, 200 ${h * .68} V ${h} H0Z" fill="#0A1F3D"/>
</svg>`;

async function main() {
  if ((await getRole()) !== 'admin') {
    sheet.innerHTML = '<div class="msg">Please <a href="admin.html">sign in as admin</a> first.</div>';
    return;
  }
  const ids = new URLSearchParams(location.search).get('ids');
  let q = sb.from('employees').select('id, employee_no, full_name, department, position, active, photo').order('full_name');
  q = ids ? q.in('id', ids.split(',')) : q.eq('active', true);
  const { data, error } = await q;
  if (error) { sheet.innerHTML = `<div class="msg">${esc(error.message)}</div>`; return; }
  if (!data.length) { sheet.innerHTML = '<div class="msg">No employees found.</div>'; return; }
  document.getElementById('count').textContent = `ID Cards — ${data.length} employee${data.length > 1 ? 's' : ''}`;

  const cards = data.map((e) => {
    return `<div class="item" data-id="${esc(e.id)}"><div class="pair">
      <div class="card">
        <div class="head">
          <div class="row">
            <img class="seal" src="${SEAL_BRGY}" alt="" onerror="this.style.visibility='hidden'">
            <div class="gov"><span class="rp">REPUBLIC OF THE PHILIPPINES</span><br>${esc(o.province)}<br>${esc(o.municipality)}</div>
            <img class="seal" src="${SEAL_TOWN}" alt="" onerror="this.style.visibility='hidden'">
          </div>
          <div class="brgy">${esc(o.name)}</div>
          <div class="town">SANTA FE · CEBU</div>
        </div>
        <div class="stripe"></div>
        <div class="body">
          <img class="wm" src="${SEAL_BRGY}" alt="" onerror="this.remove()">
          ${e.photo ? `<div class="photo"><img src="${e.photo}" alt=""></div>` : '<label class="photo empty"><span>1×1 PHOTO</span><input type="file" accept="image/*" hidden></label>'}
          <div class="name">${esc(e.full_name)}</div>
          ${e.position ? `<div class="pos">${esc(e.position)}</div>` : ''}
          ${e.department ? `<div class="dept">${esc(e.department)}</div>` : ''}
        </div>
        <div class="foot">${WAVE(54, '#1F6FB2')}<div class="lbl">EMPLOYEE NO.</div><div class="no">${esc(e.employee_no)}</div></div>
      </div>
      <div class="card">
        <div class="bhead">
          <img class="seal" src="${SEAL_BRGY}" alt="" onerror="this.remove()">
          <div><div class="t1">${esc(o.name)}</div><div class="t2">EMPLOYEE ID</div></div>
        </div>
        <div class="stripe"></div>
        <img class="bigseal" src="${SEAL_BRGY}" alt="" onerror="this.remove()">
        <div class="certify">This certifies that the person named on this card is an employee of ${esc(o.address.split(',')[0])}.</div>
        <dl class="info"><dt>Name</dt><dd>${esc(e.full_name)}</dd><dt>Employee No.</dt><dd>${esc(e.employee_no)}</dd>${e.position ? `<dt>Position</dt><dd>${esc(e.position)}</dd>` : ''}</dl>
        <div class="note">This card is the property of ${esc(o.address.split(',')[0])} and is non-transferable.
          If found, please return to the Barangay Hall, ${esc(o.address)}.</div>
        <div class="sign"><img class="sig" src="img/signature.png?v=2" alt="" onerror="this.remove()"><div class="line"></div><div class="who">${esc(o.signatory)}</div><div class="title">${esc(o.signatoryTitle)}</div></div>
        <div class="bfoot">${WAVE(28, '#1F6FB2')}</div>
      </div>
      </div>
      <div class="dl"><button data-side="front">Download front</button><button data-side="back">Download back</button></div>
    </div>`;
  });
  sheet.innerHTML = cards.join('');

  // local photo for printing only (not uploaded or saved)
  sheet.querySelectorAll('.photo input').forEach((inp) => inp.addEventListener('change', () => {
    const f = inp.files[0]; if (!f) return;
    const box = inp.parentElement;
    const r = new FileReader();
    r.onload = () => { box.classList.remove('empty'); box.querySelector('span').innerHTML = `<img src="${r.result}" alt="">`; };
    r.readAsDataURL(f);
  }));

  // ---------- PVC download ----------
  const byId = new Map(data.map((e) => [String(e.id), e]));
  const status = document.getElementById('status'), dlAll = document.getElementById('dlAll');
  const fileName = (e, side) => `${e.employee_no}_${e.full_name}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '') + `_${side}.png`;
  const png = (item, side) => cardToPng(item.querySelectorAll('.card')[side === 'front' ? 0 : 1]);
  const noPhoto = (item) => !!item.querySelector('.photo.empty');

  async function run(job) {
    const buttons = document.querySelectorAll('#dlAll, .dl button');
    buttons.forEach((b) => (b.disabled = true));
    try { await job(); } catch (err) {
      console.error(err); status.textContent = '⚠ Download failed: ' + (err.message || 'please try again in Chrome or Edge.');
    }
    buttons.forEach((b) => (b.disabled = false));
  }

  sheet.addEventListener('click', (ev) => {
    const side = ev.target.dataset.side; if (!side) return;
    const item = ev.target.closest('.item'), e = byId.get(item.dataset.id);
    if (side === 'front' && noPhoto(item) && !confirm(`${e.full_name} has no photo yet. Download anyway?`)) return;
    run(async () => {
      status.textContent = 'Preparing image…';
      const name = fileName(e, side);
      saveFile(new Blob([await png(item, side)], { type: 'image/png' }), name);
      status.textContent = `Downloaded ${name}`;
    });
  });

  dlAll.addEventListener('click', () => {
    const items = [...sheet.querySelectorAll('.item')], missing = items.filter(noPhoto).length;
    if (missing && !confirm(`${missing} of ${items.length} cards have no photo yet. Download anyway?`)) return;
    run(async () => {
      const files = [];
      for (const [i, item] of items.entries()) {
        status.textContent = `Preparing card ${i + 1} of ${items.length}…`;
        const e = byId.get(item.dataset.id);
        for (const side of ['front', 'back']) files.push({ name: `${side}/${fileName(e, side)}`, data: await png(item, side) });
      }
      saveFile(makeZip(files), 'Barangay_Talisay_ID_cards.zip');
      status.textContent = `Downloaded ${items.length} card${items.length > 1 ? 's' : ''} (front and back).`;
    });
  });
  dlAll.disabled = false;
}
main();
