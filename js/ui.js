// Utilitários de interface: formatação, folhas, pop-ups, skeletons, gráficos SVG leves.
import { prepararMoedas } from './moeda.mjs';
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FMT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = v => (document.documentElement.dataset.oculto === '1' ? 'R$ •••••' : FMT.format(Number(v || 0)));
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
export const diasAte = iso => { const [y, m, d] = iso.split('-').map(Number), h = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5); };
export const hoje = () => new Date().toLocaleDateString('sv');
export const num = v => {
  let s = String(v ?? '').trim().replace(/[^\d.,-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s); return Number.isFinite(n) ? n : 0;
};
export const pct = v => String(Number(v)).replace('.', ',');
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const mesLabel = m => { const [y, mm] = m.split('-'); return `${MESES[+mm - 1]} ${y}`; };
export const mesCurto = m => MESES[+m.split('-')[1] - 1].slice(0, 3);
export const addMes = (m, d) => { const [y, mm] = m.split('-').map(Number); const t = new Date(y, mm - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
// soma n meses a uma data AAAA-MM-DD (mantém o dia, ajusta ao fim do mês se precisar)
export const addMesData = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number), ult = new Date(y, m - 1 + n + 1, 0).getDate();
  return new Date(y, m - 1 + n, Math.min(d, ult)).toLocaleDateString('sv');
};
export const dataBR = d => d ? d.split('-').reverse().join('/') : '';
export const diaLabel = d => { const [y, m, dd] = d.split('-'); const t = new Date(y, m - 1, dd); const ont = new Date(); ont.setDate(ont.getDate() - 1);
  if (d === hoje()) return 'Hoje'; if (d === ont.toLocaleDateString('sv')) return 'Ontem';
  return t.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }); };

export const CATS = { Comida: '🍔', Jogos: '🎮', Lazer: '🎉', Transporte: '🚌', Estudos: '📚', Saúde: '💊', Roupas: '👕', Assinaturas: '📺', Presentes: '🎁', Casa: '🏠', Dívidas: '💳', 'Contas fixas': '🧾', Outros: '📦' };
export const PAL = ['#fbb726', '#f4511e', '#5aa9ff', '#2ecc8f', '#b57bff', '#ff7ab6', '#4dd4e6', '#9aa7c0'];

/* ---------- toast ---------- */
let tt;
export function toast(msg, erro) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = (erro ? '⚠️ ' : '') + msg; t.className = 'toast on' + (erro ? ' erro' : '');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800);
}

/* ---------- pilha de camadas (folhas e pop-ups) ---------- */
const pilha = [];
function fechar(w, rapido) {
  const i = pilha.indexOf(w); if (i >= 0) pilha.splice(i, 1);
  if (rapido) return w.remove();
  w.classList.remove('on'); setTimeout(() => w.remove(), 260);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && pilha.length) pilha[pilha.length - 1]._fechar(); });

export function sheet(titulo, html, { detalhe = false } = {}) {
  closeSheet(true);
  const w = document.createElement('div'); w.className = 'ov' + (detalhe ? ' detalhe-ov' : ''); w.id = 'sheet';
  w.innerHTML = `<div class="sh" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="grab"></div><div class="sh-h"><h3>${esc(titulo)}</h3><button class="ib" data-a="close" aria-label="Fechar">✕</button></div>${html}</div>`;
  if (w.querySelector('form')) w.classList.add('form-ov');
  prepararMoedas(w);
  document.body.appendChild(w); pilha.push(w); w._fechar = () => closeSheet();
  requestAnimationFrame(() => w.classList.add('on'));
  w.addEventListener('pointerdown', e => { if (e.target === w) closeSheet(); });
  const f = w.querySelector('input:not([type=radio]):not([type=hidden]):not([type=file]):not([type=checkbox]),select'); if (f && matchMedia('(min-width:900px)').matches) f.focus();
  return w;
}
export function closeSheet(rapido) { const w = $('#sheet'); if (w) fechar(w, rapido); }

/* Pop-up central. botoes: [{t, r, cls, valida}] · campos: [{n, rot, tipo, ph}]
   Devolve { r, v } (r = valor do botão tocado; v = campos) ou { r: false } ao cancelar. */
