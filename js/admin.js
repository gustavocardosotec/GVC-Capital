// Painel do administrador (v1.9): telas, gráficos e cálculos. Só desenha; quem busca os dados e age é o banco.js.
// Regra: só números e datas. Nunca valores em dinheiro nem descrições de lançamentos de outras contas.
export const LIMITE = 500 * 1024 * 1024; // plano grátis do Supabase (troque aqui se mudar de plano)
export const ABAS = [['geral', '📊', 'Visão geral'], ['espaco', '💽', 'Armazenamento'], ['contas', '👥', 'Contas'], ['backup', '💾', 'Backup'], ['seguranca', '🛡️', 'Segurança'], ['atividade', '🧾', 'Atividade'], ['sistema', '🖥️', 'Sistema']];
const MB = 1048576, DIA = 864e5;

export const fmt = n => {
  n = Number(n) || 0;
  if (n >= 1073741824) return (n / 1073741824).toFixed(2).replace('.', ',') + ' GB';
  if (n >= MB) return (n / MB).toFixed(n >= 10 * MB ? 0 : 1).replace('.', ',') + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
};
const num = n => Number(n || 0).toLocaleString('pt-BR');
const corPct = p => (p >= 85 ? 'var(--r)' : p >= 60 ? 'var(--y)' : 'var(--g)');
const pc = p => (Math.round(p * 10) / 10).toString().replace('.', ',') + '%';
const diasDesde = iso => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DIA) : null);

