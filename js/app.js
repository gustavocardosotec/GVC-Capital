import { entrar, temSessao, db, sair, trocarSenha } from './api.js';
import { $, esc, brl, num, pct, hoje, mesLabel, mesCurto, addMes, addMesData, dataBR, diaLabel, CATS, PAL, toast, sheet, closeSheet, popup, aviso, confirmar, skel, skelLista, donut, barras, contar, fotoParaDataUrl, uid, diasAte } from './ui.js';
import { projetar, mesesAteMeta, parseCsv, lerExtrato, regrasDeTexto, regrasParaTexto, categoriaPorRegra, gerarIcs, montarBackup, verificarBackup } from './calc.js';
import { gerarXlsx } from './planilha.js';
import { criarBanco } from './banco.js';
import { criarAnexos } from './anexos.js';

const { versao: VERSAO, site: SITE, notas: NOTAS, titulo: TITULO, descricao: DESC } = window.GVC; // fonte única: version.json
const DEF = { nome: 'Gustavo', foto: null, meta_mensal: 0, tema: 'escuro', valor_hora: null, fechado_ate: null, regras: [] };
const S = { pronto: false, cfg: { ...DEF }, rendas: [], contas: [], caixinhas: [], lanc: [], dividas: [], fixos: [], testes: [], anexos: [], est: new Set(), ro: false, mes: hoje().slice(0, 7), filtro: 'tudo', fTipo: 'tudo' };
const TIPOS = { conta: ['🏦', 'Conta bancária'], investimento: ['📈', 'Investimento'], renda_fixa: ['🏛️', 'Renda fixa'], bolsa: ['📊', 'Bolsa de valores'], cripto: ['🪙', 'Criptomoedas'], fundo: ['🧺', 'Fundo'], poupanca: ['🐷', 'Poupança'], cofrinho: ['🐖', 'Cofrinho'], carteira: ['👛', 'Dinheiro na carteira'], outro: ['📦', 'Outro'] };
const DTIPOS = { parcelado: ['🛍️', 'Compra parcelada'], pagar_depois: ['⏳', 'Pagar depois'], conta: ['📄', 'Conta a pagar'], emprestimo: ['🤝', 'Empréstimo'], outro: ['📦', 'Outra dívida'] };
const FREQ = { mensal: 'por mês', semanal: 'por semana', unica: 'uma vez' };
const BANCOS = ['💜 Nubank', '🧡 Inter', '🟠 Itaú', '🔴 Bradesco', '💙 Caixa', '💛 Banco do Brasil', '🟢 PicPay', '⚫ C6'];
const RENDAS = ['🏭 SENAI', '🎓 Pé de meia', '💼 Salário', '💻 Freela', '🎁 Mesada'];
const FIXOS = ['💡 Luz', '💧 Água', '🌐 Internet', '📱 Celular', '🏠 Aluguel', '🔥 Gás', '📺 Streaming', '🎓 Mensalidade'];
const ROTAS = [['home', '🏠', 'Início'], ['extrato', '🧾', 'Extrato'], ['contas', '🏦', 'Contas'], ['rendas', '💰', 'Rendas'], ['caixinhas', '🎯', 'Caixinhas'], ['dividas', '💳', 'Dívidas'], ['fixos', '📌', 'Gastos fixos'], ['relatorios', '📊', 'Relatórios'], ['backup', '💾', 'Backup'], ['ajustes', '⚙️', 'Ajustes']];
const MAIS = [['rendas', '💰', 'Rendas'], ['caixinhas', '🎯', 'Caixinhas'], ['dividas', '💳', 'Dívidas'], ['fixos', '📌', 'Gastos fixos'], ['relatorios', '📊', 'Relatórios'], ['backup', '💾', 'Backup'], ['painel', '📱', 'Painel (resumo)'], ['conta', '👤', 'Minha conta'], ['ajustes', '⚙️', 'Ajustes do app']];
const SUB = ['mais', 'admin', ...MAIS.map(m => m[0])];
const desktop = () => matchMedia('(min-width:900px)').matches;

/* ---------- dados ---------- */
const sum = (a, f) => a.reduce((s, x) => s + Number(f(x) || 0), 0);
const arm = () => (sessionStorage.getItem('gvc.session') ? sessionStorage : localStorage);
const doMes = m => { if (m.includes('..')) { const [de, ate] = m.split('..'); return S.lanc.filter(l => l.data >= de && l.data <= ate); } return S.lanc.filter(l => l.data.startsWith(m)); }; // m = '2026-12', '2026', '' (tudo) ou 'de..ate'
const doMesCalc = m => doMes(m).filter(l => l.categoria !== 'Ajuste'); // ajuste de conferência não entra nos totais
const indexa = () => { S.est = new Set(S.lanc.filter(l => l.estorno_de).map(l => l.estorno_de)); };
const livre = l => { const o = l.estorno_de ? byId(S.lanc, l.estorno_de) : l; return !!o && !o.fixo_id && !o.divida_id; };
// estorno de gasto abate o gasto; estorno de entrada abate a entrada
const resumo = m => { const L = doMesCalc(m), t = (k, e) => sum(L.filter(l => l.tipo === k && !!l.estorno_de === e), l => l.valor); return { ent: t('renda', false) - t('gasto', true), sai: t('gasto', false) - t('renda', true), apo: sum(L.filter(l => l.tipo === 'aporte'), l => l.valor) - sum(L.filter(l => l.tipo === 'resgate'), l => l.valor) }; };
const gastoLivre = m => { const L = doMesCalc(m).filter(livre); return sum(L.filter(l => l.tipo === 'gasto' && !l.estorno_de), l => l.valor) - sum(L.filter(l => l.tipo === 'renda' && l.estorno_de), l => l.valor); };
const madrugada = l => { if (!l.created_at || new Date(l.created_at).toLocaleDateString('sv') !== l.data) return false; const h = new Date(l.created_at).getHours(); return h >= 23 || h < 5; };
const patrimonio = () => sum(S.contas, c => c.saldo) + sum(S.caixinhas, c => c.guardado);
// CDI individual: taxa do CDI do item (por ano ou por mês) × % do CDI que o item rende
const taxaMes = x => { const t = Number(x.cdi_taxa) || 0, p = Number(x.cdi_pct) || 0; if (!t || !p) return 0; const e = t * p / 10000; return x.cdi_periodo === 'mes' ? e : Math.pow(1 + e, 1 / 12) - 1; };
const rendMes = x => (x.saldo !== undefined ? Number(x.saldo) : Number(x.guardado)) * taxaMes(x);
const rendTotal = () => sum(S.contas, rendMes) + sum(S.caixinhas, rendMes);
const cdiTxt = x => (Number(x.cdi_pct) > 0 && Number(x.cdi_taxa) > 0) ? `${pct(x.cdi_pct)}% de CDI ${pct(x.cdi_taxa)}% a.${x.cdi_periodo === 'mes' ? 'm.' : 'a.'} ≈ ${brl(rendMes(x))}/mês` : '';
const porCat = m => { const o = {}; doMesCalc(m).forEach(l => { const k = l.categoria || 'Outros'; if (l.tipo === 'gasto' && !l.estorno_de) o[k] = (o[k] || 0) + Number(l.valor); else if (l.tipo === 'renda' && l.estorno_de) o[k] = (o[k] || 0) - Number(l.valor); }); return Object.entries(o).filter(e => e[1] > 0.005).sort((a, b) => b[1] - a[1]); };
const emojiCat = k => CATS[k] || '🏷️';
const byId = (arr, id) => arr.find(x => x.id === id);
const AX = criarAnexos({ S, db, esc, toast, popup, confirmar, uid, dataBR, atualizar: () => view() }); // comprovantes (v1.7)
const mensalDe = r => (!r.ativa ? 0 : r.frequencia === 'mensal' ? Number(r.valor) : r.frequencia === 'semanal' ? Number(r.valor) * 4.345 : 0);
const primeiro = n => (!n || n === 'GVC Capital' ? 'Gustavo' : String(n).split(' ')[0]);
const saud = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const img = (f, fb) => (f && /^data:image\/(png|jpeg|webp);base64,/.test(String(f)) ? `<img src="${esc(f)}" alt="">` : fb);
const ic = (x, fb) => `<span class="ic">${img(x.foto, esc(x.emoji || fb))}</span>`;
// dívidas e fixos
const fixoPago = (f, m) => S.lanc.some(l => l.fixo_id === f.id && l.data.startsWith(m) && !S.est.has(l.id));
const testesAlerta = () => S.testes.filter(t => !t.cancelado && diasAte(t.fim) <= 3).sort((a, b) => (a.fim < b.fim ? -1 : 1));
const mediaMeses = (f, n = 3) => { const ms = Array.from({ length: n }, (_, i) => addMes(hoje().slice(0, 7), -i)).filter(m => doMes(m).length); return ms.length ? sum(ms, f) / ms.length : 0; };
const dQuit = d => d.pagas >= d.parcelas;
const dRest = d => Math.max(0, d.parcelas - d.pagas) * Number(d.valor_parcela);
const dProx = d => (d.venc && !dQuit(d) ? addMesData(d.venc, d.pagas) : null);
const devendo = () => sum(S.dividas, dRest);
const dataFixo = (f, m) => { if (!f.dia) return null; const u = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(); return `${m}-${String(Math.min(f.dia, u)).padStart(2, '0')}`; };
function aPagar() {
  const m = hoje().slice(0, 7), fim = `${m}-31`, h = hoje(), out = [];
  S.fixos.filter(f => f.ativo && !fixoPago(f, m)).forEach(f => { const q = dataFixo(f, m); out.push({ k: 'fixo', id: f.id, nome: f.nome, emoji: f.emoji || '🧾', foto: f.foto, valor: f.valor, quando: q, atrasado: !!q && q < h }); });
  S.dividas.filter(d => !dQuit(d)).forEach(d => { const q = dProx(d); if (q && q <= fim) out.push({ k: 'divida', id: d.id, nome: `${d.nome} (${d.pagas + 1}/${d.parcelas})`, emoji: d.emoji || '💳', foto: d.foto, valor: d.valor_parcela, quando: q, atrasado: q < h }); });
  return out.sort((a, b) => (a.quando || '9') < (b.quando || '9') ? -1 : 1);
}

async function carregar() {
  const d = await db('all');
  Object.assign(S, { pronto: true, cfg: { ...DEF, ...(d.config || {}) }, rendas: d.rendas, contas: d.contas, caixinhas: d.caixinhas, lanc: d.lancamentos, dividas: d.dividas || [], fixos: d.fixos || [], testes: d.testes || [], anexos: d.anexos || [] });
  indexa();
  try { arm().setItem('gvc.cache', JSON.stringify({ cfg: S.cfg, rendas: S.rendas, contas: S.contas, caixinhas: S.caixinhas, lanc: S.lanc, dividas: S.dividas, fixos: S.fixos, testes: S.testes, anexos: S.anexos })); } catch { /* cheio */ }
  tema();
}
function tema() {
  const t = S.cfg.tema === 'claro' ? 'claro' : 'escuro';
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').content = t === 'claro' ? '#eef1f8' : '#101c33';
}
function falha(e) {
  if (e.status === 401) return sair();
  const m = String(e.message || '');
  toast(e instanceof TypeError ? 'Sem conexão com a internet' : /column|schema cache|relation/i.test(m) ? 'Falta atualizar o banco (rode o SQL 005 no Supabase)' : (m || 'Algo deu errado'), true);
}
async function comLoad(btn, fn) {
  if (btn) { btn.classList.add('load'); btn.disabled = true; }
  try { return await fn(); } finally { if (btn) { btn.classList.remove('load'); btn.disabled = false; } }
}
async function salvar(btn, fn, msg) {
  try { await comLoad(btn, async () => { await fn(); await carregar(); }); closeSheet(); view(); toast(msg); } catch (e) { falha(e); }
}

/* ---------- peças ---------- */
const navMes = () => `<div class="mes"><button class="ib" data-a="mes" data-d="-1" aria-label="Mês anterior">‹</button><b>${mesLabel(S.mes)}</b><button class="ib" data-a="mes" data-d="1" aria-label="Próximo mês">›</button></div>`;
const vazio = (e, t, b) => `<div class="vazio"><b>${e}</b>${t}${b || ''}</div>`;
const topo = (titulo, sub, back) => `<div class="top">${back ? `<a class="ib vm" href="${back === 1 ? '#/mais' : back}" aria-label="Voltar">‹</a>` : ''}<div class="sp"><h1>${titulo}</h1>${sub ? `<small>${sub}</small>` : ''}</div><button class="ib" data-a="oculto" aria-label="Ocultar valores">${ocBtn()}</button><button class="ib" data-a="tema" aria-label="Trocar tema">${S.cfg.tema === 'claro' ? '🌙' : '☀️'}</button></div>`;
const campo = (rot, inp) => `<label class="field"><span>${rot}</span>${inp}</label>`;
const chips = (lista, a) => `<div class="chips">${lista.map(x => `<button type="button" class="chip" data-a="${a}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
const itemL = l => {
  const c = byId(S.contas, l.conta_id), cx = byId(S.caixinhas, l.caixinha_id), rd = byId(S.rendas, l.renda_id), est = !!l.estorno_de, estd = S.est.has(l.id);
  const e = est ? '↩️' : l.tipo === 'gasto' ? emojiCat(l.categoria) : l.tipo === 'renda' ? (rd ? rd.emoji : '💰') : (cx ? cx.emoji : '🎯');
  const sinal = est ? '↩' : { renda: '+', gasto: '−', aporte: '→', resgate: '←' }[l.tipo];
  const cor = est ? 'mut' : l.tipo === 'renda' ? 'pos' : l.tipo === 'gasto' ? 'neg' : 'mut';
  const noite = l.tipo === 'gasto' && !est && livre(l) && madrugada(l);
  const sub = [(l.tipo === 'aporte' || l.tipo === 'resgate') ? (cx ? cx.nome : 'Caixinha') : l.categoria, c ? c.nome : '', estd ? 'estornado' : '', noite ? '🌙 de madrugada' : '', AX.conta('lancamento', l.id) ? `📎 ${AX.conta('lancamento', l.id)}` : ''].filter(Boolean).join(' · ');
  return `<button class="li" ${estd ? 'style="opacity:.55"' : ''} data-a="editL" data-id="${l.id}"><span class="ic">${e}</span><span class="sp"><div class="t">${esc(l.descricao || l.categoria || 'Lançamento')}</div><div class="d">${esc(sub)}</div></span><span class="val ${cor}">${sinal} ${brl(l.valor)}</span></button>`;
};
const itemP = a => `<button class="li" data-a="${a.k === 'fixo' ? 'pagarFixo' : 'pagarDivida'}" data-id="${a.id}"><span class="ic">${img(a.foto, esc(a.emoji))}</span><span class="sp"><div class="t">${esc(a.nome)}</div><div class="d">${a.quando ? (a.atrasado ? '⚠️ Atrasado desde ' : 'Vence ') + dataBR(a.quando).slice(0, 5) : 'Sem dia definido'}</div></span><span class="val">${brl(a.valor)}</span></button>`;
const ocBtn = () => (document.documentElement.dataset.oculto === '1' ? '🙈' : '👁️');
const barra = (p, cls = '') => `<div class="bar ${cls}"><i data-w="${Math.max(0, Math.min(100, p))}"></i></div>`;
const addBtn = (a, t) => `<button class="btn" style="margin-top:16px" data-a="${a}">＋ ${t}</button>`;