export function popup({ icone = '💬', titulo, texto = '', html = '', campos = [], botoes = [{ t: 'Entendi', r: true }], fechavel = true, valida }) {
  return new Promise(res => {
    const w = document.createElement('div'); w.className = 'ov pop';
    const cs = campos.map(c => `<label class="field"><span>${c.rot}</span><input name="${c.n}" type="${c.tipo || 'text'}" autocomplete="${c.tipo === 'password' ? 'current-password' : 'off'}" placeholder="${esc(c.ph || '')}"></label>`).join('');
    w.innerHTML = `<div class="pp" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="pp-i">${icone}</div><h3>${esc(titulo)}</h3>${texto ? `<p class="mut">${esc(texto)}</p>` : ''}${html}${cs}<div class="pp-b ${botoes.length === 2 ? 'dois' : ''}">${botoes.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}" ${b.valida && valida ? 'disabled' : ''}>${esc(b.t)}</button>`).join('')}</div></div>`;
    document.body.appendChild(w); pilha.push(w);
    const vals = () => Object.fromEntries([...w.querySelectorAll('input[name]')].map(i => [i.name, i.value]));
    let fim = false;
    const sair = r => { if (fim) return; fim = true; const v = vals(); fechar(w); res({ r, v }); };
    w._fechar = () => { if (fechavel) sair(false); };
    requestAnimationFrame(() => { w.classList.add('on'); const f = w.querySelector('input'); if (f) f.focus(); });
    const reavalia = () => { if (!valida) return; const ok = valida(vals()); w.querySelectorAll('button[data-i]').forEach(b => { if (botoes[+b.dataset.i].valida) b.disabled = !ok; }); };
    w.addEventListener('input', reavalia);
    w.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { const b = w.querySelector('button[data-i]:not(.sec):not([disabled])'); if (b) b.click(); } });
    w.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b && !b.disabled) sair(botoes[+b.dataset.i].r); else if (e.target === w && fechavel) sair(false); });
  });
}
export const aviso = (icone, titulo, texto, html = '') => popup({ icone, titulo, texto, html });

export async function confirmar({ titulo, texto, ok = 'Confirmar', icone = '⚠️', palavra = '', senha = false, perigo = true }) {
  const campos = [];
  if (palavra) campos.push({ n: 'p', rot: `Digite <b>${esc(palavra)}</b> para confirmar`, ph: palavra });
  if (senha) campos.push({ n: 's', rot: 'Sua senha', tipo: 'password' });
  const exige = campos.length > 0;
  const { r, v } = await popup({ icone, titulo, texto, campos, valida: exige ? v => (!palavra || String(v.p).trim().toUpperCase() === palavra) && (!senha || String(v.s).length > 0) : undefined,
    botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: ok, r: true, cls: perigo ? 'perigo' : '', valida: exige }] });
  return r ? (senha ? v : true) : false;
}

/* ---------- skeletons ---------- */
export const skel = (h = 110, cls = '') => `<div class="skel ${cls}" style="height:${h}px"></div>`;
export const skelLista = n => `<div class="grid">${Array.from({ length: n }, () => skel(76)).join('')}</div>`;

/* ---------- gráficos ---------- */
export function donut(itens) {
  const tot = itens.reduce((s, i) => s + i.v, 0); if (!tot) return '';
  let acc = 0;
  const arcos = itens.map((i, k) => { const p = i.v / tot * 100; const c = `<circle cx="18" cy="18" r="15.9155" stroke="${PAL[k % PAL.length]}" stroke-dasharray="${p.toFixed(2)} ${(100 - p).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`; acc += p; return c; }).join('');
  return `<svg class="donut" viewBox="0 0 36 36" role="img" aria-label="Gastos por categoria"><g transform="rotate(-90 18 18)">${arcos}</g><text x="18" y="19.5" text-anchor="middle" fill="currentColor" style="font:600 4.2px Poppins,sans-serif">${itens.length}</text><text x="18" y="23.5" text-anchor="middle" fill="#93a1bd" style="font:3px Inter,sans-serif">${itens.length > 1 ? 'categorias' : 'categoria'}</text></svg>`;
}
export function barras(meses) { // [{l, a, b}] a=entradas b=saídas
  const max = Math.max(1, ...meses.flatMap(m => [m.a, m.b])), W = 300, H = 120, bw = 14, g = W / meses.length;
  const h = v => Math.max(v ? 4 : 0, v / max * 92);
  return `<svg class="bars" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Entradas e saídas por mês">${meses.map((m, i) => { const x = i * g + g / 2;
    return `<rect x="${x - bw - 1}" y="${H - h(m.a)}" width="${bw}" height="${h(m.a)}" rx="7" fill="#2ecc8f" style="animation-delay:${i * 50}ms"/><rect x="${x + 1}" y="${H - h(m.b)}" width="${bw}" height="${h(m.b)}" rx="7" fill="#f4511e" style="animation-delay:${i * 50 + 30}ms"/><text x="${x}" y="${H + 14}" text-anchor="middle" fill="#93a1bd" style="font:9px Inter,sans-serif">${m.l}</text>`; }).join('')}</svg>`;
}
export function contar(el, ate) {
  const t0 = performance.now(), d = 700;
  const f = t => { const p = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = brl(ate * e); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}

/* ---------- imagens (logos e foto de perfil) ---------- */
// modo 'perfil': recorte quadrado em JPEG · modo 'logo': cabe inteira, mantém fundo transparente
export function fotoParaDataUrl(file, modo = 'logo') {
  return new Promise((ok, no) => {
    if (!file || !file.type.startsWith('image/')) return no(new Error('Escolha uma imagem'));
    if (file.size > 12e6) return no(new Error('Imagem grande demais (máx. 12 MB)'));
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(u);
      const lado = modo === 'perfil' ? 256 : 192, c = document.createElement('canvas'); c.width = c.height = lado;
      const x = c.getContext('2d');
      if (modo === 'perfil') {
        const s = Math.min(img.width, img.height);
        x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, lado, lado);
        return ok(c.toDataURL('image/jpeg', .85));
      }
      const k = Math.min(lado / img.width, lado / img.height), w = img.width * k, h = img.height * k;
      x.drawImage(img, (lado - w) / 2, (lado - h) / 2, w, h);
      let d = c.toDataURL('image/webp', .9); if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/png');
      if (d.length > 140000) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, lado, lado); d = c.toDataURL('image/jpeg', .8); }
      ok(d);
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('Imagem inválida')); }; img.src = u;
  });
}