/* ---------- gráficos (SVG/CSS; só animam transform e opacidade) ---------- */
function rosca(partes, centro, tam = 190) {
  const tot = partes.reduce((s, p) => s + Math.max(0, p.v), 0) || 1; let ac = 0;
  const arcos = partes.filter(p => p.v > 0).map(p => { const f = p.v / tot * 100, o = 25 - ac; ac += f; return `<circle class="ro-s" cx="21" cy="21" r="15.9155" stroke="${p.cor}" stroke-dashoffset="${o}" style="--p:${f.toFixed(2)}"/>`; }).join('');
  return `<div class="ro" style="width:${tam}px;height:${tam}px"><svg viewBox="0 0 42 42" aria-hidden="true"><circle class="ro-f" cx="21" cy="21" r="15.9155"/>${arcos}</svg><div class="ro-c">${centro}</div></div>`;
}
function medidor(p, cor, centro) {
  const v = Math.max(0, Math.min(100, p));
  return `<div class="me"><svg viewBox="0 0 100 58" aria-hidden="true"><path class="me-f" d="M 10 52 A 40 40 0 0 1 90 52" pathLength="100"/><path class="me-s" d="M 10 52 A 40 40 0 0 1 90 52" pathLength="100" stroke="${cor}" style="--p:${v.toFixed(1)}"/></svg><div class="me-c">${centro}</div></div>`;
}
const hb = (p, cor = 'var(--y)') => `<div class="hb"><i style="--w:${Math.max(1.5, Math.min(100, p)) / 100};background:${cor}"></i></div>`;
function colunas(itens, cor = 'var(--y)') { // [{l, v, t}]
  const max = Math.max(1, ...itens.map(i => i.v));
  return `<div class="co">${itens.map(i => `<div class="co-i" title="${i.t || ''}"><div class="co-b"><i style="--h:${Math.max(.03, i.v / max)};background:${cor}"></i></div><small>${i.l}</small></div>`).join('')}</div>`;
}
function area(series) { // series: [{v:[...], cor}]
  const W = 300, H = 100, n = Math.max(2, ...series.map(s => s.v.length)), max = Math.max(1, ...series.flatMap(s => s.v));
  const x = i => (i / (n - 1) * W).toFixed(1), y = v => (H - 6 - v / max * (H - 14)).toFixed(1);
  const g = series.map((s, k) => {
    const pts = s.v.map((v, i) => `${x(i)},${y(v)}`).join(' L ');
    return `<defs><linearGradient id="ag${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.cor}" stop-opacity=".35"/><stop offset="1" stop-color="${s.cor}" stop-opacity="0"/></linearGradient></defs><path d="M 0,${H} L ${pts} L ${W},${H} Z" fill="url(#ag${k})"/><path d="M ${pts}" fill="none" stroke="${s.cor}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  return `<svg class="ar" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3].map(i => `<line x1="0" x2="${W}" y1="${6 + i * 29.3}" y2="${6 + i * 29.3}" class="ar-g"/>`).join('')}${g}</svg>`;
}

/* ---------- cálculos ---------- */
export function calc(D, K) {
  const v = D.vis || { tabelas: {} }, u = D.uso;
  const tabs = K.TAB.map(t => { const x = (u ? u.tabelas[t] : v.tabelas[t]) || {}; return { t, linhas: x.linhas || 0, bytes: (u ? x.total : x.bytes) || 0, dados: x.dados || 0, indices: x.indices || 0 }; });
  const por = Object.fromEntries(tabs.map(x => [x.t, x]));
  const publico = u ? u.publico : tabs.reduce((s, x) => s + x.bytes, 0);
  const total = u ? u.total : publico;
  const pct = Math.min(100, total / LIMITE * 100), livre = Math.max(0, LIMITE - total);
  const cresc = u ? u.cresc_30d : 0, porDia = cresc / 30, falta = porDia > 2048 ? livre / porDia : Infinity;
  const ativas = (D.contas || []).filter(c => c.ultimo_acesso && Date.now() - new Date(c.ultimo_acesso) < 7 * DIA).length;
  const inativas = (D.contas || []).filter(c => !c.ultimo_acesso || Date.now() - new Date(c.ultimo_acesso) > 30 * DIA).length;
  const ok = (D.checks || []).filter(x => x.ok).length, ruins = (D.checks || []).length - ok;
  const regs = tabs.reduce((s, x) => s + x.linhas, 0);
  const anx = u ? u.anexos : { n: por.anexos.linhas, bytes: 0, media: 0, maior: 0 };
  const dBk = diasDesde(K.ultBackup ? K.ultBackup + 'T12:00:00' : null);
  return { v, u, tabs, por, publico, total, pct, livre, cresc, porDia, falta, ativas, inativas, ok, ruins, regs, anx, dBk };
}
const quandoFalta = d => (d === Infinity ? 'sem crescimento relevante' : d < 45 ? `~${Math.max(1, Math.round(d))} dias` : d < 700 ? `~${Math.round(d / 30)} meses` : `~${(d / 365).toFixed(1).replace('.', ',')} anos`);

/* ---------- peças ---------- */
const kpi = (ic, rot, val, sub, extra = '') => `<div class="ad-k"><div class="ad-kt"><i>${ic}</i><span>${rot}</span></div><b class="num">${val}</b><small>${sub}</small>${extra}</div>`;
const cartao = (tit, corpo, cls = '', acao = '') => `<section class="ad-c ${cls}"><header><h2>${tit}</h2>${acao}</header>${corpo}</section>`;
const linha = (a, b, cls = '') => `<div class="ad-l ${cls}"><span>${a}</span><b>${b}</b></div>`;
const n = v => `<span data-n="${Math.round(v)}">${num(v)}</span>`;

/* ---------- abas ---------- */
function geral(D, K, c) {
  const dias = c.u ? c.u.dias : [];
  const graf = dias.length
    ? area([{ v: dias.map(d => d.lanc), cor: 'var(--y)' }, { v: dias.map(d => d.anx), cor: 'var(--b)' }]) + `<div class="ad-lg"><span><i style="background:var(--y)"></i>Lançamentos</span><span><i style="background:var(--b)"></i>Comprovantes</span></div>`
    : '<p class="hint">Rode o <b>setup.sql</b> no Supabase para ver o gráfico dos últimos 30 dias.</p>';
  const tot30 = dias.reduce((s, d) => s + d.lanc, 0), tot30a = dias.reduce((s, d) => s + d.anx, 0);
  const seg = c.ruins ? `<span class="tag bad">⚠️ ${c.ruins} ${c.ruins === 1 ? 'item' : 'itens'}</span>` : '<span class="tag ok">✅ Tudo certo</span>';
  const bk = c.dBk == null ? '<span class="tag warn">Nunca neste aparelho</span>' : c.dBk <= 31 ? `<span class="tag ok">há ${c.dBk} ${c.dBk === 1 ? 'dia' : 'dias'}</span>` : `<span class="tag bad">há ${c.dBk} dias</span>`;
  return `<div class="ad-sec ad-geral">
    ${kpi('👥', 'Contas', n(D.vis.contas), `${c.ativas} ativas nos últimos 7 dias`)}
    ${kpi('🗃️', 'Registros', n(c.regs), `${num(c.por.lancamentos.linhas)} lançamentos`)}
    ${kpi('💽', 'Banco de dados', fmt(c.total), `de ${fmt(LIMITE)} · ${pc(c.pct)}`, hb(c.pct, corPct(c.pct)))}
    ${kpi('📎', 'Comprovantes', n(c.anx.n), c.anx.bytes ? `${fmt(c.anx.bytes)} em imagens` : `${fmt(c.por.anexos.bytes)} no banco`)}
    ${cartao('Espaço do banco 💽', medidor(c.pct, corPct(c.pct), `<b class="num">${pc(c.pct)}</b><small>usado</small>`) + `<div class="ad-ls">${linha('Usado', fmt(c.total))}${linha('Livre', fmt(c.livre), 'pos')}${linha('Ritmo', c.u ? `+${fmt(c.cresc)}/mês` : '—')}</div>`, 'ad-g1')}
    ${cartao('Últimos 30 dias 📈', `<div class="ad-gr">${graf}</div><div class="ad-ls">${linha('🧾 Lançamentos', num(tot30))}${linha('📎 Comprovantes', num(tot30a))}</div>`, 'ad-g2')}
    ${cartao('Como está tudo 🩺', `<div class="ad-ls">${linha('🛡️ Segurança', seg)}${linha('💾 Backup completo', bk)}${linha('⏳ Espaço acaba em', `<span class="tag">${quandoFalta(c.falta)}</span>`)}${linha('🌐 Resposta', K.ms ? `<span class="tag ${K.ms < 700 ? 'ok' : 'warn'}">${K.ms} ms</span>` : '—')}</div>`, 'ad-g3')}
    <div class="ad-ac">
      <button class="btn sm" data-a="admTab" data-v="backup">💾 Fazer backup</button>
      <button class="btn sm sec" data-a="admTab" data-v="seguranca">🛡️ Ver segurança</button>
      <button class="btn sm sec" data-a="admTab" data-v="espaco">💽 Ver espaço</button>
      <button class="btn sm sec" data-a="admRecarregar">🔄 Atualizar dados</button>
    </div></div>`;
}

function espaco(D, K, c) {
  const anx = c.por.anexos.bytes;
  const outrosApp = Math.max(0, c.publico - anx), sistema = Math.max(0, c.total - c.publico);
  const partes = [{ v: anx, cor: 'var(--b)', r: '📎 Comprovantes' }, { v: outrosApp, cor: 'var(--y)', r: '🗃️ Seus dados (lançamentos, contas…)' }, ...(c.u ? [{ v: sistema, cor: '#b57bff', r: '⚙️ Login e sistema do Supabase' }] : []), { v: c.livre, cor: 'var(--card2)', r: '🟢 Livre' }];
  const leg = partes.map(p => `<div class="ad-l"><span><i class="dot" style="background:${p.cor}"></i>${p.r}</span><b>${fmt(p.v)}</b></div>`).join('');
  const orden = c.tabs.slice().sort((a, b) => b.bytes - a.bytes), max = Math.max(1, orden[0].bytes);
  const tabelas = orden.map(x => `<div class="ad-tb"><div class="ad-l"><span>${K.EMO[x.t]} ${K.ROT[x.t]}</span><small class="mut">${num(x.linhas)} reg. · <b>${fmt(x.bytes)}</b></small></div>${hb(x.bytes / max * 100, x.t === 'anexos' ? 'var(--b)' : 'var(--y)')}</div>`).join('');
  const quem = c.u ? (c.u.contas || []).slice().sort((a, b) => b.bytes - a.bytes)[0] : null;
  const mes = c.u ? fmt(c.cresc) : '—';
  return `<div class="ad-sec ad-espaco">
    ${cartao('Onde está o espaço 🍩', `<div class="ad-rl">${rosca(partes, `<b class="num">${pc(c.pct)}</b><small>de ${fmt(LIMITE)}</small>`, 176)}<div class="ad-ls">${leg}</div></div>`, 'ad-e1')}
    ${cartao('Por tabela 🗂️', `<div class="ad-tbs">${tabelas}</div>`, 'ad-e2')}
    ${cartao('Comprovantes 📎', `<div class="ad-ls">${linha('Imagens guardadas', num(c.anx.n))}${linha('Tamanho médio', c.anx.media ? fmt(c.anx.media) : '—')}${linha('Maior imagem', c.anx.maior ? fmt(c.anx.maior) : '—')}${linha('Parte do banco', c.total ? pc(anx / c.total * 100) : '—')}</div>`, 'ad-e3')}
    ${cartao('Ritmo e previsão 🔮', `<div class="ad-ls">${linha('Cresceu em 30 dias', mes)}${linha('Livre agora', fmt(c.livre), 'pos')}${linha('Enche em', `<span class="tag ${c.falta < 90 ? 'bad' : c.falta < 365 ? 'warn' : 'ok'}">${quandoFalta(c.falta)}</span>`)}</div>`, 'ad-e4')}
    ${cartao('Quem mais ocupa 🏆', quem ? `<div class="ad-ls"><div class="ad-l"><span class="ad-em">${K.esc(quem.email)}</span><b>${fmt(quem.bytes)}</b></div>${linha('Comprovantes dela', `${num(quem.anexos)} · ${fmt(quem.anexos_bytes)}`)}<p class="hint">Estimativa pelo tamanho das linhas (só números).</p></div>` : '<p class="hint">Rode o <b>setup.sql</b> para ver quem ocupa mais.</p>', 'ad-e5')}
  </div>`;
}

function contas(D, K, c) {
  const uso = Object.fromEntries(((c.u && c.u.contas) || []).map(x => [x.id, x]));
  const max = Math.max(1, ...Object.values(uso).map(x => x.bytes));
  const rows = (D.contas || []).map(u => {
    const x = uso[u.id], d = diasDesde(u.ultimo_acesso), acesso = u.ultimo_acesso ? (d === 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`) : 'nunca entrou';
    const cor = d != null && d <= 7 ? 'var(--g)' : d != null && d <= 30 ? 'var(--y)' : 'var(--mut)';
    return `<div class="ad-ct"><span class="ad-av" style="--c:${cor}">${K.esc((u.email || '?')[0].toUpperCase())}</span>
      <div class="sp"><b class="ad-em">${K.esc(u.email)}</b>${u.voce ? ' <span class="badge">você</span>' : ''}
       <small class="mut" style="display:block">criada ${K.esc(K.dataBR(String(u.criada_em).slice(0, 10)))} · acesso ${acesso}</small>
       <div class="ad-ch"><span>🧾 ${num(u.lancamentos)}</span><span>🏦 ${num(u.contas)}</span><span>🎯 ${num(u.caixinhas)}</span><span>💰 ${num(u.rendas)}</span><span>💳 ${num(u.dividas)}</span><span>📌 ${num(u.fixos)}</span>${x ? `<span>📎 ${num(x.anexos)}</span>` : ''}</div>
       ${x ? `<div class="ad-bx">${hb(x.bytes / max * 100, 'var(--y)')}<small class="mut">${fmt(x.bytes)}</small></div>` : ''}</div>
      <div class="ad-bt"><button class="ib" data-a="admBkConta" data-id="${K.esc(u.id)}" data-email="${K.esc(u.email)}" aria-label="Backup desta conta" title="Baixar backup desta conta">💾</button>${u.voce ? '' : `<button class="ib ad-perigo" data-a="admApagaConta" data-id="${K.esc(u.id)}" data-email="${K.esc(u.email)}" aria-label="Apagar os dados desta conta" title="Apagar os dados desta conta">🗑️</button>`}</div></div>`;
  }).join('');
  return `<div class="ad-sec ad-contas">
    <div class="ad-res">${kpi('👥', 'Total', n((D.contas || []).length), 'contas cadastradas')}${kpi('🟢', 'Ativas', n(c.ativas), 'entraram em 7 dias')}${kpi('💤', 'Paradas', n(c.inativas), 'sem entrar há 30+ dias')}</div>
    ${cartao('Todas as contas', `<p class="hint">💾 baixa o backup da conta · 🗑️ apaga só os dados dela (o login continua). Só números aparecem aqui.</p><div class="ad-lista">${rows || '<p class="hint">Nenhuma conta.</p>'}</div>`, 'ad-ct-c')}</div>`;
}