/* ---------- telas ---------- */
const V = {};
function skeleton() {
  return `<div class="top"><div class="skel c" style="width:48px;height:48px;flex:none"></div><div class="sp grid" style="gap:8px"><div class="skel pill" style="height:16px;width:70%"></div><div class="skel pill" style="height:12px;width:45%"></div></div></div><div class="grid">${skel(150)}${skel(96)}${skel(96)}${skel(96)}</div>`;
}
V.home = () => {
  const r = resumo(S.mes), pat = patrimonio(), rend = rendTotal(), cats = porCat(S.mes), tot = sum(cats, c => c[1]), lim = Number(S.cfg.meta_mensal), livreM = gastoLivre(S.mes), ult = S.lanc.slice(0, 5), dev = devendo(), ap = aPagar().slice(0, 4), tl = testesAlerta();
  const novo = !S.contas.length && !S.lanc.length;
  return `<div class="top" style="--i:0"><button class="av" data-a="gaveta" aria-label="Minha conta">${img(S.cfg.foto, '😎')}</button><div class="sp"><h1>${saud()}, ${esc(primeiro(S.cfg.nome))}!</h1><small>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</small></div><a class="ib vm" href="#/painel" aria-label="Voltar ao painel">📊</a><button class="ib" data-a="oculto" aria-label="Ocultar valores">${ocBtn()}</button><button class="ib" data-a="tema" aria-label="Trocar tema">${S.cfg.tema === 'claro' ? '🌙' : '☀️'}</button></div>
  <div class="grid dash">
   <div class="hero c8" style="--i:1"><small>Patrimônio total</small><div class="big num" data-conta="${pat}">${brl(pat)}</div><span class="badge">📈 rendendo ~${brl(rend)} por mês</span>${dev > 0 ? `<span class="badge" style="margin-left:6px">💳 devendo ${brl(dev)}</span>` : ''}</div>
   <div class="card c4" style="--i:2"><div class="stats"><div class="stat"><small class="mut">Entrou</small><div class="v pos">${brl(r.ent)}</div></div><div class="stat"><small class="mut">Saiu</small><div class="v neg">${brl(r.sai)}</div></div></div>
    <div style="margin-top:14px"><div class="row"><small class="mut sp">${lim > 0 ? 'Gasto livre' : 'Sobrou no mês'}</small><b class="num">${lim > 0 ? (livreM > lim ? `🚨 estourou ${brl(livreM - lim)}` : brl(lim - livreM) + ' livres') : brl(r.ent - r.sai - r.apo)}</b></div>
    ${lim > 0 ? `<div style="margin-top:8px">${barra(livreM / lim * 100, livreM > lim * .9 ? 'red' : '')}</div>` : ''}</div></div>
   ${novo ? `<div class="card c12" style="--i:3"><h2>Comece por aqui 🚀</h2><div class="passo"><b>🏦</b><span class="sp">Cadastre uma conta ou investimento</span><button class="btn sm sec" data-a="novaConta">Adicionar</button></div><div class="passo"><b>💰</b><span class="sp">Cadastre uma fonte de renda</span><button class="btn sm sec" data-a="novaRenda">Adicionar</button></div><div class="passo"><b>💸</b><span class="sp">Anote seu primeiro gasto</span><button class="btn sm" data-a="novo" data-t="gasto">Anotar</button></div></div>` : `
   ${tl.length ? `<div class="card c12 alerta" style="--i:3"><h2>⏰ Cancele antes de cobrar</h2>${tl.map(t => `<button class="li" data-a="editTeste" data-id="${t.id}"><span class="ic">${img(t.foto, esc(t.emoji || '🎁'))}</span><span class="sp"><div class="t">${esc(t.nome)}</div><div class="d">${diasAte(t.fim) < 0 ? 'Já passou da data de cobrança' : diasAte(t.fim) === 0 ? 'Cobra hoje' : 'Cobra em ' + diasAte(t.fim) + (diasAte(t.fim) === 1 ? ' dia' : ' dias')}</div></span><span class="val">${Number(t.valor) ? brl(t.valor) : ''}</span></button>`).join('')}</div>` : ''}
   ${ap.length ? `<div class="card c12" style="--i:3"><div class="row"><h2 class="sp">A pagar</h2><a href="#/fixos" class="mut" style="text-decoration:none">ver tudo</a></div>${ap.map(itemP).join('')}</div>` : ''}
   <div class="card c6" style="--i:4"><h2>Gastos por categoria</h2>${navMes()}
    ${cats.length ? `<div class="row">${donut(cats.map(c => ({ v: c[1] })))}<div class="leg">${cats.slice(0, 5).map((c, i) => `<div><i style="background:${PAL[i]}"></i><span>${emojiCat(c[0])} ${esc(c[0])}</span><b>${Math.round(c[1] / tot * 100)}%</b></div>`).join('')}</div></div>` : vazio('🫙', 'Nenhum gasto neste mês.')}</div>
   <div class="card c6" style="--i:5"><h2>Caixinhas</h2>${S.caixinhas.length ? `<div class="grid">${S.caixinhas.slice(0, 4).map(cx => { const p = cx.meta > 0 ? cx.guardado / cx.meta * 100 : 0; return `<div><div class="row"><span class="ic" style="width:32px;height:32px;font-size:1rem">${img(cx.foto, esc(cx.emoji))}</span><span class="sp">${esc(cx.nome)}</span><b class="num">${brl(cx.guardado)}</b></div><div style="margin-top:6px">${barra(p)}</div></div>`; }).join('')}</div>` : vazio('🎯', 'Separe dinheiro para seus objetivos.', '<br><a class="btn sm sec" style="margin-top:10px" href="#/caixinhas">Criar caixinha</a>')}</div>
   <div class="card c12" style="--i:6"><div class="row"><h2 class="sp">Últimos lançamentos</h2><a href="#/extrato" class="mut" style="text-decoration:none">ver tudo</a></div>${ult.length ? ult.map(itemL).join('') : vazio('📝', 'Toque no + para anotar.')}</div>`}
  </div>`;
};

