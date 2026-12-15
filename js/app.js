import { entrar, temSessao, db, sair } from './api.js';
import { $, esc, brl, num, hoje, mesLabel, mesCurto, addMes, diaLabel, CATS, PAL, toast, sheet, closeSheet, confirmar, donut, barras, contar, fotoParaDataUrl } from './ui.js';

const DEF = { nome: 'Gustavo', foto: null, cdi_anual: 14, meta_mensal: 0, tema: 'escuro' };
const S = { pronto: false, cfg: { ...DEF }, rendas: [], contas: [], caixinhas: [], lanc: [], mes: hoje().slice(0, 7), filtro: 'tudo' };
const TIPOS = { conta: ['🏦', 'Conta bancária'], investimento: ['📈', 'Investimento'], carteira: ['👛', 'Dinheiro na carteira'], poupanca: ['🐷', 'Poupança'], cofrinho: ['🪙', 'Cofrinho'] };
const FREQ = { mensal: 'por mês', semanal: 'por semana', unica: 'uma vez' };
const BANCOS = ['💜 Nubank', '🧡 Inter', '🟠 Itaú', '🔴 Bradesco', '💙 Caixa', '💛 Banco do Brasil', '🟢 PicPay', '⚫ C6'];
const RENDAS = ['🏭 SENAI', '🎓 Pé de meia', '💼 Salário', '💻 Freela', '🎁 Mesada'];
const ROTAS = [['home', '🏠', 'Início'], ['extrato', '🧾', 'Extrato'], ['contas', '🏦', 'Contas'], ['rendas', '💰', 'Rendas'], ['caixinhas', '🎯', 'Caixinhas'], ['relatorios', '📊', 'Relatórios'], ['ajustes', '⚙️', 'Ajustes']];
const SUB = ['mais', 'rendas', 'caixinhas', 'relatorios', 'ajustes'];