function backup(D, K, c) {
  const d = c.dBk, cor = d == null ? 'var(--y)' : d <= 31 ? 'var(--g)' : 'var(--r)';
  const msg = d == null ? 'Nenhum backup completo feito neste aparelho ainda.' : d === 0 ? 'Último backup completo: hoje ✅' : `Último backup completo: ${K.dataBR(K.ultBackup)} (há ${d} dias)`;
  return `<div class="ad-sec ad-backup">
    ${cartao('Backup de todas as contas 👑', `<div class="ad-bk"><div class="ad-pill" style="--c:${cor}"><b class="num">${d == null ? '—' : d}</b><small>${d == null ? 'sem backup' : d === 1 ? 'dia' : 'dias'}</small></div><div class="grid" style="gap:10px;min-width:0"><p class="hint" style="padding:0">Todas as contas num arquivo só, pronto para levar para outro banco. ${msg}</p>${K.SELETOR('adm')}</div></div><button class="btn" data-a="bkTudo">👑 Gerar backup de todas as contas</button>`, 'ad-b1')}
    ${cartao('Restaurar 📂', `<p class="hint" style="padding:0">Escolha um arquivo de backup de <b>todas as contas</b>. Você decide se só adiciona o que falta ou se substitui tudo (baixa uma cópia de segurança antes).</p><button class="btn sec" data-a="bkRestTudo">📂 Escolher arquivo de backup</button>`, 'ad-b2')}
    ${cartao('Lembretes ⏰', `<p class="hint" style="padding:0">No último dia do mês o app avisa quando você abre. Para ser avisado sem abrir, use o calendário.</p><div class="row2"><button class="btn sm sec" data-a="bkIcs">📅 Calendário</button><button class="btn sm sec" data-a="bkNotif">🔔 Avisos</button></div>`, 'ad-b3')}
    <details class="zona ad-b4"><summary>☢️ Zona de perigo <i>⌄</i></summary><div class="grid"><p class="hint">Apaga os dados de <b>todas</b> as contas (os logins continuam). Pede senha, confirmação escrita e oferece backup antes.</p><button class="btn perigo" data-a="bkApagarTudo">☢️ Apagar o banco de dados inteiro</button></div></details>
  </div>`;
}