V.extrato = () => {
  const L = doMes(S.mes).filter(l => S.filtro === 'tudo' || l.tipo === S.filtro || (S.filtro === 'aporte' && l.tipo === 'resgate')), g = {};
  L.forEach(l => (g[l.data] = g[l.data] || []).push(l));
  const f = [['tudo', 'Tudo'], ['gasto', '💸 Gastos'], ['renda', '💰 Entradas'], ['aporte', '🎯 Guardados']];
  return `${topo('Extrato', `${L.length} lançamentos`, '#/home')}${navMes()}<div class="chips">${f.map(x => `<button class="chip ${S.filtro === x[0] ? 'on' : ''}" data-a="filtro" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>
  <div class="row" style="margin-bottom:12px;flex-wrap:wrap"><button class="btn sm sec" data-a="importar">📥 Importar (CSV)</button><button class="btn sm" data-a="exportar">📤 Exportar Excel</button></div><div class="card">${Object.keys(g).length ? Object.keys(g).sort().reverse().map(d => `<div class="dia">${diaLabel(d)}</div>${g[d].map(itemL).join('')}`).join('') : vazio('🧾', 'Nada por aqui neste mês.')}</div>`;
};

V.contas = () => {
  const tipos = [...new Set(S.contas.map(c => c.tipo))], fil = S.fTipo === 'tudo' || !tipos.includes(S.fTipo) ? 'tudo' : S.fTipo, L = S.contas.filter(c => fil === 'tudo' || c.tipo === fil);
  return `${topo('Contas e investimentos', `${brl(sum(S.contas, c => c.saldo))} · rende ~${brl(sum(S.contas, rendMes))}/mês`, '#/home')}
  ${tipos.length > 1 ? `<div class="chips"><button class="chip ${fil === 'tudo' ? 'on' : ''}" data-a="fTipo" data-v="tudo">Tudo</button>${tipos.map(t => `<button class="chip ${fil === t ? 'on' : ''}" data-a="fTipo" data-v="${t}">${(TIPOS[t] || TIPOS.outro)[0]} ${(TIPOS[t] || TIPOS.outro)[1]}</button>`).join('')}</div>` : ''}
  <div class="lista2">${L.map(c => `<button class="card li" data-a="editConta" data-id="${c.id}">${ic(c, '🏦')}<span class="sp"><div class="t">${esc(c.nome)}</div><div class="d">${(TIPOS[c.tipo] || TIPOS.outro)[1]}${cdiTxt(c) ? ' · ' + cdiTxt(c) : ''}</div></span><span class="val">${brl(c.saldo)}</span></button>`).join('')}</div>
  ${S.contas.length ? '' : `<div class="card">${vazio('🏦', 'Cadastre os lugares onde seu dinheiro fica.')}</div>`}${addBtn('novaConta', 'Nova conta ou investimento')}
  <p class="hint" style="margin-top:12px">O rendimento é uma estimativa bruta (sem imposto), calculada com o CDI que você definiu em cada item.</p>`;
};

V.rendas = () => {
  const m = sum(S.rendas, mensalDe);
  return `${topo('Rendas', `Previsão de ${brl(m)} por mês`, 1)}<div class="lista2">
  ${S.rendas.map(r => `<div class="card item"><button class="li" data-a="editRenda" data-id="${r.id}">${ic(r, '💼')}<span class="sp"><div class="t">${esc(r.nome)}${r.ativa ? '' : ' (pausada)'}</div><div class="d">${brl(r.valor)} ${FREQ[r.frequencia]}${r.dia ? ` · dia ${r.dia}` : ''}${AX.conta('renda', r.id) ? ` · 📎 ${AX.conta('renda', r.id)}` : ''}</div></span></button><div class="acoes"><button class="btn sm sec" data-a="receber" data-id="${r.id}">✅ Recebi agora</button></div></div>`).join('')}</div>
  ${S.rendas.length ? '' : `<div class="card">${vazio('💰', 'Cadastre SENAI, Pé de meia, salário…')}</div>`}${addBtn('novaRenda', 'Nova renda')}`;
};

V.caixinhas = () => {
  const ent = resumo(S.mes).ent, pcts = sum(S.caixinhas, c => c.pct), fx = sum(S.fixos.filter(f => f.ativo), f => f.valor);
  const card = c => {
    const p = c.meta > 0 ? c.guardado / c.meta * 100 : 0, sug = ent * c.pct / 100, falta = Math.max(0, c.meta - c.guardado), linhas = [];
    if (c.prazo && c.meta > 0 && falta > 0) { const d = diasAte(c.prazo); linhas.push(d < 0 ? `🗓️ Prazo vencido · faltam ${brl(falta)}` : `🗓️ Até ${dataBR(c.prazo)} · faltam ${brl(falta)} · ${brl(falta / Math.max(1, Math.ceil(d / 30.44)))} por mês`); }
    if (c.reserva && fx > 0) linhas.push(`🛟 Cobre ${(c.guardado / fx).toFixed(1).replace('.', ',')} meses de gastos fixos`);
    return `<div class="card item"><button class="li" data-a="editCaixa" data-id="${c.id}">${ic(c, '🎯')}<span class="sp"><div class="t">${c.intocavel ? '🔒 ' : ''}${esc(c.nome)}</div><div class="d">${Number(c.pct)}% da renda${c.meta > 0 ? ` · meta ${brl(c.meta)}` : ''}${cdiTxt(c) ? ' · ' + cdiTxt(c) : ''}</div></span><span class="val">${brl(c.guardado)}</span></button>${c.meta > 0 ? barra(p) : ''}${linhas.map(t => `<div class="hint">${t}</div>`).join('')}<div class="acoes"><button class="btn sm sec" data-a="guardar" data-id="${c.id}" data-v="${sug.toFixed(2)}">🎯 Guardar${sug > 0 ? ' ' + brl(sug) : ''}</button>${c.guardado > 0 ? `<button class="btn sm sec" data-a="resgatar" data-id="${c.id}">↩️ Resgatar</button>` : ''}<button class="btn sm sec" data-a="projecao" data-id="${c.id}">📈 Projeção</button></div></div>`;
  };
  return `${topo('Caixinhas', 'Separe sua renda por objetivo', 1)}
  ${S.caixinhas.length ? `<div class="card" style="margin-bottom:14px"><small class="mut">Da renda de ${mesLabel(S.mes)} (${brl(ent)}), ${Math.round(pcts)}% está separado</small>${pcts > 0 ? '<button class="btn sm" style="margin-top:10px" data-a="dividir">⚖️ Dividir a renda do mês</button>' : ''}</div>` : ''}<div class="lista2">${S.caixinhas.map(card).join('')}</div>
  ${S.caixinhas.length ? '' : `<div class="card">${vazio('🎯', 'Separe dinheiro por objetivo: reserva, viagem, compra grande…')}</div>`}${addBtn('novaCaixa', 'Nova caixinha')}`;
};

V.dividas = () => {
  const ativas = S.dividas.filter(d => !dQuit(d)), quit = S.dividas.filter(dQuit), h = hoje();
  const card = d => { const q = dQuit(d), prox = dProx(d), atr = prox && prox < h;
    return `<div class="card item"><button class="li" data-a="editDivida" data-id="${d.id}">${ic(d, '💳')}<span class="sp"><div class="t">${esc(d.nome)}</div><div class="d">${DTIPOS[d.tipo][1]}${d.credor ? ' · ' + esc(d.credor) : ''}</div></span><span class="val ${q ? 'pos' : ''}">${q ? 'Quitada' : brl(dRest(d))}</span></button>
    ${barra(d.parcelas ? d.pagas / d.parcelas * 100 : 0, 'gr')}
    <div class="d mut" style="font-size:.8rem;padding:0 6px">${Math.min(d.pagas, d.parcelas)} de ${d.parcelas} parcelas pagas · ${brl(d.valor_parcela)} cada${prox ? ` · próxima ${dataBR(prox).slice(0, 5)}` : ''}</div>
    <div class="acoes">${q ? '<span class="tag ok">✅ Quitada</span>' : `<button class="btn sm" data-a="pagarDivida" data-id="${d.id}">💸 Pagar parcela</button>${atr ? '<span class="tag bad">⚠️ Atrasada</span>' : ''}`}</div></div>`; };
  return `${topo('Dívidas', devendo() > 0 ? `Falta pagar ${brl(devendo())}` : 'Tudo em dia', 1)}
  ${ativas.length ? `<div class="lista2">${ativas.map(card).join('')}</div>` : ''}
  ${quit.length ? `<div class="dia">Quitadas</div><div class="lista2">${quit.map(card).join('')}</div>` : ''}
  ${S.dividas.length ? '' : `<div class="card">${vazio('💳', 'Compra parcelada, conta para pagar depois, empréstimo…<br>Anote aqui para não esquecer.')}</div>`}${addBtn('novaDivida', 'Nova dívida')}`;
};

V.fixos = () => {
  const m = S.mes, ativos = S.fixos.filter(f => f.ativo), tot = sum(ativos, f => f.valor), pago = sum(ativos.filter(f => fixoPago(f, m)), f => f.valor);
  const testes = S.testes.slice().sort((a, b) => (a.cancelado - b.cancelado) || (a.fim < b.fim ? -1 : 1));
  const cardT = t => { const d = diasAte(t.fim), ok = t.cancelado;
    const tag = ok ? '<span class="tag ok">✅ Cancelado</span>' : d < 0 ? '<span class="tag bad">⚠️ Já passou da data</span>' : d <= 3 ? `<span class="tag bad">⏰ Cobra ${d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'em ' + d + ' dias'}</span>` : `<span class="tag warn">Cobra em ${d} dias</span>`;
    return `<div class="card item"><button class="li" data-a="editTeste" data-id="${t.id}">${ic(t, '🎁')}<span class="sp"><div class="t">${esc(t.nome)}</div><div class="d">Grátis até ${dataBR(t.fim)}${Number(t.valor) ? ` · depois ${brl(t.valor)}` : ''}</div></span></button><div class="acoes">${tag}${ok ? '' : `<button class="btn sm sec" data-a="cancelarTeste" data-id="${t.id}">✅ Já cancelei</button><button class="btn sm sec" data-a="lembrete" data-id="${t.id}">📅 Lembrete</button>`}</div></div>`; };
  return `${topo('Gastos fixos', `${brl(tot)} por mês`, 1)}${navMes()}
  ${ativos.length ? `<div class="card" style="margin-bottom:14px"><div class="row"><small class="mut sp">Pago em ${mesLabel(S.mes)}</small><b class="num">${brl(pago)} <span class="mut" style="font-weight:500">de ${brl(tot)}</span></b></div><div style="margin-top:10px">${barra(tot ? pago / tot * 100 : 0, 'gr')}</div></div>` : ''}
  <div class="lista2">${S.fixos.map(f => { const p = fixoPago(f, m);
    return `<div class="card item"><button class="li" data-a="editFixo" data-id="${f.id}">${ic(f, '🧾')}<span class="sp"><div class="t">${esc(f.nome)}${f.ativo ? '' : ' (pausado)'}</div><div class="d">${f.dia ? `todo dia ${f.dia}` : 'sem dia fixo'} · ${esc(f.categoria || 'Contas fixas')}</div></span><span class="val">${brl(f.valor)}</span></button>
    <div class="acoes">${p ? '<span class="tag ok">✅ Pago neste mês</span>' : (f.ativo ? `<button class="btn sm" data-a="pagarFixo" data-id="${f.id}">💸 Pagar</button>` : '')}</div></div>`; }).join('')}</div>
  ${S.fixos.length ? '' : `<div class="card">${vazio('📌', 'Luz, água, internet, aluguel…<br>Cadastre o que se repete todo mês.')}</div>`}${addBtn('novoFixo', 'Novo gasto fixo')}
  <div class="dia" style="margin-top:22px">Testes grátis e assinaturas 🎁</div><p class="hint" style="margin:0 12px 10px">Anote o teste e o dia em que começa a cobrar. O app avisa no início e você pode criar um lembrete no calendário.</p>
  <div class="lista2">${testes.map(cardT).join('')}</div>${addBtn('novoTeste', 'Novo teste grátis')}`;
};

V.relatorios = () => {
  const m = S.mes, r = resumo(m), cats = porCat(m), tot = sum(cats, c => c[1]), ms = [], L = doMesCalc(m), sobra = r.ent - r.sai - r.apo;
  for (let i = 5; i >= 0; i--) { const mm = addMes(m, -i), x = resumo(mm); ms.push({ l: mesCurto(mm), a: x.ent, b: x.sai }); }
  const orig = {}; L.filter(l => l.tipo === 'renda' && !l.estorno_de).forEach(l => { const rd = byId(S.rendas, l.renda_id), k = rd ? rd.nome : 'Outras entradas'; orig[k] = (orig[k] || 0) + Number(l.valor); });
  const fixosPagos = sum(L.filter(l => l.tipo === 'gasto' && !l.estorno_de && !livre(l)), l => l.valor), lv = gastoLivre(m);
  const prev = [1, 2, 3].map(i => addMes(m, -i)).filter(x => doMes(x).length), n = prev.length, mL = n ? sum(prev, gastoLivre) / n : 0, mE = n ? sum(prev, x => resumo(x).ent) / n : 0;
  const vr = (a, b) => (b > 0 ? Math.round((a / b - 1) * 100) : null), vL = vr(lv, mL), vE = vr(r.ent, mE), noite = L.filter(l => l.tipo === 'gasto' && !l.estorno_de && livre(l) && madrugada(l));
  const sg = v => (v > 0 ? '+' : '') + v + '%';
  const ritmo = (vL !== null || noite.length) ? `<div class="card c12"><h2>Seu ritmo 🌡️</h2><div class="rel">
    ${vL !== null ? `<div class="row"><span class="sp">Gasto livre: ${brl(lv)}</span><span class="tag ${vL >= 15 ? 'bad' : vL <= -5 ? 'ok' : ''}">${sg(vL)} vs. média de ${n} ${n > 1 ? 'meses' : 'mês'} (${brl(mL)})</span></div>` : ''}
    ${vE !== null && vE >= 10 && vL !== null && vL >= vE ? `<p class="hint">⚠️ Sua renda subiu ${vE}% e o gasto livre subiu ${vL}%. Cuidado para o estilo de vida não crescer junto com a renda.</p>` : ''}
    ${noite.length ? `<div class="row"><span class="sp">🌙 Gastos livres de madrugada</span><b>${noite.length} · ${brl(sum(noite, l => l.valor))}</b></div>` : ''}</div></div>` : '';
  return `${topo('Relatórios', 'Para onde o dinheiro vai', 1)}${navMes()}<div class="grid dash">
  <div class="card c12"><div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><small class="mut">Entrou</small><div class="v pos">${brl(r.ent)}</div></div><div class="stat"><small class="mut">Saiu</small><div class="v neg">${brl(r.sai)}</div></div><div class="stat"><small class="mut">Foi pra meta</small><div class="v">${brl(r.apo)}</div></div><div class="stat"><small class="mut">Sobrou</small><div class="v ${sobra >= 0 ? 'pos' : 'neg'}">${brl(sobra)}</div></div></div></div>
  ${ritmo}
  <div class="card c6"><h2>Por categoria</h2>${cats.length ? `<div class="row">${donut(cats.map(c => ({ v: c[1] })))}<div class="leg">${cats.map((c, i) => `<div><i style="background:${PAL[i % PAL.length]}"></i><span>${emojiCat(c[0])} ${esc(c[0])}</span><b>${brl(c[1])}</b></div>`).join('')}</div></div>` : vazio('🫙', 'Sem gastos neste mês.')}</div>
  <div class="card c6"><h2>Últimos 6 meses</h2>${barras(ms)}<p class="hint">🟩 entradas · 🟧 gastos</p></div>
  <div class="card c6"><h2>De onde veio 💰</h2><div class="rel">${Object.entries(orig).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="row"><span class="sp">${esc(k)}</span><b>${brl(v)}</b></div>`).join('') || '<p class="hint">Sem entradas neste mês.</p>'}</div></div>
  <div class="card c6"><h2>Para onde foi 🧭</h2><div class="rel"><div class="row"><span class="sp">🧾 Fixos e dívidas</span><b>${brl(fixosPagos)}</b></div><div class="row"><span class="sp">🛍️ Gasto livre</span><b>${brl(lv)}</b></div><div class="row"><span class="sp">🎯 Guardado</span><b>${brl(r.apo)}</b></div><div class="row"><span class="sp">✨ Sobrou</span><b class="${sobra >= 0 ? 'pos' : 'neg'}">${brl(sobra)}</b></div></div></div>
  <div class="card c12"><h2>Ferramentas 🧰</h2><p class="hint" style="margin-bottom:12px">Planilha bonita, simulador de “e se…” e backup com verificação de integridade.</p><div class="row2"><button class="btn" style="grid-column:1/-1" data-a="exportar">📥 Exportar Excel ou CSV · mês, ano ou período</button><button class="btn sec" data-a="simular">🧪 Simulador</button><button class="btn sec" data-a="backup">💾 Backup</button></div><button class="btn sec" style="margin-top:12px" data-a="verificar">🔍 Verificar um backup</button></div></div>`;
};

V.conta = () => `${topo('Minha conta', 'Perfil, senha e acesso', 1)}<div class="cols"><div class="col">
  <form class="card c6 grid" data-f="perfil"><h2>Perfil 😎</h2>${logoCampo(S.cfg.foto, '😎', 'perfil')}
   ${campo('Seu nome', `<input name="nome" maxlength="40" value="${esc(S.cfg.nome || '')}">`)}<button class="btn">Salvar perfil</button></form>
  <div class="card c6 grid"><h2>Sessão 🔒</h2>
   <button class="btn sec" data-a="sair">🚪 Sair e limpar este aparelho</button>
   <button class="btn sec" data-a="sairTodos">📵 Sair de todos os aparelhos</button>
   <p class="hint">“Sair e limpar” remove sua conta, sessão e cache deste aparelho por completo. Use em computador de outra pessoa.</p></div>
  </div><div class="col">
  <form class="card c6 grid" data-f="senha"><h2>Alterar senha 🔐</h2>
   ${campo('Senha atual', '<input type="password" name="atual" autocomplete="current-password" required>')}
   ${campo('Nova senha (mín. 8 caracteres)', '<input type="password" name="nova" autocomplete="new-password" minlength="8" required>')}
   ${campo('Repita a nova senha', '<input type="password" name="nova2" autocomplete="new-password" minlength="8" required>')}<button class="btn">Alterar senha</button></form>
  <details class="zona c6"><summary>Opções avançadas <i>⌄</i></summary><div class="grid"><p class="hint">Backup, subir arquivo de backup e apagar dados agora ficam na aba <b>Backup</b>, no menu.</p><a class="btn" href="#/backup">💾 Abrir Backup</a></div></details>
  </div></div>`;

const btnInstalar = () => { const i = instalado(); return `<button class="btn ${i ? 'ok' : 'sec'}" data-a="instalar">${i ? '✅ App instalado · toque para instalar de novo' : '📲 Instalar o app'}</button>`; };
V.ajustes = () => { const fe = S.cfg.fechado_ate, atual = hoje().slice(0, 7), opts = Array.from({ length: 12 }, (_, i) => addMes(atual, -(i + 1)));
  return `${topo('Ajustes do app', 'Como o app funciona para você', 1)}<div class="cols"><div class="col">
  <div class="card c6 grid"><h2>Aparência 🎨</h2><div class="chips"><button class="chip ${S.cfg.tema === 'claro' ? '' : 'on'}" data-a="tema" data-v="escuro">🌙 Escuro</button><button class="chip ${S.cfg.tema === 'claro' ? 'on' : ''}" data-a="tema" data-v="claro">☀️ Claro</button></div></div>
  <div class="card c6 grid"><h2>Tela inicial no celular 📱</h2><p class="hint">Ao abrir o app no celular, mostra um painel só para olhar (sem botões de mexer). De lá você abre o app completo quando quiser.</p><div class="chips"><button class="chip ${pnOn() ? 'on' : ''}" data-a="pnPref" data-v="1">📊 Painel</button><button class="chip ${pnOn() ? '' : 'on'}" data-a="pnPref" data-v="0">🧭 App completo</button></div></div>
  <div class="card c6 grid"><h2>Modo só leitura 🔒</h2><p class="hint">Para olhar saldo e metas sem risco de mexer em nada. Só vale neste aparelho.</p><div class="chips"><button class="chip ${S.ro ? 'on' : ''}" data-a="ro">${S.ro ? '🔒 Ligado' : '🔓 Desligado'}</button></div></div>
  <div class="card c6 grid"><h2>Sobre o app ℹ️</h2><div class="row"><span class="sp mut">Versão</span><b>v${VERSAO}</b></div><div class="row"><span class="sp mut">Site oficial</span><b>${SITE}</b></div><button class="btn sec" data-a="atualizar">🔄 Buscar atualização</button><p class="hint">O app se atualiza sozinho. Feito por Gustavo Vicente Cardoso (GVC Dev).</p></div>
  </div><div class="col">
  <form class="card c6 grid" data-f="cfg"><h2>Limites e hábitos 🎯</h2>${campo('Limite de gasto livre por mês (R$)', `<input name="meta_mensal" inputmode="decimal" value="${Number(S.cfg.meta_mensal) ? String(S.cfg.meta_mensal).replace('.', ',') : ''}" placeholder="0,00">`)}${campo('Quanto vale sua hora de trabalho (R$)', `<input name="valor_hora" inputmode="decimal" value="${Number(S.cfg.valor_hora) ? String(S.cfg.valor_hora).replace('.', ',') : ''}" placeholder="opcional">`)}<p class="hint">Gastos fixos e dívidas não entram no limite. Com o valor da hora, cada gasto mostra quanto tempo de trabalho ele custa.</p><button class="btn">Salvar</button></form>
  <div class="card c6 grid"><h2>Fechar meses 🗝️</h2><p class="hint">${fe ? `Meses fechados até <b>${mesLabel(fe)}</b>. ` : ''}Mês fechado não aceita lançamento novo nem alteração: só estorno. Pede sua senha.</p>${campo('Fechar até', `<select id="fechMes">${opts.map(m => `<option value="${m}">${mesLabel(m)}</option>`).join('')}</select>`)}<button class="btn sec" data-a="fechar">🔒 Fechar meses</button>${fe ? '<button class="btn sec" data-a="reabrir">🔓 Reabrir todos</button>' : ''}</div>
  <div class="card c6 grid"><h2>Instalação 📲</h2>${btnInstalar()}<p class="hint">Funciona no celular e no computador. Se der erro, o botão continua aqui para tentar de novo.</p></div>
  </div></div>`; };

const pnOn = () => localStorage.getItem('gvc.pn') !== '0';
V.camera = () => AX.telaCamera();
V.painel = () => {
  const m = hoje().slice(0, 7), r = resumo(m), pat = patrimonio(), rend = rendTotal(), lim = Number(S.cfg.meta_mensal), lv = gastoLivre(m), dev = devendo(), ap = aPagar(), cx = S.caixinhas.slice(0, 3), sobra = r.ent - r.sai - r.apo;
  const emC = sum(S.contas, c => c.saldo), emX = sum(S.caixinhas, c => c.guardado), tp = emC + emX, ult = S.lanc.slice(0, 3);
  const em = l => (l.estorno_de ? '↩️' : l.tipo === 'gasto' ? emojiCat(l.categoria) : l.tipo === 'renda' ? '💰' : '🎯');
  const sg = l => (l.estorno_de ? '↩' : { renda: '+', gasto: '−', aporte: '→', resgate: '←' }[l.tipo]);
  const livreTxt = lim > 0 ? (lv > lim ? `🚨 estourou ${brl(lv - lim)}` : `${brl(lim - lv)} livres`) : brl(lv);
  return `<div class="pn-wrap"><div class="top"><button class="av" data-a="gaveta" aria-label="Minha conta">${img(S.cfg.foto, '😎')}</button><div class="sp"><h1>${saud()}, ${esc(primeiro(S.cfg.nome))}!</h1><small>${mesLabel(m)} · só para olhar</small></div><button class="ib" data-a="oculto" aria-label="Ocultar valores">${ocBtn()}</button><button class="ib" data-a="tema" aria-label="Trocar tema">${S.cfg.tema === 'claro' ? '🌙' : '☀️'}</button></div>
  <div class="hero pn-hero"><small>Patrimônio total</small><div class="big num">${brl(pat)}</div><span class="badge">📈 rendendo ~${brl(rend)} por mês</span>
   ${tp > 0 ? `<div class="split"><i style="width:${Math.round(emC / tp * 100)}%"></i></div><div class="split-l"><span>🏦 Contas ${brl(emC)}</span><span>🎯 Caixinhas ${brl(emX)}</span></div>` : ''}</div>
  <div class="pn-tri"><div class="card"><small class="mut">⬆️ Entrou</small><div class="v pos">${brl(r.ent)}</div></div><div class="card"><small class="mut">⬇️ Saiu</small><div class="v neg">${brl(r.sai)}</div></div><div class="card"><small class="mut">✨ Sobrou</small><div class="v ${sobra >= 0 ? 'pos' : 'neg'}">${brl(sobra)}</div></div></div>
  <div class="card pn-card"><div class="row"><small class="mut sp">🛍️ Gasto livre no mês</small><b class="num">${livreTxt}</b></div>${lim > 0 ? barra(lv / lim * 100, lv > lim * .9 ? 'red' : '') : '<small class="mut">Defina um limite em Ajustes para acompanhar.</small>'}</div>
  <div class="pn-duo"><div class="card pn-card"><small class="mut">🗓️ A pagar</small><b class="num">${ap.length ? brl(sum(ap, a => a.valor)) : 'Tudo pago ✅'}</b><small class="mut">${ap.length ? `${ap.length} ${ap.length === 1 ? 'conta' : 'contas'} · ${esc(ap[0].nome)}` : 'Nada neste mês'}</small></div>
   <div class="card pn-card"><small class="mut">💳 Dívidas</small><b class="num ${dev > 0 ? 'neg' : ''}">${dev > 0 ? brl(dev) : 'Em dia ✅'}</b><small class="mut">${dev > 0 ? 'ainda falta pagar' : 'nenhuma dívida aberta'}</small></div></div>
  <div class="card pn-card pn-fill"><b class="num">🎯 Caixinhas</b>${cx.length ? cx.map(c => { const p = c.meta > 0 ? c.guardado / c.meta * 100 : 0; return `<div class="pn-cx"><div class="row"><span class="sp">${esc(c.emoji || '🎯')} ${esc(c.nome)}</span><b class="num">${brl(c.guardado)}</b></div>${c.meta > 0 ? barra(p) : ''}</div>`; }).join('') : '<small class="mut">Nenhuma caixinha ainda.</small>'}</div>
  <div class="card pn-card pn-ult"><b class="num">🧾 Últimos lançamentos</b>${ult.length ? ult.map(l => `<div class="row"><span class="ic sm">${em(l)}</span><span class="sp"><div class="t" style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.descricao || l.categoria || 'Lançamento')}</div></span><b class="num ${l.tipo === 'renda' ? 'pos' : l.tipo === 'gasto' ? 'neg' : ''}">${sg(l)} ${brl(l.valor)}</b></div>`).join('') : '<small class="mut">Nada lançado ainda.</small>'}</div>
  <a class="btn" href="#/home">🧭 Abrir o app completo</a></div>`;
};
V.mais = () => `${topo('Mais', 'Tudo do GVC Capital', '#/home')}<div class="mais">${[...MAIS, ...(S.admin ? [['admin', '🛡️', 'Admin']] : [])].map(r => `<a class="card" href="#/${r[0]}"><span class="ic">${r[1]}</span><b>${r[2]}</b></a>`).join('')}</div>`;

