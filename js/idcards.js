import { sb, getRole, esc } from './supabase.js';
import { SETTINGS } from './config.js';
import { cardToPng, makeZip, saveFile } from './cardexport.js?v=70';

const o = SETTINGS.org;
const sheet = document.getElementById('sheet');

const SEAL_BRGY = 'img/barangay-talisay-seal.png';
const SEAL_TOWN = 'img/santa-fe-seal.png';
// ---------- background art (drawn 2.2 mm past the card on every side, for borderless PVC printing) ----------
const SKY = '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE9B0"/><stop offset="1" stop-color="#F9B95C"/></linearGradient>';
// a wave that fills everything below its curve
const wave = (y0, c1, y1, y2, color, bottom = 890) => {
  const [mx, my] = y1[1].split(' ').map(Number);
  const left = y0 - ((y1[0] - y0) / c1) * 30; // keep the curve going past both edges
  const right = y2 + ((y2 - (2 * my - y1[0])) / (540 - (2 * mx - c1))) * 30;
  return `<path d="M-30 ${left} L0 ${y0} Q${c1} ${y1[0]} ${mx} ${my} T540 ${y2} L570 ${right} V${bottom} H-30Z" fill="${color}"/>`;
};
const rays = (cx, cy) => {
  let d = '';
  const at = (a) => `${(cx + 800 * Math.cos(a * Math.PI / 180)).toFixed(1)} ${(cy + 800 * Math.sin(a * Math.PI / 180)).toFixed(1)}`;
  for (let a = 180; a < 360; a += 15) d += `M${cx} ${cy}L${at(a)}L${at(a + 7)}Z`;
  return `<path d="${d}" fill="#fff" opacity=".28"/>`;
};
const boat = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-3 -58L-3 -10L-34 -10Z" fill="#fff"/><path d="M3 -50L3 -10L26 -10Z" fill="#FFE9B0"/><path d="M-38 -7H36L25 13H-27Z" fill="#0A1F3D"/><path d="M-50 9Q-38 3 -26 9T-2 9T22 9T46 9V24H-50Z" fill="#3F93CF"/><path d="M-46 13Q-36 8 -26 13T-6 13" fill="none" stroke="#fff" stroke-width="2.5" opacity=".7"/></g>`;
const art = (inner) => `<svg class="bg" viewBox="-22 -22 584 904" preserveAspectRatio="none" aria-hidden="true"><defs>${SKY}</defs>${inner}</svg>`;
const FRONT_ART = art(`<rect x="-30" y="-30" width="600" height="550" fill="url(#sky)"/>${rays(270, 415)}<circle cx="270" cy="400" r="190" fill="#FFD36B"/>
  ${wave(415, 135, [390, '270 412'], 402, '#3F93CF')}${boat(62, 432, 1)}${boat(482, 430, 0.8)}
  ${wave(455, 135, [485, '270 455'], 460, '#1F6FB2')}${wave(505, 150, [478, '290 505'], 495, '#1F3A5F')}${wave(770, 140, [742, '280 770'], 757, '#0A1F3D')}`);
const BACK_ART = art(`<rect x="-30" y="-30" width="600" height="260" fill="url(#sky)"/>${rays(270, 185)}
  ${wave(158, 135, [138, '270 158'], 150, '#3F93CF', 260)}${wave(182, 135, [204, '270 182'], 186, '#1F6FB2', 260)}${wave(212, 150, [194, '290 212'], 206, '#fff')}
  ${wave(800, 140, [772, '280 800'], 787, '#1F6FB2')}${wave(822, 150, [800, '290 822'], 814, '#0A1F3D')}`);

// ---------- make long text fit ----------
function shrink(el, tooBig, min) {
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (tooBig() && size > min) { size -= 0.25; el.style.fontSize = size + 'px'; }
}
function fitCard(item) {
  const tx = item.querySelector('.tx');
  tx.querySelectorAll('.pos, .dept').forEach((el) => shrink(el, () => el.offsetWidth > tx.clientWidth, 5));
  const name = tx.querySelector('.name');
  const used = () => [...tx.children].reduce((h, el) => h + el.offsetHeight + parseFloat(getComputedStyle(el).marginTop), 0);
  const tooBig = () => used() > tx.clientHeight || name.scrollWidth > name.clientWidth + 1;
  // name on one line; only a very long name (smaller than 7pt) goes to two lines
  name.style.whiteSpace = 'nowrap';
  shrink(name, tooBig, 7 * 96 / 72);
  if (tooBig()) { name.style.whiteSpace = ''; name.style.fontSize = ''; shrink(name, tooBig, 7); }
  const bt = item.querySelector('.bt'), info = item.querySelector('.info');
  shrink(info, () => bt.scrollHeight > bt.clientHeight + 1, 5);
}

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
    const position = e.position || e.department || '', dept = e.position && e.department !== e.position ? e.department : '';
    const place = o.address.replace(/^Barangay /, '');
    return `<div class="item" data-id="${esc(e.id)}"><div class="pair">
      <div class="card"><div class="in">${FRONT_ART}
        <div class="hd">
          <img class="seal" src="${SEAL_BRGY}" alt="">
          <div><div class="g">${esc(o.country)}<br>Santa Fe, Cebu</div><div class="b1">BARANGAY<br>TALISAY</div></div>
          <img class="seal" src="${SEAL_TOWN}" alt="">
        </div>
        ${e.photo ? `<div class="photo"><img src="${e.photo}" alt=""></div>` : '<label class="photo empty"><span>ADD PHOTO</span><input type="file" accept="image/*" hidden></label>'}
        <div class="tx">
          <div class="name">${esc(e.full_name)}</div>
          ${position ? `<div class="pos">${esc(position)}</div>` : ''}
          ${dept ? `<div class="dept">${esc(dept)}</div>` : ''}
        </div>
        <div class="no">EMPLOYEE NO.<b>${esc(e.employee_no)}</b></div>
      </div></div>
      <div class="card"><div class="in">${BACK_ART}
        <img class="seal bs" src="${SEAL_BRGY}" alt="">
        <div class="bt">
          <div class="t1">${esc(o.name)}</div><div class="t2">Santa Fe, Cebu</div>
          <div class="certify">This certifies that the person named on<br>this card is an employee of ${esc(o.address.split(',')[0])}.</div>
          <dl class="info"><dt>Name</dt><dd>${esc(e.full_name)}</dd>${position ? `<dt>Position</dt><dd>${esc(position)}</dd>` : ''}<dt>Employee No.</dt><dd>${esc(e.employee_no)}</dd></dl>
          <div class="note">This card is non-transferable. If found, please<br>return it to the Barangay Hall, ${esc(place)}.</div>
        </div>
        <div class="sign"><img class="sig" src="img/signature.png?v=2" alt=""><div class="line"></div><div class="who">${esc(o.signatory)}</div><div class="title">${esc(o.signatoryTitle)}</div></div>
      </div></div>
      </div>
      <div class="dl"><button data-side="front">Download front</button><button data-side="back">Download back</button></div>
    </div>`;
  });
  sheet.innerHTML = cards.join('');
  await Promise.all(['500', '600', '700', '800', '900'].map((w) => document.fonts.load(`${w} 11pt Montserrat`))).catch(() => {});
  sheet.querySelectorAll('.item').forEach(fitCard);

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