function seguranca(D, K, c) {
  const checks = D.checks || [], tot = checks.length || 1;
  const itens = checks.map(x => `<div class="ad-ck ${x.ok ? '' : 'ruim'}"><i>${x.ok ? '✅' : '⚠️'}</i><div class="sp"><b>${K.esc(x.titulo)}</b><small class="mut">${K.esc(x.detalhe)}</small></div></div>`).join('');
  return `<div class="ad-sec ad-seg">
    ${cartao('Nota de segurança', `<div class="ad-rl c">${rosca([{ v: c.ok, cor: 'var(--g)' }, { v: c.ruins, cor: 'var(--r)' }], `<b class="num">${c.ok}/${tot}</b><small>itens ok</small>`, 150)}<p class="hint" style="text-align:center">${c.ruins ? `⚠️ ${c.ruins} ${c.ruins === 1 ? 'item pede' : 'itens pedem'} atenção` : '✅ Tudo certo por dentro do banco'}</p></div><button class="btn sec" data-a="admRecarregar">🔄 Verificar de novo</button>`, 'ad-s1')}
    ${cartao('Seu acesso ao painel 🔐', `<div class="ad-ls">${linha('Liberado por mais', `<span class="tag ok" data-timer>${K.restante()}</span>`)}${linha('Pede senha de novo', 'a cada 30 min')}</div><p class="hint" style="padding:0">A senha é pedida só na primeira vez; depois vale por 30 minutos, mesmo se você recarregar a página. Ações perigosas (apagar, substituir) sempre pedem a senha na hora.</p><button class="btn sec" data-a="admBloquear">🔒 Bloquear o painel agora</button>`, 'ad-s2')}
    ${cartao('O que foi conferido 🔎', `<div class="ad-cks">${itens || '<p class="hint">Sem dados.</p>'}</div>`, 'ad-s3')}
  </div>`;
}