/* ---------- formulários ---------- */
const logoCampo = (foto, fb, modo = 'logo') => `<div class="pic"><span class="av" id="prev" data-fb="${esc(fb)}">${img(foto, esc(fb))}</span><div class="grid" style="gap:8px"><span class="btn sm sec filebtn">🖼️ ${modo === 'perfil' ? 'Escolher foto' : 'Escolher logo'}<input type="file" accept="image/*" data-foto="${modo}" aria-label="Escolher imagem"></span><button type="button" class="btn sm sec ${foto ? '' : 'hide'}" data-a="rmfoto" id="rmf">Remover</button></div><input type="hidden" name="foto" value="${foto ? esc(foto) : ''}"></div>`;
const cdiBloco = x => `<div class="box"><b>📈 Rendimento (CDI)</b><div class="row2">${campo('CDI (%)', `<input name="cdi_taxa" inputmode="decimal" placeholder="Ex.: 14,5" value="${x && Number(x.cdi_taxa) ? pct(x.cdi_taxa) : ''}">`)}${campo('Por', `<select name="cdi_periodo"><option value="ano" ${x && x.cdi_periodo === 'mes' ? '' : 'selected'}>ano</option><option value="mes" ${x && x.cdi_periodo === 'mes' ? 'selected' : ''}>mês</option></select>`)}</div>${campo('% do CDI que este item rende', `<input name="cdi_pct" inputmode="decimal" placeholder="100" value="${x && Number(x.cdi_pct) ? pct(x.cdi_pct) : ''}">`)}<p class="hint">Cada item tem o seu CDI. 100% = rende igual ao CDI. Deixe em branco se não rende.</p></div>`;
const lerCdi = fd => ({ cdi_taxa: Math.max(0, num(fd.get('cdi_taxa'))), cdi_periodo: fd.get('cdi_periodo') === 'mes' ? 'mes' : 'ano', cdi_pct: Math.max(0, num(fd.get('cdi_pct'))) });
const fotoVal = fd => fd.get('foto') || null;
const btnDel = (t, x, n) => x ? `<button type="button" class="btn perigo" data-a="del" data-t="${t}" data-id="${x.id}" data-n="${esc(n)}">🗑️ Excluir</button>` : '';
const sel = (n, itens, atual, vazioTxt) => `<select name="${n}">${vazioTxt ? `<option value="">${vazioTxt}</option>` : ''}${itens.map(i => `<option value="${i.id}" ${i.id === atual ? 'selected' : ''}>${esc(i.emoji || '')} ${esc(i.nome)}</option>`).join('')}</select>`;

function abrirL(tipo, l, pre = {}) {
  const v = l || pre, t = l ? l.tipo : tipo;
  const w = sheet(l ? 'Editar lançamento' : 'Novo lançamento', `<form data-f="lanc" data-id="${l ? l.id : ''}" data-fixo="${v.fixo_id || ''}" data-divida="${v.divida_id || ''}">
  <div class="seg">${[['gasto', '💸 Gasto'], ['renda', '💰 Entrada'], ['aporte', '🎯 Guardar']].map(x => `<label><input type="radio" name="tipo" value="${x[0]}" ${t === x[0] ? 'checked' : ''}>${x[1]}</label>`).join('')}</div>
  <div class="valor"><span>R$</span><input name="valor" inputmode="decimal" placeholder="0,00" value="${v.valor ? String(v.valor).replace('.', ',') : ''}" aria-label="Valor" required></div><div class="hint hide" id="horas" style="text-align:center"></div>
  ${campo('Descrição', `<input name="descricao" maxlength="80" value="${esc(v.descricao || '')}" placeholder="Ex.: lanche na escola">`)}
  <div data-t="gasto">${campo('Categoria', `<input name="categoria" maxlength="40" value="${esc(v.categoria || '')}">`)}${chips(Object.keys(CATS).map(k => `${CATS[k]} ${k}`), 'cat')}</div>
  <div data-t="renda">${campo('Fonte de renda', sel('renda_id', S.rendas, v.renda_id, '— outra —'))}</div>
  <div data-t="aporte">${campo('Caixinha', sel('caixinha_id', S.caixinhas, v.caixinha_id, '— escolha —'))}</div>
  ${campo('Conta / investimento', sel('conta_id', S.contas, v.conta_id, '— sem conta —'))}
  ${campo('Data', `<input type="date" name="data" value="${v.data || hoje()}" required>`)}
  ${AX.caixa('lancamento', l ? l.id : '')}
  <button class="btn">Salvar</button>${l ? btnDel('lancamentos', l, l.descricao || 'lançamento') : ''}</form>`);
  ajustaTipo(w.querySelector('form')); AX.abriu(w);
}
const ajustaTipo = f => { const t = f.elements.tipo.value; f.querySelectorAll('[data-t]').forEach(e => e.classList.toggle('hide', e.dataset.t !== t)); horas(f); };
function horas(f) { const h = Number(S.cfg.valor_hora), el = f.querySelector('#horas'); if (!el) return; const v = num(f.elements.valor.value); if (h > 0 && v > 0 && f.elements.tipo.value === 'gasto') { const x = v / h; el.textContent = `⏱️ Isso custa ${x < 1 ? Math.round(x * 60) + ' min' : x.toFixed(1).replace('.', ',') + ' h'} do seu trabalho`; el.classList.remove('hide'); } else el.classList.add('hide'); }

