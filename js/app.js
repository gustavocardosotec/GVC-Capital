import { entrar, temSessao, db, sair, trocarSenha, meuEmail } from './api.js';
import { $, esc, brl, num, pct, hoje, mesLabel, mesCurto, addMes, addMesData, dataBR, diaLabel, CATS, PAL, toast, sheet, closeSheet, popup, aviso, confirmar, skel, skelLista, donut, barras, contar, fotoParaDataUrl, uid, diasAte } from './ui.js';
import { projetar, mesesAteMeta, parseCsv, lerExtrato, regrasDeTexto, regrasParaTexto, categoriaPorRegra, gerarIcs, montarBackup, verificarBackup } from './calc.js';
import { gerarXlsx } from './planilha.js';
import { criarBanco } from './banco.js';
import { criarAnexos } from './anexos.js';
import { valorMovimento, centavos, dinheiro, somarDias, taxaMensal, rendimentoPeriodo, vencimentoFixo, valorMensalFixo, parcelaAtual, saldoDivida } from './financas.mjs';
import { consultarCdi, inicioConsulta, ultimaTaxa, anualizar, proximaEstimativa } from './cdi.mjs';
import { BANCOS as CATALOGO_BANCOS, STREAMINGS, marcaPorNome } from './marcas.mjs';
import { instalarMoedas, prepararMoedas } from './moeda.mjs';

instalarMoedas(document);

const { versao: VERSAO, site: SITE, notas: NOTAS, titulo: TITULO, descricao: DESC } = window.GVC; // fonte única: version.json
const DEF = { nome: 'Gustavo', foto: null, meta_mensal: 0, tema: 'escuro', valor_hora: null, fechado_ate: null, regras: [] };
const S = { pronto: false, cfg: { ...DEF }, rendas: [], contas: [], caixinhas: [], lanc: [], dividas: [], fixos: [], testes: [], anexos: [], est: new Set(), ro: false, mes: hoje().slice(0, 7), filtro: 'tudo', fTipo: 'tudo' };
const TIPOS = { conta: ['🏦', 'Conta bancária'], investimento: ['📈', 'Investimento'], renda_fixa: ['🏛️', 'Renda fixa'], bolsa: ['📊', 'Bolsa de valores'], cripto: ['🪙', 'Criptomoedas'], fundo: ['🧺', 'Fundo'], poupanca: ['🐷', 'Poupança'], cofrinho: ['🐖', 'Cofrinho'], carteira: ['👛', 'Dinheiro na carteira'], outro: ['📦', 'Outro'] };
const DTIPOS = { parcelado: ['🛍️', 'Compra parcelada'], pagar_depois: ['⏳', 'Pagar depois'], conta: ['📄', 'Conta a pagar'], emprestimo: ['🤝', 'Empréstimo'], fiado: ['🛒', 'Fiado'], outro: ['📦', 'Outra dívida'] };
const FREQ = { mensal: 'por mês', semanal: 'por semana', unica: 'uma vez' };
const BANCOS = ['💜 Nubank', '🧡 Inter', '🟠 Itaú', '🔴 Bradesco', '💙 Caixa', '💛 Banco do Brasil', '🟢 PicPay', '⚫ C6'];
const RENDAS = ['🏭 SENAI', '🎓 Pé de meia', '💼 Salário', '💻 Freela', '🎁 Mesada', '🎀 Presente', '🏷️ Venda', '↩️ Reembolso'];
const CATS_ENT = Object.fromEntries([...RENDAS, '📦 Outros'].map(x => { const [e, ...n] = x.split(' '); return [n.join(' '), e]; }));
const FIXOS = ['💡 Luz', '💧 Água', '🌐 Internet', '📱 Celular', '🏠 Aluguel', '🔥 Gás', '📺 Streaming', '🎓 Mensalidade'];
const ROTAS = [['home', '🏠', 'Início'], ['extrato', '🧾', 'Extrato'], ['contas', '🏦', 'Contas'], ['rendas', '💰', 'Rendas'], ['caixinhas', '🎯', 'Caixinhas'], ['dividas', '💳', 'Dívidas'], ['fixos', '📌', 'Gastos fixos'], ['assinaturas', '📺', 'Assinaturas'], ['relatorios', '📊', 'Relatórios'], ['backup', '💾', 'Backup'], ['ajustes', '⚙️', 'Ajustes']];
const MAIS = [['rendas', '💰', 'Rendas'], ['caixinhas', '🎯', 'Caixinhas'], ['dividas', '💳', 'Dívidas'], ['fixos', '📌', 'Gastos fixos'], ['assinaturas', '📺', 'Assinaturas'], ['relatorios', '📊', 'Relatórios'], ['backup', '💾', 'Backup'], ['painel', '📱', 'Painel (resumo)'], ['conta', '👤', 'Minha conta'], ['ajustes', '⚙️', 'Ajustes do app']];
const SUB = ['mais', 'admin', ...MAIS.map(m => m[0])];
const desktop = () => matchMedia('(min-width:900px)').matches;

/* ---------- dados ---------- */
const sum = (a, f) => a.reduce((s, x) => s + Number(f(x) || 0), 0);
const arm = () => (sessionStorage.getItem('gvc.session') ? sessionStorage : localStorage);
const doMes = m => { if (m.includes('..')) { const [de, ate] = m.split('..'); return S.lanc.filter(l => l.data >= de && l.data <= ate); } return S.lanc.filter(l => l.data.startsWith(m)); }; // m = '2026-12', '2026', '' (tudo) ou 'de..ate'
const doMesCalc = m => doMes(m).filter(l => l.categoria !== 'Ajuste'); // ajuste de conferência não entra nos totais
const indexa = () => { S.est = new Set(S.lanc.filter(l => l.estorno_de).map(l => l.estorno_de)); };
const ehEmp = l => { const o = l.estorno_de ? byId(S.lanc, l.estorno_de) : l; return !!o && (!!o.emprestimo_id || (!!o.divida_id && byId(S.dividas, o.divida_id)?.direcao === 'receber')); }; // entrada de dinheiro emprestado (ou o estorno dela)
const livre = l => { const o = l.estorno_de ? byId(S.lanc, l.estorno_de) : l; return !!o && !o.fixo_id && !o.divida_id && !o.emprestimo_id; };
// estorno de gasto abate o gasto; estorno de entrada abate a entrada
const resumo = m => { const L = doMesCalc(m), t = (k, e) => sum(L.filter(l => l.tipo === k && !!l.estorno_de === e), l => l.valor); const emp = sum(L.filter(l => ehEmp(l) && l.tipo === 'renda' && !l.estorno_de), l => l.valor) - sum(L.filter(l => ehEmp(l) && l.tipo === 'gasto' && l.estorno_de), l => l.valor); return { emp, ent: t('renda', false) - t('gasto', true), ren: t('renda', false) - t('gasto', true) - emp, sai: t('gasto', false) - t('renda', true), apo: sum(L.filter(l => l.tipo === 'aporte'), l => l.valor) - sum(L.filter(l => l.tipo === 'resgate'), l => l.valor) }; };
// Dinheiro que já estava nas contas no começo do período (inclui o saldo com que a conta foi criada).
const inicioPeriodo = p => (p.includes('..') ? p.split('..')[0] : p.length === 7 ? p + '-01' : p.length === 4 ? p + '-01-01' : '');
const abertura = p => { const ini = inicioPeriodo(p), ids = new Set(S.contas.map(c => c.id));
  return (sum(S.contas, c => centavos(c.saldo)) - sum(S.lanc.filter(l => l.conta_id && ids.has(l.conta_id) && l.data >= ini), valorMovimento)) / 100; };
// Sobrou = o que havia nas contas no começo + entrou − saiu − guardado (ajustes de conferência entram, pois mexem no saldo da conta)
const sobraMes = p => { const r = resumo(p), ids = new Set(S.contas.map(c => c.id)), aj = sum(doMes(p).filter(l => l.categoria === 'Ajuste' && l.conta_id && ids.has(l.conta_id)), valorMovimento) / 100;
  return Math.round((abertura(p) + r.ent - r.sai - r.apo + aj) * 100) / 100; };
