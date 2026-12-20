// Lógica pura da v1.2 (sem tela): projeção, importador de extrato, lembrete de calendário e backup com hash.

/* ---------- projeção de caixinha ---------- */
// IR regressivo da renda fixa: quanto mais tempo parado, menor a alíquota (estimativa).
export const irAliquota = meses => (meses <= 6 ? .225 : meses <= 12 ? .20 : meses <= 24 ? .175 : .15);
export function projetar({ saldo = 0, aporte = 0, meses = 12, taxaMes = 0, inflacao = 0 }) {
  let s = saldo; for (let i = 0; i < meses; i++) s = (s + aporte) * (1 + taxaMes);
  const aportado = aporte * meses, rend = Math.max(0, s - saldo - aportado);
  const aliq = taxaMes > 0 ? irAliquota(meses) : 0, ir = rend * aliq, liquido = s - ir;
  const fator = inflacao > 0 ? Math.pow(1 + inflacao / 100, meses / 12) : 1;
  return { bruto: s, aportado, rend, aliq, ir, liquido, real: liquido / fator, inicial: saldo };
}
export const mesesAteMeta = (falta, aporte) => (falta <= 0 ? 0 : aporte > 0 ? Math.ceil(falta / aporte) : Infinity);

/* ---------- importador de extrato CSV ---------- */
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/_+/g, ' ').trim();
export function parseCsv(txt) {
  txt = String(txt).replace(/^\ufeff/, '');
  const prim = txt.split(/\r?\n/).find(l => l.trim()) || '';
  const sep = [';', '\t', ','].map(s => [s, prim.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { r.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; r.push(c); c = ''; if (r.some(x => x.trim())) rows.push(r); r = []; }
    else c += ch;
  }
  r.push(c); if (r.some(x => x.trim())) rows.push(r);
  return rows;
}
export function dataISO(s) {
  const m = String(s).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})|^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const [y, mo, d] = m[1] ? [+m[3], +m[2], +m[1]] : [+m[4], +m[5], +m[6]];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export function valorBR(s) {
  let t = String(s).replace(/[R$\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  if (!t) return null;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = t.replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null; // rejeita letras e centavo quebrado
  return Math.round(parseFloat(t) * 100) / 100;
}
// devolve { linhas: [{data, desc, valor}], invalidas, erro }
export function lerExtrato(rows) {
  const ix = (h, ks, ruim = []) => h.findIndex(c => ks.some(k => c.includes(k)) && !ruim.some(k => c.includes(k)));
  let cab = -1, I = {};
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const h = rows[i].map(norm);
    const d = ix(h, ['data', 'date']), v = ix(h, ['valor', 'amount', 'value'], ['saldo', 'balance']);
    if (d >= 0 && v >= 0 && d !== v) { cab = i; I = { d, v, t: ix(h, ['descri', 'histor', 'detalhe', 'estabelec', 'transaction type', 'tipo de transa', 'lancamento'], ['data', 'date']) }; break; }
  }
  if (cab < 0) return { linhas: [], invalidas: 0, erro: 'Não encontrei as colunas de data e valor. O arquivo precisa ter cabeçalho com “data”, “descrição” e “valor”.' };
  const linhas = []; let invalidas = 0;
  for (const r of rows.slice(cab + 1)) {
    const data = dataISO(r[I.d] ?? ''), valor = valorBR(r[I.v] ?? '');
    if (!data || valor === null || valor === 0) { invalidas++; continue; }
    linhas.push({ data, valor, desc: String(I.t >= 0 ? r[I.t] ?? '' : '').trim().slice(0, 120) });
  }
  const total = linhas.length + invalidas;
  if (!linhas.length || invalidas > total * .2) return { linhas: [], invalidas, erro: `Arquivo recusado: ${invalidas} de ${total} linhas com data ou valor inválido (coluna trocada, separador errado ou centavo quebrado).` };
  return { linhas, invalidas, erro: null };
}
export const regrasDeTexto = t => String(t).split(/\r?\n/).map(l => l.split('=')).filter(p => p.length === 2 && p[0].trim() && p[1].trim()).slice(0, 60).map(p => ({ p: p[0].trim().slice(0, 40), c: p[1].trim().slice(0, 40) }));
export const regrasParaTexto = rs => (rs || []).map(r => `${r.p}=${r.c}`).join('\n');
export const categoriaPorRegra = (desc, regras) => { const d = norm(desc), r = (regras || []).find(x => d.includes(norm(x.p))); return r ? r.c : null; };

/* ---------- lembrete de calendário (.ics) ---------- */
const ics = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
export function gerarIcs({ nome, fim, cancelarAte, valor, onde }) {
  const [y, m, d] = fim.split('-').map(Number), [ay, am, ad] = (cancelarAte || fim).split('-').map(Number);
  const ev = new Date(ay, am - 1, ad - (cancelarAte ? 0 : 1), 9, 0), p = n => String(n).padStart(2, '0');
  const dt = `${ev.getFullYear()}${p(ev.getMonth() + 1)}${p(ev.getDate())}T090000`, fimDt = `${ev.getFullYear()}${p(ev.getMonth() + 1)}${p(ev.getDate())}T093000`;
  const desc = `O teste grátis de ${nome} acaba em ${p(d)}/${p(m)}/${y}.${valor ? ` Depois cobra R$ ${Number(valor).toFixed(2).replace('.', ',')}.` : ''}${onde ? ' ' + onde : ''} Cancele antes para não ser cobrado.`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GVC Capital//PT', 'BEGIN:VEVENT', `UID:${dt}-${ics(nome)}@gvc-capital`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`, `DTSTART:${dt}`, `DTEND:${fimDt}`,
    `SUMMARY:${ics('Cancelar ' + nome + ' antes de cobrar')}`, `DESCRIPTION:${ics(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${ics('Cancelar ' + nome)}`, 'TRIGGER:-P2D', 'END:VALARM',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${ics('Cancelar ' + nome)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
}

/* ---------- backup com impressão digital (SHA-256) ---------- */
export async function sha256(txt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const LISTAS = ['rendas', 'contas', 'caixinhas', 'lancamentos', 'dividas', 'fixos', 'testes'];
export async function montarBackup(tabelas, versao) {
  return { app: 'GVC Capital', versao, gerado: new Date().toISOString(), sha256: await sha256(JSON.stringify(tabelas)), tabelas };
}
export async function verificarBackup(o) {
  if (!o || o.app !== 'GVC Capital' || !o.tabelas || typeof o.tabelas !== 'object') return { ok: false, erro: 'Não parece um backup do GVC Capital.' };
  for (const k of LISTAS) if (!Array.isArray(o.tabelas[k])) return { ok: false, erro: `Backup incompleto: falta a lista “${k}”.` };
  if (o.tabelas.lancamentos.some(l => !l.id || !l.tipo || !(Number(l.valor) > 0) || !dataISO(l.data))) return { ok: false, erro: 'Há lançamentos com dados quebrados.' };
  if (await sha256(JSON.stringify(o.tabelas)) !== o.sha256) return { ok: false, erro: 'A impressão digital não bate: o arquivo foi alterado ou corrompeu.' };
  return { ok: true, contagem: Object.fromEntries(LISTAS.map(k => [k, o.tabelas[k].length])), gerado: o.gerado, versao: o.versao };
}