/* ---------- dados ---------- */
const sum = (a, f) => a.reduce((s, x) => s + Number(f(x) || 0), 0);
const arm = () => (sessionStorage.getItem('gvc.session') ? sessionStorage : localStorage);
const doMes = m => S.lanc.filter(l => l.data.startsWith(m));
const resumo = m => { const L = doMes(m), t = k => sum(L.filter(l => l.tipo === k), l => l.valor); return { ent: t('renda'), sai: t('gasto'), apo: t('aporte') }; };
const patrimonio = () => sum(S.contas, c => c.saldo) + sum(S.caixinhas, c => c.guardado);
const rendMes = c => Number(c.saldo) * (Math.pow(1 + (S.cfg.cdi_anual / 100) * (c.cdi_pct / 100), 1 / 12) - 1);
const porCat = m => { const o = {}; doMes(m).filter(l => l.tipo === 'gasto').forEach(l => { const k = l.categoria || 'Outros'; o[k] = (o[k] || 0) + Number(l.valor); }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
const emojiCat = k => CATS[k] || '🏷️';
const byId = (arr, id) => arr.find(x => x.id === id);
const mensalDe = r => (!r.ativa ? 0 : r.frequencia === 'mensal' ? Number(r.valor) : r.frequencia === 'semanal' ? Number(r.valor) * 4.345 : 0);
const primeiro = n => (!n || n === 'GVC Capital' ? 'Gustavo' : String(n).split(' ')[0]);
const saud = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const img = (f, fb) => (f && String(f).startsWith('data:image/') ? `<img src="${esc(f)}" alt="">` : fb);

async function carregar() {
  const d = await db('all');
  Object.assign(S, { pronto: true, cfg: { ...DEF, ...(d.config || {}) }, rendas: d.rendas, contas: d.contas, caixinhas: d.caixinhas, lanc: d.lancamentos });
  try { arm().setItem('gvc.cache', JSON.stringify({ cfg: S.cfg, rendas: S.rendas, contas: S.contas, caixinhas: S.caixinhas, lanc: S.lanc })); } catch { /* cheio */ }
  tema();
}
function tema() {
  const t = S.cfg.tema === 'claro' ? 'claro' : 'escuro';
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').content = t === 'claro' ? '#eef1f8' : '#101c33';
}
function falha(e) {
  if (e.status === 401) return sair();
  toast(e instanceof TypeError ? 'Sem conexão com a internet' : (e.message || 'Algo deu errado'), true);
}
async function salvar(btn, fn, msg) {
  if (btn) btn.disabled = true;
  try { await fn(); await carregar(); closeSheet(); view(); toast(msg); } catch (e) { falha(e); } finally { if (btn) btn.disabled = false; }
}

/* ---------- peças ---------- */
const navMes = () => `<div class="mes"><button class="ib" data-a="mes" data-d="-1" aria-label="Mês anterior">‹</button><b>${mesLabel(S.mes)}</b><button class="ib" data-a="mes" data-d="1" aria-label="Próximo mês">›</button></div>`;
const vazio = (e, t, b) => `<div class="vazio"><b>${e}</b>${t}${b || ''}</div>`;
const topo = (titulo, sub, back) => `<div class="top">${back ? '<a class="ib vm" href="#/mais" style="display:grid;place-items:center;text-decoration:none" aria-label="Voltar">‹</a>' : ''}<div class="sp"><h1>${titulo}</h1>${sub ? `<small>${sub}</small>` : ''}</div><button class="ib" data-a="tema" aria-label="Trocar tema">${S.cfg.tema === 'claro' ? '🌙' : '☀️'}</button></div>`;
const campo = (rot, inp) => `<label class="field"><span>${rot}</span>${inp}</label>`;
const chips = (lista, a) => `<div class="chips">${lista.map(x => `<button type="button" class="chip" data-a="${a}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
const itemL = l => {
  const c = byId(S.contas, l.conta_id), cx = byId(S.caixinhas, l.caixinha_id), rd = byId(S.rendas, l.renda_id);
  const e = l.tipo === 'gasto' ? emojiCat(l.categoria) : l.tipo === 'renda' ? (rd ? rd.emoji : '💰') : (cx ? cx.emoji : '🎯');
  const sinal = l.tipo === 'renda' ? '+' : l.tipo === 'gasto' ? '−' : '→';
  const cor = l.tipo === 'renda' ? 'pos' : l.tipo === 'gasto' ? 'neg' : 'mut';
  const sub = [l.tipo === 'aporte' ? (cx ? cx.nome : 'Caixinha') : l.categoria, c ? c.nome : ''].filter(Boolean).join(' · ');
  return `<button class="li" data-a="editL" data-id="${l.id}"><span class="ic">${e}</span><span class="sp"><div class="t">${esc(l.descricao || l.categoria || 'Lançamento')}</div><div class="d">${esc(sub)}</div></span><span class="val ${cor}">${sinal} ${brl(l.valor)}</span></button>`;
};

/* ---------- telas ---------- */
const V = {};
V.home = () => {
  if (!S.pronto) return '<div class="grid"><div class="skel"></div><div class="skel"></div></div>';
  const r = resumo(S.mes), pat = patrimonio(), rend = sum(S.contas, rendMes), cats = porCat(S.mes), tot = sum(cats, c => c[1]), lim = Number(S.cfg.meta_mensal), ult = S.lanc.slice(0, 5);
  const novo = !S.contas.length && !S.lanc.length;
  return `<div class="seq">
  <div class="top" style="--i:0"><span class="av">${img(S.cfg.foto, '😎')}</span><div class="sp"><h1>${saud()}, ${esc(primeiro(S.cfg.nome))}!</h1><small>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</small></div><button class="ib" data-a="tema" aria-label="Trocar tema">${S.cfg.tema === 'claro' ? '🌙' : '☀️'}</button></div>
  <div class="grid dash">
   <div class="hero c8" style="--i:1"><small>Patrimônio total</small><div class="big num" data-conta="${pat}">${brl(0)}</div><span class="badge">📈 rendendo ~${brl(rend)} por mês</span></div>
   <div class="card c4" style="--i:2"><div class="stats"><div class="stat"><small class="mut">Entrou</small><div class="v pos">${brl(r.ent)}</div></div><div class="stat"><small class="mut">Saiu</small><div class="v neg">${brl(r.sai)}</div></div></div>
    <div style="margin-top:14px"><div class="row"><small class="mut sp">${lim > 0 ? 'Limite de gastos' : 'Sobrou no mês'}</small><b class="num">${lim > 0 ? brl(Math.max(0, lim - r.sai)) + ' livres' : brl(r.ent - r.sai - r.apo)}</b></div>
    ${lim > 0 ? `<div class="bar ${r.sai > lim * .9 ? 'red' : ''}" style="margin-top:8px"><i data-w="${Math.min(100, r.sai / lim * 100)}"></i></div>` : ''}</div></div>
   ${novo ? `<div class="card c12" style="--i:3"><h2>Comece por aqui 🚀</h2><div class="passo"><b>🏦</b><span class="sp">Cadastre uma conta ou investimento</span><button class="btn sm sec" data-a="novaConta">Adicionar</button></div><div class="passo"><b>💰</b><span class="sp">Cadastre uma fonte de renda</span><button class="btn sm sec" data-a="novaRenda">Adicionar</button></div><div class="passo"><b>💸</b><span class="sp">Anote seu primeiro gasto</span><button class="btn sm" data-a="novo" data-t="gasto">Anotar</button></div></div>` : `
   <div class="card c6" style="--i:3"><div class="row"><h2 class="sp">Gastos por categoria</h2></div>${navMes()}
    ${cats.length ? `<div class="row">${donut(cats.map(c => ({ v: c[1] })))}<div class="leg">${cats.slice(0, 5).map((c, i) => `<div><i style="background:${PAL[i]}"></i><span>${emojiCat(c[0])} ${esc(c[0])}</span><b>${Math.round(c[1] / tot * 100)}%</b></div>`).join('')}</div></div>` : vazio('🫙', 'Nenhum gasto neste mês.')}</div>
   <div class="card c6" style="--i:4"><h2>Caixinhas</h2>${S.caixinhas.length ? `<div class="grid">${S.caixinhas.slice(0, 4).map(cx => { const p = cx.meta > 0 ? Math.min(100, cx.guardado / cx.meta * 100) : 0; return `<div><div class="row"><span>${esc(cx.emoji)} ${esc(cx.nome)}</span><span class="sp"></span><b class="num">${brl(cx.guardado)}</b></div><div class="bar" style="margin-top:6px"><i data-w="${p}"></i></div></div>`; }).join('')}</div>` : vazio('🎯', 'Separe dinheiro para seus objetivos.', '<br><a class="btn sm sec" style="display:inline-block;margin-top:10px;text-decoration:none" href="#/caixinhas">Criar caixinha</a>')}</div>
   <div class="card c12" style="--i:5"><div class="row"><h2 class="sp">Últimos lançamentos</h2><a href="#/extrato" class="mut" style="text-decoration:none">ver tudo</a></div>${ult.length ? ult.map(itemL).join('') : vazio('📝', 'Toque no + para anotar.')}</div>`}
  </div></div>`;
};

V.extrato = () => {
  const L = doMes(S.mes).filter(l => S.filtro === 'tudo' || l.tipo === S.filtro), g = {};
  L.forEach(l => (g[l.data] = g[l.data] || []).push(l));
  const f = [['tudo', 'Tudo'], ['gasto', '💸 Gastos'], ['renda', '💰 Entradas'], ['aporte', '🎯 Guardados']];
  return `${topo('Extrato', `${L.length} lançamentos`)}${navMes()}<div class="chips">${f.map(x => `<button class="chip ${S.filtro === x[0] ? 'on' : ''}" data-a="filtro" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>
  <div class="card">${Object.keys(g).length ? Object.keys(g).sort().reverse().map(d => `<div class="dia">${diaLabel(d)}</div>${g[d].map(itemL).join('')}`).join('') : vazio('🧾', 'Nada por aqui neste mês.')}</div>`;
};

V.contas = () => {
  const rend = sum(S.contas, rendMes);
  return `${topo('Contas e investimentos', `${brl(sum(S.contas, c => c.saldo))} · rende ~${brl(rend)}/mês`)}<div class="lista2">
  ${S.contas.map(c => `<button class="card li" style="padding:16px" data-a="editConta" data-id="${c.id}"><span class="ic">${esc(c.emoji)}</span><span class="sp"><div class="t">${esc(c.nome)}</div><div class="d">${TIPOS[c.tipo][1]}${c.cdi_pct > 0 ? ` · ${Number(c.cdi_pct)}% do CDI ≈ ${brl(rendMes(c))}/mês` : ''}</div></span><span class="val">${brl(c.saldo)}</span></button>`).join('')}</div>
  ${S.contas.length ? '' : `<div class="card">${vazio('🏦', 'Cadastre os lugares onde seu dinheiro fica.')}</div>`}<button class="btn" style="margin-top:16px" data-a="novaConta">＋ Nova conta ou investimento</button>
  <p class="hint" style="margin-top:10px">O rendimento é uma estimativa bruta (sem imposto) usando o CDI definido nos Ajustes.</p>`;
};

V.rendas = () => {
  const m = sum(S.rendas, mensalDe);
  return `${topo('Rendas', `Previsão de ${brl(m)} por mês`, 1)}<div class="lista2">
  ${S.rendas.map(r => `<div class="card"><button class="li" data-a="editRenda" data-id="${r.id}" style="padding-top:0"><span class="ic">${img(r.foto, esc(r.emoji))}</span><span class="sp"><div class="t">${esc(r.nome)}${r.ativa ? '' : ' (pausada)'}</div><div class="d">${brl(r.valor)} ${FREQ[r.frequencia]}${r.dia ? ` · dia ${r.dia}` : ''}</div></span></button><button class="btn sm sec" data-a="receber" data-id="${r.id}">✅ Recebi agora</button></div>`).join('')}</div>
  ${S.rendas.length ? '' : `<div class="card">${vazio('💰', 'Cadastre SENAI, Pé de meia, salário…')}</div>`}<button class="btn" style="margin-top:16px" data-a="novaRenda">＋ Nova renda</button>`;
};

V.caixinhas = () => {
  const ent = resumo(S.mes).ent, pcts = sum(S.caixinhas, c => c.pct);
  return `${topo('Caixinhas', 'Separe sua renda por objetivo', 1)}
  ${S.caixinhas.length ? `<div class="card" style="margin-bottom:14px"><small class="mut">Da renda de ${mesLabel(S.mes)} (${brl(ent)}), ${Math.round(pcts)}% está separado</small></div>` : ''}<div class="lista2">
  ${S.caixinhas.map(c => { const p = c.meta > 0 ? Math.min(100, c.guardado / c.meta * 100) : 0, sug = ent * c.pct / 100; return `<div class="card"><button class="li" style="padding-top:0" data-a="editCaixa" data-id="${c.id}"><span class="ic">${esc(c.emoji)}</span><span class="sp"><div class="t">${esc(c.nome)}</div><div class="d">${Number(c.pct)}% da renda${c.meta > 0 ? ` · meta ${brl(c.meta)}` : ''}</div></span><span class="val">${brl(c.guardado)}</span></button>${c.meta > 0 ? `<div class="bar"><i data-w="${p}"></i></div>` : ''}<button class="btn sm sec" style="margin-top:12px" data-a="guardar" data-id="${c.id}" data-v="${sug.toFixed(2)}">🎯 Guardar${sug > 0 ? ' ' + brl(sug) : ''}</button></div>`; }).join('')}</div>
  ${S.caixinhas.length ? '' : `<div class="card">${vazio('🎯', 'Ex.: Pé de meia 30%, Moto 20%, Lazer 10%.')}</div>`}<button class="btn" style="margin-top:16px" data-a="novaCaixa">＋ Nova caixinha</button>`;
};

V.relatorios = () => {
  const r = resumo(S.mes), cats = porCat(S.mes), tot = sum(cats, c => c[1]), ms = [];
  for (let i = 5; i >= 0; i--) { const m = addMes(S.mes, -i), x = resumo(m); ms.push({ l: mesCurto(m), a: x.ent, b: x.sai }); }
  return `${topo('Relatórios', 'Para onde o dinheiro vai', 1)}${navMes()}<div class="grid dash">
  <div class="card c12"><div class="stats" style="grid-template-columns:repeat(3,1fr)"><div class="stat"><small class="mut">Entradas</small><div class="v pos">${brl(r.ent)}</div></div><div class="stat"><small class="mut">Gastos</small><div class="v neg">${brl(r.sai)}</div></div><div class="stat"><small class="mut">Guardado</small><div class="v">${brl(r.apo)}</div></div></div></div>
  <div class="card c6"><h2>Por categoria</h2>${cats.length ? `<div class="row">${donut(cats.map(c => ({ v: c[1] })))}<div class="leg">${cats.map((c, i) => `<div><i style="background:${PAL[i % PAL.length]}"></i><span>${emojiCat(c[0])} ${esc(c[0])}</span><b>${brl(c[1])}</b></div>`).join('')}</div></div>` : vazio('🫙', 'Sem gastos neste mês.')}</div>
  <div class="card c6"><h2>Últimos 6 meses</h2>${barras(ms)}<p class="hint">🟩 entradas · 🟧 gastos</p></div>
  <div class="card c12"><h2>Planilhas 📥</h2><p class="hint" style="margin-bottom:12px">Gera o arquivo na hora, com todos os seus lançamentos, contas, rendas e caixinhas.</p><div class="row2"><button class="btn" data-a="xlsx">Excel (.xlsx)</button><button class="btn sec" data-a="csv">CSV</button></div></div></div>`;
};

V.ajustes = () => `${topo('Ajustes', 'Tudo aqui é seu', 1)}<div class="grid dash">
  <form class="card c6 grid" data-f="cfg"><h2>Perfil 😎</h2>
   <div class="pic"><span class="av" id="prev">${img(S.cfg.foto, '😎')}</span><input type="file" accept="image/*" data-foto="cfg"><input type="hidden" name="foto" value="${S.cfg.foto ? esc(S.cfg.foto) : ''}"></div>
   ${campo('Seu nome', `<input name="nome" maxlength="40" value="${esc(S.cfg.nome || '')}">`)}
   ${campo('CDI anual (%)', `<input name="cdi_anual" inputmode="decimal" value="${String(S.cfg.cdi_anual).replace('.', ',')}">`)}
   ${campo('Limite de gastos por mês (R$, opcional)', `<input name="meta_mensal" inputmode="decimal" value="${Number(S.cfg.meta_mensal) ? String(S.cfg.meta_mensal).replace('.', ',') : ''}" placeholder="0,00">`)}
   <p class="hint">Mude o CDI quando a taxa mudar: ele calcula o rendimento estimado das suas contas.</p><button class="btn">Salvar ajustes</button></form>
  <div class="card c6 grid"><h2>Segurança 🔒</h2>
   <button class="btn sec" data-a="tema">${S.cfg.tema === 'claro' ? '🌙 Usar tema escuro' : '☀️ Usar tema claro'}</button>
   ${deferred ? '<button class="btn sec" data-a="instalar">📲 Instalar no celular/PC</button>' : ''}
   <button class="btn sec" data-a="sair">🚪 Sair e limpar este aparelho</button>
   <button class="btn sec" data-a="sairTodos">📵 Sair de todos os aparelhos</button>
   <button class="btn perigo" data-a="wipe">🗑️ Apagar todos os meus dados</button>
   <p class="hint">“Sair e limpar” remove sua conta, sessão e cache deste aparelho por completo. Use em computador de outra pessoa.</p></div></div>`;

V.mais = () => `${topo('Mais', 'Tudo do GVC Capital')}<div class="mais">${ROTAS.slice(3).map(r => `<a class="card" href="#/${r[0]}"><span class="ic">${r[1]}</span><b>${r[2]}</b></a>`).join('')}</div>`;

/* ---------- formulários ---------- */
function abrirL(tipo = 'gasto', p = {}, l = null) {
  const v = l || p, t = l ? l.tipo : tipo;
  const op = (arr, sel, rot) => `<option value="">${rot}</option>${arr.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.emoji || '')} ${esc(x.nome)}</option>`).join('')}`;
  sheet(l ? 'Editar lançamento' : 'Novo lançamento', `<form data-f="lanc" data-id="${l ? l.id : ''}">
  <div class="seg">${[['gasto', '💸 Gasto'], ['renda', '💰 Entrada'], ['aporte', '🎯 Guardar']].map(x => `<label><input type="radio" name="tipo" value="${x[0]}" ${t === x[0] ? 'checked' : ''}>${x[1]}</label>`).join('')}</div>
  <div class="valor"><span>R$</span><input name="valor" inputmode="decimal" placeholder="0,00" autocomplete="off" required value="${v.valor ? String(v.valor).replace('.', ',') : ''}"></div>
  <div data-t="gasto" class="grid">${chips(Object.keys(CATS).map(k => `${CATS[k]} ${k}`), 'cat')}${campo('Categoria', `<input name="categoria" maxlength="40" placeholder="ou digite outra" value="${esc(l && l.tipo === 'gasto' ? l.categoria : '')}">`)}</div>
  <div data-t="renda">${campo('De onde veio?', `<select name="renda_id">${op(S.rendas, v.renda_id, '— outra —')}</select>`)}</div>
  <div data-t="aporte">${campo('Qual caixinha?', `<select name="caixinha_id">${op(S.caixinhas, v.caixinha_id, '— escolha —')}</select>`)}${S.caixinhas.length ? '' : '<p class="hint">Crie uma caixinha primeiro (menu Caixinhas).</p>'}</div>
  ${campo('Conta (opcional)', `<select name="conta_id">${op(S.contas, v.conta_id, '— sem conta —')}</select>`)}
  ${campo('Descrição', `<input name="descricao" maxlength="120" placeholder="Ex.: lanche, jogo, mesada…" value="${esc(v.descricao || '')}">`)}
  ${campo('Data', `<input type="date" name="data" value="${v.data || hoje()}" required>`)}
  <button class="btn">${l ? 'Salvar alterações' : 'Salvar'}</button>${l ? `<button type="button" class="btn perigo" data-a="delL" data-id="${l.id}">Excluir lançamento</button>` : ''}</form>`);
  syncTipo($('#sheet form'));
}
const fld = (f, n) => f.querySelector(`[name=${n}]`);
function syncTipo(f) { const t = f.querySelector('input[name=tipo]:checked').value; f.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('hide', !b.dataset.t.split(',').includes(t))); }