function abrirConta(c) {
  sheet(c ? 'Editar conta' : 'Nova conta ou investimento', `<form data-f="conta" data-id="${c ? c.id : ''}">${logoCampo(c && c.foto, c ? c.emoji || '🏦' : '🏦')}
  ${c ? '' : chips(BANCOS, 'banco')}${campo('Nome', `<input name="nome" maxlength="40" required value="${esc(c ? c.nome : '')}" placeholder="Ex.: Nubank, Cripto, Ações">`)}
  ${campo('Tipo', `<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${c && c.tipo === k ? 'selected' : ''}>${t[0]} ${t[1]}</option>`).join('')}</select>`)}
  <div class="row2">${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(c ? c.emoji || '🏦' : '🏦')}">`)}${campo('Saldo (R$)', `<input name="saldo" inputmode="decimal" value="${c ? String(c.saldo).replace('.', ',') : ''}" placeholder="0,00">`)}</div>
  ${cdiBloco(c)}<button class="btn">Salvar</button>${c ? `<button type="button" class="btn sec" data-a="conferir" data-id="${c.id}">⚖️ Conferir saldo com o banco</button>` : ''}${btnDel('contas', c, c && c.nome)}</form>`);
}
function abrirRenda(r) {
  sheet(r ? 'Editar renda' : 'Nova renda', `<form data-f="renda" data-id="${r ? r.id : ''}">${logoCampo(r && r.foto, r ? r.emoji || '💼' : '💼')}
  ${r ? '' : chips(RENDAS, 'rendaP')}${campo('Nome', `<input name="nome" maxlength="40" required value="${esc(r ? r.nome : '')}">`)}
  <div class="row2">${campo('Valor (R$)', `<input name="valor" inputmode="decimal" required value="${r ? String(r.valor).replace('.', ',') : ''}">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(r ? r.emoji || '💼' : '💼')}">`)}</div>
  <div class="row2">${campo('Frequência', `<select name="frequencia">${Object.entries(FREQ).map(([k, t]) => `<option value="${k}" ${r && r.frequencia === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}${campo('Dia do recebimento', `<input name="dia" type="number" min="1" max="31" value="${r && r.dia ? r.dia : ''}">`)}</div>
  <label class="chk"><input type="checkbox" name="ativa" ${!r || r.ativa ? 'checked' : ''}> Renda ativa</label>
  ${AX.caixa('renda', r ? r.id : '')}
  <button class="btn">Salvar</button>${btnDel('rendas', r, r && r.nome)}</form>`);
  AX.abriu($('#sheet'));
}
function abrirCaixa(c) {
  sheet(c ? 'Editar caixinha' : 'Nova caixinha', `<form data-f="caixa" data-id="${c ? c.id : ''}">${logoCampo(c && c.foto, c ? c.emoji || '🎯' : '🎯')}
  ${campo('Nome', `<input name="nome" maxlength="40" required value="${esc(c ? c.nome : '')}" placeholder="Ex.: Pé de meia, Moto">`)}
  <div class="row2">${campo('% da renda', `<input name="pct" inputmode="decimal" value="${c ? pct(c.pct) : ''}" placeholder="30">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(c ? c.emoji || '🎯' : '🎯')}">`)}</div>
  <div class="row2">${campo('Meta (R$)', `<input name="meta" inputmode="decimal" value="${c && Number(c.meta) ? String(c.meta).replace('.', ',') : ''}" placeholder="opcional">`)}${campo('Já guardado (R$)', `<input name="guardado" inputmode="decimal" value="${c ? String(c.guardado).replace('.', ',') : ''}" placeholder="0,00">`)}</div>
  ${campo('Prazo para a meta (opcional)', `<input type="date" name="prazo" value="${c && c.prazo ? c.prazo : ''}">`)}<label class="chk"><input type="checkbox" name="intocavel" ${c && c.intocavel ? 'checked' : ''}> 🔒 Intocável (resgate pede motivo e confirmação)</label><label class="chk"><input type="checkbox" name="reserva" ${c && c.reserva ? 'checked' : ''}> 🛟 É minha reserva de emergência</label>
  ${cdiBloco(c)}<button class="btn">Salvar</button>${btnDel('caixinhas', c, c && c.nome)}</form>`);
}
function abrirDivida(d) {
  sheet(d ? 'Editar dívida' : 'Nova dívida', `<form data-f="divida" data-id="${d ? d.id : ''}" ${d ? 'data-man="1"' : ''}>${logoCampo(d && d.foto, d ? d.emoji || '💳' : '💳')}
  ${campo('O que é?', `<input name="nome" maxlength="60" required value="${esc(d ? d.nome : '')}" placeholder="Ex.: Celular parcelado">`)}
  ${campo('Tipo', `<select name="tipo">${Object.entries(DTIPOS).map(([k, t]) => `<option value="${k}" ${d && d.tipo === k ? 'selected' : ''}>${t[0]} ${t[1]}</option>`).join('')}</select>`)}
  <div class="row2">${campo('Com quem?', `<input name="credor" maxlength="60" value="${esc(d && d.credor || '')}" placeholder="opcional">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(d ? d.emoji || '💳' : '💳')}">`)}</div>
  <div class="row2">${campo('Valor total (R$)', `<input name="valor_total" inputmode="decimal" required value="${d ? String(d.valor_total).replace('.', ',') : ''}">`)}${campo('Nº de parcelas', `<input name="parcelas" type="number" min="1" max="360" required value="${d ? d.parcelas : 1}">`)}</div>
  <div class="row2">${campo('Valor da parcela', `<input name="valor_parcela" inputmode="decimal" value="${d ? String(d.valor_parcela).replace('.', ',') : ''}">`)}${campo('Já pagas', `<input name="pagas" type="number" min="0" value="${d ? d.pagas : 0}">`)}</div>
  ${campo('Vence em (1ª parcela ou data do pagamento)', `<input type="date" name="venc" value="${d && d.venc ? d.venc : ''}">`)}
  <button class="btn">Salvar</button>${btnDel('dividas', d, d && d.nome)}</form>`);
}
function abrirFixo(f) {
  sheet(f ? 'Editar gasto fixo' : 'Novo gasto fixo', `<form data-f="fixo" data-id="${f ? f.id : ''}">${logoCampo(f && f.foto, f ? f.emoji || '🧾' : '🧾')}
  ${f ? '' : `<p class="hint">Escolha um ou crie o seu:</p>${chips(FIXOS, 'fixoP')}`}${campo('Nome', `<input name="nome" maxlength="60" required value="${esc(f ? f.nome : '')}" placeholder="Ex.: Conta de luz">`)}
  <div class="row2">${campo('Valor (R$)', `<input name="valor" inputmode="decimal" required value="${f ? String(f.valor).replace('.', ',') : ''}">`)}${campo('Vence todo dia', `<input name="dia" type="number" min="1" max="31" value="${f && f.dia ? f.dia : ''}">`)}</div>
  <div class="row2">${campo('Categoria', `<input name="categoria" maxlength="40" value="${esc(f ? f.categoria || 'Contas fixas' : 'Contas fixas')}">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(f ? f.emoji || '🧾' : '🧾')}">`)}</div>
  <label class="chk"><input type="checkbox" name="ativo" ${!f || f.ativo ? 'checked' : ''}> Ativo</label>
  <button class="btn">Salvar</button>${btnDel('fixos', f, f && f.nome)}</form>`);
}

function verL(l) {
  const est = !!l.estorno_de, estd = S.est.has(l.id), nome = { gasto: 'Gasto', renda: 'Entrada', aporte: 'Guardado', resgate: 'Resgate' }[l.tipo];
  sheet('Lançamento', `<form data-f="lancEdit" data-id="${l.id}"><div class="box"><div class="row"><span class="sp mut">${nome}${est ? ' (estorno)' : ''} · ${dataBR(l.data)}</span><b class="num">${brl(l.valor)}</b></div></div>
  ${campo('Descrição', `<input name="descricao" maxlength="80" value="${esc(l.descricao || '')}">`)}
  ${l.tipo === 'gasto' && !est ? campo('Categoria', `<input name="categoria" maxlength="40" value="${esc(l.categoria || '')}">`) + chips(Object.keys(CATS).map(k => `${CATS[k]} ${k}`), 'cat') : ''}
  ${AX.caixa('lancamento', l.id)}
  <button class="btn">Salvar</button>
  ${est ? '<p class="hint">↩️ Este lançamento é um estorno.</p>' : estd ? '<p class="hint">↩️ Este lançamento já foi estornado.</p>' : `<button type="button" class="btn perigo" data-a="estornar" data-id="${l.id}">↩️ Estornar</button>`}
  <p class="hint">Lançamentos não são apagados nem têm o valor mudado: o estorno cria um lançamento contrário ligado a este, e o histórico fica completo.</p></form>`);
  AX.abriu($('#sheet'));
}
function abrirTeste(t) {
  sheet(t ? 'Editar teste grátis' : 'Novo teste grátis', `<form data-f="teste" data-id="${t ? t.id : ''}">${logoCampo(t && t.foto, t ? t.emoji || '🎁' : '🎁')}
  ${campo('O que é?', `<input name="nome" maxlength="60" required value="${esc(t ? t.nome : '')}" placeholder="Ex.: streaming, app, curso">`)}
  <div class="row2">${campo('Começou em', `<input type="date" name="inicio" value="${t && t.inicio ? t.inicio : hoje()}">`)}${campo('Começa a cobrar em', `<input type="date" name="fim" required value="${t ? t.fim : ''}">`)}</div>
  <div class="row2">${campo('Valor depois (R$)', `<input name="valor" inputmode="decimal" value="${t && Number(t.valor) ? String(t.valor).replace('.', ',') : ''}" placeholder="0,00">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(t ? t.emoji || '🎁' : '🎁')}">`)}</div>
  ${campo('Anotação (onde cancelar, qual cartão…)', `<input name="obs" maxlength="160" value="${esc(t && t.obs || '')}">`)}
  <label class="chk"><input type="checkbox" name="cancelado" ${t && t.cancelado ? 'checked' : ''}> Já cancelei</label>
  <button class="btn">Salvar</button>${btnDel('testes', t, t && t.nome)}</form>`);
}
const mediaEnt = () => mediaMeses(m => resumo(m).ent) || sum(S.rendas, mensalDe);
function pintaProj(f) {
  const c = S.pc, R = $('#projR'); if (!c || !R) return;
  const aporte = Math.max(0, num(f.elements.aporte.value)), meses = Math.max(1, Math.min(600, Math.round(+f.elements.meses.value || 12))), inf = Math.max(0, num(f.elements.inf.value));
  const p = projetar({ saldo: Number(c.guardado), aporte, meses, taxaMes: taxaMes(c), inflacao: inf }), tot = p.aportado + p.inicial + p.rend || 1;
  R.innerHTML = `<div class="row"><span class="sp">Já guardado</span><b>${brl(p.inicial)}</b></div><div class="row"><span class="sp">Você vai aportar</span><b>${brl(p.aportado)}</b></div><div class="row"><span class="sp">Rendimento bruto</span><b class="pos">${brl(p.rend)}</b></div>${p.aliq ? `<div class="row"><span class="sp">Imposto estimado (${pct(p.aliq * 100)}%)</span><b class="neg">− ${brl(p.ir)}</b></div>` : ''}<div class="row"><span class="sp"><b>Total líquido${meses >= 12 ? ` em ${(meses / 12).toFixed(1).replace('.', ',')} anos` : ''}</b></span><b class="num">${brl(p.liquido)}</b></div>${inf > 0 ? `<div class="row"><span class="sp">Em valor de hoje (inflação ${pct(inf)}%)</span><b>${brl(p.real)}</b></div>` : ''}${taxaMes(c) ? `<p class="hint">Do total, ${Math.round(p.rend / tot * 100)}% vem do rendimento e o resto é dinheiro seu.</p>` : '<p class="hint">Esta caixinha não tem CDI definido, então a projeção só soma os aportes.</p>'}`;
}
function pintaSim(f) {
  const R = $('#simR'), b = S.sim; if (!R || !b) return;
  const rp = num(f.elements.rp.value), gp = num(f.elements.gp.value), ex = num(f.elements.ex.value);
  const ent2 = Math.max(0, b.ent * (1 + rp / 100) + ex), sai2 = Math.max(0, b.sai * (1 + gp / 100)), s0 = b.ent - b.sai, s2 = ent2 - sai2;
  const fm = m => (m === Infinity ? 'sem aporte' : m === 0 ? 'já atingida' : m + (m === 1 ? ' mês' : ' meses'));
  const metas = S.caixinhas.filter(c => c.meta > 0 && Number(c.pct) > 0).map(c => {
    const falta = Math.max(0, c.meta - c.guardado), m0 = mesesAteMeta(falta, Math.min(b.ent * c.pct / 100, Math.max(0, s0))), m2 = mesesAteMeta(falta, Math.min(ent2 * c.pct / 100, Math.max(0, s2)));
    const d = m0 === Infinity || m2 === Infinity || m0 === m2 ? '' : m2 < m0 ? `${m0 - m2} ${m0 - m2 === 1 ? 'mês' : 'meses'} mais cedo` : `${m2 - m0} ${m2 - m0 === 1 ? 'mês' : 'meses'} mais tarde`;
    return `<div class="row"><span class="sp">${esc(c.emoji || '🎯')} ${esc(c.nome)}</span><span>${fm(m0)} → <b>${fm(m2)}</b>${d ? ` <span class="mut">(${d})</span>` : ''}</span></div>`; });
  R.innerHTML = `<div class="row"><span class="sp">Renda por mês</span><span>${brl(b.ent)} → <b>${brl(ent2)}</b></span></div><div class="row"><span class="sp">Gastos por mês</span><span>${brl(b.sai)} → <b>${brl(sai2)}</b></span></div><div class="row"><span class="sp">Sobra por mês</span><span>${brl(s0)} → <b class="${s2 >= 0 ? 'pos' : 'neg'}">${brl(s2)}</b></span></div>${metas.length ? '<div class="dia" style="margin:8px 0 0">Tempo para bater as metas</div>' + metas.join('') : ''}${s2 < 0 ? '<p class="hint">⚠️ Neste cenário o mês fecha no vermelho.</p>' : ''}`;
}
function prepImp() {
  const r = S.imp, ex = new Set(S.lanc.filter(l => (l.tipo === 'renda' || l.tipo === 'gasto') && !l.estorno_de).map(l => `${l.data}|${(l.tipo === 'renda' ? 1 : -1) * Number(l.valor)}|${l.descricao || ''}`)), fe = S.cfg.fechado_ate;
  let dup = 0, fech = 0; const novos = [];
  r.linhas.forEach(x => { if (ex.has(`${x.data}|${x.valor}|${x.desc}`)) dup++; else if (fe && x.data.slice(0, 7) <= fe) fech++; else novos.push(x); });
  r.novos = novos.slice(0, 200); r.resto = Math.max(0, novos.length - 200); r.dup = dup; r.fech = fech;
  const e = sum(r.novos.filter(x => x.valor > 0), x => x.valor), s = -sum(r.novos.filter(x => x.valor < 0), x => x.valor);
  return `<div class="row"><span class="sp">Lançamentos novos</span><b>${r.novos.length}</b></div><div class="row"><span class="sp">Entradas</span><b class="pos">${brl(e)}</b></div><div class="row"><span class="sp">Saídas</span><b class="neg">${brl(s)}</b></div>${dup ? `<p class="hint">${dup} já existiam e foram ignorados.</p>` : ''}${fech ? `<p class="hint">${fech} estão em mês fechado e foram ignorados.</p>` : ''}${r.resto ? `<p class="hint">${r.resto} ficam para a próxima importação (máx. 200 por vez).</p>` : ''}`;
}

/* ---------- instalar o app (o botão nunca some) ---------- */
let adiado = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const instalado = () => standalone() || localStorage.getItem('gvc.inst') === '1';
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); adiado = e; });
window.addEventListener('appinstalled', () => { localStorage.setItem('gvc.inst', '1'); adiado = null; toast('App instalado! 🎉'); if (rota() === 'ajustes') view(); });
function guiaInstalar() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), and = /android/i.test(navigator.userAgent);
  const passos = ios ? ['Abra o site no <b>Safari</b>', 'Toque em <b>Compartilhar</b> (quadrado com seta)', 'Escolha <b>Adicionar à Tela de Início</b>']
    : and ? ['Abra o menu <b>⋮</b> do Chrome', 'Toque em <b>Instalar app</b> (ou “Adicionar à tela inicial”)', 'Confirme em <b>Instalar</b>']
      : ['Procure o ícone de <b>instalar</b> na barra de endereço (Chrome/Edge)', 'Ou abra o menu <b>⋮</b> › <b>Instalar GVC Capital</b>', 'Confirme em <b>Instalar</b>'];
  return popup({ icone: '📲', titulo: instalado() ? 'App já instalado' : 'Instalar o app', texto: instalado() ? 'Se quiser instalar de novo, siga os passos:' : 'Seu navegador não abriu a instalação sozinho. Faça assim:', html: `<ol>${passos.map(p => `<li>${p}</li>`).join('')}</ol>`, botoes: [{ t: 'Entendi', r: true }] });
}
async function instalar() {
  if (adiado) {
    const d = adiado; adiado = null;
    try { await d.prompt(); const r = await d.userChoice; if (r.outcome === 'accepted') { localStorage.setItem('gvc.inst', '1'); toast('Instalando…'); } } catch { await guiaInstalar(); }
    if (rota() === 'ajustes') view();
    return;
  }
  await guiaInstalar();
}

/* ---------- exportar ---------- */
const baixar = (blob, nome) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const perLabel = p => (p.includes('..') ? p.split('..').map(dataBR).join(' a ') : p.length === 7 ? mesLabel(p) : p.length === 4 ? `Ano ${p}` : 'Todo o período');
const perArq = p => (p.includes('..') ? p.replace('..', '_a_') : p || 'tudo');
const lancRows = (p = '') => doMes(p).reverse().map(l => { const c = byId(S.contas, l.conta_id), cx = byId(S.caixinhas, l.caixinha_id); return [l.data, l.estorno_de ? 'Estorno' : { gasto: 'Gasto', renda: 'Entrada', aporte: 'Guardado', resgate: 'Resgate' }[l.tipo], l.categoria || '', l.descricao || '', Number(l.valor) * (l.tipo === 'renda' || l.tipo === 'resgate' ? 1 : -1), c ? c.nome : '', cx ? cx.nome : '']; });
function exportCSV(p = S.mes) {
  const q = v => (typeof v === 'number' ? `"${v.toFixed(2).replace('.', ',')}"` : `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`);
  const linhas = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Valor', 'Conta', 'Caixinha'], ...lancRows(p)].map(r => r.map(q).join(';')).join('\r\n');
  baixar(new Blob(['\ufeff' + linhas], { type: 'text/csv;charset=utf-8' }), `gvc-capital-${perArq(p)}.csv`);
}
async function exportXlsx(p = S.mes) {
  const m = p, r = resumo(m), cats = porCat(m), tot = sum(cats, c => c[1]), mref = p.length === 7 ? p : hoje().slice(0, 7), meses = [...new Set([...S.lanc.map(l => l.data.slice(0, 7)).filter(x => (p.includes('..') ? x >= p.split('..')[0].slice(0, 7) && x <= p.split('..')[1].slice(0, 7) : x.startsWith(p))), ...(p.length === 7 ? [p] : [])])].sort();
  const dados = {
    sub: `Gerado em ${dataBR(hoje())} · período: ${perLabel(p)}`,
    resumo: [
      { k: 'Patrimônio total', v: patrimonio(), f: 'money', grande: true },
      { k: 'Em contas e investimentos', v: sum(S.contas, c => c.saldo), f: 'money' }, { k: 'Em caixinhas', v: sum(S.caixinhas, c => c.guardado), f: 'money' },
      { k: 'Rendimento estimado por mês', v: rendTotal(), f: 'money', cor: 'pos' },
      { k: `Entradas · ${perLabel(p)}`, v: r.ent, f: 'money', cor: 'pos' }, { k: 'Gastos no período', v: r.sai, f: 'money', cor: 'neg' }, { k: 'Guardado no período', v: r.apo, f: 'money' },
      { k: 'Sobra do período', v: r.ent - r.sai - r.apo, f: 'money', cor: r.ent - r.sai - r.apo >= 0 ? 'pos' : 'neg' },
      { k: 'Dívidas a pagar', v: devendo(), f: 'money', cor: 'neg' }, { k: 'Gastos fixos por mês', v: sum(S.fixos.filter(f => f.ativo), f => f.valor), f: 'money' }],
    abas: [
      { nome: 'Lançamentos', titulo: 'Lançamentos', cols: [{ h: 'Data', w: 13, f: 'date' }, { h: 'Tipo', w: 12 }, { h: 'Categoria', w: 18 }, { h: 'Descrição', w: 36 }, { h: 'Valor', w: 16, f: 'money', sinal: 1 }, { h: 'Conta', w: 20 }, { h: 'Caixinha', w: 20 }], rows: lancRows(p), total: { rotulo: 'Total', cols: [4] } },
      { nome: 'Por mês', titulo: 'Resumo por mês', cols: [{ h: 'Mês', w: 20 }, { h: 'Entradas', w: 16, f: 'money' }, { h: 'Gastos', w: 16, f: 'money' }, { h: 'Guardado', w: 16, f: 'money' }, { h: 'Sobra', w: 16, f: 'money', sinal: 1 }], rows: meses.map(x => { const y = resumo(x); return [mesLabel(x), y.ent, y.sai, y.apo, y.ent - y.sai - y.apo]; }), total: { rotulo: 'Total', cols: [1, 2, 3, 4] } },
      { nome: 'Categorias', titulo: `Gastos por categoria · ${perLabel(p)}`, cols: [{ h: 'Categoria', w: 24 }, { h: 'Gasto', w: 16, f: 'money' }, { h: '% do total', w: 14, f: 'pct' }], rows: cats.map(c => [c[0], c[1], tot ? c[1] / tot * 100 : 0]), total: { rotulo: 'Total', cols: [1] } },
      { nome: 'Contas e investimentos', titulo: 'Contas e investimentos', cols: [{ h: 'Nome', w: 26 }, { h: 'Tipo', w: 22 }, { h: 'Saldo', w: 16, f: 'money' }, { h: 'CDI (%)', w: 11, f: 'pct' }, { h: 'Por', w: 8 }, { h: '% do CDI', w: 11, f: 'pct' }, { h: 'Rende/mês (est.)', w: 18, f: 'money' }], rows: S.contas.map(c => [c.nome, (TIPOS[c.tipo] || TIPOS.outro)[1], Number(c.saldo), Number(c.cdi_taxa), c.cdi_periodo === 'mes' ? 'mês' : 'ano', Number(c.cdi_pct), rendMes(c)]), total: { rotulo: 'Total', cols: [2, 6] } },
      { nome: 'Caixinhas', titulo: 'Caixinhas', cols: [{ h: 'Nome', w: 24 }, { h: '% da renda', w: 12, f: 'pct' }, { h: 'Meta', w: 16, f: 'money' }, { h: 'Guardado', w: 16, f: 'money' }, { h: 'Progresso', w: 12, f: 'pct' }, { h: 'Rende/mês (est.)', w: 18, f: 'money' }], rows: S.caixinhas.map(c => [c.nome, Number(c.pct), Number(c.meta), Number(c.guardado), c.meta > 0 ? c.guardado / c.meta * 100 : 0, rendMes(c)]), total: { rotulo: 'Total', cols: [2, 3, 5] } },
      { nome: 'Rendas', titulo: 'Fontes de renda', cols: [{ h: 'Nome', w: 24 }, { h: 'Valor', w: 16, f: 'money' }, { h: 'Frequência', w: 14 }, { h: 'Dia', w: 8, f: 'int' }, { h: 'Ativa', w: 10 }], rows: S.rendas.map(x => [x.nome, Number(x.valor), FREQ[x.frequencia], x.dia || '', x.ativa ? 'Sim' : 'Não']) },
      { nome: 'Dívidas', titulo: 'Dívidas', cols: [{ h: 'Nome', w: 26 }, { h: 'Tipo', w: 18 }, { h: 'Com quem', w: 18 }, { h: 'Total', w: 15, f: 'money' }, { h: 'Parcelas', w: 10, f: 'int' }, { h: 'Pagas', w: 9, f: 'int' }, { h: 'Parcela', w: 14, f: 'money' }, { h: 'Falta pagar', w: 15, f: 'money' }, { h: 'Próx. venc.', w: 13, f: 'date' }, { h: 'Situação', w: 12 }], rows: S.dividas.map(d => [d.nome, DTIPOS[d.tipo][1], d.credor || '', Number(d.valor_total), d.parcelas, d.pagas, Number(d.valor_parcela), dRest(d), dProx(d) || '', dQuit(d) ? 'Quitada' : 'Em aberto']), total: { rotulo: 'Total', cols: [3, 7] } },
      { nome: 'Gastos fixos', titulo: 'Gastos fixos', cols: [{ h: 'Nome', w: 26 }, { h: 'Valor', w: 15, f: 'money' }, { h: 'Dia', w: 8, f: 'int' }, { h: 'Categoria', w: 18 }, { h: 'Ativo', w: 9 }, { h: `Pago em ${mesCurto(mref)}`, w: 14 }], rows: S.fixos.map(f => [f.nome, Number(f.valor), f.dia || '', f.categoria || '', f.ativo ? 'Sim' : 'Não', fixoPago(f, mref) ? 'Pago' : 'Pendente']), total: { rotulo: 'Total', cols: [1] } }
    ]
  };
  baixar(await gerarXlsx(dados), `gvc-capital-${perArq(p)}.xlsx`);
}

/* ---------- ações (cliques) ---------- */
const gravarCfg = (d, senha) => db('upsert', 'config', { data: d, senha });
async function item(btn, tabela, f, dados, msg, depois) {
  const nid = (f.dataset.nid ||= uid()); // o mesmo id em reenvios: clique duplo não duplica
  await salvar(btn, async () => { await (f.dataset.id ? db('update', tabela, { id: f.dataset.id, data: dados }) : db('insert', tabela, { data: { ...dados, id: nid } })); if (depois) await depois(f.dataset.id || nid); }, msg);
}
const A = {
  close: () => closeSheet(),
  anxVer: el => AX.ver(el.dataset.id), anxDel: el => AX.apagar(el), anxRm: el => AX.tirar(el.dataset.id), anxCel: () => AX.celular(),
  eye: el => { const i = el.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; el.textContent = i.type === 'password' ? '👁️' : '🙈'; },
  tema: async el => { const t = el.dataset.v || (S.cfg.tema === 'claro' ? 'escuro' : 'claro'); S.cfg.tema = t; tema(); view(); try { await gravarCfg({ tema: t }); } catch (e) { falha(e); } },
  mes: el => { S.mes = addMes(S.mes, +el.dataset.d); view(); },
  filtro: el => { S.filtro = el.dataset.v; view(); },
  fTipo: el => { S.fTipo = el.dataset.v; view(); },
  novo: el => abrirL(el.dataset.t || 'gasto', null),
  editL: el => verL(byId(S.lanc, el.dataset.id)),
  novaConta: () => abrirConta(), editConta: el => abrirConta(byId(S.contas, el.dataset.id)),
  novaRenda: () => abrirRenda(), editRenda: el => abrirRenda(byId(S.rendas, el.dataset.id)),
  novaCaixa: () => abrirCaixa(), editCaixa: el => abrirCaixa(byId(S.caixinhas, el.dataset.id)),
  novaDivida: () => abrirDivida(), editDivida: el => abrirDivida(byId(S.dividas, el.dataset.id)),
  novoFixo: () => abrirFixo(), editFixo: el => abrirFixo(byId(S.fixos, el.dataset.id)),
  receber: el => { const r = byId(S.rendas, el.dataset.id); abrirL('renda', null, { valor: r.valor, descricao: r.nome, renda_id: r.id }); },
  guardar: el => { const c = byId(S.caixinhas, el.dataset.id); abrirL('aporte', null, { valor: +el.dataset.v || '', descricao: 'Guardado em ' + c.nome, caixinha_id: c.id }); },
  pagarFixo: el => { const f = byId(S.fixos, el.dataset.id); abrirL('gasto', null, { valor: f.valor, descricao: f.nome, categoria: f.categoria || 'Contas fixas', fixo_id: f.id }); },
  pagarDivida: el => { const d = byId(S.dividas, el.dataset.id); abrirL('gasto', null, { valor: d.valor_parcela, descricao: `${d.nome} (${d.pagas + 1}/${d.parcelas})`, categoria: 'Dívidas', divida_id: d.id }); },
  cat: (el, e) => { const f = el.closest('form'); f.elements.categoria.value = el.dataset.v.replace(/^\S+\s/, ''); },
  banco: el => { const f = el.closest('form'), [em, ...n] = el.dataset.v.split(' '); f.elements.nome.value = n.join(' '); f.elements.emoji.value = em; },
  rendaP: el => { const f = el.closest('form'), [em, ...n] = el.dataset.v.split(' '); f.elements.nome.value = n.join(' '); f.elements.emoji.value = em; },
  fixoP: el => { const f = el.closest('form'), [em, ...n] = el.dataset.v.split(' '); f.elements.nome.value = n.join(' '); f.elements.emoji.value = em; },
  rmfoto: el => { const f = el.closest('form'), p = f.querySelector('#prev'); f.elements.foto.value = ''; p.innerHTML = p.dataset.fb; el.classList.add('hide'); },
  del: async el => {
    const t = el.dataset.t, id = el.dataset.id;
    if (!await confirmar({ icone: '🗑️', titulo: `Excluir “${el.dataset.n}”?`, texto: 'Essa ação não pode ser desfeita.', ok: 'Excluir' })) return;
    await salvar(null, async () => {
      await db('delete', t, { id });
      if (t === 'lancamentos') { const l = byId(S.lanc, id), d = l && l.divida_id && byId(S.dividas, l.divida_id); if (d) await db('update', 'dividas', { id: d.id, data: { pagas: Math.max(0, d.pagas - 1) } }); }
    }, 'Excluído');
  },
  xlsx: async el => { try { await comLoad(el, () => exportXlsx(S.mes)); toast('Planilha pronta! 📥'); } catch (e) { toast(e.message || 'Não foi possível gerar a planilha', true); } },
  csv: () => { exportCSV(S.mes); toast('CSV baixado 📥'); },
  exportar: () => {
    const anos = [...new Set([...S.lanc.map(l => l.data.slice(0, 4)), hoje().slice(0, 4)])].sort().reverse();
    sheet('Exportar para Excel 📤', `<p class="hint" style="margin-bottom:12px">Escolha o período. O Excel sai bonito, com resumo, categorias, contas, caixinhas e mais.</p><div class="grid" style="gap:12px">
    <div class="box"><b>📅 Só este mês · ${mesLabel(S.mes)}</b><div class="row2"><button class="btn" data-a="expRun" data-p="${S.mes}" data-t="xlsx">📥 Excel</button><button class="btn sec" data-a="expRun" data-p="${S.mes}" data-t="csv">📄 CSV</button></div></div>
    <div class="box"><b>🗓️ Ano inteiro</b>${campo('Ano', `<select id="expAno">${anos.map(a => `<option value="${a}">${a}</option>`).join('')}</select>`)}<div class="row2"><button class="btn" data-a="expRun" data-p="ano" data-t="xlsx">📥 Excel</button><button class="btn sec" data-a="expRun" data-p="ano" data-t="csv">📄 CSV</button></div></div>
    <div class="box"><b>🎯 Período que você escolher</b><div class="chips"><button type="button" class="chip" data-a="expAtalho" data-d="7">7 dias</button><button type="button" class="chip" data-a="expAtalho" data-d="30">30 dias</button><button type="button" class="chip" data-a="expAtalho" data-d="90">90 dias</button></div><div class="row2">${campo('De', `<input type="date" id="expDe" value="${hoje().slice(0, 8)}01">`)}${campo('Até', `<input type="date" id="expAte" value="${hoje()}">`)}</div><div class="row2"><button class="btn" data-a="expRun" data-p="faixa" data-t="xlsx">📥 Excel</button><button class="btn sec" data-a="expRun" data-p="faixa" data-t="csv">📄 CSV</button></div></div>
    <div class="box"><b>♾️ Tudo, desde o começo</b><div class="row2"><button class="btn" data-a="expRun" data-p="" data-t="xlsx">📥 Excel</button><button class="btn sec" data-a="expRun" data-p="" data-t="csv">📄 CSV</button></div></div></div>`);
  },
  expAtalho: el => { const n = +el.dataset.d, d = new Date(); d.setDate(d.getDate() - (n - 1)); $('#expDe').value = d.toLocaleDateString('sv'); $('#expAte').value = hoje(); },
  expRun: async el => {
    let p = el.dataset.p === 'ano' ? $('#expAno').value : el.dataset.p;
    if (p === 'faixa') { const de = $('#expDe').value, ate = $('#expAte').value; if (!de || !ate) return toast('Escolha as duas datas', true); if (de > ate) return toast('A data inicial vem antes da final', true); p = `${de}..${ate}`; }
    if (el.dataset.t === 'csv') { exportCSV(p); closeSheet(); return toast(`CSV de ${perLabel(p)} baixado 📥`); }
    try { await comLoad(el, () => exportXlsx(p)); closeSheet(); toast(`Planilha de ${perLabel(p)} pronta! 📥`); } catch (e) { toast(e.message || 'Não foi possível gerar a planilha', true); }
  },
  gaveta: () => {
    const w = sheet('Minha conta', `<div class="row" style="margin-bottom:14px"><span class="av">${img(S.cfg.foto, '😎')}</span><span class="sp"><b>${esc(S.cfg.nome || 'Você')}</b><small class="mut" style="display:block">GVC Capital</small></span></div>
    <div class="grid" style="gap:10px"><button class="btn sec" data-a="trocarConta">🔄 Trocar de conta</button><button class="btn sec" data-a="sair">🚪 Sair</button><button class="btn sec" data-a="abrirConta">⚙️ Todas as opções da conta</button></div>`);
    w.classList.add('gav');
  },
  abrirConta: () => { closeSheet(true); if (rota() === 'conta') view(); else location.hash = '#/conta'; },
  trocarConta: async () => { if (await confirmar({ icone: '🔄', titulo: 'Trocar de conta?', texto: 'Este aparelho será desconectado para você entrar com outro e-mail. Seus dados continuam salvos na nuvem.', ok: 'Trocar', perigo: false })) { popup({ icone: '⏳', titulo: 'Saindo…', botoes: [], fechavel: false }); sair(false); } },
  pnPref: el => { localStorage.setItem('gvc.pn', el.dataset.v); view(); toast(el.dataset.v === '1' ? 'O celular vai abrir no painel 📊' : 'O celular vai abrir no app completo 🧭'); },
  oculto: () => { const o = document.documentElement.dataset.oculto === '1' ? '0' : '1'; document.documentElement.dataset.oculto = o; localStorage.setItem('gvc.oc', o); view(); },
  ro: () => { S.ro = !S.ro; localStorage.setItem('gvc.ro', S.ro ? '1' : '0'); document.documentElement.classList.toggle('ro', S.ro); view(); toast(S.ro ? 'Modo só leitura ligado 🔒' : 'Modo só leitura desligado'); },
  novoTeste: () => abrirTeste(), editTeste: el => abrirTeste(byId(S.testes, el.dataset.id)),
  cancelarTeste: el => salvar(null, () => db('update', 'testes', { id: el.dataset.id, data: { cancelado: true } }), 'Anotado: cancelado ✅'),
  lembrete: el => { const t = byId(S.testes, el.dataset.id); baixar(new Blob([gerarIcs({ nome: t.nome, fim: t.fim, valor: t.valor, onde: t.obs })], { type: 'text/calendar' }), `lembrete-${t.nome.replace(/[^\w]+/g, '-').slice(0, 30)}.ics`); toast('Abra o arquivo para pôr no calendário 📅'); },
  estornar: async el => {
    const l = byId(S.lanc, el.dataset.id); if (!l || l.estorno_de || S.est.has(l.id)) return;
    const { r, v } = await popup({ icone: '↩️', titulo: 'Estornar este lançamento?', texto: 'Cria um lançamento contrário ligado a este. O original fica no histórico.', campos: [{ n: 'm', rot: 'Motivo (opcional)' }], botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: 'Estornar', r: true }] });
    if (!r) return;
    const d = { tipo: { gasto: 'renda', renda: 'gasto', aporte: 'resgate', resgate: 'aporte' }[l.tipo], valor: Number(l.valor), categoria: l.categoria || null, descricao: ('Estorno' + (v.m.trim() ? ': ' + v.m.trim() : '')).slice(0, 120), data: hoje(), conta_id: l.conta_id, caixinha_id: l.caixinha_id, estorno_de: l.id, id: uid() };
    await salvar(null, async () => { await db('insert', 'lancamentos', { data: d }); const dv = l.divida_id && byId(S.dividas, l.divida_id); if (dv) await db('update', 'dividas', { id: dv.id, data: { pagas: Math.max(0, dv.pagas - 1) } }); }, 'Estornado ↩️');
  },
  resgatar: el => {
    const c = byId(S.caixinhas, el.dataset.id);
    sheet(`Resgatar de ${c.nome}`, `<form data-f="resgate" data-id="${c.id}">${c.intocavel ? '<div class="box"><b>🔒 Caixinha intocável</b><p class="hint">Resgate só com motivo e confirmação. Pense antes: precisa mesmo?</p></div>' : ''}
    <div class="valor"><span>R$</span><input name="valor" inputmode="decimal" value="${String(c.guardado).replace('.', ',')}" required aria-label="Valor"></div>
    ${campo('Cai em qual conta?', sel('conta_id', S.contas, null, '— sem conta —'))}
    ${campo(c.intocavel ? 'Motivo (obrigatório)' : 'Motivo (opcional)', '<input name="motivo" maxlength="80">')}
    ${c.intocavel ? campo('Digite <b>LIBERAR</b> para confirmar', '<input name="conf" autocomplete="off">') : ''}<button class="btn">Resgatar</button></form>`);
  },
  dividir: () => {
    const ent = resumo(S.mes).ent, L = doMesCalc(S.mes);
    if (!ent) return aviso('💰', 'Sem entradas neste mês', 'Anote as entradas do mês primeiro para eu dividir entre as caixinhas.');
    const plano = S.caixinhas.filter(c => Number(c.pct) > 0).map(c => { const ja = sum(L.filter(l => l.caixinha_id === c.id && l.tipo === 'aporte'), l => l.valor) - sum(L.filter(l => l.caixinha_id === c.id && l.tipo === 'resgate'), l => l.valor); return { c, v: Math.round((ent * c.pct / 100 - ja) * 100) / 100 }; }).filter(x => x.v > 0.01);
    if (!plano.length) return aviso('✅', 'Tudo dividido', 'As caixinhas já receberam o que cabe a elas neste mês.');
    S.plano = plano;
    sheet('Dividir a renda de ' + mesLabel(S.mes), `<form data-f="dividir"><p class="hint">Entrou ${brl(ent)}. Isto cria um “guardar” para cada caixinha:</p><div class="res">${plano.map(x => `<div class="row"><span class="sp">${esc(x.c.emoji || '🎯')} ${esc(x.c.nome)} <span class="mut">${pct(x.c.pct)}%</span></span><b>${brl(x.v)}</b></div>`).join('')}</div>${campo('Sai de qual conta?', sel('conta_id', S.contas, null, '— sem conta —'))}<button class="btn">Confirmar divisão</button></form>`);
  },
  projecao: el => {
    const c = byId(S.caixinhas, el.dataset.id); S.pc = c;
    const sug = Math.round(mediaEnt() * Number(c.pct) / 100);
    sheet(`Projeção · ${c.nome}`, `<form data-f="proj"><div class="row2">${campo('Aporte por mês (R$)', `<input name="aporte" inputmode="decimal" value="${sug || ''}">`)}${campo('Daqui a (meses)', '<input name="meses" type="number" min="1" max="600" value="12">')}</div>
    ${campo('Inflação estimada (% ao ano, opcional)', '<input name="inf" inputmode="decimal" placeholder="Ex.: 4,5">')}<div class="res" id="projR"></div>
    <p class="hint">Estimativa com o CDI definido nesta caixinha. O imposto usa a tabela regressiva da renda fixa (poupança é isenta). Não é promessa de ganho.</p></form>`);
    pintaProj($('#sheet form'));
  },
  simular: () => {
    S.sim = { ent: mediaEnt(), sai: mediaMeses(m => resumo(m).sai) };
    sheet('Simulador de cenários', `<form data-f="sim"><p class="hint">Teste “e se…” sem mexer nos seus dados. A base é a média dos seus últimos meses.</p>
    <div class="chips"><button type="button" class="chip" data-a="simP" data-v="-100,0,0">Renda zerou</button><button type="button" class="chip" data-a="simP" data-v="-30,0,0">Renda −30%</button><button type="button" class="chip" data-a="simP" data-v="0,15,0">Gastos +15%</button><button type="button" class="chip" data-a="simP" data-v="0,0,0">Limpar</button></div>
    <div class="row2">${campo('Renda muda (%)', '<input name="rp" inputmode="decimal" value="0">')}${campo('Gastos mudam (%)', '<input name="gp" inputmode="decimal" value="0">')}</div>
    ${campo('Renda extra por mês (R$)', '<input name="ex" inputmode="decimal" value="0">')}<div class="res" id="simR"></div></form>`);
    pintaSim($('#sheet form'));
  },
  simP: el => { const f = el.closest('form'), [x, y, z] = el.dataset.v.split(','); f.elements.rp.value = x; f.elements.gp.value = y; f.elements.ex.value = z; pintaSim(f); },
  importar: () => sheet('Importar extrato (CSV)', `<form data-f="imp"><p class="hint">Serve para extrato em CSV de banco ou Mercado Pago. Precisa das colunas data, descrição e valor: positivo entra, negativo sai.</p>
    <label class="field"><span>Arquivo CSV</span><input type="file" name="arq" accept=".csv,.txt,text/csv"></label>${campo('Conta', sel('conta_id', S.contas, null, '— sem conta —'))}
    ${campo('Regras de categoria (uma por linha: palavra=Categoria)', `<textarea name="regras" placeholder="padaria=Comida&#10;uber=Transporte">${esc(regrasParaTexto(S.cfg.regras))}</textarea>`)}
    <div class="res hide" id="impR"></div><button class="btn" disabled>Importar</button></form>`),
  conferir: async el => {
    const c = byId(S.contas, el.dataset.id);
    const { r, v } = await popup({ icone: '⚖️', titulo: 'Conferir saldo', texto: `O app calcula ${brl(c.saldo)}. Quanto aparece no banco agora?`, campos: [{ n: 'v', rot: 'Saldo real (R$)', ph: '0,00' }], botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: 'Conferir', r: true }] });
    if (!r || !String(v.v).trim()) return;
    const dif = Math.round((num(v.v) - Number(c.saldo)) * 100) / 100;
    if (!dif) return aviso('✅', 'Bate certinho', 'O saldo do app é igual ao do banco.');
    if (!await confirmar({ icone: '⚖️', titulo: `Diferença de ${brl(Math.abs(dif))}`, texto: dif > 0 ? 'Tem mais dinheiro no banco do que o app mostra.' : 'Falta anotar alguma saída.', ok: 'Criar lançamento de ajuste', perigo: false })) return;
    await salvar(null, () => db('insert', 'lancamentos', { data: { tipo: dif > 0 ? 'renda' : 'gasto', valor: Math.abs(dif), categoria: 'Ajuste', descricao: 'Ajuste de saldo (conferência)', data: hoje(), conta_id: c.id, id: uid() } }), 'Saldo ajustado ✅');
  },
  fechar: async () => { const m = $('#fechMes').value, v = await confirmar({ icone: '🔒', titulo: `Fechar até ${mesLabel(m)}?`, texto: 'Esses meses não aceitam mais lançamento novo nem alteração: só estorno.', ok: 'Fechar', senha: true, perigo: false }); if (v) await salvar(null, () => gravarCfg({ fechado_ate: m }, v.s), 'Meses fechados 🔒'); },
  reabrir: async () => { const v = await confirmar({ icone: '🔓', titulo: 'Reabrir todos os meses?', texto: 'Lançamentos antigos voltam a poder ser alterados.', ok: 'Reabrir', senha: true, perigo: false }); if (v) await salvar(null, () => gravarCfg({ fechado_ate: null }, v.s), 'Meses reabertos 🔓'); },
  backup: async () => { const b = await montarBackup({ config: S.cfg, rendas: S.rendas, contas: S.contas, caixinhas: S.caixinhas, lancamentos: S.lanc, dividas: S.dividas, fixos: S.fixos, testes: S.testes }, VERSAO); baixar(new Blob([JSON.stringify(b)], { type: 'application/json' }), `gvc-backup-${hoje()}.json`); toast('Backup salvo 💾'); },
  verificar: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { const r = await verificarBackup(JSON.parse(await i.files[0].text())); if (!r.ok) return aviso('❌', 'Backup com problema', r.erro); aviso('✅', 'Backup íntegro', `Gerado em ${dataBR(r.gerado.slice(0, 10))} (v${r.versao}): ${r.contagem.lancamentos} lançamentos, ${r.contagem.contas} contas e ${r.contagem.caixinhas} caixinhas. O arquivo não foi alterado.`); } catch { aviso('❌', 'Arquivo inválido', 'Não consegui ler esse arquivo.'); } }; i.click(); },
  instalar,
  atualizar: async el => { const r = await comLoad(el, async () => { const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return null; await reg.update(); return reg; }); if (r && (r.installing || r.waiting)) toast('Atualizando…'); else toast(`Você já está na v${VERSAO} ✅`); },
  sair: async () => { if (await confirmar({ icone: '🚪', titulo: 'Sair e limpar este aparelho?', texto: 'Sua conta, sessão e cache serão removidos deste aparelho. Seus dados continuam salvos na nuvem.', ok: 'Sair', perigo: false })) { popup({ icone: '⏳', titulo: 'Saindo…', botoes: [], fechavel: false }); sair(false); } },
  sairTodos: async () => { if (await confirmar({ icone: '📵', titulo: 'Sair de todos os aparelhos?', texto: 'Você precisará entrar de novo em todos eles, inclusive neste.', ok: 'Sair de tudo', perigo: false })) { popup({ icone: '⏳', titulo: 'Saindo…', botoes: [], fechavel: false }); sair(true); } },
  wipe: async () => {
    const v = await confirmar({ icone: '🗑️', titulo: 'Apagar todos os seus dados?', texto: 'Rendas, contas, caixinhas, dívidas, gastos fixos e lançamentos serão apagados para sempre.', ok: 'Apagar tudo', palavra: 'EXCLUIR', senha: true });
    if (!v) return;
    try { await db('wipe', undefined, { senha: v.s }); BK.registrar('apagar_minha'); await carregar(); view(); await aviso('✅', 'Dados apagados', 'Sua conta continua ativa, só que vazia.'); } catch (e) { falha(e); }
  }
};
const MUT = new Set(['novo', 'editL', 'novaConta', 'editConta', 'novaRenda', 'editRenda', 'novaCaixa', 'editCaixa', 'novaDivida', 'editDivida', 'novoFixo', 'editFixo', 'novoTeste', 'editTeste', 'receber', 'guardar', 'resgatar', 'dividir', 'pagarFixo', 'pagarDivida', 'estornar', 'del', 'cancelarTeste', 'anxRm', 'anxDel', 'anxCel', 'importar', 'conferir', 'fechar', 'reabrir', 'wipe']);
const BK = criarBanco({ S, $, esc, toast, popup, aviso, confirmar, hoje, dataBR, mesLabel, addMes, view, rota: () => rota(), carregar, falha, topo, campo, baixar, VERSAO });
Object.assign(V, BK.V); Object.assign(A, BK.A); BK.MUT.forEach(k => MUT.add(k));
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el || !A[el.dataset.a]) return;
  if (S.ro && MUT.has(el.dataset.a)) return toast('Modo só leitura ligado 🔒', true);
  try { await A[el.dataset.a](el, e); } catch (x) { falha(x); }
});

/* ---------- formulários (envio) ---------- */
const F = {
  async login(f, btn) {
    const fd = new FormData(f), box = f.querySelector('.err');
    if (!fd.get('email') || !fd.get('password')) { box.textContent = 'Preencha e-mail e senha'; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); return; }
    try { await comLoad(btn, () => entrar(String(fd.get('email')).trim(), fd.get('password'), !!fd.get('manter'))); boot(); }
    catch (e) { box.textContent = e instanceof TypeError ? 'Sem conexão com a internet' : (e.message || 'Não foi possível entrar'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); }
  },
  async lanc(f, btn) {
    const fd = new FormData(f), tipo = fd.get('tipo'), valor = num(fd.get('valor'));
    if (valor <= 0) return toast('Informe um valor maior que zero', true);
    const dados = { tipo, valor, descricao: (fd.get('descricao') || '').trim() || null, data: fd.get('data') || hoje(), conta_id: fd.get('conta_id') || null,
      categoria: tipo === 'gasto' ? (fd.get('categoria') || '').trim() || 'Outros' : null, renda_id: tipo === 'renda' ? fd.get('renda_id') || null : null, caixinha_id: tipo === 'aporte' ? fd.get('caixinha_id') || null : null };
    if (tipo === 'aporte' && !dados.caixinha_id) return toast('Escolha a caixinha', true);
    const fx = f.dataset.fixo, dv = f.dataset.divida;
    const dup = S.lanc.some(x => !x.estorno_de && !S.est.has(x.id) && x.tipo === tipo && Number(x.valor) === valor && x.data === dados.data && (x.categoria || '') === (dados.categoria || '') && (x.conta_id || null) === dados.conta_id);
    if (dup && !f.dataset.nid && !await confirmar({ icone: '👯', titulo: 'Parece duplicado', texto: 'Já existe um lançamento igual neste dia. Lançar mesmo assim?', ok: 'Lançar mesmo assim', perigo: false })) return;
    if (fx) dados.fixo_id = fx; if (dv) dados.divida_id = dv;
    dados.id = (f.dataset.nid ||= uid());
    const mesAtual = hoje().slice(0, 7), lim = Number(S.cfg.meta_mensal), conta = tipo === 'gasto' && !fx && !dv && dados.data.slice(0, 7) === mesAtual, antes = gastoLivre(mesAtual);
    await salvar(btn, async () => {
      await db('insert', 'lancamentos', { data: dados });
      await AX.subir({ lancamento_id: dados.id }, f); // comprovantes (v1.7)
      const d = dv && byId(S.dividas, dv); if (d) await db('update', 'dividas', { id: d.id, data: { pagas: Math.min(d.parcelas, d.pagas + 1) } });
    }, 'Salvo ✅');
    if (conta && lim > 0 && S.lanc.some(l => l.id === dados.id)) {
      const depois = gastoLivre(mesAtual);
      if (antes <= lim && depois > lim) await aviso('🚨', 'Furo de teto', `Seu gasto livre do mês passou do limite de ${brl(lim)} (agora ${brl(depois)}).`);
      else if (antes < lim * .8 && depois >= lim * .8) toast('Atenção: já são 80% do limite de gasto livre 🟡');
    }
  },
  async lancEdit(f, b) { const fd = new FormData(f), d = { descricao: (fd.get('descricao') || '').trim() || null }; if (f.elements.categoria) d.categoria = (fd.get('categoria') || '').trim() || 'Outros'; const l0 = byId(S.lanc, f.dataset.id) || {}, mudou = (l0.descricao || null) !== d.descricao || (d.categoria !== undefined && (l0.categoria || 'Outros') !== d.categoria);
    await salvar(b, async () => { if (mudou) await db('update', 'lancamentos', { id: f.dataset.id, data: d }); await AX.subir({ lancamento_id: f.dataset.id }, f); }, 'Salvo ✅'); },
  async resgate(f, b) {
    const c = byId(S.caixinhas, f.dataset.id), fd = new FormData(f), valor = num(fd.get('valor')), motivo = (fd.get('motivo') || '').trim();
    if (valor <= 0 || valor > Number(c.guardado)) return toast('Valor inválido para esta caixinha', true);
    if (c.intocavel && (!motivo || String(fd.get('conf')).trim().toUpperCase() !== 'LIBERAR')) return toast('Informe o motivo e digite LIBERAR', true);
    const d = { tipo: 'resgate', valor, descricao: ('Resgate' + (motivo ? ': ' + motivo : '')).slice(0, 120), data: hoje(), conta_id: fd.get('conta_id') || null, caixinha_id: c.id, id: (f.dataset.nid ||= uid()) };
    await salvar(b, () => db('insert', 'lancamentos', { data: d }), 'Resgatado ↩️');
  },
  async dividir(f, b) {
    const fd = new FormData(f), conta = fd.get('conta_id') || null, ult = S.mes === hoje().slice(0, 7) ? hoje() : new Date(+S.mes.slice(0, 4), +S.mes.slice(5), 0).toLocaleDateString('sv');
    await salvar(b, async () => { for (const x of S.plano) await db('insert', 'lancamentos', { data: { id: (x.id ||= uid()), tipo: 'aporte', valor: x.v, descricao: `Divisão da renda de ${mesLabel(S.mes)}`, data: ult, conta_id: conta, caixinha_id: x.c.id } }); }, 'Renda dividida ⚖️');
  },
  async imp(f, b) {
    const r = S.imp; if (!r || !r.novos.length) return toast('Escolha um arquivo válido', true);
    const fd = new FormData(f), regras = regrasDeTexto(fd.get('regras')), conta = fd.get('conta_id') || null, R = $('#impR');
    try {
      await comLoad(b, async () => {
        let i = 0;
        for (const x of r.novos) { const g = x.valor < 0; await db('insert', 'lancamentos', { data: { id: (x.id ||= uid()), tipo: g ? 'gasto' : 'renda', valor: Math.abs(x.valor), data: x.data, descricao: x.desc || null, categoria: g ? (categoriaPorRegra(x.desc, regras) || 'Outros') : null, conta_id: conta } }); R.textContent = `Importando ${++i} de ${r.novos.length}…`; }
        await gravarCfg({ regras }); await carregar();
      });
      closeSheet(); view(); toast(`${r.novos.length} lançamentos importados 📥`);
    } catch (e) { falha(e); carregar().then(() => view()).catch(() => {}); }
  },
  proj() {}, sim() {},
  teste: (f, b) => { const fd = new FormData(f); return item(b, 'testes', f, { nome: fd.get('nome').trim(), emoji: fd.get('emoji') || '🎁', inicio: fd.get('inicio') || null, fim: fd.get('fim'), valor: num(fd.get('valor')), obs: (fd.get('obs') || '').trim() || null, cancelado: !!fd.get('cancelado'), foto: fotoVal(fd) }, 'Teste salvo ✅'); },
  conta: (f, b) => { const fd = new FormData(f); return item(b, 'contas', f, { nome: fd.get('nome').trim(), tipo: fd.get('tipo'), emoji: fd.get('emoji') || '🏦', saldo: num(fd.get('saldo')), foto: fotoVal(fd), ...lerCdi(fd) }, 'Conta salva ✅'); },
  renda: (f, b) => { const fd = new FormData(f); return item(b, 'rendas', f, { nome: fd.get('nome').trim(), valor: num(fd.get('valor')), emoji: fd.get('emoji') || '💼', frequencia: fd.get('frequencia'), dia: fd.get('dia') ? +fd.get('dia') : null, ativa: !!fd.get('ativa'), foto: fotoVal(fd) }, 'Renda salva ✅', id => AX.subir({ renda_id: id }, f)); },
  caixa: (f, b) => { const fd = new FormData(f); return item(b, 'caixinhas', f, { nome: fd.get('nome').trim(), pct: Math.min(100, num(fd.get('pct'))), emoji: fd.get('emoji') || '🎯', meta: num(fd.get('meta')), guardado: num(fd.get('guardado')), prazo: fd.get('prazo') || null, intocavel: !!fd.get('intocavel'), reserva: !!fd.get('reserva'), foto: fotoVal(fd), ...lerCdi(fd) }, 'Caixinha salva ✅'); },
  divida: (f, b) => {
    const fd = new FormData(f), total = num(fd.get('valor_total')), par = Math.max(1, Math.min(360, +fd.get('parcelas') || 1));
    return item(b, 'dividas', f, { nome: fd.get('nome').trim(), tipo: fd.get('tipo'), credor: (fd.get('credor') || '').trim() || null, emoji: fd.get('emoji') || '💳', valor_total: total, parcelas: par, pagas: Math.max(0, +fd.get('pagas') || 0), valor_parcela: num(fd.get('valor_parcela')) || +(total / par).toFixed(2), venc: fd.get('venc') || null, foto: fotoVal(fd) }, 'Dívida salva ✅');
  },
  fixo: (f, b) => { const fd = new FormData(f); return item(b, 'fixos', f, { nome: fd.get('nome').trim(), valor: num(fd.get('valor')), dia: fd.get('dia') ? Math.min(31, Math.max(1, +fd.get('dia'))) : null, categoria: (fd.get('categoria') || '').trim() || 'Contas fixas', emoji: fd.get('emoji') || '🧾', ativo: !!fd.get('ativo'), foto: fotoVal(fd) }, 'Gasto fixo salvo ✅'); },
  async perfil(f, b) { const fd = new FormData(f); await salvar(b, () => gravarCfg({ nome: (fd.get('nome') || '').trim() || 'Gustavo', foto: fotoVal(fd) }), 'Perfil salvo ✅'); },
  async cfg(f, b) { const fd = new FormData(f); await salvar(b, () => gravarCfg({ meta_mensal: Math.max(0, num(fd.get('meta_mensal'))), valor_hora: num(fd.get('valor_hora')) > 0 ? num(fd.get('valor_hora')) : null }), 'Ajuste salvo ✅'); },
  async senha(f, b) {
    const fd = new FormData(f), nova = fd.get('nova');
    if (nova.length < 8) return toast('A nova senha precisa de no mínimo 8 caracteres', true);
    if (nova !== fd.get('nova2')) return toast('As senhas novas não são iguais', true);
    try { await comLoad(b, () => trocarSenha(fd.get('atual'), nova)); f.reset(); await aviso('🔐', 'Senha alterada', 'Use a nova senha no próximo login.'); } catch (e) { falha(e); }
  }
};
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-f]'); if (!f || !F[f.dataset.f]) return;
  e.preventDefault();
  if (S.ro && !['login', 'senha', 'proj', 'sim'].includes(f.dataset.f)) return toast('Modo só leitura ligado 🔒', true);
  const b = f.querySelector('button.btn:not(.perigo):not(.sec):not([type=button])');
  Promise.resolve(F[f.dataset.f](f, b)).catch(falha);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset && t.dataset.anx !== undefined) return AX.escolher(t);
  if (t.name === 'tipo' && t.closest('form[data-f=lanc]')) ajustaTipo(t.closest('form'));
  if (t.dataset && t.dataset.foto) {
    const f = t.closest('form'), p = f.querySelector('#prev'), antes = p.innerHTML, file = t.files[0]; if (!file) return;
    p.innerHTML = '<span class="spin"></span>';
    try { const u = await fotoParaDataUrl(file, t.dataset.foto); f.elements.foto.value = u; p.innerHTML = `<img src="${u}" alt="">`; f.querySelector('#rmf').classList.remove('hide'); }
    catch (x) { p.innerHTML = antes; toast(x.message, true); }
    t.value = '';
  }
});
document.addEventListener('input', e => { // parcela sugerida = total ÷ parcelas
  const f = e.target.closest && e.target.closest('form[data-f=divida]'); if (!f) return;
  if (e.target.name === 'valor_parcela') f.dataset.man = '1';
  if (!f.dataset.man && (e.target.name === 'valor_total' || e.target.name === 'parcelas')) { const t = num(f.elements.valor_total.value), p = Math.max(1, +f.elements.parcelas.value || 1); f.elements.valor_parcela.value = t ? (t / p).toFixed(2).replace('.', ',') : ''; }
});

document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('form[data-f]'); if (!f) return;
  if (f.dataset.f === 'proj') pintaProj(f); else if (f.dataset.f === 'sim') pintaSim(f); else if (f.dataset.f === 'lanc' && e.target.name === 'valor') horas(f);
});
document.addEventListener('change', async e => {
  const t = e.target; if (t.name !== 'arq') return;
  const f = t.closest('form'), R = $('#impR'), b = f.querySelector('button.btn'), file = t.files[0]; S.imp = null; b.disabled = true; if (!file) return;
  R.classList.remove('hide');
  if (file.size > 3e6) { R.textContent = '⚠️ Arquivo grande demais (máx. 3 MB)'; return; }
  try { const r = lerExtrato(parseCsv(await file.text())); if (r.erro) { R.textContent = '⚠️ ' + r.erro; return; } S.imp = r; R.innerHTML = prepImp(); b.disabled = !r.novos.length; }
  catch { R.textContent = '⚠️ Não consegui ler o arquivo'; }
});

/* ---------- estrutura, rotas e início ---------- */
const rota = () => (location.hash.match(/^#\/(\w+)/) || [])[1] || 'home';
function shell() {
  const nav = (r, e, t) => `<a href="#/${r}" data-r="${r}"><i>${e}</i>${t}</a>`;
  $('#app').innerHTML = `<aside class="side"><div class="brand"><img alt="" width="58" height="58"><span class="bt"><b>GVC</b><i>CAPITAL</i><small>Finanças particulares</small></span></div>${ROTAS.map(r => `<a href="#/${r[0]}" data-r="${r[0]}"><span>${r[1]}</span>${r[2]}</a>`).join('')}<a href="#/admin" data-r="admin" style="display:none"><span>🛡️</span>Admin</a><button class="btn" data-a="novo" data-t="gasto">＋ Novo lançamento</button><button class="eu" data-a="gaveta" aria-label="Minha conta"></button></aside>
  <main><div id="view"></div></main>
  <nav class="nav" aria-label="Principal">${nav('home', '🏠', 'Início')}${nav('extrato', '🧾', 'Extrato')}<button class="fab" data-a="novo" data-t="gasto" aria-label="Novo lançamento">+</button>${nav('contas', '🏦', 'Contas')}${nav('mais', '✨', 'Mais')}</nav>`;
}
function pintaShell(r) {
  const eu = $('.eu'); if (!eu) return;
  eu.innerHTML = `<span class="av">${img(S.cfg.foto, '😎')}</span><span class="sp"><b>${esc(primeiro(S.cfg.nome))}</b><small class="mut" style="display:block">Minha conta</small></span>`;
  $('.side .brand img').src = S.cfg.tema === 'claro' ? '/assets/icone-transparente.png' : '/assets/icone-casa-branca.png';
  document.querySelectorAll('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === r || (a.dataset.r === 'mais' && SUB.includes(r)) || (a.dataset.r === 'ajustes' && r === 'ajustes')));
  eu.classList.toggle('on', r === 'conta');
  BK.mostrarAdmin();
}
function view(anim) {
  const v = $('#view'); if (!v) return;
  let r = rota(); if ((r === 'mais' || r === 'painel') && desktop()) r = 'home';
  AX.camParar(); // desliga a câmera do celular ao sair da tela dela
  document.documentElement.classList.toggle('pn', r === 'painel' || r === 'camera');
  v.className = anim ? 'anim' : '';
  v.innerHTML = S.pronto ? (V[r] || V.home)() : skeleton();
  pintaShell(r);
  if (r === 'camera' && S.pronto) AX.camera(v);
  v.querySelectorAll('.bar>i').forEach(i => { const t = `translate3d(${i.dataset.w - 100}%,0,0)`; if (anim) requestAnimationFrame(() => requestAnimationFrame(() => { i.style.transform = t; })); else { i.style.transition = 'none'; i.style.transform = t; } });
  if (anim && S.pronto) v.querySelectorAll('[data-conta]').forEach(el => { el.textContent = brl(0); contar(el, +el.dataset.conta); });
  if (anim) scrollTo(0, 0);
}
function rotear() {
  closeSheet(true);
  if (rota() === 'novo') { history.replaceState(null, '', '#/home'); view(true); abrirL('gasto', null); return; }
  view(true);
}
window.addEventListener('hashchange', () => { if ($('#view')) rotear(); });
function login(msg) {
  $('#app').innerHTML = `<div class="login"><form class="login-box" data-f="login" novalidate><img class="logo" src="/assets/logo-h-escuro.png" alt="GVC Capital"><p class="sub">Suas finanças, do seu jeito.</p>
  ${campo('E-mail', '<input type="email" name="email" autocomplete="username" inputmode="email" required>')}
  <label class="field"><span>Senha</span><div class="pw"><input type="password" name="password" autocomplete="current-password" required><button type="button" class="eye" data-a="eye" aria-label="Mostrar senha">👁️</button></div></label>
  <label class="chk"><input type="checkbox" name="manter" checked> Manter conectado</label><div class="err" role="alert">${msg || ''}</div><button class="btn">Entrar</button></form></div>`;
}
const fim = () => { const s = $('#splash'); if (!s) return; s.classList.add('off'); setTimeout(() => s.remove(), 500); };
const novidades = () => popup({ icone: '🎉', titulo: TITULO || `Novidades da v${VERSAO}`, texto: DESC || '', html: `<ol style="list-style:none;margin-left:0">${NOTAS.map(n => `<li>${esc(n)}</li>`).join('')}</ol>`, botoes: [{ t: 'Vamos lá!', r: true }] });
async function boot() {
  document.documentElement.dataset.oculto = localStorage.getItem('gvc.oc') === '1' ? '1' : '0';
  S.ro = localStorage.getItem('gvc.ro') === '1'; document.documentElement.classList.toggle('ro', S.ro);
  tema();
  if (!temSessao()) { login(); return fim(); }
  let cache = false;
  try { const c = JSON.parse(arm().getItem('gvc.cache') || 'null'); if (c) { Object.assign(S, { ...c, cfg: { ...DEF, ...c.cfg }, pronto: true }); indexa(); cache = true; } } catch { /* sem cache */ }
  if (!desktop() && !location.hash && pnOn() && !sessionStorage.getItem('gvc.pnv')) { sessionStorage.setItem('gvc.pnv', '1'); history.replaceState(null, '', '#/painel'); }
  tema(); shell(); rotear(); fim();
  try { await carregar(); view(!cache); }
  catch (e) { if (e.status === 401) return sair(); falha(e); if (!S.pronto) { S.pronto = true; view(true); } return; }
  BK.descobrirAdmin();
  if (localStorage.getItem('gvc.v') !== VERSAO) { localStorage.setItem('gvc.v', VERSAO); setTimeout(novidades, 700); }
}
const rede = () => { const n = $('#net'); if (n) n.classList.toggle('on', !navigator.onLine); };
addEventListener('online', rede); addEventListener('offline', rede);
/* ---------- atualização automática (versão vem do version.json) ---------- */
if ('serviceWorker' in navigator) {
  const tinha = !!navigator.serviceWorker.controller; let recarregando = false;
  const aplicar = () => { if (document.querySelector('.ov')) return setTimeout(aplicar, 2500); toast(`Atualizando para a v${VERSAO}…`); setTimeout(() => location.reload(), 900); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!tinha || recarregando) return; recarregando = true; aplicar(); });
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').then(reg => {
    const busca = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') busca(); });
    setInterval(busca, 30 * 60 * 1000); busca();
  }).catch(() => {}));
}
rede(); boot();