const gastoLivre = m => { const L = doMesCalc(m).filter(livre); return sum(L.filter(l => l.tipo === 'gasto' && !l.estorno_de), l => l.valor) - sum(L.filter(l => l.tipo === 'renda' && l.estorno_de), l => l.valor); };
const madrugada = l => { if (!l.created_at || new Date(l.created_at).toLocaleDateString('sv') !== l.data) return false; const h = new Date(l.created_at).getHours(); return h >= 23 || h < 5; };
const patrimonio = () => sum(S.contas, c => c.saldo) + sum(S.caixinhas, c => c.guardado);
let taxasCdi = [], estadoCdi = '';
const taxaMes = x => {
  if (x.cdi_fonte === 'bcb') {
    const t = ultimaTaxa(taxasCdi);
    return t ? Math.pow(1 + t.taxa / 100 * Number(x.cdi_pct || 0) / 100, 21) - 1 : 0;
  }
  return taxaMensal(x);
};
const rendMes = x => (x.saldo !== undefined ? Number(x.saldo) : Number(x.guardado)) * taxaMes(x);
const rendTotal = () => sum(S.contas, rendMes) + sum(S.caixinhas, rendMes);
const cdiTxt = x => {
  if (!(Number(x.cdi_pct) > 0)) return '';
  if (x.cdi_fonte === 'bcb') return ultimaTaxa(taxasCdi) ? `${pct(x.cdi_pct)}% do CDI · ≈ ${brl(rendMes(x))}/mês` : 'CDI do BCB indisponível';
  return Number(x.cdi_taxa) > 0 ? `${pct(x.cdi_pct)}% de CDI · ≈ ${brl(rendMes(x))}/mês` : '';
};
const porCat = m => { const o = {}; doMesCalc(m).forEach(l => { if (ehEmp(l)) return; const k = l.categoria || 'Outros'; if (l.tipo === 'gasto' && !l.estorno_de) o[k] = (o[k] || 0) + Number(l.valor); else if (l.tipo === 'renda' && l.estorno_de) o[k] = (o[k] || 0) - Number(l.valor); }); return Object.entries(o).filter(e => e[1] > 0.005).sort((a, b) => b[1] - a[1]); };
const emojiCat = k => CATS[k] || '🏷️';
const byId = (arr, id) => arr.find(x => x.id === id);
const AX = criarAnexos({ S, db, esc, toast, popup, confirmar, uid, dataBR, atualizar: () => view() }); // comprovantes (v1.7)
const mensalDe = r => (!r.ativa ? 0 : r.frequencia === 'mensal' ? Number(r.valor) : r.frequencia === 'semanal' ? Number(r.valor) * 4.345 : 0);
const primeiro = n => (!n || n === 'GVC Capital' ? 'Gustavo' : String(n).split(' ')[0]);
const saud = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const img = (f, fb) => (f && /^data:image\/(png|jpeg|webp);base64,/.test(String(f)) ? `<img src="${esc(f)}" alt="">` : fb);
const marcaFoto = x => {
  const m = marcaPorNome(x.nome);
  return x.foto ? img(x.foto, esc(x.emoji || '📦')) : m ? `<img src="${m.url}" alt="">` : esc(x.emoji || '📦');
};
const ic = (x, fb) => `<span class="ic marca-ic">${x.foto || marcaPorNome(x.nome) || x.emoji ? marcaFoto(x) : esc(fb)}</span>`;
// dívidas e fixos
const fixoPago = (f, m) => S.lanc.some(l => l.fixo_id === f.id && l.tipo === 'gasto' && (l.vencimento_ref || l.data).startsWith(m) && !S.est.has(l.id));
const testesAlerta = () => [
  ...S.testes.filter(t => !t.cancelado).map(t => ({ ...t, prazo: t.cancelar_ate || t.fim, tipo_alerta: 'teste' })),
  ...S.fixos.filter(f => assinatura(f) && f.ativo && f.fim_teste).map(f => ({ ...f, prazo: f.cancelar_ate || f.fim_teste, tipo_alerta: 'fixo' }))
].filter(t => diasAte(t.prazo) <= 3).sort((a, b) => a.prazo.localeCompare(b.prazo));
const mediaMeses = (f, n = 3) => { const ms = Array.from({ length: n }, (_, i) => addMes(hoje().slice(0, 7), -i)).filter(m => doMes(m).length); return ms.length ? sum(ms, f) / ms.length : 0; };
const dRec = d => d.direcao === 'receber';
const dPagos = d => S.lanc.filter(l => l.divida_id === d.id && l.tipo === (dRec(d) ? 'renda' : 'gasto') && !l.estorno_de && !S.est.has(l.id)).sort((a, b) => b.data.localeCompare(a.data));
const dPago = d => sum(dPagos(d), l => l.valor);
const dQuit = d => d.pagas >= d.parcelas || !!d.quitada_em;
const dRest = d => (dQuit(d) ? 0 : Number(d.parcelas) === 1 ? Math.max(0, dinheiro(Number(d.valor_total) - dPago(d))) : saldoDivida(d));
const dSug = d => (Number(d.parcelas) === 1 ? dRest(d) : parcelaAtual(d));
const dProx = d => (d.venc && !dQuit(d) ? addMesData(d.venc, d.pagas) : null);
const devendo = () => sum(S.dividas.filter(d => !dRec(d)), dRest);
const aReceber = () => sum(S.dividas.filter(dRec), dRest);
const dataFixo = vencimentoFixo;
const assinatura = f => f.natureza === 'assinatura';
function pendenciaFixo(f, ate = hoje()) {
  if (!f.ativo) return null;
  const fim = ate.slice(0, 7), inicio = (f.fim_teste || f.inicio || ate).slice(0, 7);
  if (inicio > fim) return null;
  const meses = (Number(fim.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 + Number(fim.slice(5)) - Number(inicio.slice(5));
  for (let i = Math.max(0, meses - 1200); i <= meses; i++) {
    const m = addMes(inicio, i), q = dataFixo(f, m);
    if (q && !fixoPago(f, m)) return q;
  }
  return null;
}
function aPagar() {
  const m = hoje().slice(0, 7), fim = `${m}-31`, h = hoje(), out = [];
  S.fixos.filter(f => f.ativo).forEach(f => { const q = pendenciaFixo(f, h); if (q) out.push({ k: 'fixo', id: f.id, nome: f.nome, emoji: f.emoji || '🧾', foto: f.foto, valor: f.valor, quando: q, atrasado: q < h }); });
  S.dividas.filter(d => !dRec(d) && !dQuit(d)).forEach(d => { const q = dProx(d); if (q && q <= fim) out.push({ k: 'divida', id: d.id, nome: Number(d.parcelas) > 1 ? `${d.nome} (${d.pagas + 1}/${d.parcelas})` : d.nome, emoji: d.emoji || '💳', foto: d.foto, valor: dSug(d), quando: q, atrasado: q < h }); });
  return out.sort((a, b) => (a.quando || '9') < (b.quando || '9') ? -1 : 1);
}

function inicioRendimento(c) {
  if (!c.cdi_inicio) return null;
  return c.cdi_conferido_em && c.cdi_conferido_em >= c.cdi_inicio ? somarDias(c.cdi_conferido_em, 1) : c.cdi_inicio;
}
function rendimentoConta(c) {
  const inicio = inicioRendimento(c), h = hoje(), ultima = ultimaTaxa(taxasCdi);
  if (!inicio || !ultima || c.cdi_fonte !== 'bcb' || !(Number(c.cdi_pct) > 0)) return null;
  const movimentos = S.lanc.filter(l => l.conta_id === c.id);
  const previsto = rendimentoPeriodo({ saldo: c.saldo, inicio, fim: h, percentual: Number(c.cdi_pct), movimentos, taxas: taxasCdi });
  const prox = proximaEstimativa(taxasCdi, h);
  return { inicio, previsto, proxima: prox && prox.data, seguinte: prox ? dinheiro(Math.max(0, Number(c.saldo)) * prox.taxa / 100 * Number(c.cdi_pct) / 100) : null };
}
async function atualizarCdi(forcar = false) {
  const h = hoje(), itens = [...S.contas, ...S.caixinhas].filter(c => c.cdi_fonte === 'bcb');
  if (!itens.length && !forcar) return;
  const datas = itens.map(inicioRendimento).filter(Boolean).sort();
  const inicio = inicioConsulta(datas[0] && datas[0] < h ? datas[0] : somarDias(h, -14), h);
  estadoCdi = 'carregando';
  try {
    taxasCdi = await consultarCdi(inicio, h, forcar); estadoCdi = 'pronto';
    if (forcar) { const t = ultimaTaxa(taxasCdi); toast(`CDI: ${pct(anualizar(t.taxa).toFixed(2))}% a.a. em ${dataBR(t.data)}`); }
  } catch (e) { estadoCdi = 'erro'; if (forcar) toast(e.message, true); }
  if ($('#view') && ['contas', 'caixinhas', 'home'].includes(rota()) && !$('#sheet')) view();
}

async function carregar() {
  const d = await db('all');
  Object.assign(S, { pronto: true, cfg: { ...DEF, ...(d.config || {}) }, rendas: d.rendas, contas: d.contas, caixinhas: d.caixinhas, lanc: d.lancamentos, dividas: d.dividas || [], fixos: d.fixos || [], testes: d.testes || [], anexos: d.anexos || [] });
  indexa();
  try { arm().setItem('gvc.cache', JSON.stringify({ cfg: S.cfg, rendas: S.rendas, contas: S.contas, caixinhas: S.caixinhas, lanc: S.lanc, dividas: S.dividas, fixos: S.fixos, testes: S.testes, anexos: S.anexos })); } catch { /* cheio */ }
  tema();
  atualizarCdi();
}
function tema() {
  const t = S.cfg.tema === 'claro' ? 'claro' : 'escuro';
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').content = t === 'claro' ? '#eef1f8' : '#101c33';
}
function falha(e) {
  if (e.status === 401) return sair();
  const m = String(e.message || '');
  toast(e instanceof TypeError ? 'Sem conexão com a internet' : /column|schema cache|relation/i.test(m) ? 'Confira as migrações SQL no Supabase' : (m || 'Algo deu errado'), true);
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
  const sub = [(l.tipo === 'aporte' || l.tipo === 'resgate') ? (cx ? cx.nome : 'Caixinha') : l.categoria, c ? c.nome : '', l.meio_pagamento ? (MEIOS[l.meio_pagamento] || MEIOS.outro)[0] : '', estd ? 'estornado' : '', l.emprestimo_id && !est ? '🤝 empréstimo' : '', noite ? '🌙 de madrugada' : '', AX.conta('lancamento', l.id) ? `📎 ${AX.conta('lancamento', l.id)}` : ''].filter(Boolean).join(' · ');
  return `<button class="li" ${estd ? 'style="opacity:.55"' : ''} data-a="verRegistro" data-t="lancamentos" data-id="${l.id}"><span class="ic">${e}</span><span class="sp"><div class="t">${esc(l.descricao || l.categoria || 'Lançamento')}</div><div class="d">${esc(sub)}</div></span><span class="val ${cor}">${sinal} ${brl(l.valor)}</span></button>`;
};
const itemP = a => `<button class="li" data-a="${a.k === 'fixo' ? 'pagarFixo' : 'pagarDivida'}" data-id="${a.id}" data-ref="${a.quando || ''}"><span class="ic">${marcaFoto(a)}</span><span class="sp"><div class="t">${esc(a.nome)}</div><div class="d">${a.quando ? (a.atrasado ? '⚠️ Atrasado desde ' : 'Vence ') + dataBR(a.quando).slice(0, 5) : 'Sem dia definido'}</div></span><span class="val">${brl(a.valor)}</span></button>`;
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
    <div style="margin-top:14px"><div class="row"><small class="mut sp">${lim > 0 ? 'Gasto livre' : 'Sobrou no mês'}</small><b class="num">${lim > 0 ? (livreM > lim ? `🚨 estourou ${brl(livreM - lim)}` : brl(lim - livreM) + ' livres') : brl(sobraMes(S.mes))}</b></div>
    ${lim > 0 ? `<div style="margin-top:8px">${barra(livreM / lim * 100, livreM > lim * .9 ? 'red' : '')}</div>` : ''}</div></div>
   ${novo ? `<div class="card c12" style="--i:3"><h2>Comece por aqui 🚀</h2><div class="passo"><b>🏦</b><span class="sp">Cadastre uma conta ou investimento</span><button class="btn sm sec" data-a="novaConta">Adicionar</button></div><div class="passo"><b>💰</b><span class="sp">Cadastre uma fonte de renda</span><button class="btn sm sec" data-a="novaRenda">Adicionar</button></div><div class="passo"><b>💸</b><span class="sp">Anote seu primeiro gasto</span><button class="btn sm" data-a="novo" data-t="gasto">Anotar</button></div></div>` : `
   ${tl.length ? `<div class="card c12 alerta" style="--i:3"><h2>⏰ Confira os testes grátis</h2>${tl.map(t => `<button class="li" data-a="verRegistro" data-t="${t.tipo_alerta === 'fixo' ? 'fixos' : 'testes'}" data-id="${t.id}">${ic(t, '🎁')}<span class="sp"><div class="t">${esc(t.nome)}</div><div class="d">${diasAte(t.prazo) < 0 ? 'Prazo de cancelamento passou' : 'Cancelar até ' + dataBR(t.prazo)}</div></span><span class="val">${Number(t.valor) ? brl(t.valor) : ''}</span></button>`).join('')}</div>` : ''}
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
  <div class="lista2">${L.map(c => {
    const r = rendimentoConta(c), t = ultimaTaxa(taxasCdi);
    return `<div class="card item"><button class="li" data-a="verRegistro" data-t="contas" data-id="${c.id}">${ic(c, '🏦')}<span class="sp"><div class="t">${esc(c.nome)}</div><div class="d">${(TIPOS[c.tipo] || TIPOS.outro)[1]}${cdiTxt(c) ? ' · ' + cdiTxt(c) : ''}</div></span><span class="val">${brl(c.saldo)}</span></button>
    ${r ? `<div class="rendimento"><div class="row"><span class="sp">Desde ${dataBR(r.inicio)}</span><b>≈ ${brl(r.previsto)}</b></div><div class="hint">Próxima estimativa em ${dataBR(r.proxima)} · ${brl(r.seguinte)}. CDI de ${dataBR(t.data)}.</div>
    ${r.inicio < inicioConsulta(r.inicio, hoje()) ? '<p class="hint">Estimativa parcial dos últimos dez anos.</p>' : ''}</div>` : ''}
    <div class="acoes"><button class="btn sm sec" data-a="conferir" data-id="${c.id}">⚖️ Conferir saldo</button></div></div>`;
  }).join('')}</div>
  ${S.contas.length ? '' : `<div class="card">${vazio('🏦', 'Cadastre os lugares onde seu dinheiro fica.')}</div>`}${addBtn('novaConta', 'Nova conta ou investimento')}
  <p class="hint" style="margin-top:12px">Rendimentos são estimativas brutas. A data futura considera dias de semana e pode mudar por feriados ou pela taxa divulgada.</p>
  <button class="btn sm sec" data-a="atualizarCdi">↻ Atualizar CDI</button>`;
};

V.rendas = () => {
  const m = sum(S.rendas, mensalDe);
  return `${topo('Rendas', `Previsão de ${brl(m)} por mês`, 1)}<div class="lista2">
  ${S.rendas.map(r => `<div class="card item"><button class="li" data-a="verRegistro" data-t="rendas" data-id="${r.id}">${ic(r, '💼')}<span class="sp"><div class="t">${esc(r.nome)}${r.ativa ? '' : ' (pausada)'}</div><div class="d">${Number(r.valor) ? `${brl(r.valor)} ${FREQ[r.frequencia]}` : 'sem valor fixo'}${r.dia ? ` · dia ${r.dia}` : ''}${AX.conta('renda', r.id) ? ` · 📎 ${AX.conta('renda', r.id)}` : ''}</div></span></button><div class="acoes"><button class="btn sm sec" data-a="receber" data-id="${r.id}">✅ Recebi agora</button></div></div>`).join('')}</div>
  ${S.rendas.length ? '' : `<div class="card">${vazio('💰', 'Cadastre SENAI, Pé de meia, salário…')}</div>`}${addBtn('novaRenda', 'Nova renda')}`;
};

V.caixinhas = () => {
  const ent = resumo(S.mes).ren, pcts = sum(S.caixinhas, c => c.pct), fx = sum(S.fixos.filter(f => f.ativo), valorMensalFixo);
  const card = c => {
    const p = c.meta > 0 ? c.guardado / c.meta * 100 : 0, sug = ent * c.pct / 100, falta = Math.max(0, c.meta - c.guardado), linhas = [];
    if (c.prazo && c.meta > 0 && falta > 0) { const d = diasAte(c.prazo); linhas.push(d < 0 ? `🗓️ Prazo vencido · faltam ${brl(falta)}` : `🗓️ Até ${dataBR(c.prazo)} · faltam ${brl(falta)} · ${brl(falta / Math.max(1, Math.ceil(d / 30.44)))} por mês`); }
    if (c.reserva && fx > 0) linhas.push(`🛟 Cobre ${(c.guardado / fx).toFixed(1).replace('.', ',')} meses de gastos fixos`);
    return `<div class="card item"><button class="li" data-a="verRegistro" data-t="caixinhas" data-id="${c.id}">${ic(c, '🎯')}<span class="sp"><div class="t">${c.intocavel ? '🔒 ' : ''}${esc(c.nome)}</div><div class="d">${Number(c.pct)}% da renda${c.meta > 0 ? ` · meta ${brl(c.meta)}` : ''}${cdiTxt(c) ? ' · ' + cdiTxt(c) : ''}</div></span><span class="val">${brl(c.guardado)}</span></button>${c.meta > 0 ? barra(p) : ''}${linhas.map(t => `<div class="hint">${t}</div>`).join('')}<div class="acoes"><button class="btn sm sec" data-a="guardar" data-id="${c.id}" data-v="${sug.toFixed(2)}">🎯 Guardar${sug > 0 ? ' ' + brl(sug) : ''}</button>${c.guardado > 0 ? `<button class="btn sm sec" data-a="resgatar" data-id="${c.id}">↩️ Resgatar</button>` : ''}<button class="btn sm sec" data-a="projecao" data-id="${c.id}">📈 Projeção</button></div></div>`;
  };
  return `${topo('Caixinhas', 'Separe sua renda por objetivo', 1)}
  ${S.caixinhas.length ? `<div class="card" style="margin-bottom:14px"><small class="mut">Da renda de ${mesLabel(S.mes)} (${brl(ent)}, sem dinheiro emprestado), ${Math.round(pcts)}% está separado</small>${pcts > 0 ? '<button class="btn sm" style="margin-top:10px" data-a="dividir">⚖️ Dividir a renda do mês</button>' : ''}</div>` : ''}<div class="lista2">${S.caixinhas.map(card).join('')}</div>
  ${S.caixinhas.length ? '' : `<div class="card">${vazio('🎯', 'Separe dinheiro por objetivo: reserva, viagem, compra grande…')}</div>`}${addBtn('novaCaixa', 'Nova caixinha')}`;
};

V.dividas = () => {
  const tab = S.divTab || 'devo', h = hoje(), ativas = S.dividas.filter(d => !dQuit(d)), quit = S.dividas.filter(dQuit);
  const lista = tab === 'quit' ? quit : ativas.filter(d => dRec(d) === (tab === 'receber')).sort((a, b) => (dProx(a) || '9').localeCompare(dProx(b) || '9'));
  const card = d => { const q = dQuit(d), r = dRec(d), prox = dProx(d), um = Number(d.parcelas) === 1, pagos = dPagos(d), pago = sum(pagos, l => l.valor);
    const info = [d.data_inicio ? `📅 ${dataBR(d.data_inicio)}` : '', q ? `quitada${d.quitada_em || pagos[0] ? ' em ' + dataBR(d.quitada_em || pagos[0].data) : ''}` : prox ? `vence ${dataBR(prox)}` : 'sem vencimento',
      !um ? `${Math.min(d.pagas, d.parcelas)}/${d.parcelas} parcelas` : !q && pago > 0 ? `${r ? 'já recebi' : 'já paguei'} ${brl(pago)}` : ''].filter(Boolean).join(' · ');
    return `<div class="card item"><button class="li" data-a="verDivida" data-id="${d.id}">${ic(d, '💳')}<span class="sp"><div class="t">${esc(d.nome)}</div><div class="d">${d.credor ? esc(d.credor) + ' · ' : ''}${(DTIPOS[d.tipo] || DTIPOS.outro)[1]}</div></span><span class="val ${q || r ? 'pos' : ''}">${brl(q ? d.valor_total : dRest(d))}</span></button>
    ${barra(q ? 100 : um ? pago / (Number(d.valor_total) || 1) * 100 : d.pagas / d.parcelas * 100, 'gr')}
    <div class="d mut" style="font-size:.8rem;padding:0 6px">${info}</div>
    <div class="acoes">${q ? '<span class="tag ok">✅ Quitada</span>' : `<button class="btn sm" data-a="pagarDivida" data-id="${d.id}">${r ? '💰 Recebi' : '💸 Paguei'}</button>${prox && prox < h ? '<span class="tag bad">⚠️ Atrasada</span>' : ''}`}</div></div>`; };
  const aba = (k, t, n) => `<button type="button" class="${tab === k ? 'on' : ''}" data-a="divTab" data-v="${k}">${t}${n ? ` (${n})` : ''}</button>`;
  const vazios = { devo: 'Você não deve nada a ninguém. 🎉', receber: 'Ninguém está te devendo.<br>Emprestou ou vendeu fiado? Anote aqui.', quit: 'Nada quitado ainda.' };
  return `${topo('Dívidas', 'Empréstimos, fiado e parcelas', 1)}
  <div class="stats"><div class="card stat"><small class="mut">💸 Eu devo</small><div class="v neg">${brl(devendo())}</div></div><div class="card stat"><small class="mut">💰 Me devem</small><div class="v pos">${brl(aReceber())}</div></div></div>
  <div class="segb">${aba('devo', 'Eu devo', ativas.filter(d => !dRec(d)).length)}${aba('receber', 'Me devem', ativas.filter(dRec).length)}${aba('quit', 'Quitadas', quit.length)}</div>
  ${lista.length ? `<div class="lista2">${lista.map(card).join('')}</div>` : `<div class="card">${vazio('💳', vazios[tab])}</div>`}${addBtn('novaDivida', 'Nova dívida ou empréstimo')}`;
};

function abrirDivDetalhe(d) {
  if (!d) return;
  const r = dRec(d), q = dQuit(d), prox = dProx(d), um = Number(d.parcelas) === 1, pagos = dPagos(d);
  const origem = S.lanc.filter(l => l.emprestimo_id === d.id && !l.estorno_de && !S.est.has(l.id));
  const campo_ = (k, v) => `<div class="det-campo"><small>${k}</small><strong>${esc(v)}</strong></div>`;
  const linha = (l, txt) => { const n = (S.anexos || []).filter(a => a.lancamento_id === l.id).length;
    return `<button type="button" class="li" data-a="verRegistro" data-t="lancamentos" data-id="${l.id}"><span class="sp"><div class="t">${txt} em ${dataBR(l.data)}</div><div class="d">${n ? `📎 ${n} comprovante${n > 1 ? 's' : ''}` : 'Toque para ver ou anexar comprovante'}</div></span><span class="val">${brl(l.valor)}</span></button>`; };
  sheet('Detalhes', `<section class="det-body">
    <div class="det-head">${ic(d, '💳')}<div><small class="mut">${r ? '💰 Me devem' : '💸 Eu devo'} · ${(DTIPOS[d.tipo] || DTIPOS.outro)[1]}</small><h2>${esc(d.nome)}</h2></div></div>
    <div class="det-grid">${campo_(r ? 'Quem me deve' : 'Devo para', d.credor || 'Não informado')}${campo_(q ? 'Situação' : 'Falta', q ? '✅ Quitada' : brl(dRest(d)))}${campo_('Valor total', brl(d.valor_total))}${campo_(r ? 'Já recebi' : 'Já paguei', brl(sum(pagos, l => l.valor)))}
    ${campo_(r ? 'Quando emprestei / vendi' : 'Quando peguei / comprei', d.data_inicio ? dataBR(d.data_inicio) : 'Não informado')}${campo_('Vencimento', q ? '—' : prox ? dataBR(prox) : 'Não informado')}${um ? '' : campo_('Parcelas', `${d.pagas} de ${d.parcelas} · ${brl(d.valor_parcela)}`)}${d.quitada_em ? campo_('Quitada em', dataBR(d.quitada_em)) : ''}</div>
    ${d.obs ? campo_('Observação', d.obs) : ''}
    <div class="box"><b>🧾 Histórico</b>${origem.map(l => linha(l, r ? 'Emprestei' : 'Recebi o dinheiro')).join('')}${pagos.map(l => linha(l, r ? 'Recebi' : 'Paguei')).join('')}${origem.length + pagos.length ? '' : '<p class="hint">Nenhum movimento registrado ainda.</p>'}</div>
    ${AX.listaLeitura('divida', d.id)}
    </section><div class="det-acoes duo">
    ${q ? (d.quitada_em ? `<button type="button" class="btn sec" data-a="reabrirDivida" data-id="${d.id}">🔓 Reabrir</button>` : '') : `<button type="button" class="btn" data-a="pagarDivida" data-id="${d.id}">${r ? '💰 Recebi' : '💸 Paguei'}</button><button type="button" class="btn sec" data-a="quitarDivida" data-id="${d.id}">✅ Quitar sem lançar</button>`}
    <button type="button" class="btn sec" data-a="editDivida" data-id="${d.id}">✏️ Alterar</button>${btnDel('dividas', d, d.nome)}</div>`, { detalhe: true });
  AX.abriu($('#sheet'));
}

function cardFixo(f, m) {
  const q = dataFixo(f, m), pago = fixoPago(f, m), teste = f.fim_teste && assinatura(f);
  const pendente = m === hoje().slice(0, 7) ? pendenciaFixo(f) : null;
  const prox = Array.from({ length: 24 }, (_, i) => dataFixo(f, addMes(hoje().slice(0, 7), i)))
    .find(d => d && d >= hoje() && !fixoPago(f, d.slice(0, 7)));
  return `<div class="card item"><button class="li" data-a="verRegistro" data-t="fixos" data-id="${f.id}">${ic(f, '🧾')}<span class="sp"><div class="t">${esc(f.nome)}${f.ativo ? '' : ' (pausado)'}</div>
  <div class="d">${f.frequencia === 'anual' ? 'Anual' : 'Mensal'}${q ? ' · vence ' + dataBR(q) : ' · sem vencimento neste mês'}${f.meio_pagamento ? ' · ' + (MEIOS[f.meio_pagamento] || MEIOS.outro)[0] : ''}</div></span><span class="val">${brl(f.valor)}</span></button>
  ${prox && f.ativo ? `<div class="hint">Próxima cobrança: ${dataBR(prox)}</div>` : ''}
  ${pendente && pendente < hoje() ? `<div class="hint">Cobrança pendente desde ${dataBR(pendente)}</div>` : ''}
  ${teste ? `<div class="hint">Teste até ${dataBR(f.fim_teste)} · cancelar até ${dataBR(f.cancelar_ate || f.fim_teste)}</div>` : ''}
  <div class="acoes">${pago ? '<span class="tag ok">✅ Pago neste mês</span>' : ''}${f.ativo && (pendente || (!pago && q)) ? `<button class="btn sm" data-a="pagarFixo" data-id="${f.id}" data-ref="${pendente || q}">💸 Pagar</button>` : ''}
  ${teste ? `<button class="btn sm sec" data-a="lembreteFixo" data-id="${f.id}">📅 Lembrete</button>` : ''}
  ${assinatura(f) && f.ativo ? `<button class="btn sm sec" data-a="cancelarAssinatura" data-id="${f.id}">Marcar cancelada</button>` : ''}</div></div>`;
}
function cardTeste(t) {
  const d = diasAte(t.cancelar_ate || t.fim), ok = t.cancelado;
  const tag = ok ? '<span class="tag ok">✅ Cancelado</span>' : d <= 3 ? '<span class="tag bad">⏰ Confira o prazo</span>' : '<span class="tag warn">Teste grátis</span>';
  return `<div class="card item"><button class="li" data-a="verRegistro" data-t="testes" data-id="${t.id}">${ic(t, '🎁')}<span class="sp"><div class="t">${esc(t.nome)}</div><div class="d">Começa a cobrar em ${dataBR(t.fim)} · cancelar até ${dataBR(t.cancelar_ate || t.fim)}${Number(t.valor) ? ' · ' + brl(t.valor) : ''}</div></span></button>
  <div class="acoes">${tag}${ok ? '' : `<button class="btn sm sec" data-a="cancelarTeste" data-id="${t.id}">✅ Já cancelei</button><button class="btn sm sec" data-a="lembrete" data-id="${t.id}">📅 Lembrete</button>`}</div></div>`;
}
V.fixos = () => {
  const m = S.mes, lista = S.fixos.filter(f => !assinatura(f)), ativos = lista.filter(f => f.ativo && dataFixo(f, m));
  const tot = sum(ativos, f => f.valor), pago = sum(ativos.filter(f => fixoPago(f, m)), f => f.valor);
  return `${topo('Gastos fixos', `${brl(tot)} neste mês`, 1)}${navMes()}
  ${ativos.length ? `<div class="card" style="margin-bottom:14px"><div class="row"><small class="mut sp">Pago em ${mesLabel(m)}</small><b class="num">${brl(pago)} de ${brl(tot)}</b></div>${barra(tot ? pago / tot * 100 : 0, 'gr')}</div>` : ''}
  <div class="lista2">${lista.map(f => cardFixo(f, m)).join('')}</div>
  ${lista.length ? '' : `<div class="card">${vazio('📌', 'Cadastre água, luz, aluguel e outras contas recorrentes.')}</div>`}${addBtn('novoFixo', 'Nova conta fixa')}`;
};
V.assinaturas = () => {
  const lista = S.fixos.filter(assinatura), testes = S.testes.slice().sort((a, b) => Number(a.cancelado) - Number(b.cancelado) || a.fim.localeCompare(b.fim));
  return `${topo('Assinaturas', `${brl(sum(lista.filter(f => f.ativo), valorMensalFixo))} por mês, em média`, 1)}${navMes()}
  <div class="lista2">${lista.map(f => cardFixo(f, S.mes)).join('')}</div>
  ${lista.length ? '' : `<div class="card">${vazio('📺', 'Adicione seus serviços e acompanhe as próximas cobranças.')}</div>`}
  ${addBtn('novaAssinatura', 'Nova assinatura')}
  <div class="dia" style="margin-top:22px">Testes grátis</div><p class="hint">Acompanhe o prazo de cancelamento e crie um lembrete no calendário.</p>
  <div class="lista2">${testes.map(cardTeste).join('')}</div>${addBtn('novoTeste', 'Novo teste grátis')}`;
};

V.relatorios = () => {
  const m = S.mes, r = resumo(m), cats = porCat(m), tot = sum(cats, c => c[1]), ms = [], L = doMesCalc(m), sobra = sobraMes(m);
  for (let i = 5; i >= 0; i--) { const mm = addMes(m, -i), x = resumo(mm); ms.push({ l: mesCurto(mm), a: x.ent, b: x.sai }); }
  const orig = {}; L.filter(l => l.tipo === 'renda' && !l.estorno_de).forEach(l => { const rd = byId(S.rendas, l.renda_id), k = l.emprestimo_id ? '🤝 Dinheiro emprestado' : rd ? rd.nome : l.categoria || 'Outras entradas'; orig[k] = (orig[k] || 0) + Number(l.valor); });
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

const diasDeUso = () => { const d = S.lanc.map(l => l.data).sort()[0]; return d ? Math.max(1, Math.round((Date.now() - new Date(d + 'T12:00:00')) / 864e5)) : 0; };
V.conta = () => {
  const em = meuEmail(), temp = !!sessionStorage.getItem('gvc.session'), oc = document.documentElement.dataset.oculto === '1', claro = S.cfg.tema === 'claro';
  const stat = (e, v, t) => `<div class="ac-s"><i>${e}</i><b class="num">${v}</b><small>${t}</small></div>`;
  const pref = (ic, t, d, chips) => `<div class="ac-p"><span class="ic sm">${ic}</span><div class="sp"><b>${t}</b><small class="mut">${d}</small><div class="chips">${chips}</div></div></div>`;
  const chip = (on, a, txt, v) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}"${v != null ? ` data-v="${v}"` : ''}>${txt}</button>`;
  const acao = (ic, t, d, a, rot, cls, tag) => `<div class="ac-a"><span class="ic sm">${ic}</span><div class="sp"><b>${t} ${tag}</b><small class="mut">${d}</small></div><button class="btn sm ${cls}" data-a="${a}">${rot}</button></div>`;
  const campoSenha = (rot, nome, auto, extra = '') => `<label class="field"><span>${rot}</span><div class="pw"><input type="password" name="${nome}" autocomplete="${auto}" required ${extra}><button type="button" class="eye" data-a="eye" aria-label="Mostrar senha">👁️</button></div></label>`;
  return `${topo('Minha conta', 'Seu perfil, sua segurança e este aparelho', 1)}
  <div class="card ac-hero"><span class="av ac-av">${img(S.cfg.foto, '😎')}</span>
   <div class="sp"><h2>${esc(S.cfg.nome || 'Você')}</h2>${em ? `<small class="mut ac-em">${esc(em)}</small>` : ''}
    <div class="ac-tags"><span class="tag ok">🟢 Conectado</span>${S.admin ? '<span class="tag warn">👑 Administrador</span>' : ''}<span class="tag">${temp ? '🧳 Sessão temporária: some ao fechar' : '📌 Fica conectado neste aparelho'}</span>${S.ro ? '<span class="tag warn">🔒 Só leitura</span>' : ''}</div></div>
   <div class="ac-st">${stat('🧾', S.lanc.length, 'lançamentos')}${stat('🏦', S.contas.length, 'contas')}${stat('📎', (S.anexos || []).length, 'comprovantes')}${stat('📅', diasDeUso(), 'dias de uso')}</div></div>
  <div class="cols"><div class="col">
   <form class="card c6 grid" data-f="perfil"><h2>Perfil 😎</h2><p class="hint">Seu nome e sua foto aparecem no topo do app.</p>${logoCampo(S.cfg.foto, '😎', 'perfil')}
    ${campo('Seu nome', `<input name="nome" maxlength="40" value="${esc(S.cfg.nome || '')}">`)}<button class="btn">💾 Salvar perfil</button></form>
   <div class="card c6 grid"><h2>Como o app fica para você 🎛️</h2>
    ${pref('🎨', 'Aparência', 'Cores do app: escuro descansa a vista à noite.', chip(!claro, 'tema', '🌙 Escuro', 'escuro') + chip(claro, 'tema', '☀️ Claro', 'claro'))}
    ${pref('🙈', 'Valores na tela', 'Esconde os valores em dinheiro com “•••••”. Bom para usar perto de outras pessoas.', chip(!oc, 'oculto', '👁️ Mostrando') + chip(oc, 'oculto', '🙈 Escondidos'))}
    ${pref('🔒', 'Modo só leitura', 'Trava os botões de mexer. Só vale neste aparelho.', chip(!S.ro, 'ro', '🔓 Desligado') + chip(S.ro, 'ro', '🔒 Ligado'))}
    ${pref('📱', 'Ao abrir no celular', 'Qual tela aparece primeiro quando você abre o app no celular.', chip(pnOn(), 'pnPref', '📊 Painel', '1') + chip(!pnOn(), 'pnPref', '🧭 App completo', '0'))}</div>
  </div><div class="col">
   <form class="card c6 grid" data-f="senha"><h2>Senha 🔐</h2><p class="hint">Troque a senha de vez em quando e nunca use a mesma de outros sites.</p>
    ${campoSenha('Senha atual', 'atual', 'current-password')}
    ${campoSenha('Nova senha (mín. 8 caracteres)', 'nova', 'new-password', 'minlength="8"')}
    <div class="ac-f" aria-hidden="true"><i data-n="0"></i></div><small class="hint" id="acForca">Mínimo de 8 caracteres</small>
    ${campoSenha('Repita a nova senha', 'nova2', 'new-password', 'minlength="8"')}<button class="btn">🔐 Alterar senha</button></form>
   <div class="card c6 grid"><h2>Este aparelho 📱</h2><p class="hint">O que acontece com a sua conta aqui e nos outros aparelhos. Seus dados nunca somem: ficam salvos na nuvem.</p>
    ${acao('🔄', 'Trocar de conta', 'Sai daqui para você entrar com outro e-mail.', 'trocarConta', 'Trocar', 'sec', '<span class="tag ok">seguro</span>')}
    ${acao('🧹', 'Sair e limpar', 'Tira sua conta, sessão e cache deste aparelho. Use em computador de outra pessoa.', 'sair', 'Sair', 'sec', '<span class="tag warn">pede nova entrada</span>')}
    ${acao('📵', 'Sair de todos os aparelhos', 'Encerra a sessão no celular, no PC, em tudo. Use se perdeu um aparelho.', 'sairTodos', 'Sair de tudo', 'perigo', '<span class="tag bad">atenção</span>')}
    <p class="hint">💾 Backup e apagar dados ficam na aba <b>Backup</b>, no menu.</p></div>
  </div></div>`;
};

const btnInstalar = () => { const i = instalado(); return `<button class="btn ${i ? 'ok' : 'sec'}" data-a="instalar">${i ? '✅ App instalado · toque para instalar de novo' : '📲 Instalar o app'}</button>`; };
V.ajustes = () => { const fe = S.cfg.fechado_ate, atual = hoje().slice(0, 7), opts = Array.from({ length: 12 }, (_, i) => addMes(atual, -(i + 1)));
  return `${topo('Ajustes do app', 'Como o app funciona para você', 1)}<div class="cols"><div class="col">
  <div class="card c6 grid"><h2>Aparência 🎨</h2><div class="chips"><button class="chip ${S.cfg.tema === 'claro' ? '' : 'on'}" data-a="tema" data-v="escuro">🌙 Escuro</button><button class="chip ${S.cfg.tema === 'claro' ? 'on' : ''}" data-a="tema" data-v="claro">☀️ Claro</button></div></div>
  <div class="card c6 grid"><h2>Tela inicial no celular 📱</h2><p class="hint">Ao abrir o app no celular, mostra um painel só para olhar (sem botões de mexer). De lá você abre o app completo quando quiser.</p><div class="chips"><button class="chip ${pnOn() ? 'on' : ''}" data-a="pnPref" data-v="1">📊 Painel</button><button class="chip ${pnOn() ? '' : 'on'}" data-a="pnPref" data-v="0">🧭 App completo</button></div></div>
  <div class="card c6 grid"><h2>Modo só leitura 🔒</h2><p class="hint">Para olhar saldo e metas sem risco de mexer em nada. Só vale neste aparelho.</p><div class="chips"><button class="chip ${S.ro ? 'on' : ''}" data-a="ro">${S.ro ? '🔒 Ligado' : '🔓 Desligado'}</button></div></div>
  <div class="card c6 grid"><h2>Sobre o app ℹ️</h2><div class="row"><span class="sp mut">Versão</span><b>v${VERSAO}</b></div><div class="row"><span class="sp mut">Site oficial</span><b>${SITE}</b></div><button class="btn sec" data-a="atualizar">🔄 Buscar atualização</button><p class="hint">O app se atualiza sozinho. Feito por Gustavo Vicente Cardoso (GVC Dev).</p></div>
  </div><div class="col">
  <form class="card c6 grid" data-f="cfg"><h2>Limites e hábitos 🎯</h2>${campo('Limite de gasto livre por mês (R$)', `<input name="meta_mensal" inputmode="decimal" value="${Number(S.cfg.meta_mensal) ? String(S.cfg.meta_mensal).replace('.', ',') : ''}" placeholder="0,00">`)}${campo('Quanto vale sua hora de trabalho (R$)', `<input name="valor_hora" inputmode="decimal" value="${Number(S.cfg.valor_hora) ? String(S.cfg.valor_hora).replace('.', ',') : ''}" placeholder="opcional">`)}<p class="hint">Gastos fixos e dívidas não entram no limite. Com o valor da hora, cada gasto mostra quanto tempo de trabalho ele custa.</p><button class="btn">Salvar</button></form>
  <div class="card c6 grid"><h2>Fechar meses 🗝️</h2><p class="hint">${fe ? `Meses fechados até <b>${mesLabel(fe)}</b>. ` : ''}Meses fechados não recebem novos lançamentos. Você pode alterar ou excluir os existentes.</p>${campo('Fechar até', `<select id="fechMes">${opts.map(m => `<option value="${m}">${mesLabel(m)}</option>`).join('')}</select>`)}<button class="btn sec" data-a="fechar">🔒 Fechar meses</button>${fe ? '<button class="btn sec" data-a="reabrir">🔓 Reabrir todos</button>' : ''}</div>
  <div class="card c6 grid"><h2>Instalação 📲</h2>${btnInstalar()}<p class="hint">Funciona no celular e no computador. Se der erro, o botão continua aqui para tentar de novo.</p></div>
  </div></div>`; };

const pnOn = () => localStorage.getItem('gvc.pn') !== '0';
V.camera = () => AX.telaCamera();
V.painel = () => {
  const m = hoje().slice(0, 7), r = resumo(m), pat = patrimonio(), rend = rendTotal(), lim = Number(S.cfg.meta_mensal), lv = gastoLivre(m), dev = devendo(), ap = aPagar(), cx = S.caixinhas.slice(0, 3), sobra = sobraMes(m);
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
function catalogoMarca(tipo, aberto = false) {
  const lista = tipo === 'banco' ? CATALOGO_BANCOS : STREAMINGS;
  return `<details class="catalogo" ${aberto ? 'open' : ''}><summary>Escolher logo ${tipo === 'banco' ? 'do banco' : 'do serviço'}</summary><div class="marcas">${lista.map(([n]) => {
    const m = marcaPorNome(n, tipo);
    return `<button type="button" class="marca" data-a="marca" data-v="${esc(n)}" data-t="${tipo}"><img src="${m.url}" alt=""><span>${esc(n)}</span></button>`;
  }).join('')}</div></details>`;
}
function previewMarca(f) {
  const p = f && f.querySelector('#prev'), nome = f && f.elements.nome;
  if (!p || !nome || !f.elements.foto || f.elements.foto.value) return;
  const m = marcaPorNome(nome.value, f.dataset.marca);
  p.innerHTML = m ? `<img src="${m.url}" alt="">` : esc(p.dataset.fb);
}
const MEIOS = { pix: ['Pix', '◇'], credito: ['Cartão de crédito', '💳'], debito: ['Cartão de débito', '💳'], dinheiro: ['Dinheiro', '💵'], boleto: ['Boleto', '▥'], transferencia: ['Transferência', '⇄'], outro: ['Outro', '•'] };
const meioIcone = k => {
  if (k === 'pix') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 22 12 12 22 2 12 12 2Zm0 5-5 5 5 5 5-5-5-5Z" fill-rule="evenodd"/></svg>';
  if (k === 'credito' || k === 'debito') return `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18 M6 15h5" stroke="currentColor" stroke-width="2" ${k === 'debito' ? 'stroke-dasharray="2 1"' : ''}/></svg>`;
  return esc((MEIOS[k] || MEIOS.outro)[1]);
};
function meioCampo(atual = '') {
  return `<div class="field"><span>Forma de pagamento</span><input type="hidden" name="meio_pagamento" value="${esc(atual)}"><div class="meios">${Object.entries(MEIOS).map(([k, [n]]) => `<button type="button" class="meio ${k === atual ? 'on' : ''}" data-a="meio" data-v="${k}" aria-pressed="${k === atual}"><i>${meioIcone(k)}</i>${n}</button>`).join('')}</div></div>`;
}
const cdiBloco = (x, conta = false) => {
  const fonte = x?.cdi_fonte || (conta && !x ? 'bcb' : 'manual');
  return `<div class="box"><b>📈 Rendimento (CDI)</b>
  ${campo('Fonte da taxa', `<select name="cdi_fonte"><option value="bcb" ${fonte === 'bcb' ? 'selected' : ''}>Banco Central</option><option value="manual" ${fonte === 'manual' ? 'selected' : ''}>Informar taxa</option></select>`)}
  <div data-cdi-manual><div class="row2">${campo('CDI (%)', `<input name="cdi_taxa" inputmode="decimal" placeholder="Ex.: 14,5" value="${x && Number(x.cdi_taxa) ? pct(x.cdi_taxa) : ''}">`)}${campo('Por', `<select name="cdi_periodo"><option value="ano" ${x?.cdi_periodo === 'mes' ? '' : 'selected'}>ano</option><option value="mes" ${x?.cdi_periodo === 'mes' ? 'selected' : ''}>mês</option></select>`)}</div></div>
  ${campo('% do CDI que este item rende', `<input name="cdi_pct" inputmode="decimal" placeholder="100" value="${x && Number(x.cdi_pct) ? pct(x.cdi_pct) : ''}">`)}
  ${conta ? `<div class="row2">${campo('Começou a render em', `<input type="date" name="cdi_inicio" value="${esc(x?.cdi_inicio || (!x ? hoje() : ''))}">`)}${campo('Última conferência', `<input type="date" name="cdi_conferido_em" max="${hoje()}" value="${esc(x?.cdi_conferido_em || '')}">`)}</div>` : ''}
  <p class="hint">100% = mesma taxa diária do CDI. A previsão é bruta e depende das taxas publicadas e dos movimentos registrados.</p>
  <button type="button" class="btn sm sec" data-a="atualizarCdi">↻ Consultar CDI</button></div>`;
};
function ajustarCdi(f) {
  const el = f.querySelector('[data-cdi-manual]');
  if (el) el.classList.toggle('hide', f.elements.cdi_fonte.value !== 'manual');
}
const lerCdi = fd => ({ cdi_taxa: Math.max(0, num(fd.get('cdi_taxa'))), cdi_periodo: fd.get('cdi_periodo') === 'mes' ? 'mes' : 'ano', cdi_pct: Math.max(0, num(fd.get('cdi_pct'))),
  cdi_fonte: fd.get('cdi_fonte') === 'bcb' ? 'bcb' : 'manual',
  ...(fd.has('cdi_inicio') ? { cdi_inicio: fd.get('cdi_inicio') || null, cdi_conferido_em: fd.get('cdi_conferido_em') || null } : {}) });
const fotoVal = fd => fd.get('foto') || null;
const btnDel = (t, x, n) => x ? `<button type="button" class="btn perigo" data-a="del" data-t="${t}" data-id="${x.id}" data-n="${esc(n)}">🗑️ Excluir</button>` : '';
const sel = (n, itens, atual, vazioTxt) => `<select name="${n}">${vazioTxt ? `<option value="">${vazioTxt}</option>` : ''}${itens.map(i => `<option value="${i.id}" ${i.id === atual ? 'selected' : ''}>${esc(i.emoji || '')} ${esc(i.nome)}</option>`).join('')}</select>`;

// Opções prontas + o que a pessoa já usou, para não precisar digitar de novo
const usadas = tipo => [...new Set(S.lanc.filter(l => l.tipo === tipo && !l.estorno_de && !l.emprestimo_id && !l.divida_id && l.categoria).map(l => l.categoria))].filter(c => !['Ajuste', 'Rendimento', 'Empréstimo concedido'].includes(c));
const opcoes = (base, extras) => { const vistos = new Set(); return [...base, ...extras].filter(x => { const k = x.replace(/^\S+\s/, '').toLowerCase(); return vistos.has(k) ? false : vistos.add(k); }); };
const opGasto = () => opcoes(Object.keys(CATS).map(k => `${CATS[k]} ${k}`), usadas('gasto').map(c => `🏷️ ${c}`));
const opEntrada = () => opcoes(S.rendas.map(r => `${r.emoji || '💼'} ${r.nome}`), [...Object.entries(CATS_ENT).map(([n, e]) => `${e} ${n}`), ...usadas('renda').map(c => `🏷️ ${c}`)]);
const rendaPorNome = nome => S.rendas.find(r => r.nome.trim().toLowerCase() === nome.toLowerCase());
const lembrar = (k, v) => { try { localStorage.setItem('gvc.' + k, v || ''); } catch { /* sem armazenamento */ } };
const lembrado = k => { try { return localStorage.getItem('gvc.' + k) || ''; } catch { return ''; } };
function abrirL(tipo, l, pre = {}) {
  const v = l || { ...pre }, t = l ? l.tipo : tipo;
  if (!l && !v.conta_id && S.contas.some(c => c.id === lembrado('conta'))) v.conta_id = lembrado('conta');
  const w = sheet(l ? 'Editar lançamento' : 'Novo lançamento', `<form data-f="lanc" data-id="${l ? l.id : ''}" data-fixo="${v.fixo_id || ''}" data-divida="${v.divida_id || ''}" data-ref="${v.vencimento_ref || ''}">
  <div class="seg">${[['gasto', '💸 Gasto'], ['renda', '💰 Entrada'], ['aporte', '🎯 Guardar']].map(x => `<label><input type="radio" name="tipo" value="${x[0]}" ${t === x[0] ? 'checked' : ''}>${x[1]}</label>`).join('')}</div>
  <div class="valor"><span>R$</span><input name="valor" inputmode="decimal" placeholder="0,00" value="${v.valor ? String(v.valor).replace('.', ',') : ''}" aria-label="Valor" required></div><div class="hint hide" id="horas" style="text-align:center"></div>
  ${campo('Descrição', `<input name="descricao" maxlength="80" value="${esc(v.descricao || '')}" placeholder="Ex.: lanche na escola">`)}
  <div data-t="gasto">${campo('Categoria', `<input name="categoria" maxlength="40" value="${esc(v.categoria || '')}">`)}${chips(opGasto(), 'cat')}</div>
  <div data-t="renda">${l ? campo('Fonte de renda', sel('renda_id', S.rendas, v.renda_id, '— outra —')) : `${campo('Categoria (de onde veio)', `<input name="cat_renda" maxlength="40" placeholder="Toque numa opção ou escreva" value="${esc(v.categoria || byId(S.rendas, v.renda_id)?.nome || '')}">`)}${chips(opEntrada(), 'catR')}
    <label class="chk"><input type="checkbox" name="salvar_renda"> ⭐ Guardar essa categoria em Rendas</label>`}
    ${!l ? `<label class="chk"><input type="checkbox" name="emprestimo"> 🤝 É dinheiro emprestado (preciso devolver)</label>
    <div data-emp class="box hide">${campo('Quem mandou?', '<input name="credor" maxlength="50" placeholder="Nome de quem emprestou">')}
    ${campo('Preciso devolver até', '<input type="date" name="devolver_ate">')}
    <p class="hint">O valor entra no saldo agora e fica em <b>Dívidas</b> com o nome e a data para devolver.</p></div>` : ''}</div>
  <div data-t="aporte">${campo('Caixinha', sel('caixinha_id', S.caixinhas, v.caixinha_id, '— escolha —'))}</div>
  ${!v.fixo_id && !v.divida_id && !l ? `<div data-t="gasto">
    <label class="chk"><input type="checkbox" name="emprestei"> 🤝 Emprestei para alguém (vão me devolver)</label>
    <div data-emp2 class="box hide">${campo('Para quem?', '<input name="para_quem" maxlength="50">')}${campo('Vão me pagar até', '<input type="date" name="receber_ate">')}</div>
    ${campo('Quando registrar', `<select name="planejar"><option value="agora">Já paguei</option><option value="divida">Agendar pagamento</option><option value="fixo">Conta fixa</option><option value="assinatura">Assinatura</option></select>`)}
    <div data-planos="divida fixo assinatura" class="box">
      ${campo('Primeiro vencimento', `<input type="date" name="primeiro_venc" value="${hoje()}">`)}
      <div data-planos="divida">${campo('Parcelas', '<input name="parcelas" type="number" min="1" max="360" value="1">')}</div>
      <div data-planos="fixo assinatura">${campo('Repetição', '<select name="frequencia"><option value="mensal">Mensal</option><option value="anual">Anual</option></select>')}
      <label class="chk"><input type="checkbox" name="ja_pago"> Já paguei esta cobrança</label></div>
      <div data-planos="assinatura"><label class="chk"><input type="checkbox" name="tem_teste"> É um teste grátis</label>
      ${campo('Assinatura iniciada em', `<input name="contratado_em" type="date" value="${hoje()}">`)}
      <div data-teste-plano>${campo('Fim do teste e primeira cobrança', '<input name="fim_teste" type="date">')}${campo('Cancelar até', '<input name="cancelar_ate" type="date">')}</div></div>
      <p class="hint">O pagamento agendado vai para Dívidas. Contas e assinaturas aparecem nas respectivas abas.</p>
    </div>
  </div>` : ''}
  ${meioCampo(v.meio_pagamento || '')}
  ${campo('Conta / investimento', sel('conta_id', S.contas, v.conta_id, '— sem conta —'))}<p class="hint">Sem conta escolhida, o saldo das contas não muda.</p>
  <div data-data-pagamento>${campo('Data do pagamento', `<input type="date" name="data" value="${v.data || hoje()}" required>`)}</div>
  <div data-comprovante>${AX.caixa('lancamento', l ? l.id : '')}</div>
  <button class="btn">Salvar</button>${l ? btnDel('lancamentos', l, l.descricao || 'lançamento') : ''}</form>`);
  ajustaTipo(w.querySelector('form')); AX.abriu(w);
}
function ajustarPlano(f) {
  const p = f.elements.planejar?.value || 'agora', gasto = f.elements.tipo.value === 'gasto';
  f.querySelectorAll('[data-planos]').forEach(e => e.classList.toggle('hide', !gasto || !e.dataset.planos.split(' ').includes(p)));
  const teste = f.querySelector('[data-teste-plano]');
  if (teste) teste.classList.toggle('hide', !f.elements.tem_teste.checked);
  const efetivo = !gasto || p === 'agora' || (p !== 'divida' && !!f.elements.ja_pago?.checked);
  f.querySelectorAll('[data-data-pagamento], [data-comprovante]').forEach(e => e.classList.toggle('hide', !efetivo));
  if (f.elements.data) f.elements.data.disabled = !efetivo;
  const emp = f.elements.emprestimo, ent = f.elements.tipo.value === 'renda';
  f.querySelectorAll('[data-emp]').forEach(e => e.classList.toggle('hide', !(ent && emp && emp.checked)));
  if (f.elements.devolver_ate) f.elements.devolver_ate.required = !!(ent && emp && emp.checked);
  if (f.elements.credor) f.elements.credor.required = !!(ent && emp && emp.checked);
  const em2 = gasto && !!f.elements.emprestei?.checked;
  f.querySelectorAll('[data-emp2]').forEach(e => e.classList.toggle('hide', !em2));
  if (f.elements.planejar) { if (em2) f.elements.planejar.value = 'agora'; f.elements.planejar.closest('.field').classList.toggle('hide', em2); }
  if (em2) { f.querySelectorAll('[data-planos]').forEach(e => e.classList.add('hide')); f.querySelectorAll('[data-data-pagamento], [data-comprovante]').forEach(e => e.classList.remove('hide')); f.elements.data.disabled = false; }
  f.elements.descricao.placeholder = ent ? 'Ex.: mesada de dezembro' : gasto ? 'Ex.: lanche na escola' : 'Ex.: guardando para a moto';
  const rot = f.querySelector('[data-data-pagamento] span'); if (rot) rot.textContent = ent ? 'Data em que recebi' : em2 ? 'Data em que emprestei' : 'Data em que paguei';
}
const ajustaTipo = f => { const t = f.elements.tipo.value; f.querySelectorAll('[data-t]').forEach(e => e.classList.toggle('hide', e.dataset.t !== t)); ajustarPlano(f); horas(f); };
function horas(f) { const h = Number(S.cfg.valor_hora), el = f.querySelector('#horas'); if (!el) return; const v = num(f.elements.valor.value); if (h > 0 && v > 0 && f.elements.tipo.value === 'gasto') { const x = v / h; el.textContent = `⏱️ Isso custa ${x < 1 ? Math.round(x * 60) + ' min' : x.toFixed(1).replace('.', ',') + ' h'} do seu trabalho`; el.classList.remove('hide'); } else el.classList.add('hide'); }

function abrirConta(c) {
  const w = sheet(c ? 'Editar conta' : 'Nova conta ou investimento', `<form data-f="conta" data-marca="banco" data-id="${c ? c.id : ''}">${logoCampo(c && c.foto, c ? c.emoji || '🏦' : '🏦')}
  ${catalogoMarca('banco', !c)}${campo('Nome', `<input name="nome" maxlength="40" required value="${esc(c ? c.nome : '')}" placeholder="Ex.: Nubank, Cripto, Ações">`)}
  ${campo('Tipo', `<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${c && c.tipo === k ? 'selected' : ''}>${t[0]} ${t[1]}</option>`).join('')}</select>`)}
  <div class="row2">${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(c ? c.emoji || '🏦' : '🏦')}">`)}${campo('Saldo (R$)', `<input name="saldo" inputmode="decimal" value="${c ? String(c.saldo).replace('.', ',') : ''}" placeholder="0,00">`)}</div>
  ${cdiBloco(c, true)}<button class="btn">Salvar</button>${c ? `<button type="button" class="btn sec" data-a="conferir" data-id="${c.id}">⚖️ Conferir saldo com o banco</button>` : ''}${btnDel('contas', c, c && c.nome)}</form>`);
  previewMarca(w.querySelector('form')); ajustarCdi(w.querySelector('form'));
}
function abrirConferencia(c) {
  const r = rendimentoConta(c);
  sheet('Conferir saldo com o banco', `<form data-f="conferencia" data-id="${c.id}">
  <div class="box"><b>${esc(c.nome)}</b><div class="row"><span class="sp">Saldo no app</span><b>${brl(c.saldo)}</b></div>
  ${r ? `<p class="hint">Rendimento bruto estimado desde ${dataBR(r.inicio)} · ${brl(r.previsto)}.</p>` : ''}</div>
  ${campo('Saldo que aparece no banco (R$)', '<input name="saldo_banco" inputmode="decimal" placeholder="0,00" required>')}
  ${campo('Data do crédito ou ajuste', `<input name="data" type="date" value="${hoje()}" max="${hoje()}" required>`)}
  ${campo('O que representa a diferença?', '<select name="motivo"><option value="rendimento">Rendimento recebido</option><option value="ajuste">Ajuste de saldo</option></select>')}
  <div class="box" id="difSaldo">Informe o saldo do banco para comparar.</div>
  <label class="chk"><input name="marcar_conferido" type="checkbox" checked> Registrar a data da conferência de rendimento</label>
  <p class="hint">Confira se a diferença é mesmo rendimento antes de confirmar. O valor informado será registrado no extrato.</p>
  <button class="btn">Confirmar conferência</button></form>`);
}
function mostrarDiferenca(f) {
  const c = byId(S.contas, f.dataset.id), el = f.querySelector('#difSaldo');
  if (!c || !el) return;
  if (!f.elements.saldo_banco.value.trim()) { el.textContent = 'Informe o saldo do banco para comparar.'; return; }
  const dif = (centavos(num(f.elements.saldo_banco.value)) - centavos(c.saldo)) / 100;
  el.textContent = dif === 0 ? '✅ Os saldos coincidem.' : `Diferença: ${dif > 0 ? '+' : '−'} ${brl(Math.abs(dif))}`;
  if (dif < 0 && f.elements.motivo.value === 'rendimento') f.elements.motivo.value = 'ajuste';
}
function abrirRenda(r) {
  sheet(r ? 'Editar renda' : 'Nova renda', `<form data-f="renda" data-id="${r ? r.id : ''}">${logoCampo(r && r.foto, r ? r.emoji || '💼' : '💼')}
  ${r ? '' : chips(RENDAS, 'rendaP')}${campo('Nome', `<input name="nome" maxlength="40" required value="${esc(r ? r.nome : '')}">`)}
  <div class="row2">${campo('Valor (R$)', `<input name="valor" inputmode="decimal" placeholder="opcional" value="${r && Number(r.valor) ? String(r.valor).replace('.', ',') : ''}">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(r ? r.emoji || '💼' : '💼')}">`)}</div>
  <div class="row2">${campo('Frequência', `<select name="frequencia">${Object.entries(FREQ).map(([k, t]) => `<option value="${k}" ${r && r.frequencia === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}${campo('Dia do recebimento', `<input name="dia" type="number" min="1" max="31" value="${r && r.dia ? r.dia : ''}">`)}</div>
  ${r ? `<label class="chk"><input type="checkbox" name="ativa" ${r.ativa ? 'checked' : ''}> Renda ativa</label>` : '<p class="hint">Sem valor fixo? Deixe em branco: você informa o valor quando receber.</p>'}
  ${AX.caixa('renda', r ? r.id : '')}
  <button class="btn">Salvar</button>${btnDel('rendas', r, r && r.nome)}</form>`);
  AX.abriu($('#sheet'));
}
function abrirCaixa(c) {
  const w = sheet(c ? 'Editar caixinha' : 'Nova caixinha', `<form data-f="caixa" data-id="${c ? c.id : ''}">${logoCampo(c && c.foto, c ? c.emoji || '🎯' : '🎯')}
  ${campo('Nome', `<input name="nome" maxlength="40" required value="${esc(c ? c.nome : '')}" placeholder="Ex.: Pé de meia, Moto">`)}
  <div class="row2">${campo('% da renda', `<input name="pct" inputmode="decimal" value="${c ? pct(c.pct) : ''}" placeholder="30">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(c ? c.emoji || '🎯' : '🎯')}">`)}</div>
  <div class="row2">${campo('Meta (R$)', `<input name="meta" inputmode="decimal" value="${c && Number(c.meta) ? String(c.meta).replace('.', ',') : ''}" placeholder="opcional">`)}${campo('Já guardado (R$)', `<input name="guardado" inputmode="decimal" value="${c ? String(c.guardado).replace('.', ',') : ''}" placeholder="0,00">`)}</div>
  ${campo('Prazo para a meta (opcional)', `<input type="date" name="prazo" value="${c && c.prazo ? c.prazo : ''}">`)}<label class="chk"><input type="checkbox" name="intocavel" ${c && c.intocavel ? 'checked' : ''}> 🔒 Intocável (resgate pede motivo e confirmação)</label><label class="chk"><input type="checkbox" name="reserva" ${c && c.reserva ? 'checked' : ''}> 🛟 É minha reserva de emergência</label>
  ${cdiBloco(c)}<button class="btn">Salvar</button>${btnDel('caixinhas', c, c && c.nome)}</form>`);
  ajustarCdi(w.querySelector('form'));
}
function abrirDivida(d) {
  const dir = d?.direcao || (S.divTab === 'receber' ? 'receber' : 'devo'), n = v => (v ? String(v).replace('.', ',') : '');
  const w = sheet(d ? 'Editar dívida' : 'Nova dívida ou empréstimo', `<form data-f="divida" data-id="${d ? d.id : ''}" ${d ? 'data-man="1"' : ''}>
  <div class="seg">${[['devo', '💸 Eu devo'], ['receber', '💰 Me devem']].map(x => `<label><input type="radio" name="direcao" value="${x[0]}" ${dir === x[0] ? 'checked' : ''}>${x[1]}</label>`).join('')}</div>
  ${logoCampo(d && d.foto, d ? d.emoji || '💳' : '💳')}
  ${campo('Tipo', `<select name="tipo">${Object.entries(DTIPOS).map(([k, t]) => `<option value="${k}" ${(d ? d.tipo : 'emprestimo') === k ? 'selected' : ''}>${t[0]} ${t[1]}</option>`).join('')}</select>`)}
  <div data-quem>${campo('Pessoa ou loja', `<input name="credor" maxlength="60" required value="${esc(d && d.credor || '')}" placeholder="Ex.: João, mercadinho">`)}</div>
  ${campo('O que é? (opcional)', `<input name="nome" maxlength="60" value="${esc(d ? d.nome : '')}" placeholder="Ex.: celular, compras do mês">`)}
  <div class="row2">${campo('Valor total (R$)', `<input name="valor_total" inputmode="decimal" required value="${n(d?.valor_total)}">`)}${campo('Parcelas', `<input name="parcelas" type="number" min="1" max="360" required value="${d ? d.parcelas : 1}">`)}</div>
  <div class="row2">${campo('Data que aconteceu', `<input type="date" name="data_inicio" value="${d ? d.data_inicio || '' : hoje()}">`)}${campo('Pagar até / 1º vencimento', `<input type="date" name="venc" value="${d && d.venc ? d.venc : ''}">`)}</div>
  ${d ? `<div class="row2">${campo('Valor da parcela', `<input name="valor_parcela" inputmode="decimal" value="${n(d.valor_parcela)}">`)}${campo('Parcelas pagas', `<input name="pagas" type="number" min="0" value="${d.pagas}">`)}</div>` : ''}
  ${campo('Conta usada', sel('conta_id', S.contas, d?.conta_id, '— sem conta —'))}
  ${meioCampo(d?.meio_pagamento || '')}
  ${d ? '' : `<div data-mover class="box"><label class="chk"><input type="checkbox" name="mover"> <span data-mover-txt></span></label><p class="hint">Marque só se o dinheiro mudou de conta agora e você ainda não lançou no Extrato.</p></div>`}
  ${AX.caixa('divida', d ? d.id : '')}
  ${campo('Observação', `<textarea name="obs" maxlength="300" rows="2">${esc(d?.obs || '')}</textarea>`)}
  ${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(d ? d.emoji || '💳' : '💳')}">`)}
  <button class="btn">Salvar</button></form>`);
  const f = w.querySelector('form');
  const ajusta = () => { const box = f.querySelector('[data-mover]'); if (!box) return;
    box.classList.toggle('hide', f.elements.tipo.value !== 'emprestimo');
    f.querySelector('[data-mover-txt]').textContent = f.elements.direcao.value === 'receber' ? 'Descontar da minha conta (emprestei agora)' : 'Somar na minha conta (recebi agora)'; };
  f.addEventListener('change', ajusta); ajusta(); AX.abriu(w);
}
function abrirFixo(f, natureza = 'conta') {
  const n = f?.natureza || natureza, ass = n === 'assinatura';
  const w = sheet(f ? 'Editar recorrência' : ass ? 'Nova assinatura' : 'Nova conta fixa', `<form data-f="fixo" data-marca="streaming" data-id="${f ? f.id : ''}">${logoCampo(f && f.foto, f ? f.emoji || '🧾' : ass ? '📺' : '🧾')}
  <div data-catalogo-stream>${catalogoMarca('streaming', ass && !f)}</div>
  ${!f && !ass ? chips(FIXOS.filter(x => !x.includes('Streaming')), 'fixoP') : ''}
  ${campo('Nome', `<input name="nome" maxlength="60" required value="${esc(f ? f.nome : '')}" placeholder="${ass ? 'Ex.: Netflix' : 'Ex.: Conta de luz'}">`)}
  ${campo('Tipo', `<select name="natureza"><option value="conta" ${ass ? '' : 'selected'}>Conta fixa</option><option value="assinatura" ${ass ? 'selected' : ''}>Assinatura</option></select>`)}
  <div class="row2">${campo('Valor (R$)', `<input name="valor" inputmode="decimal" required value="${f ? String(f.valor).replace('.', ',') : ''}">`)}${campo('Vence todo dia', `<input name="dia" type="number" min="1" max="31" value="${f && f.dia ? f.dia : ''}">`)}</div>
  <div class="row2">${campo('Primeiro vencimento', `<input name="inicio" type="date" value="${esc(f?.inicio || '')}">`)}${campo('Repetição', `<select name="frequencia"><option value="mensal" ${f?.frequencia === 'anual' ? '' : 'selected'}>Mensal</option><option value="anual" ${f?.frequencia === 'anual' ? 'selected' : ''}>Anual</option></select>`)}</div>
  <div data-contratado>${campo('Assinatura iniciada em', `<input name="contratado_em" type="date" value="${esc(f?.contratado_em || '')}">`)}</div>
  <div data-teste-fixo><div class="row2">${campo('Fim do teste grátis', `<input name="fim_teste" type="date" value="${esc(f?.fim_teste || '')}">`)}${campo('Cancelar até', `<input name="cancelar_ate" type="date" value="${esc(f?.cancelar_ate || '')}">`)}</div></div>
  <div class="row2">${campo('Categoria', `<input name="categoria" maxlength="40" value="${esc(f ? f.categoria || 'Contas fixas' : 'Contas fixas')}">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(f ? f.emoji || '🧾' : '🧾')}">`)}</div>
  ${meioCampo(f?.meio_pagamento || '')}
  ${campo('Conta para pagar', sel('conta_id', S.contas, f?.conta_id, '— sem conta —'))}
  <label class="chk"><input type="checkbox" name="ativo" ${!f || f.ativo ? 'checked' : ''}> Ativo</label>
  <button class="btn">Salvar</button>${btnDel('fixos', f, f && f.nome)}</form>`);
  ajustarFixo(w.querySelector('form')); previewMarca(w.querySelector('form'));
}
function ajustarFixo(f) {
  const ass = f.elements.natureza.value === 'assinatura';
  f.querySelectorAll('[data-catalogo-stream], [data-teste-fixo], [data-contratado]').forEach(e => e.classList.toggle('hide', !ass));
  f.dataset.marca = ass ? 'streaming' : '';
}

function abrirDetalhe(tabela, id) {
  const tipos = {
    lancamentos: [S.lanc, 'editL', '🧾', 'Lançamento'],
    contas: [S.contas, 'editConta', '🏦', 'Conta ou investimento'],
    rendas: [S.rendas, 'editRenda', '💼', 'Renda'],
    caixinhas: [S.caixinhas, 'editCaixa', '🎯', 'Caixinha'],
    dividas: [S.dividas, 'editDivida', '💳', 'Dívida'],
    fixos: [S.fixos, 'editFixo', '🧾', 'Recorrência'],
    testes: [S.testes, 'editTeste', '🎁', 'Teste grátis']
  };
  const tipo = tipos[tabela], r = tipo && byId(tipo[0], id);
  if (!r) return;
  const [lista, editar, emoji, rotulo] = tipo;
  const data = v => v ? dataBR(v) : 'Não informada';
  const nome = (lista, id) => byId(lista, id)?.nome || 'Não informado';
  const dinheiro = v => v == null || v === '' ? 'Não informado' : brl(v);
  const meio = v => (MEIOS[v] || [])[0] || 'Não informado';
  const sim = v => v ? 'Sim' : 'Não';
  const campos = {
    lancamentos: () => [
      ['Descrição', r.descricao], ['Valor', dinheiro(r.valor)], ['Categoria', r.categoria],
      ['Data', data(r.data)], ['Tipo', { gasto: 'Gasto', renda: 'Entrada', aporte: 'Guardar', resgate: 'Resgate' }[r.tipo]],
      ['Conta / investimento', nome(S.contas, r.conta_id)], ['Caixinha', nome(S.caixinhas, r.caixinha_id)],
      ['Fonte de renda', nome(S.rendas, r.renda_id)], ['Forma de pagamento', meio(r.meio_pagamento)],
      ...(r.fixo_id ? [['Conta fixa ou assinatura', nome(S.fixos, r.fixo_id)]] : []),
      ...(r.divida_id ? [['Dívida', nome(S.dividas, r.divida_id)]] : []),
      ...(r.emprestimo_id ? [['Empréstimo ligado', nome(S.dividas, r.emprestimo_id)]] : []),
      ...(r.vencimento_ref ? [['Vencimento de referência', data(r.vencimento_ref)]] : []),
      ...(r.estorno_de || S.est.has(r.id) ? [['Estorno', r.estorno_de ? 'Este é um estorno' : 'Lançamento estornado']] : [])
    ],
    contas: () => [
      ['Nome', r.nome], ['Tipo', (TIPOS[r.tipo] || TIPOS.outro)[1]], ['Saldo', dinheiro(r.saldo)],
      ['Percentual do CDI', Number(r.cdi_pct) ? pct(r.cdi_pct) + '%' : 'Não informado'],
      ['Fonte do CDI', r.cdi_fonte === 'bcb' ? 'Banco Central' : 'Manual'],
      ...(r.cdi_inicio ? [['Início do rendimento', data(r.cdi_inicio)]] : []),
      ...(r.cdi_conferido_em ? [['Última conferência', data(r.cdi_conferido_em)]] : []),
      ...(Number(r.cdi_taxa) ? [['Taxa do CDI', pct(r.cdi_taxa) + '% por ' + (r.cdi_periodo === 'mes' ? 'mês' : 'ano')]] : [])
    ],
    rendas: () => [['Nome', r.nome], ['Valor', Number(r.valor) ? dinheiro(r.valor) : 'Sem valor fixo'], ['Frequência', FREQ[r.frequencia]], ['Dia', r.dia], ['Ativa', sim(r.ativa)]],
    caixinhas: () => [
      ['Nome', r.nome], ['Guardado', dinheiro(r.guardado)], ['Meta', dinheiro(r.meta)],
      ['Percentual da renda', pct(r.pct) + '%'], ['Prazo', data(r.prazo)],
      ['Reserva de emergência', sim(r.reserva)], ['Intocável', sim(r.intocavel)],
      ['Percentual do CDI', pct(r.cdi_pct || 0) + '%']
    ],
    dividas: () => [
      ['Nome', r.nome], ['Tipo', (DTIPOS[r.tipo] || DTIPOS.outro)[1]], ['Pessoa', r.credor],
      ['Valor total', dinheiro(r.valor_total)], ['Valor da parcela', dinheiro(r.valor_parcela)],
      ['Parcelas pagas', r.pagas + ' de ' + r.parcelas], ['Vencimento', data(r.venc)],
      ['Forma de pagamento', meio(r.meio_pagamento)], ['Conta', nome(S.contas, r.conta_id)]
    ],
    fixos: () => [
      ['Nome', r.nome], ['Tipo', assinatura(r) ? 'Assinatura' : 'Conta fixa'], ['Valor', dinheiro(r.valor)],
      ['Categoria', r.categoria], ['Frequência', r.frequencia === 'anual' ? 'Anual' : 'Mensal'],
      ['Primeiro vencimento', data(r.inicio)], ['Dia de vencimento', r.dia], ['Ativo', sim(r.ativo)],
      ['Forma de pagamento', meio(r.meio_pagamento)], ['Conta', nome(S.contas, r.conta_id)],
      ...(r.contratado_em ? [['Início da assinatura', data(r.contratado_em)]] : []),
      ...(r.fim_teste ? [['Fim do teste', data(r.fim_teste)], ['Cancelar até', data(r.cancelar_ate)]] : [])
    ],
    testes: () => [
      ['Nome', r.nome], ['Valor depois do teste', dinheiro(r.valor)], ['Início', data(r.inicio)],
      ['Começa a cobrar', data(r.fim)], ['Cancelar até', data(r.cancelar_ate || r.fim)],
      ['Anotação', r.obs], ['Cancelado', sim(r.cancelado)]
    ]
  }[tabela]();
  const titulo = r.nome || r.descricao || r.categoria || rotulo;
  const w = sheet('Detalhes', `<section class="det-body">
    <div class="det-head">${ic(r, emoji)}<div><small class="mut">${esc(rotulo)}</small><h2>${esc(titulo)}</h2></div></div>
    <div class="det-grid">${campos.map(([k, v]) => `<div class="det-campo"><small>${esc(k)}</small><strong>${esc(v == null || v === '' ? 'Não informado' : v)}</strong></div>`).join('')}</div>
    ${tabela === 'lancamentos' || tabela === 'rendas' ? AX.listaLeitura(tabela === 'lancamentos' ? 'lancamento' : 'renda', id) : ''}
    </section><div class="det-acoes duo">
    <button type="button" class="btn" data-a="${editar}" data-id="${esc(id)}">✏️ Alterar</button>
    ${tabela === 'lancamentos' && !r.estorno_de && !S.est.has(r.id) ? `<button type="button" class="btn sec" data-a="estornar" data-id="${esc(id)}">↩️ Estornar</button>` : ''}
    ${tabela === 'lancamentos' && !r.estorno_de && !S.est.has(r.id) && !r.divida_id && !r.fixo_id && !r.emprestimo_id && r.categoria !== 'Ajuste' && r.categoria !== 'Rendimento' ? `<button type="button" class="btn sec" data-a="repetir" data-id="${esc(id)}">🔁 Repetir</button>` : ''}
    ${btnDel(tabela, r, titulo)}</div>`, { detalhe: true });
  if (tabela === 'lancamentos' || tabela === 'rendas') AX.abriu(w);
}

function verL(l) {
  const est = !!l.estorno_de, estd = S.est.has(l.id), nome = { gasto: 'Gasto', renda: 'Entrada', aporte: 'Guardado', resgate: 'Resgate' }[l.tipo];
  sheet('Alterar lançamento', `<form data-f="lancEdit" data-id="${l.id}"><div class="box"><div class="row"><span class="sp mut">${nome}${est ? ' (estorno)' : ''} · ${dataBR(l.data)}</span><b class="num">${brl(l.valor)}</b></div></div>
  ${!est && !estd && !l.fixo_id && !l.divida_id ? campo('Tipo', `<select name="tipo">${Object.entries({ gasto: 'Gasto', renda: 'Entrada', aporte: 'Guardar', resgate: 'Resgate' }).map(([k, n]) => `<option value="${k}" ${l.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`) : ''}
  <div class="row2">${campo('Valor (R$)', `<input name="valor" inputmode="decimal" required value="${String(l.valor).replace('.', ',')}">`)}${campo('Data', `<input name="data" type="date" required value="${l.data}">`)}</div>
  ${campo('Descrição', `<input name="descricao" maxlength="80" value="${esc(l.descricao || '')}">`)}
  ${campo('Categoria', `<input name="categoria" maxlength="40" value="${esc(l.categoria || '')}">`)}
  ${l.tipo === 'gasto' && !est ? chips(Object.keys(CATS).map(k => `${CATS[k]} ${k}`), 'cat') : ''}
  ${meioCampo(l.meio_pagamento || '')}
  ${campo('Conta / investimento', sel('conta_id', S.contas, l.conta_id, '— sem conta —'))}
  ${campo('Caixinha (para guardar ou resgatar)', sel('caixinha_id', S.caixinhas, l.caixinha_id, '— nenhuma —'))}
  ${!est && !estd ? `${campo('Fonte de renda', sel('renda_id', S.rendas, l.renda_id, '— nenhuma —'))}
  ${campo('Conta fixa ou assinatura', sel('fixo_id', S.fixos, l.fixo_id, '— nenhuma —'))}
  ${campo('Dívida', sel('divida_id', S.dividas, l.divida_id, '— nenhuma —'))}
  ${campo('Vencimento de referência', `<input name="vencimento_ref" type="date" value="${esc(l.vencimento_ref || '')}">`)}` : ''}
  ${AX.caixa('lancamento', l.id)}
  <button class="btn">Salvar</button>
  ${est ? '<p class="hint">↩️ Este lançamento é um estorno.</p>' : estd ? '<p class="hint">↩️ Este lançamento já foi estornado.</p>' : `<button type="button" class="btn perigo" data-a="estornar" data-id="${l.id}">↩️ Estornar</button>`}
  ${btnDel('lancamentos', l, l.descricao || 'lançamento')}
  <p class="hint">Ao alterar ou excluir, os saldos relacionados são atualizados. Se houver estorno, valor e conta são atualizados nos dois registros.</p></form>`);
  AX.abriu($('#sheet'));
}
function abrirTeste(t) {
  const w = sheet(t ? 'Editar teste grátis' : 'Novo teste grátis', `<form data-f="teste" data-marca="streaming" data-id="${t ? t.id : ''}">${logoCampo(t && t.foto, t ? t.emoji || '🎁' : '🎁')}
  ${catalogoMarca('streaming', !t)}
  ${campo('O que é?', `<input name="nome" maxlength="60" required value="${esc(t ? t.nome : '')}" placeholder="Ex.: streaming, app, curso">`)}
  <div class="row2">${campo('Começou em', `<input type="date" name="inicio" value="${t && t.inicio ? t.inicio : hoje()}">`)}${campo('Começa a cobrar em', `<input type="date" name="fim" required value="${t ? t.fim : ''}">`)}</div>
  <div class="row2">${campo('Valor depois (R$)', `<input name="valor" inputmode="decimal" value="${t && Number(t.valor) ? String(t.valor).replace('.', ',') : ''}" placeholder="0,00">`)}${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(t ? t.emoji || '🎁' : '🎁')}">`)}</div>
  ${campo('Anotação (onde cancelar, qual cartão…)', `<input name="obs" maxlength="160" value="${esc(t && t.obs || '')}">`)}
  ${campo('Cancelar até', `<input type="date" name="cancelar_ate" value="${esc(t?.cancelar_ate || '')}">`)}
  <label class="chk"><input type="checkbox" name="cancelado" ${t && t.cancelado ? 'checked' : ''}> Já cancelei</label>
  <button class="btn">Salvar</button>${btnDel('testes', t, t && t.nome)}</form>`);
  previewMarca(w.querySelector('form'));
}
const mediaEnt = () => mediaMeses(m => resumo(m).ren) || sum(S.rendas, mensalDe);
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
const lancRows = (p = '') => doMes(p).reverse().map(l => { const c = byId(S.contas, l.conta_id), cx = byId(S.caixinhas, l.caixinha_id); return [l.data, l.estorno_de ? 'Estorno' : { gasto: 'Gasto', renda: 'Entrada', aporte: 'Guardado', resgate: 'Resgate' }[l.tipo], l.categoria || '', l.descricao || '', Number(l.valor) * (l.tipo === 'renda' || l.tipo === 'resgate' ? 1 : -1), c ? c.nome : '', cx ? cx.nome : '', l.meio_pagamento ? (MEIOS[l.meio_pagamento] || MEIOS.outro)[0] : '', l.vencimento_ref || '']; });
function exportCSV(p = S.mes) {
  const q = v => (typeof v === 'number' ? `"${v.toFixed(2).replace('.', ',')}"` : `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`);
  const linhas = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Valor', 'Conta', 'Caixinha', 'Pagamento', 'Vencimento'], ...lancRows(p)].map(r => r.map(q).join(';')).join('\r\n');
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
      { k: 'Sobra do período (com o que já havia nas contas)', v: sobraMes(p), f: 'money', cor: sobraMes(p) >= 0 ? 'pos' : 'neg' },
      { k: 'Dívidas a pagar', v: devendo(), f: 'money', cor: 'neg' }, { k: 'A receber (me devem)', v: aReceber(), f: 'money', cor: 'pos' }, { k: 'Contas e assinaturas por mês (média)', v: sum(S.fixos.filter(f => f.ativo), valorMensalFixo), f: 'money' }],
    abas: [
      { nome: 'Lançamentos', titulo: 'Lançamentos', cols: [{ h: 'Data', w: 13, f: 'date' }, { h: 'Tipo', w: 12 }, { h: 'Categoria', w: 18 }, { h: 'Descrição', w: 36 }, { h: 'Valor', w: 16, f: 'money', sinal: 1 }, { h: 'Conta', w: 20 }, { h: 'Caixinha', w: 20 }, { h: 'Pagamento', w: 18 }, { h: 'Vencimento', w: 13, f: 'date' }], rows: lancRows(p), total: { rotulo: 'Total', cols: [4] } },
      { nome: 'Por mês', titulo: 'Resumo por mês', cols: [{ h: 'Mês', w: 20 }, { h: 'Entradas', w: 16, f: 'money' }, { h: 'Gastos', w: 16, f: 'money' }, { h: 'Guardado', w: 16, f: 'money' }, { h: 'Fluxo do mês', w: 16, f: 'money', sinal: 1 }], rows: meses.map(x => { const y = resumo(x); return [mesLabel(x), y.ent, y.sai, y.apo, y.ent - y.sai - y.apo]; }), total: { rotulo: 'Total', cols: [1, 2, 3, 4] } },
      { nome: 'Categorias', titulo: `Gastos por categoria · ${perLabel(p)}`, cols: [{ h: 'Categoria', w: 24 }, { h: 'Gasto', w: 16, f: 'money' }, { h: '% do total', w: 14, f: 'pct' }], rows: cats.map(c => [c[0], c[1], tot ? c[1] / tot * 100 : 0]), total: { rotulo: 'Total', cols: [1] } },
      { nome: 'Contas e investimentos', titulo: 'Contas e investimentos', cols: [{ h: 'Nome', w: 26 }, { h: 'Tipo', w: 22 }, { h: 'Saldo', w: 16, f: 'money' }, { h: 'CDI (%)', w: 11, f: 'pct' }, { h: 'Por', w: 8 }, { h: '% do CDI', w: 11, f: 'pct' }, { h: 'Rende/mês (est.)', w: 18, f: 'money' }], rows: S.contas.map(c => [c.nome, (TIPOS[c.tipo] || TIPOS.outro)[1], Number(c.saldo), Number(c.cdi_taxa), c.cdi_periodo === 'mes' ? 'mês' : 'ano', Number(c.cdi_pct), rendMes(c)]), total: { rotulo: 'Total', cols: [2, 6] } },
      { nome: 'Caixinhas', titulo: 'Caixinhas', cols: [{ h: 'Nome', w: 24 }, { h: '% da renda', w: 12, f: 'pct' }, { h: 'Meta', w: 16, f: 'money' }, { h: 'Guardado', w: 16, f: 'money' }, { h: 'Progresso', w: 12, f: 'pct' }, { h: 'Rende/mês (est.)', w: 18, f: 'money' }], rows: S.caixinhas.map(c => [c.nome, Number(c.pct), Number(c.meta), Number(c.guardado), c.meta > 0 ? c.guardado / c.meta * 100 : 0, rendMes(c)]), total: { rotulo: 'Total', cols: [2, 3, 5] } },
      { nome: 'Rendas', titulo: 'Fontes de renda', cols: [{ h: 'Nome', w: 24 }, { h: 'Valor', w: 16, f: 'money' }, { h: 'Frequência', w: 14 }, { h: 'Dia', w: 8, f: 'int' }, { h: 'Ativa', w: 10 }], rows: S.rendas.map(x => [x.nome, Number(x.valor), FREQ[x.frequencia], x.dia || '', x.ativa ? 'Sim' : 'Não']) },
      { nome: 'Dívidas', titulo: 'Dívidas', cols: [{ h: 'Nome', w: 26 }, { h: 'Tipo', w: 18 }, { h: 'Com quem', w: 18 }, { h: 'Sentido', w: 11 }, { h: 'Data', w: 13, f: 'date' }, { h: 'Total', w: 15, f: 'money' }, { h: 'Parcelas', w: 10, f: 'int' }, { h: 'Pagas', w: 9, f: 'int' }, { h: 'Parcela', w: 14, f: 'money' }, { h: 'Falta', w: 15, f: 'money' }, { h: 'Próx. venc.', w: 13, f: 'date' }, { h: 'Situação', w: 12 }], rows: S.dividas.map(d => [d.nome, DTIPOS[d.tipo][1], d.credor || '', dRec(d) ? 'Me devem' : 'Eu devo', d.data_inicio || '', Number(d.valor_total), d.parcelas, d.pagas, Number(d.valor_parcela), dRest(d), dProx(d) || '', dQuit(d) ? 'Quitada' : 'Em aberto']), total: { rotulo: 'Total', cols: [5, 9] } },
      { nome: 'Gastos fixos', titulo: 'Gastos fixos', cols: [{ h: 'Nome', w: 26 }, { h: 'Valor', w: 15, f: 'money' }, { h: 'Dia', w: 8, f: 'int' }, { h: 'Categoria', w: 18 }, { h: 'Ativo', w: 9 }, { h: `Pago em ${mesCurto(mref)}`, w: 14 }], rows: S.fixos.filter(f => !assinatura(f)).map(f => [f.nome, Number(f.valor), f.dia || '', f.categoria || '', f.ativo ? 'Sim' : 'Não', fixoPago(f, mref) ? 'Pago' : 'Pendente']), total: { rotulo: 'Total', cols: [1] } },
      { nome: 'Assinaturas', titulo: 'Assinaturas', cols: [{ h: 'Nome', w: 26 }, { h: 'Valor', w: 15, f: 'money' }, { h: 'Repetição', w: 12 }, { h: 'Início', w: 13, f: 'date' }, { h: 'Fim do teste', w: 13, f: 'date' }, { h: 'Cancelar até', w: 13, f: 'date' }, { h: 'Ativa', w: 9 }], rows: S.fixos.filter(assinatura).map(f => [f.nome, Number(f.valor), f.frequencia === 'anual' ? 'Anual' : 'Mensal', f.contratado_em || f.inicio || '', f.fim_teste || '', f.cancelar_ate || '', f.ativo ? 'Sim' : 'Não']) }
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
async function gravarPlano(f, fd, dados, btn) {
  const plano = fd.get('planejar'), nome = dados.descricao, venc = fd.get('primeiro_venc');
  if (!nome || !venc) return toast('Informe a descrição e o primeiro vencimento', true);
  const parcelas = Math.max(1, Math.min(360, Math.trunc(Number(fd.get('parcelas')) || 1)));
  if (plano === 'divida' && centavos(dados.valor) < parcelas) return toast('O valor precisa cobrir ao menos um centavo por parcela', true);
  const teste = plano === 'assinatura' && fd.has('tem_teste'), fim = teste ? fd.get('fim_teste') : null;
  const cancelar = teste ? fd.get('cancelar_ate') || fim : null, contratado = fd.get('contratado_em') || hoje();
  if (teste && (!fim || fim < contratado || cancelar > fim || cancelar < contratado))
    return toast('Confira as datas do teste e do cancelamento', true);
  if (teste && fd.has('ja_pago') && fim > dados.data) return toast('A primeira cobrança ainda não ocorreu', true);
  const recorrente = plano !== 'divida', pago = recorrente && fd.has('ja_pago');
  const id = (f.dataset.planoId ||= uid()), tabela = recorrente ? 'fixos' : 'dividas';
  const comum = { nome: nome.slice(0, 60), foto: null, emoji: plano === 'assinatura' ? '📺' : recorrente ? '🧾' : '💳',
    meio_pagamento: dados.meio_pagamento, conta_id: dados.conta_id };
  const registro = recorrente ? { ...comum, valor: dados.valor, dia: +venc.slice(8), categoria: plano === 'assinatura' ? 'Assinaturas' : 'Contas fixas',
    ativo: true, natureza: plano === 'assinatura' ? 'assinatura' : 'conta', inicio: teste ? fim : venc,
    frequencia: fd.get('frequencia') || 'mensal', fim_teste: fim, cancelar_ate: cancelar,
    contratado_em: plano === 'assinatura' ? contratado : null }
    : { ...comum, tipo: parcelas > 1 ? 'parcelado' : 'pagar_depois', credor: null, valor_total: dados.valor,
      parcelas, pagas: 0, valor_parcela: dinheiro(dados.valor / parcelas), venc };
  await salvar(btn, async () => {
    const salvo = await db('insert', tabela, { data: { ...registro, id } });
    if (salvo?.repetido) await db('update', tabela, { id, data: registro });
    if (pago) {
      const lanc = { ...dados, categoria: plano === 'assinatura' ? 'Assinaturas' : 'Contas fixas',
        fixo_id: id, vencimento_ref: teste ? fim : venc, id: (f.dataset.nid ||= uid()) };
      await db('insert', 'lancamentos', { data: lanc });
      await AX.subir({ lancamento_id: lanc.id }, f);
    }
  }, recorrente ? 'Recorrência salva ✅' : 'Pagamento agendado em Dívidas ✅');
}
// Entrada de dinheiro emprestado: entra no saldo e cria a dívida para devolver (v1.12)
// Confere antes de criar a dívida: o banco recusa lançamento em mês fechado e a dívida ficaria sozinha.
const mesFechado = data => !!S.cfg.fechado_ate && data.slice(0, 7) <= S.cfg.fechado_ate;
const AVISO_FECHADO = 'Esse mês está fechado. Reabra em Ajustes ou mude a data.';
async function gravarEmprestei(f, fd, dados, btn) {
  if (mesFechado(dados.data)) return toast(AVISO_FECHADO, true);
  const credor = (fd.get('para_quem') || '').trim().slice(0, 60), venc = fd.get('receber_ate') || null;
  if (!credor) return toast('Diga para quem emprestou', true);
  if (venc && venc < dados.data) return toast('O prazo não pode ser antes do empréstimo', true);
  const did = (f.dataset.empId ||= uid());
  const divida = { nome: `Empréstimo · ${credor}`.slice(0, 60), tipo: 'emprestimo', direcao: 'receber', credor, emoji: '🤝', foto: null, valor_total: dados.valor, parcelas: 1, pagas: 0,
    valor_parcela: dados.valor, data_inicio: dados.data, venc, meio_pagamento: dados.meio_pagamento, conta_id: dados.conta_id };
  const lanc = { ...dados, descricao: dados.descricao || `Emprestei para ${credor}`.slice(0, 80), categoria: 'Empréstimo concedido', emprestimo_id: did };
  await salvar(btn, async () => {
    const salvo = await db('insert', 'dividas', { data: { ...divida, id: did } });
    if (salvo?.repetido) await db('update', 'dividas', { id: did, data: divida });
    await db('insert', 'lancamentos', { data: lanc });
    await AX.subir({ lancamento_id: lanc.id }, f);
  }, 'Anotado em Me devem 🤝');
}
async function gravarEmprestimo(f, fd, dados, btn) {
  if (mesFechado(dados.data)) return toast(AVISO_FECHADO, true);
  const credor = (fd.get('credor') || '').trim().slice(0, 60), ate = fd.get('devolver_ate');
  if (!credor) return toast('Diga quem mandou o dinheiro', true);
  if (!ate) return toast('Informe até quando preciso devolver', true);
  if (ate < dados.data) return toast('A data de devolver não pode ser antes de receber', true);
  const did = (f.dataset.empId ||= uid());
  const divida = { data_inicio: dados.data, nome: `Empréstimo de ${credor}`.slice(0, 60), tipo: 'emprestimo', credor, emoji: '🤝', foto: null, valor_total: dados.valor, parcelas: 1, pagas: 0,
    valor_parcela: dados.valor, venc: ate, meio_pagamento: dados.meio_pagamento, conta_id: dados.conta_id };
  const lanc = { ...dados, descricao: dados.descricao || `Empréstimo de ${credor}`.slice(0, 80), categoria: null, emprestimo_id: did };
  await salvar(btn, async () => {
    const salvo = await db('insert', 'dividas', { data: { ...divida, id: did } });
    if (salvo?.repetido) await db('update', 'dividas', { id: did, data: divida });
    await db('insert', 'lancamentos', { data: lanc });
    await AX.subir({ lancamento_id: lanc.id }, f);
  }, 'Empréstimo registrado 🤝 Está em Dívidas');
}
const A = {
  close: () => closeSheet(),
  verRegistro: el => abrirDetalhe(el.dataset.t, el.dataset.id),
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
  novaAssinatura: () => abrirFixo(null, 'assinatura'),
  receber: el => { const r = byId(S.rendas, el.dataset.id); abrirL('renda', null, { valor: r.valor, descricao: r.nome, renda_id: r.id }); },
  guardar: el => { const c = byId(S.caixinhas, el.dataset.id); abrirL('aporte', null, { valor: +el.dataset.v || '', descricao: 'Guardado em ' + c.nome, caixinha_id: c.id }); },
  pagarFixo: el => { const f = byId(S.fixos, el.dataset.id); if (!f) return; const ref = el.dataset.ref || dataFixo(f, hoje().slice(0, 7)); if (ref && fixoPago(f, ref.slice(0, 7))) return toast('Esta cobrança já está paga', true); abrirL('gasto', null, { valor: f.valor, descricao: f.nome, categoria: f.categoria || 'Contas fixas', fixo_id: f.id, vencimento_ref: ref, conta_id: f.conta_id, meio_pagamento: f.meio_pagamento }); },
  pagarDivida: el => { const d = byId(S.dividas, el.dataset.id); if (!d || dQuit(d)) return; const r = dRec(d), um = Number(d.parcelas) === 1;
    abrirL(r ? 'renda' : 'gasto', null, { valor: dSug(d), descricao: `${r ? 'Recebido' : 'Pagamento'}: ${d.nome}${um ? '' : ` (${d.pagas + 1}/${d.parcelas})`}`.slice(0, 80), categoria: r ? '' : 'Dívidas', divida_id: d.id, vencimento_ref: dProx(d), conta_id: d.conta_id, meio_pagamento: d.meio_pagamento }); },
  verDivida: el => abrirDivDetalhe(byId(S.dividas, el.dataset.id)),
  divTab: el => { S.divTab = el.dataset.v; view(); },
  quitarDivida: async el => { const d = byId(S.dividas, el.dataset.id); if (!d) return;
    if (!await confirmar({ icone: '✅', titulo: 'Marcar como quitada?', texto: 'Serve para acerto, desconto ou perdão. Nenhum valor entra ou sai das contas. A data de hoje fica registrada.', ok: 'Quitar', perigo: false })) return;
    await salvar(el, () => db('update', 'dividas', { id: d.id, data: { quitada_em: hoje() } }), 'Quitada ✅'); },
  reabrirDivida: async el => { await salvar(el, () => db('update', 'dividas', { id: el.dataset.id, data: { quitada_em: null } }), 'Reaberta'); },
  cat: (el, e) => { const f = el.closest('form'); f.elements.categoria.value = el.dataset.v.replace(/^\S+\s/, ''); },
  catR: el => { el.closest('form').elements.cat_renda.value = el.dataset.v.replace(/^\S+\s/, ''); },
  repetir: el => { const l = byId(S.lanc, el.dataset.id); if (l) abrirL(l.tipo, null, { valor: l.valor, descricao: l.descricao, categoria: l.categoria, renda_id: l.renda_id, caixinha_id: l.caixinha_id, conta_id: l.conta_id, meio_pagamento: l.meio_pagamento }); },
  banco: el => { const f = el.closest('form'), [em, ...n] = el.dataset.v.split(' '); f.elements.nome.value = n.join(' '); f.elements.emoji.value = em; },
  marca: el => { const f = el.closest('form'); if (!f) return; f.elements.nome.value = el.dataset.v; f.elements.foto.value = ''; f.querySelector('#rmf')?.classList.add('hide'); previewMarca(f); },
  meio: el => { const f = el.closest('form'); f.elements.meio_pagamento.value = el.dataset.v; f.querySelectorAll('.meio').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); },
  atualizarCdi: () => atualizarCdi(true),
  rendaP: el => { const f = el.closest('form'), [em, ...n] = el.dataset.v.split(' '); f.elements.nome.value = n.join(' '); f.elements.emoji.value = em; },
  fixoP: el => { const f = el.closest('form'), [em, ...n] = el.dataset.v.split(' '); f.elements.nome.value = n.join(' '); f.elements.emoji.value = em; },
  rmfoto: el => { const f = el.closest('form'), p = f.querySelector('#prev'); f.elements.foto.value = ''; p.innerHTML = esc(p.dataset.fb); previewMarca(f); el.classList.add('hide'); },
  del: async el => {
    const t = el.dataset.t, id = el.dataset.id;
    const reversao = t === 'lancamentos' && S.lanc.find(l => l.estorno_de === id);
    if (!await confirmar({ icone: '🗑️', titulo: `Excluir “${el.dataset.n}”?`, texto: reversao ? 'O lançamento e seu estorno serão excluídos. Os saldos serão recalculados.' : t === 'lancamentos' ? 'O lançamento será excluído e os saldos serão atualizados.' + (byId(S.lanc, id)?.emprestimo_id ? ' A dívida do empréstimo continua em Dívidas; exclua lá se não for mais devida.' : '') + ' Esta ação não pode ser desfeita.' : t === 'dividas' && S.lanc.some(l => l.divida_id === id || l.emprestimo_id === id) ? 'A dívida e os comprovantes dela serão excluídos. Os lançamentos continuam no Extrato e passam a contar como entradas e gastos comuns. O saldo não muda.' : 'Este registro será excluído. Esta ação não pode ser desfeita.', ok: 'Excluir' })) return;
    await salvar(el, async () => {
      if (reversao) await db('delete', t, { id: reversao.id });
      await db('delete', t, { id });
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
  cancelarAssinatura: async el => { const f = byId(S.fixos, el.dataset.id); if (f && await confirmar({ titulo: 'Marcar como cancelada?', texto: f.nome, ok: 'Marcar cancelada', perigo: false })) await salvar(null, () => db('update', 'fixos', { id: f.id, data: { ativo: false } }), 'Assinatura pausada no app'); },
  lembrete: el => { const t = byId(S.testes, el.dataset.id); baixar(new Blob([gerarIcs({ nome: t.nome, fim: t.fim, cancelarAte: t.cancelar_ate, valor: t.valor, onde: t.obs })], { type: 'text/calendar' }), `lembrete-${t.nome.replace(/[^\w]+/g, '-').slice(0, 30)}.ics`); toast('Abra o arquivo para pôr no calendário 📅'); },
  lembreteFixo: el => { const t = byId(S.fixos, el.dataset.id); if (!t?.fim_teste) return; baixar(new Blob([gerarIcs({ nome: t.nome, fim: t.fim_teste, cancelarAte: t.cancelar_ate, valor: t.valor })], { type: 'text/calendar' }), 'lembrete-assinatura.ics'); toast('Abra o arquivo para pôr no calendário 📅'); },
  estornar: async el => {
    const l = byId(S.lanc, el.dataset.id); if (!l || l.estorno_de || S.est.has(l.id)) return;
    const { r, v } = await popup({ icone: '↩️', titulo: 'Estornar este lançamento?', texto: 'Cria um lançamento contrário ligado a este. O original fica no histórico.', campos: [{ n: 'm', rot: 'Motivo (opcional)' }], botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: 'Estornar', r: true }] });
    if (!r) return;
    const d = { tipo: { gasto: 'renda', renda: 'gasto', aporte: 'resgate', resgate: 'aporte' }[l.tipo], valor: Number(l.valor), categoria: l.categoria || null, descricao: ('Estorno' + (v.m.trim() ? ': ' + v.m.trim() : '')).slice(0, 120), data: hoje(), conta_id: l.conta_id, caixinha_id: l.caixinha_id, estorno_de: l.id, id: uid() };
    await salvar(null, () => db('insert', 'lancamentos', { data: d }), 'Estornado ↩️');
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
    const ent = resumo(S.mes).ren, L = doMesCalc(S.mes);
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
  conferir: el => { const c = byId(S.contas, el.dataset.id); if (c) abrirConferencia(c); },
  fechar: async () => { const m = $('#fechMes').value, v = await confirmar({ icone: '🔒', titulo: `Fechar até ${mesLabel(m)}?`, texto: 'Esses meses não recebem novos lançamentos. Os registros existentes continuam editáveis.', ok: 'Fechar', senha: true, perigo: false }); if (v) await salvar(null, () => gravarCfg({ fechado_ate: m }, v.s), 'Meses fechados 🔒'); },
  reabrir: async () => { const v = await confirmar({ icone: '🔓', titulo: 'Reabrir todos os meses?', texto: 'Você poderá adicionar lançamentos aos meses reabertos.', ok: 'Reabrir', senha: true, perigo: false }); if (v) await salvar(null, () => gravarCfg({ fechado_ate: null }, v.s), 'Meses reabertos 🔓'); },
  backup: async () => { const b = await montarBackup({ config: S.cfg, rendas: S.rendas, contas: S.contas, caixinhas: S.caixinhas, lancamentos: S.lanc, dividas: S.dividas, fixos: S.fixos, testes: S.testes }, VERSAO); baixar(new Blob([JSON.stringify(b)], { type: 'application/json' }), `gvc-backup-${hoje()}.json`); toast('Backup salvo 💾'); },
  verificar: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { const r = await verificarBackup(JSON.parse(await i.files[0].text())); if (!r.ok) return aviso('❌', 'Backup com problema', r.erro); aviso('✅', 'Backup íntegro', `Gerado em ${dataBR(r.gerado.slice(0, 10))} (v${r.versao}): ${r.contagem.lancamentos} lançamentos, ${r.contagem.contas} contas e ${r.contagem.caixinhas} caixinhas. O arquivo não foi alterado.`); } catch { aviso('❌', 'Arquivo inválido', 'Não consegui ler esse arquivo.'); } }; i.click(); },
  instalar,
  atualizar: async el => { const r = await comLoad(el, async () => { const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return null; await reg.update(); return reg; }); if (r && (r.installing || r.waiting)) toast('Atualizando…'); else toast(`Você já está na v${VERSAO} ✅`); },
  sair: async () => { if (await confirmar({ icone: '🚪', titulo: 'Sair e limpar este aparelho?', texto: 'Sua conta, sessão e cache serão removidos deste aparelho. Seus dados continuam salvos na nuvem.', ok: 'Sair', perigo: false })) { popup({ icone: '⏳', titulo: 'Saindo…', botoes: [], fechavel: false }); sair(false); } },
  sairTodos: async () => { if (await confirmar({ icone: '📵', titulo: 'Sair de todos os aparelhos?', texto: 'Você precisará entrar de novo em todos eles, inclusive neste.', ok: 'Sair de tudo', perigo: false })) { popup({ icone: '⏳', titulo: 'Saindo…', botoes: [], fechavel: false }); sair(true); } },
  wipe: async () => {
    const v = await confirmar({ icone: '🗑️', titulo: 'Apagar todos os seus dados?', texto: 'Rendas, contas, caixinhas, dívidas, gastos fixos e lançamentos serão apagados para sempre.', ok: 'Apagar tudo', senha: true });
    if (!v) return;
    try { await db('wipe', undefined, { senha: v.s }); BK.registrar('apagar_minha'); await carregar(); view(); await aviso('✅', 'Dados apagados', 'Sua conta continua ativa, só que vazia.'); } catch (e) { falha(e); }
  }
};
const MUT = new Set(['novo', 'repetir', 'editL', 'novaConta', 'editConta', 'novaRenda', 'editRenda', 'novaCaixa', 'editCaixa', 'novaDivida', 'editDivida', 'quitarDivida', 'reabrirDivida', 'novoFixo', 'editFixo', 'novaAssinatura', 'novoTeste', 'editTeste', 'receber', 'guardar', 'resgatar', 'dividir', 'pagarFixo', 'pagarDivida', 'estornar', 'del', 'cancelarTeste', 'cancelarAssinatura', 'anxRm', 'anxDel', 'anxCel', 'importar', 'conferir', 'fechar', 'reabrir', 'wipe']);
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
    if (tipo === 'gasto' && (!fd.get('planejar') || fd.get('planejar') === 'agora') && fd.get('data') > hoje())
      return toast('Para um gasto futuro, escolha Agendar pagamento', true);
    const dados = { tipo, valor, descricao: (fd.get('descricao') || '').trim() || null, data: fd.get('data') || hoje(), conta_id: fd.get('conta_id') || null,
      categoria: tipo === 'gasto' ? (fd.get('categoria') || '').trim() || 'Outros' : null, renda_id: tipo === 'renda' ? fd.get('renda_id') || null : null, caixinha_id: tipo === 'aporte' ? fd.get('caixinha_id') || null : null,
      meio_pagamento: fd.get('meio_pagamento') || null };
    if (tipo === 'aporte' && !dados.caixinha_id) return toast('Escolha a caixinha', true);
    if (tipo === 'gasto' && fd.get('planejar') && fd.get('planejar') !== 'agora') return gravarPlano(f, fd, dados, btn);
    const fx = f.dataset.fixo, dv = f.dataset.divida;
    lembrar('conta', dados.conta_id);
    let novaRenda = null;
    if (tipo === 'renda' && !fd.has('emprestimo')) {
      const c = (fd.get('cat_renda') || '').trim(), rd = c && rendaPorNome(c);
      dados.categoria = c || null; dados.renda_id = rd ? rd.id : null;
      if (c && !rd && fd.has('salvar_renda')) { novaRenda = { id: (f.dataset.rid ||= uid()), nome: c, valor: 0, emoji: CATS_ENT[c] || '💼', frequencia: 'mensal', dia: null, ativa: true, foto: null }; dados.renda_id = novaRenda.id; }
    }
    if (dv && tipo !== (byId(S.dividas, dv)?.direcao === 'receber' ? 'renda' : 'gasto')) return toast('Mantenha o tipo do pagamento desta dívida', true);
    if (tipo === 'gasto' && fd.has('emprestei')) return gravarEmprestei(f, fd, { ...dados, id: (f.dataset.nid ||= uid()) }, btn);
    const dup = S.lanc.some(x => !x.estorno_de && !S.est.has(x.id) && x.tipo === tipo && Number(x.valor) === valor && x.data === dados.data && (x.categoria || '') === (dados.categoria || '') && (x.conta_id || null) === dados.conta_id);
    if (dup && !f.dataset.nid && !await confirmar({ icone: '👯', titulo: 'Parece duplicado', texto: 'Já existe um lançamento igual neste dia. Lançar mesmo assim?', ok: 'Lançar mesmo assim', perigo: false })) return;
    const div = dv && byId(S.dividas, dv);
    if (div && !f.dataset.nid && Number(div.parcelas) === 1 && !dQuit(div) && valor > dRest(div) + 0.005
      && !await confirmar({ icone: '⚠️', titulo: 'Valor maior que o restante', texto: `Faltam ${brl(dRest(div))} nesta dívida. Lançar ${brl(valor)} mesmo assim?`, ok: 'Lançar mesmo assim', perigo: false })) return;
    if (fx) dados.fixo_id = fx; if (dv) dados.divida_id = dv;
    if (f.dataset.ref) dados.vencimento_ref = f.dataset.ref;
    dados.id = (f.dataset.nid ||= uid());
    if (tipo === 'renda' && fd.has('emprestimo')) return gravarEmprestimo(f, fd, dados, btn);
    const mesAtual = hoje().slice(0, 7), lim = Number(S.cfg.meta_mensal), conta = tipo === 'gasto' && !fx && !dv && dados.data.slice(0, 7) === mesAtual, antes = gastoLivre(mesAtual);
    await salvar(btn, async () => {
      if (novaRenda) await db('insert', 'rendas', { data: novaRenda });
      await db('insert', 'lancamentos', { data: dados });
      await AX.subir({ lancamento_id: dados.id }, f); // comprovantes (v1.7)
    }, 'Salvo ✅');
    if (conta && lim > 0 && S.lanc.some(l => l.id === dados.id)) {
      const depois = gastoLivre(mesAtual);
      if (antes <= lim && depois > lim) await aviso('🚨', 'Furo de teto', `Seu gasto livre do mês passou do limite de ${brl(lim)} (agora ${brl(depois)}).`);
      else if (antes < lim * .8 && depois >= lim * .8) toast('Atenção: já são 80% do limite de gasto livre 🟡');
    }
  },
  async lancEdit(f, b) {
    const fd = new FormData(f), l = byId(S.lanc, f.dataset.id), valor = dinheiro(num(fd.get('valor')));
    if (!l || valor <= 0) return toast('Informe um valor maior que zero', true);
    const tipo = fd.get('tipo') || l.tipo, cx = fd.get('caixinha_id') || null;
    if (['aporte', 'resgate'].includes(tipo) && !cx) return toast('Escolha a caixinha', true);
    const fx = fd.get('fixo_id') || null, dv = fd.get('divida_id') || null;
    const dvr = dv && byId(S.dividas, dv)?.direcao === 'receber';
    if ((fx && dv) || (fx && tipo !== 'gasto') || (dv && tipo !== (dvr ? 'renda' : 'gasto'))) return toast('Dívida que devo é paga com gasto; o que me devem é recebido como entrada', true);
    const d = { tipo, valor, data: fd.get('data'), descricao: (fd.get('descricao') || '').trim() || null,
      categoria: (fd.get('categoria') || '').trim() || null, conta_id: fd.get('conta_id') || null,
      caixinha_id: ['aporte', 'resgate'].includes(tipo) ? cx : null, meio_pagamento: fd.get('meio_pagamento') || null };
    if (!l.estorno_de && !S.est.has(l.id)) Object.assign(d, { fixo_id: fx, divida_id: dv,
      renda_id: tipo === 'renda' ? fd.get('renda_id') || null : null, vencimento_ref: fx || dv ? fd.get('vencimento_ref') || null : null });
    if (l.emprestimo_id && tipo !== l.tipo) d.emprestimo_id = null;
    const par = l.estorno_de ? byId(S.lanc, l.estorno_de) : S.lanc.find(x => x.estorno_de === l.id);
    const emp = l.emprestimo_id && tipo === l.tipo && !l.estorno_de ? byId(S.dividas, l.emprestimo_id) : null;
    await salvar(b, async () => {
      await db('update', 'lancamentos', { id: l.id, data: d });
      if (emp && emp.pagas === 0 && emp.parcelas === 1 && Number(emp.valor_total) !== valor) await db('update', 'dividas', { id: emp.id, data: { valor_total: valor, valor_parcela: valor } });
      if (par) await db('update', 'lancamentos', { id: par.id, data: { valor, conta_id: d.conta_id, caixinha_id: d.caixinha_id } });
      await AX.subir({ lancamento_id: l.id }, f);
    }, 'Lançamento atualizado ✅');
  },
  async conferencia(f, b) {
    const c = byId(S.contas, f.dataset.id), fd = new FormData(f);
    if (!c || !String(fd.get('saldo_banco') || '').trim()) return;
    const dif = (centavos(num(fd.get('saldo_banco'))) - centavos(c.saldo)) / 100, rendimento = fd.get('motivo') === 'rendimento';
    if (dif < 0 && rendimento) return toast('Uma diferença negativa precisa ser classificada como ajuste', true);
    if (!await confirmar({ titulo: 'Confirmar conferência?', texto: dif ? `Registrar ${brl(Math.abs(dif))} como ${rendimento ? 'rendimento' : 'ajuste'}?` : 'Os saldos já coincidem.', ok: 'Confirmar', perigo: false })) return;
    await salvar(b, async () => {
      if (dif) await db('insert', 'lancamentos', { data: { tipo: dif > 0 ? 'renda' : 'gasto', valor: Math.abs(dif),
        categoria: rendimento ? 'Rendimento' : 'Ajuste', descricao: rendimento ? 'Rendimento confirmado no banco' : 'Ajuste de saldo (conferência)',
        data: fd.get('data'), conta_id: c.id, id: (f.dataset.nid ||= uid()) } });
      if (fd.has('marcar_conferido') && rendimento) await db('update', 'contas', { id: c.id, data: { cdi_conferido_em: fd.get('data') } });
    }, 'Conferência salva ✅');
  },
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
  teste: (f, b) => { const fd = new FormData(f), inicio = fd.get('inicio'), fim = fd.get('fim'), cancelar = fd.get('cancelar_ate') || null;
    if ((inicio && inicio > fim) || (cancelar && (cancelar > fim || (inicio && cancelar < inicio)))) return toast('Confira as datas do teste', true);
    return item(b, 'testes', f, { nome: fd.get('nome').trim(), emoji: fd.get('emoji') || '🎁', inicio: inicio || null, fim, cancelar_ate: cancelar, valor: num(fd.get('valor')), obs: (fd.get('obs') || '').trim() || null, cancelado: !!fd.get('cancelado'), foto: fotoVal(fd) }, 'Teste salvo ✅'); },
  conta: (f, b) => { const fd = new FormData(f);
    if (fd.get('cdi_conferido_em') && fd.get('cdi_inicio') && fd.get('cdi_conferido_em') < fd.get('cdi_inicio')) return toast('A conferência não pode vir antes do início', true);
    return item(b, 'contas', f, { nome: fd.get('nome').trim(), tipo: fd.get('tipo'), emoji: fd.get('emoji') || '🏦', saldo: num(fd.get('saldo')), foto: fotoVal(fd), ...lerCdi(fd) }, 'Conta salva ✅'); },
  renda: (f, b) => { const fd = new FormData(f); return item(b, 'rendas', f, { nome: fd.get('nome').trim(), valor: num(fd.get('valor')), emoji: fd.get('emoji') || '💼', frequencia: fd.get('frequencia'), dia: fd.get('dia') ? +fd.get('dia') : null, ativa: f.dataset.id ? !!fd.get('ativa') : true, foto: fotoVal(fd) }, 'Renda salva ✅', id => AX.subir({ renda_id: id }, f)); },
  caixa: (f, b) => { const fd = new FormData(f); return item(b, 'caixinhas', f, { nome: fd.get('nome').trim(), pct: Math.min(100, num(fd.get('pct'))), emoji: fd.get('emoji') || '🎯', meta: num(fd.get('meta')), guardado: num(fd.get('guardado')), prazo: fd.get('prazo') || null, intocavel: !!fd.get('intocavel'), reserva: !!fd.get('reserva'), foto: fotoVal(fd), ...lerCdi(fd) }, 'Caixinha salva ✅'); },
  divida: async (f, b) => {
    const fd = new FormData(f), total = dinheiro(num(fd.get('valor_total'))), par = Math.max(1, Math.min(360, +fd.get('parcelas') || 1));
    if (total <= 0 || centavos(total) < par) return toast('Informe um valor válido', true);
    const id = f.dataset.id, direcao = fd.get('direcao') === 'receber' ? 'receber' : 'devo', tipo = fd.get('tipo'), credor = (fd.get('credor') || '').trim().slice(0, 60);
    if (!credor) return toast('Informe a pessoa ou loja', true);
    const data_inicio = fd.get('data_inicio') || null, venc = fd.get('venc') || null;
    if (venc && data_inicio && venc < data_inicio) return toast('O vencimento não pode ser antes da data', true);
    const nome = ((fd.get('nome') || '').trim() || `${(DTIPOS[tipo] || DTIPOS.outro)[1]} · ${credor}`).slice(0, 60);
    const antes = id ? byId(S.dividas, id) : null;
    const dados = { nome, tipo, direcao, credor, emoji: fd.get('emoji') || '💳', valor_total: total, parcelas: par, data_inicio, venc, obs: (fd.get('obs') || '').trim() || null,
      pagas: antes ? Math.min(par, Math.max(0, +fd.get('pagas') || 0)) : 0,
      valor_parcela: antes && Number(antes.parcelas) === par && Number(antes.valor_total) === total ? num(fd.get('valor_parcela')) || +(total / par).toFixed(2) : +(total / par).toFixed(2),
      foto: fotoVal(fd), meio_pagamento: fd.get('meio_pagamento') || null, conta_id: fd.get('conta_id') || null };
    const mover = !id && tipo === 'emprestimo' && fd.has('mover');
    if (mover && !dados.conta_id) return toast('Escolha a conta para movimentar o saldo', true);
    if (mover && mesFechado(data_inicio || hoje())) return toast(AVISO_FECHADO, true);
    if (antes && (antes.direcao || 'devo') !== direcao && S.lanc.some(l => l.divida_id === id || l.emprestimo_id === id))
      return toast('Essa dívida já tem movimentos: não dá para trocar entre "Eu devo" e "Me devem"', true);
    S.divTab = direcao === 'receber' ? 'receber' : 'devo';
    return item(b, 'dividas', f, dados, 'Salvo ✅', async did => {
      await AX.subir({ divida_id: did }, f);
      if (!mover) return;
      const lid = (f.dataset.lid ||= uid());
      await db('insert', 'lancamentos', { data: { id: lid, tipo: direcao === 'receber' ? 'gasto' : 'renda', valor: total, data: data_inicio || hoje(),
        descricao: `${direcao === 'receber' ? 'Emprestei para' : 'Empréstimo de'} ${credor}`.slice(0, 80), categoria: direcao === 'receber' ? 'Empréstimo concedido' : null,
        conta_id: dados.conta_id, meio_pagamento: dados.meio_pagamento, emprestimo_id: did } });
    });
  },
  fixo: (f, b) => { const fd = new FormData(f), ass = fd.get('natureza') === 'assinatura', inicio = fd.get('inicio') || null,
    fim = ass ? fd.get('fim_teste') || null : null, cancelar = fim ? fd.get('cancelar_ate') || null : null, contratado = ass ? fd.get('contratado_em') || null : null;
    if (fd.get('frequencia') === 'anual' && !inicio && !fim) return toast('Informe o primeiro vencimento', true);
    if (inicio && fd.get('dia') && +inicio.slice(8) !== +fd.get('dia')) return toast('O dia da cobrança deve coincidir com o primeiro vencimento', true);
    if (fim && ((contratado && contratado > fim) || (cancelar && (cancelar > fim || (contratado && cancelar < contratado))))) return toast('Confira as datas do teste', true);
    return item(b, 'fixos', f, { nome: fd.get('nome').trim(), valor: num(fd.get('valor')), dia: fd.get('dia') ? Math.min(31, Math.max(1, +fd.get('dia'))) : null,
      categoria: (fd.get('categoria') || '').trim() || (ass ? 'Assinaturas' : 'Contas fixas'), emoji: fd.get('emoji') || '🧾', ativo: !!fd.get('ativo'), foto: fotoVal(fd),
      natureza: ass ? 'assinatura' : 'conta', inicio, frequencia: fd.get('frequencia') === 'anual' ? 'anual' : 'mensal', fim_teste: fim, cancelar_ate: cancelar,
      contratado_em: contratado, meio_pagamento: fd.get('meio_pagamento') || null, conta_id: fd.get('conta_id') || null }, 'Recorrência salva ✅'); },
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
  const lanc = t.closest('form[data-f=lanc]');
  if (lanc && ['planejar', 'ja_pago', 'tem_teste', 'emprestimo', 'emprestei'].includes(t.name)) ajustarPlano(lanc);
  const fixo = t.closest('form[data-f=fixo]');
  if (fixo && t.name === 'natureza') { ajustarFixo(fixo); previewMarca(fixo); }
  if (t.name === 'cdi_fonte') ajustarCdi(t.closest('form'));
  if (t.dataset && t.dataset.foto) {
    const f = t.closest('form'), p = f.querySelector('#prev'), antes = p.innerHTML, file = t.files[0]; if (!file) return;
    p.innerHTML = '<span class="spin"></span>';
    try { const u = await fotoParaDataUrl(file, t.dataset.foto); f.elements.foto.value = u; p.innerHTML = `<img src="${u}" alt="">`; f.querySelector('#rmf').classList.remove('hide'); }
    catch (x) { p.innerHTML = antes; toast(x.message, true); }
    t.value = '';
  }
});
document.addEventListener('input', e => { // força da nova senha (Minha conta)
  if (!e.target || e.target.name !== 'nova') return;
  const f = e.target.closest('form'), v = e.target.value, bar = f && f.querySelector('.ac-f i'), tx = f && f.querySelector('#acForca'); if (!bar || !tx) return;
  let p = 0; if (v.length >= 8) p++; if (v.length >= 12) p++; if (/[a-z]/.test(v) && /[A-Z]/.test(v)) p++; if (/\d/.test(v)) p++; if (/[^\w\s]/.test(v)) p++;
  const n = v ? Math.max(1, Math.min(4, v.length < 8 ? 1 : p - 1)) : 0;
  bar.dataset.n = n; bar.style.transform = `scaleX(${n / 4})`; tx.textContent = ['Mínimo de 8 caracteres', '🔴 Fraca: use 8 ou mais caracteres', '🟠 Razoável: misture letras e números', '🟡 Boa', '🟢 Forte'][n];
});
document.addEventListener('input', e => { // parcela sugerida = total ÷ parcelas
  const f = e.target.closest && e.target.closest('form[data-f=divida]'); if (!f) return;
  if (e.target.name === 'valor_parcela') f.dataset.man = '1';
  if (f.elements.valor_parcela && !f.dataset.man && (e.target.name === 'valor_total' || e.target.name === 'parcelas')) { const t = num(f.elements.valor_total.value), p = Math.max(1, +f.elements.parcelas.value || 1); f.elements.valor_parcela.value = t ? (t / p).toFixed(2).replace('.', ',') : ''; }
});

document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('form[data-f]'); if (!f) return;
  if (e.target.name === 'nome' && f.dataset.marca !== undefined) previewMarca(f);
  if (f.dataset.f === 'conferencia') mostrarDiferenca(f);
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
  document.documentElement.classList.toggle('adm', r === 'admin');
  v.className = anim ? 'anim' : '';
  v.innerHTML = S.pronto ? (V[r] || V.home)() : skeleton();
  prepararMoedas(v);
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