function atividade(D, K, c) {
  const it = D.itens || [], hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(hoje.getTime() - (6 - i) * DIA); return { k: d.toLocaleDateString('sv'), l: ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][d.getDay()], v: 0 }; });
  for (const i of it) { const k = new Date(i.quando).toLocaleDateString('sv'), d = dias.find(x => x.k === k); if (d) d.v++; }
  dias.forEach(d => { d.t = `${d.v} ações`; });
  const tl = it.map(i => { const nome = K.NOME_ACAO[i.acao] || '📝 ' + i.acao; return `<div class="ad-tl"><span class="ad-ev">${K.esc(nome.split(' ')[0])}</span><div class="sp"><b>${K.esc(nome.split(' ').slice(1).join(' '))}</b><small class="mut" style="display:block">${K.esc(K.quando(i.quando))} · ${K.esc(i.email || '')}</small></div></div>`; }).join('');
  return `<div class="ad-sec ad-ativ">
    ${cartao('Ações nos últimos 7 dias 📅', colunas(dias) + `<div class="ad-ls">${linha('Total no registro', num(it.length))}${linha('Última ação', it[0] ? K.esc(K.quando(it[0].quando)) : '—')}</div>`, 'ad-a1')}
    ${cartao('Registro de ações 🧾', `<div class="ad-lista">${tl || '<p class="hint">Nada registrado ainda.</p>'}</div>`, 'ad-a2')}
  </div>`;
}

