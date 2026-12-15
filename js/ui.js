// Utilitários de interface: formatação, folhas (modais), gráficos SVG leves.
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const hoje = () => new Date().toLocaleDateString('sv');
export const num = v => {
  let s = String(v ?? '').trim().replace(/[^\d.,-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s); return Number.isFinite(n) ? n : 0;
};
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const mesLabel = m => { const [y, mm] = m.split('-'); return `${MESES[+mm - 1]} ${y}`; };
export const mesCurto = m => MESES[+m.split('-')[1] - 1].slice(0, 3);
export const addMes = (m, d) => { const [y, mm] = m.split('-').map(Number); const t = new Date(y, mm - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
export const diaLabel = d => { const [y, m, dd] = d.split('-'); const t = new Date(y, m - 1, dd); const h = hoje(); const ont = new Date(); ont.setDate(ont.getDate() - 1);
  if (d === h) return 'Hoje'; if (d === ont.toLocaleDateString('sv')) return 'Ontem';
  return t.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }); };

export const CATS = { Comida: '🍔', Jogos: '🎮', Lazer: '🎉', Transporte: '🚌', Estudos: '📚', Saúde: '💊', Roupas: '👕', Assinaturas: '📺', Presentes: '🎁', Casa: '🏠', Outros: '🧾' };
export const PAL = ['#fbb726', '#f4511e', '#5aa9ff', '#2ecc8f', '#b57bff', '#ff7ab6', '#4dd4e6', '#9aa7c0'];

let tt;
export function toast(msg, erro) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.className = 'toast on' + (erro ? ' erro' : '');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600);
}

export function sheet(titulo, html) {
  closeSheet(true);
  const w = document.createElement('div'); w.className = 'ov'; w.id = 'sheet';
  w.innerHTML = `<div class="sh" role="dialog" aria-modal="true"><div class="grab"></div><div class="sh-h"><h3>${esc(titulo)}</h3><button class="ib" data-a="close" aria-label="Fechar">✕</button></div>${html}</div>`;
  document.body.appendChild(w);
  requestAnimationFrame(() => w.classList.add('on'));
  w.addEventListener('mousedown', e => { if (e.target === w) closeSheet(); });
  const f = w.querySelector('input:not([type=radio]):not([type=hidden]):not([type=file]),select'); if (f && matchMedia('(min-width:900px)').matches) f.focus();
  return w;
}
export function closeSheet(rapido) {
  const w = $('#sheet'); if (!w) return;
  if (rapido) return w.remove();
  w.classList.remove('on'); setTimeout(() => w.remove(), 300);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// Confirmação em folha; se "palavra" for dada, exige digitá-la.
export function confirmar({ titulo, texto, ok = 'Confirmar', palavra = '' }) {
  return new Promise(res => {
    const w = sheet(titulo, `<p class="mut" style="margin-bottom:14px">${esc(texto)}</p>
      ${palavra ? `<label class="field"><span>Digite <b>${esc(palavra)}</b> para confirmar</span><input id="cw" autocomplete="off"></label>` : ''}
      <div class="row2" style="margin-top:14px"><button class="btn sec" data-r="0">Cancelar</button><button class="btn perigo" data-r="1" ${palavra ? 'disabled' : ''}>${esc(ok)}</button></div>`);
    const b = w.querySelector('[data-r="1"]'), i = w.querySelector('#cw');
    if (i) i.addEventListener('input', () => { b.disabled = i.value.trim().toUpperCase() !== palavra; });
    w.addEventListener('click', e => { const r = e.target.closest('[data-r]'); if (r) { closeSheet(); res(r.dataset.r === '1'); } else if (e.target.closest('[data-a=close]') || e.target === w) res(false); });
  });
}

export function donut(itens) {
  const tot = itens.reduce((s, i) => s + i.v, 0); if (!tot) return '';
  let acc = 0;
  const arcos = itens.map((i, k) => { const p = i.v / tot * 100; const c = `<circle cx="18" cy="18" r="15.9155" stroke="${PAL[k % PAL.length]}" stroke-dasharray="${p.toFixed(2)} ${(100 - p).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" style="animation-delay:${k * 90}ms"/>`; acc += p; return c; }).join('');
  return `<svg class="donut" viewBox="0 0 36 36" role="img" aria-label="Gastos por categoria"><g transform="rotate(-90 18 18)">${arcos}</g><text x="18" y="19.5" text-anchor="middle" fill="currentColor" style="font:600 4.2px Poppins,sans-serif">${itens.length}</text><text x="18" y="23.5" text-anchor="middle" fill="#93a1bd" style="font:3px Inter,sans-serif">${itens.length > 1 ? 'categorias' : 'categoria'}</text></svg>`;
}

export function barras(meses) { // [{l, a, b}] a=entradas b=saídas
  const max = Math.max(1, ...meses.flatMap(m => [m.a, m.b])), W = 300, H = 120, bw = 14, g = W / meses.length;
  const h = v => Math.max(v ? 3 : 0, v / max * 92);
  return `<svg class="bars" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Entradas e saídas por mês">${meses.map((m, i) => { const x = i * g + g / 2;
    return `<rect x="${x - bw - 1}" y="${H - h(m.a)}" width="${bw}" height="${h(m.a)}" rx="4" fill="#2ecc8f" style="animation-delay:${i * 70}ms"/><rect x="${x + 1}" y="${H - h(m.b)}" width="${bw}" height="${h(m.b)}" rx="4" fill="#f4511e" style="animation-delay:${i * 70 + 40}ms"/><text x="${x}" y="${H + 14}" text-anchor="middle" fill="#93a1bd" style="font:9px Inter,sans-serif">${m.l}</text>`; }).join('')}</svg>`;
}

export function contar(el, ate) {
  const t0 = performance.now(), d = 900;
  const f = t => { const p = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = brl(ate * e); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}

export function fotoParaDataUrl(file, lado = 256) {
  return new Promise((ok, no) => {
    if (!file || !file.type.startsWith('image/')) return no(new Error('Escolha uma imagem'));
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = lado; const s = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, lado, lado); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .82)); };
    img.onerror = () => no(new Error('Imagem inválida')); img.src = u;
  });
}
