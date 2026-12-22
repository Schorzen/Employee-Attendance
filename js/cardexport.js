// Turns an ID card on the page into a print-ready PNG for the Epson L8050
// (PVC card 54 x 86 mm + 2 mm extra background on every side, 600 DPI).
const BLEED = 2, W_MM = 54 + BLEED * 2, H_MM = 86 + BLEED * 2, DPI = 600;
const PX_W = Math.round((W_MM / 25.4) * DPI), PX_H = Math.round((H_MM / 25.4) * DPI);
const CSS_W = (W_MM / 25.4) * 96, CSS_H = (H_MM / 25.4) * 96;

const cache = new Map();
function toDataUrl(url) {
  if (url.startsWith('data:')) return Promise.resolve(url);
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${url}`);
      return r.blob();
    }).then((b) => new Promise((ok, no) => {
      const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b);
    })).catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}

// The page's own card styles, with the font files embedded
let cssText = null;
async function cardCss() {
  if (cssText) return cssText;
  let css = document.getElementById('cardCss').textContent;
  for (const [, url] of [...css.matchAll(/url\(([^)]+)\)/g)]) css = css.replace(url, await toDataUrl(url));
  return (cssText = css);
}

export async function cardToPng(card) {
  const node = card.cloneNode(true);
  node.classList.add('export');
  node.querySelectorAll('input').forEach((i) => i.remove());
  for (const img of node.querySelectorAll('img')) img.setAttribute('src', await toDataUrl(img.getAttribute('src')));
  const style = document.createElement('style');
  style.textContent = await cardCss();
  const wrap = document.createElement('div');
  wrap.className = 'export-root';
  wrap.append(style, node);
  const xhtml = new XMLSerializer().serializeToString(wrap);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PX_W}" height="${PX_H}" viewBox="0.6 0.6 ${CSS_W} ${CSS_H}"><foreignObject x="0" y="0" width="${CSS_W + 4}" height="${CSS_H + 4}">${xhtml}</foreignObject></svg>`;
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();
  const c = document.createElement('canvas'); c.width = PX_W; c.height = PX_H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PX_W, PX_H);
  ctx.drawImage(image, 0, 0, PX_W, PX_H);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('The browser could not create the image.');
  return withDpi(new Uint8Array(await blob.arrayBuffer()));
}

// ---------- small file helpers ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

// Write the DPI into the PNG so print software knows the real size
function withDpi(png) {
  const chunk = new Uint8Array(21), v = new DataView(chunk.buffer), ppm = Math.round(DPI / 0.0254);
  v.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); // "pHYs"
  v.setUint32(8, ppm); v.setUint32(12, ppm); chunk[16] = 1;
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(png.length + 21);
  out.set(png.subarray(0, 33)); out.set(chunk, 33); out.set(png.subarray(33), 54); // 33 = after IHDR
  return out;
}

// Plain ZIP (PNG files are already compressed)
export function makeZip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let offset = 0, dirSize = 0;
  for (const { name, data } of files) {
    const n = enc.encode(name), crc = crc32(data);
    const h = new Uint8Array(30 + n.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
    v.setUint16(10, time, true); v.setUint16(12, date, true); v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, n.length, true); h.set(n, 30);
    const c = new Uint8Array(46 + n.length), w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); c.set(h.subarray(4, 30), 6); w.setUint32(42, offset, true); c.set(n, 46);
    parts.push(h, data); dir.push(c); offset += h.length + data.length; dirSize += c.length;
  }
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, dirSize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}

export function saveFile(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