function sistema(D, K, c) {
  const e = K.sis || {}, tag = (ok, t) => `<span class="tag ${ok ? 'ok' : 'warn'}">${t}</span>`;
  const ping = K.ping ? `<span class="tag ${K.ping < 500 ? 'ok' : 'warn'}">${K.ping} ms</span>` : '—';
  return `<div class="ad-sec ad-sis">
    ${cartao('Aplicativo 📦', `<div class="ad-ls">${linha('Versão', 'v' + K.VERSAO)}${linha('Site', K.SITE)}${linha('Banco de dados', c.u ? tag(true, 'v1.9 ok') : tag(false, 'falta setup.sql'))}${linha('Painel carregou em', K.ms ? K.ms + ' ms' : '—')}</div><button class="btn sec" data-a="atualizar">🔄 Buscar atualização</button>`, 'ad-y1')}
    ${cartao('Conexão 🌐', `<div class="ad-ls">${linha('Internet', tag(navigator.onLine, navigator.onLine ? 'online' : 'offline'))}${linha('Tempo de resposta', `<span data-ping>${ping}</span>`)}</div><button class="btn sec" data-a="admPing">⚡ Testar velocidade</button><p class="hint" style="padding:0">Mede o tempo de ida e volta até o servidor (3 testes).</p>`, 'ad-y2')}
    ${cartao('Este aparelho 📱', `<div class="ad-ls">${linha('Navegador usa', e.uso != null ? fmt(e.uso) : '—')}${linha('Cache offline', e.caches != null ? e.caches + ' pacote(s)' : '—')}${linha('Atualização automática', tag(!!e.sw, e.sw ? 'ativa' : 'inativa'))}${linha('Tela', `${innerWidth}×${innerHeight}`)}</div>`, 'ad-y3')}
    ${cartao('Segurança do código 🧱', `<div class="ad-ls">${linha('Chaves no app público', tag(true, 'nenhuma'))}${linha('Navegador fala com o banco', tag(true, 'nunca direto'))}${linha('Liberação do painel', '30 min')}${linha('Registro de ações', tag(true, 'ligado'))}</div>`, 'ad-y4')}
  </div>`;
}