function abrirConta(c) {
  sheet(c ? 'Editar conta' : 'Nova conta', `<form data-f="conta" data-id="${c ? c.id : ''}">${chips(BANCOS, 'preConta')}
  ${campo('Nome', `<input name="nome" maxlength="60" required value="${esc(c ? c.nome : '')}">`)}
  <div class="row2">${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(c ? c.emoji : '🏦')}">`)}${campo('Tipo', `<select name="tipo">${Object.entries(TIPOS).map(([k, x]) => `<option value="${k}" ${c && c.tipo === k ? 'selected' : ''}>${x[0]} ${x[1]}</option>`).join('')}</select>`)}</div>
  <div class="row2">${campo('Saldo (R$)', `<input name="saldo" inputmode="decimal" value="${c ? String(c.saldo).replace('.', ',') : ''}" placeholder="0,00">`)}${campo('% do CDI', `<input name="cdi_pct" inputmode="decimal" value="${c ? String(c.cdi_pct).replace('.', ',') : ''}" placeholder="100">`)}</div>
  <p class="hint">100% do CDI = rende o mesmo que o CDI. Deixe vazio se a conta não rende.</p>
  <button class="btn">Salvar</button>${c ? `<button type="button" class="btn perigo" data-a="delConta" data-id="${c.id}">Excluir conta</button>` : ''}</form>`);
}
function abrirRenda(r) {
  sheet(r ? 'Editar renda' : 'Nova renda', `<form data-f="renda" data-id="${r ? r.id : ''}">${chips(RENDAS, 'preRenda')}
  ${campo('Nome', `<input name="nome" maxlength="60" required value="${esc(r ? r.nome : '')}">`)}
  <div class="pic"><span class="av" id="prev">${img(r && r.foto, esc(r ? r.emoji : '💼'))}</span><input type="file" accept="image/*" data-foto="renda"><input type="hidden" name="foto" value="${r && r.foto ? esc(r.foto) : ''}"></div>
  <div class="row2">${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(r ? r.emoji : '💼')}">`)}${campo('Valor (R$)', `<input name="valor" inputmode="decimal" required value="${r ? String(r.valor).replace('.', ',') : ''}">`)}</div>
  <div class="row2">${campo('Frequência', `<select name="frequencia">${Object.entries(FREQ).map(([k, x]) => `<option value="${k}" ${r && r.frequencia === k ? 'selected' : ''}>${x}</option>`).join('')}</select>`)}${campo('Dia do recebimento', `<input name="dia" type="number" min="1" max="31" value="${r && r.dia ? r.dia : ''}">`)}</div>
  <label class="chk"><input type="checkbox" name="ativa" ${!r || r.ativa ? 'checked' : ''}> Renda ativa</label>
  <button class="btn">Salvar</button>${r ? `<button type="button" class="btn perigo" data-a="delRenda" data-id="${r.id}">Excluir renda</button>` : ''}</form>`);
}
function abrirCaixa(c) {
  sheet(c ? 'Editar caixinha' : 'Nova caixinha', `<form data-f="caixa" data-id="${c ? c.id : ''}">
  ${campo('Nome', `<input name="nome" maxlength="60" required placeholder="Ex.: Pé de meia, Moto, Viagem" value="${esc(c ? c.nome : '')}">`)}
  <div class="row2">${campo('Emoji', `<input name="emoji" maxlength="4" value="${esc(c ? c.emoji : '🎯')}">`)}${campo('% da renda', `<input name="pct" inputmode="decimal" value="${c ? String(c.pct).replace('.', ',') : ''}" placeholder="20">`)}</div>
  <div class="row2">${campo('Meta (R$)', `<input name="meta" inputmode="decimal" value="${c && c.meta ? String(c.meta).replace('.', ',') : ''}" placeholder="0,00">`)}${campo('Já guardado (R$)', `<input name="guardado" inputmode="decimal" value="${c ? String(c.guardado).replace('.', ',') : ''}" placeholder="0,00">`)}</div>
  <button class="btn">Salvar</button>${c ? `<button type="button" class="btn perigo" data-a="delCaixa" data-id="${c.id}">Excluir caixinha</button>` : ''}</form>`);
}

/* ---------- ações ---------- */
let deferred = null;
const apagar = (tabela, id, msg, conf) => async () => { if (!(await confirmar({ titulo: 'Excluir?', texto: conf, ok: 'Excluir' }))) return; salvar(null, () => db('delete', tabela, { id }), msg); };
const A = {
  close: () => closeSheet(),
  tema: async () => { S.cfg.tema = S.cfg.tema === 'claro' ? 'escuro' : 'claro'; tema(); shell(); view(); try { await db('upsert', 'config', { data: { tema: S.cfg.tema } }); } catch (e) { falha(e); } },
  mes: el => { S.mes = addMes(S.mes, +el.dataset.d); view(); },
  filtro: el => { S.filtro = el.dataset.v; view(); },
  novo: el => abrirL(el.dataset.t || 'gasto'),
  editL: el => abrirL('gasto', {}, byId(S.lanc, el.dataset.id)),
  delL: apagarL, novaConta: () => abrirConta(), editConta: el => abrirConta(byId(S.contas, el.dataset.id)),
  novaRenda: () => abrirRenda(), editRenda: el => abrirRenda(byId(S.rendas, el.dataset.id)),
  novaCaixa: () => abrirCaixa(), editCaixa: el => abrirCaixa(byId(S.caixinhas, el.dataset.id)),
  receber: el => { const r = byId(S.rendas, el.dataset.id); abrirL('renda', { valor: r.valor, renda_id: r.id, descricao: r.nome }); },
  guardar: el => { const c = byId(S.caixinhas, el.dataset.id); abrirL('aporte', { valor: +el.dataset.v || '', caixinha_id: c.id, descricao: c.nome }); },
  cat: el => { const f = el.closest('form'); fld(f, 'categoria').value = el.dataset.v.replace(/^\S+\s/, ''); el.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === el)); },
  preConta: el => { const f = el.closest('form'), [e, ...n] = el.dataset.v.split(' '); fld(f, 'emoji').value = e; fld(f, 'nome').value = n.join(' '); },
  preRenda: el => { const f = el.closest('form'), [e, ...n] = el.dataset.v.split(' '); fld(f, 'emoji').value = e; fld(f, 'nome').value = n.join(' '); },
  eye: el => { const i = el.parentNode.querySelector('input'); const m = i.type === 'password'; i.type = m ? 'text' : 'password'; el.textContent = m ? '🙈' : '👁️'; el.setAttribute('aria-label', m ? 'Ocultar senha' : 'Mostrar senha'); },
  instalar: async () => { if (deferred) { deferred.prompt(); deferred = null; } },
  sair: async () => { if (await confirmar({ titulo: 'Sair e limpar?', texto: 'Remove sua conta, sessão e dados salvos deste aparelho. Seus dados continuam seguros no banco.', ok: 'Sair e limpar' })) sair(false); },
  sairTodos: async () => { if (await confirmar({ titulo: 'Sair de todos os aparelhos?', texto: 'Encerra sua sessão em todos os lugares onde você entrou e limpa este aparelho.', ok: 'Sair de todos' })) sair(true); },
  wipe: async () => { if (await confirmar({ titulo: 'Apagar tudo?', texto: 'Remove rendas, contas, caixinhas, lançamentos e ajustes. Não dá para desfazer.', ok: 'Apagar tudo', palavra: 'EXCLUIR' })) salvar(null, () => db('wipe'), 'Tudo apagado'); },
  delConta: el => apagar('contas', el.dataset.id, 'Conta excluída', 'Os lançamentos continuam, mas ficam sem conta.')(),
  delRenda: el => apagar('rendas', el.dataset.id, 'Renda excluída', 'Os lançamentos continuam no extrato.')(),
  delCaixa: el => apagar('caixinhas', el.dataset.id, 'Caixinha excluída', 'O valor guardado nela será perdido do total.')(),
  xlsx: () => exportar('xlsx'), csv: () => exportar('csv')
};
function apagarL(el) { return apagar('lancamentos', el.dataset.id, 'Lançamento excluído', 'O saldo da conta e da caixinha será corrigido.')(); }

const F = {
  lanc: (fd, f, b) => {
    const tipo = fd.get('tipo'), valor = num(fd.get('valor'));
    if (valor <= 0) return toast('Informe um valor', true);
    if (tipo === 'aporte' && !fd.get('caixinha_id')) return toast('Escolha a caixinha', true);
    const rd = byId(S.rendas, fd.get('renda_id'));
    const data = { tipo, valor, categoria: tipo === 'gasto' ? (String(fd.get('categoria')).trim() || 'Outros') : tipo === 'renda' ? (rd ? rd.nome : 'Renda') : 'Caixinha',
      descricao: String(fd.get('descricao')).trim() || null, data: fd.get('data') || hoje(), conta_id: fd.get('conta_id') || null,
      renda_id: tipo === 'renda' ? fd.get('renda_id') || null : null, caixinha_id: tipo === 'aporte' ? fd.get('caixinha_id') || null : null };
    salvar(b, () => (f.dataset.id ? db('update', 'lancamentos', { id: f.dataset.id, data }) : db('insert', 'lancamentos', { data })), 'Salvo ✅');
  },
  conta: (fd, f, b) => salvar(b, () => { const data = { nome: String(fd.get('nome')).trim(), emoji: fd.get('emoji') || TIPOS[fd.get('tipo')][0], tipo: fd.get('tipo'), saldo: num(fd.get('saldo')), cdi_pct: Math.max(0, num(fd.get('cdi_pct'))) }; return f.dataset.id ? db('update', 'contas', { id: f.dataset.id, data }) : db('insert', 'contas', { data }); }, 'Conta salva ✅'),
  renda: (fd, f, b) => salvar(b, () => { const data = { nome: String(fd.get('nome')).trim(), emoji: fd.get('emoji') || '💼', foto: fd.get('foto') || null, valor: Math.max(0, num(fd.get('valor'))), frequencia: fd.get('frequencia'), dia: fd.get('dia') ? Math.min(31, Math.max(1, +fd.get('dia'))) : null, ativa: fd.get('ativa') === 'on' }; return f.dataset.id ? db('update', 'rendas', { id: f.dataset.id, data }) : db('insert', 'rendas', { data }); }, 'Renda salva ✅'),
  caixa: (fd, f, b) => salvar(b, () => { const data = { nome: String(fd.get('nome')).trim(), emoji: fd.get('emoji') || '🎯', pct: Math.min(100, Math.max(0, num(fd.get('pct')))), meta: Math.max(0, num(fd.get('meta'))), guardado: num(fd.get('guardado')) }; return f.dataset.id ? db('update', 'caixinhas', { id: f.dataset.id, data }) : db('insert', 'caixinhas', { data }); }, 'Caixinha salva ✅'),
  cfg: (fd, f, b) => salvar(b, () => db('upsert', 'config', { data: { nome: String(fd.get('nome')).trim() || 'Gustavo', foto: fd.get('foto') || null, cdi_anual: Math.min(100, Math.max(0, num(fd.get('cdi_anual')))), meta_mensal: Math.max(0, num(fd.get('meta_mensal'))) } }), 'Ajustes salvos ✅')
};

/* ---------- planilhas ---------- */
async function exportar(fmt) {
  const nomeConta = id => (byId(S.contas, id) || {}).nome || '', tl = { renda: 'Entrada', gasto: 'Gasto', aporte: 'Guardado' };
  const lanc = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Valor (R$)', 'Conta', 'Caixinha']].concat([...S.lanc].reverse().map(l => [l.data.split('-').reverse().join('/'), tl[l.tipo], l.categoria || '', l.descricao || '', Number(l.valor) * (l.tipo === 'renda' ? 1 : -1), nomeConta(l.conta_id), (byId(S.caixinhas, l.caixinha_id) || {}).nome || '']));
  const meses = [...new Set(S.lanc.map(l => l.data.slice(0, 7)))].sort(), porMes = [['Mês', 'Entradas', 'Gastos', 'Guardado', 'Sobra']].concat(meses.map(m => { const r = resumo(m); return [mesLabel(m), r.ent, r.sai, r.apo, r.ent - r.sai - r.apo]; }));
  const cats = [['Categoria', 'Gasto (R$)']].concat(porCat(S.mes).map(c => [c[0], c[1]]));
  const contas = [['Conta', 'Tipo', 'Saldo (R$)', '% do CDI', 'Rende/mês (est.)']].concat(S.contas.map(c => [c.nome, TIPOS[c.tipo][1], Number(c.saldo), Number(c.cdi_pct), +rendMes(c).toFixed(2)]));
  const rendas = [['Renda', 'Valor (R$)', 'Frequência', 'Dia', 'Ativa']].concat(S.rendas.map(r => [r.nome, Number(r.valor), FREQ[r.frequencia], r.dia || '', r.ativa ? 'Sim' : 'Não']));
  const cx = [['Caixinha', '% da renda', 'Meta (R$)', 'Guardado (R$)']].concat(S.caixinhas.map(c => [c.nome, Number(c.pct), Number(c.meta), Number(c.guardado)]));
  const abas = [['Lançamentos', lanc], ['Por mês', porMes], ['Gastos ' + mesCurto(S.mes), cats], ['Contas', contas], ['Rendas', rendas], ['Caixinhas', cx]];
  try {
    if (fmt === 'csv') {
      const fx = v => { const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const blob = new Blob(['\ufeff' + lanc.map(r => r.map(fx).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
      return baixar(blob, `GVC-Capital-lancamentos.csv`);
    }
    toast('Gerando planilha…');
    if (!window.XLSX) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    const wb = window.XLSX.utils.book_new();
    abas.forEach(([n, rows]) => { const ws = window.XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(34, Math.max(12, ...rows.map(r => String(r[i] ?? '').length + 2))) })); window.XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31)); });
    window.XLSX.writeFile(wb, `GVC-Capital-${hoje()}.xlsx`);
  } catch { toast('Não foi possível gerar o Excel. Tente o CSV.', true); }
}
function baixar(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

/* ---------- casca, rotas, login ---------- */
const rota = () => (location.hash.match(/^#\/(\w+)/) || [])[1] || 'home';
function shell() {
  const claro = S.cfg.tema === 'claro', r = rota();
  $('#app').innerHTML = `<div class="app"><aside class="side"><img class="lg" src="/assets/logo-horizontal-${claro ? 'claro' : 'escuro'}.png" alt="GVC Capital">${ROTAS.map(x => `<a href="#/${x[0]}" data-r="${x[0]}"><span>${x[1]}</span>${x[2]}</a>`).join('')}<button class="btn" data-a="novo">＋ Novo lançamento</button><div class="eu"><span class="av" style="width:38px;height:38px;font-size:1.1rem">${img(S.cfg.foto, '😎')}</span><b>${esc(primeiro(S.cfg.nome))}</b></div></aside>
  <main><div id="view"></div></main>
  <nav class="nav" aria-label="Principal"><a href="#/home" data-r="home"><i>🏠</i>Início</a><a href="#/extrato" data-r="extrato"><i>🧾</i>Extrato</a><button class="fab" data-a="novo" aria-label="Novo lançamento">+</button><a href="#/contas" data-r="contas"><i>🏦</i>Contas</a><a href="#/mais" data-r="mais"><i>✨</i>Mais</a></nav></div>`;
  marca(r);
}
function marca(r) { document.querySelectorAll('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === r || (a.dataset.r === 'mais' && SUB.includes(r)))); }
function view(topo) {
  let r = rota();
  if (r === 'novo') { history.replaceState(null, '', '#/home'); r = 'home'; abrirL('gasto'); }
  if (r === 'mais' && matchMedia('(min-width:900px)').matches) r = 'home';
  const v = $('#view'); if (!v) return;
  v.innerHTML = (V[r] || V.home)(); marca(r); if (topo) window.scrollTo(0, 0);
  document.querySelectorAll('[data-conta]').forEach(e => contar(e, +e.dataset.conta));
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.bar>i[data-w]').forEach(i => { i.style.width = i.dataset.w + '%'; })));
}
function telaLogin() {
  $('#app').innerHTML = `<div class="login"><form class="login-box" data-f="login" autocomplete="on"><img class="logo" src="/assets/logo-horizontal-escuro.png" alt="GVC Capital · Finanças Particulares"><p class="sub">Entre para ver seu dinheiro 💰</p>
  ${campo('E-mail', '<input type="email" name="email" autocomplete="username" inputmode="email" required autocapitalize="none">')}
  ${campo('Senha', '<div class="pw"><input type="password" name="password" autocomplete="current-password" required><button type="button" class="eye" data-a="eye" aria-label="Mostrar senha">👁️</button></div>')}
  <label class="chk"><input type="checkbox" name="outro"> Computador de outra pessoa (não manter conectado)</label>
  <div class="err" id="err" role="alert"></div><button class="btn">Entrar</button></form></div>`;
}
F.login = async (fd, f, b) => {
  b.disabled = true; b.textContent = 'Entrando…'; $('#err').textContent = '';
  try { await entrar(String(fd.get('email')), String(fd.get('password')), fd.get('outro') !== 'on'); await carregar(); location.hash = '#/home'; shell(); view(true); }
  catch (e) { $('#err').textContent = e instanceof TypeError ? 'Sem conexão com a internet' : e.message; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); b.disabled = false; b.textContent = 'Entrar'; }
};

document.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (t && A[t.dataset.a]) { e.preventDefault(); A[t.dataset.a](t); } });
document.addEventListener('submit', e => { const f = e.target.closest('form[data-f]'); if (f && F[f.dataset.f]) { e.preventDefault(); F[f.dataset.f](new FormData(f), f, f.querySelector('button.btn:not(.perigo):not(.sec)')); } });
document.addEventListener('change', async e => {
  if (e.target.name === 'tipo') syncTipo(e.target.form);
  if (e.target.dataset.foto) { try { const u = await fotoParaDataUrl(e.target.files[0]); fld(e.target.form, 'foto').value = u; $('#prev').innerHTML = `<img src="${u}" alt="">`; } catch (x) { toast(x.message, true); } }
});
window.addEventListener('hashchange', () => view(true));
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });

(async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const fim = () => { const s = $('#splash'); if (s) { s.classList.add('off'); setTimeout(() => s.remove(), 600); } };
  if (!temSessao()) { telaLogin(); return fim(); }
  try { const c = JSON.parse(arm().getItem('gvc.cache') || 'null'); if (c) Object.assign(S, c, { pronto: true }); } catch { /* sem cache */ }
  tema(); shell(); view(); fim();
  try { await carregar(); view(); } catch (e) { if (e.status === 401) return sair(); toast(S.pronto ? 'Sem conexão — mostrando dados salvos' : 'Sem conexão', true); }
})();