const TELAS = { geral, espaco, contas, backup, seguranca, atividade, sistema };

export function corpo(tab, D, K) {
  const c = calc(D, K);
  const fitas = [];
  if (c.pct >= 85) fitas.push(`<div class="ad-fita ruim">🚨 O banco está com <b>${pc(c.pct)}</b> do espaço. Faça backup e libere espaço (comprimir mais os comprovantes ajuda).</div>`);
  else if (c.pct >= 70) fitas.push(`<div class="ad-fita">⚠️ O banco já usa <b>${pc(c.pct)}</b> do espaço (${fmt(c.total)} de ${fmt(LIMITE)}).</div>`);
  if (!D.uso) fitas.push('<div class="ad-fita info">ℹ️ Rode o <b>setup.sql</b> no Supabase para ver o uso total do banco, a previsão e os gráficos completos.</div>');
  if (c.ruins) fitas.push(`<div class="ad-fita ruim">🛡️ ${c.ruins} ${c.ruins === 1 ? 'item de segurança pede' : 'itens de segurança pedem'} atenção. <button class="lnk" data-a="admTab" data-v="seguranca">Ver</button></div>`);
  return fitas.join('') + (TELAS[tab] || geral)(D, K, c);
}

export const carregando = (passo = 'Lendo o banco de dados') => `<div class="ad-load"><div class="ad-orb"><i></i><i></i><i></i></div><b>Carregando o painel…</b><small id="adStep">${passo}</small></div>`;

export const casca = (tab, K) => `<div class="ad">
  <header class="ad-h"><div class="ad-t"><span class="ad-ic">🛡️</span><div><h1>Central de controle</h1><small>Só você vê esta área · GVC Capital v${K.VERSAO}</small></div></div>
   <div class="ad-st"><span class="ad-chip" id="adTimer" title="Tempo até pedir a senha de novo">🔓 <span data-timer>${K.restante()}</span></span><button class="ib" data-a="admRecarregar" aria-label="Atualizar dados" title="Atualizar dados">🔄</button><button class="ib" data-a="admBloquear" aria-label="Bloquear painel" title="Bloquear painel">🔒</button><button class="ib" data-a="tema" aria-label="Trocar tema">${K.claro ? '🌙' : '☀️'}</button></div></header>
  <nav class="ad-tabs" aria-label="Seções do painel">${ABAS.map(a => `<button class="ad-tab ${a[0] === tab ? 'on' : ''}" data-a="admTab" data-v="${a[0]}"><i>${a[1]}</i><span>${a[2]}</span></button>`).join('')}</nav>
  <div class="ad-body" id="adBody"></div></div>`;

// números que sobem até o valor (só texto, 600 ms)
export function animaNums(raiz) {
  const els = raiz.querySelectorAll('[data-n]'); if (!els.length || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const t0 = performance.now();
  const lista = [...els].map(el => ({ el, ate: +el.dataset.n }));
  const passo = t => { const p = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - p, 3); for (const x of lista) x.el.textContent = Math.round(x.ate * e).toLocaleString('pt-BR'); if (p < 1) requestAnimationFrame(passo); };
  requestAnimationFrame(passo);
}
