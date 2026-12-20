// Banco de dados (v1.5): backup, restauração, administrador e lembrete mensal.
// Fica fora do app.js para o arquivo principal não crescer demais. Quem recebe as peças do app é criarBanco().
import { banco } from './api.js';
import { montarBackup, verificarBackup } from './calc.js';

const TAB = ['config', 'rendas', 'contas', 'caixinhas', 'dividas', 'fixos', 'testes', 'lancamentos', 'anexos'];
const ROT = { config: 'perfil', rendas: 'rendas', contas: 'contas', caixinhas: 'caixinhas', dividas: 'dívidas', fixos: 'gastos fixos', testes: 'testes grátis', lancamentos: 'lançamentos', anexos: 'comprovantes (imagens)' };
const EMO = { config: '⚙️', rendas: '💰', contas: '🏦', caixinhas: '🎯', dividas: '💳', fixos: '📌', testes: '🎁', lancamentos: '🧾', anexos: '📎' };
const NOME_ACAO = { backup_minha: '💾 Backup (própria conta)', backup_tudo: '👑 Backup de todas as contas', importar_minha: '📂 Restaurou na própria conta', importar_tudo: '👑 Restaurou todas as contas', apagar_minha: '🗑️ Apagou os próprios dados', apagar_tudo: '☢️ Apagou o banco inteiro', admin_painel: '🛡️ Abriu o painel do administrador', backup_conta: '💾 Backup de uma conta', apagar_conta: '🗑️ Apagou os dados de uma conta' };
const LEIA_ME = 'Backup do GVC Capital. Cada chave de "tabelas" é uma tabela com uma lista de linhas (objetos). Datas em AAAA-MM-DD, dinheiro como número, ids em UUID. As imagens dos comprovantes ficam em tabelas.anexos, no campo "dados" (data URL JPEG em base64). Para levar para outro banco, importe cada lista na tabela de mesmo nome (ex.: jsonb_populate_recordset no Postgres, insertMany no MongoDB). A chave "sha256" confere se o arquivo foi alterado.';

export function criarBanco(c) {
  const { S, $, esc, toast, popup, aviso, confirmar, hoje, dataBR, mesLabel, addMes, view, rota, carregar, falha, topo, campo, baixar, VERSAO } = c;
  S.admin = localStorage.getItem('gvc.adm') === '1'; // só mostra/esconde botões; quem manda é o banco
  S.bancoPronto = true;
  setTimeout(() => mostrarAdmin(), 0);

  const ultimoDia = m => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}`; };
  const soma = o => Object.values(o).reduce((s, n) => s + (Number(n) || 0), 0);
  const registrar = (evento, detalhe) => banco('registrar', { evento, detalhe: detalhe || {} }).catch(() => {});

  /* ---------- liberação de administrador (10 min, só na memória) ---------- */
  let lib = null, ocultoEm = 0;   // lib = { token, ate, aberto }
  const valida = () => !!lib && Date.now() < lib.ate - 5000;
  const bloquear = () => { lib = null; };
  async function liberarCom(senha) { const r = await banco('liberar', { senha }); lib = { token: r.token, ate: Date.now() + r.dur, aberto: false }; }
  // pede a senha só se a liberação não estiver valendo. Devolve { liberacao } ou null se cancelou.
  async function autenticar({ icone, titulo, texto, ok }) {
    const v = await confirmar({ icone, titulo, texto, ok, senha: !valida(), perigo: false });
    if (!v) return null;
    if (!valida()) await liberarCom(v.s);
    return { liberacao: lib.token };
  }
  // saiu do app por mais de 3 minutos: tranca de novo
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ocultoEm = Date.now();
    else if (ocultoEm && Date.now() - ocultoEm > 180000) { bloquear(); if (rota() === 'admin') view(); }
  });

  /* ---------- peças pequenas ---------- */
  function carga(titulo, txt = '') {
    const w = document.createElement('div'); w.className = 'ov pop on';
    w.innerHTML = `<div class="pp" role="status"><div class="pp-i">⏳</div><h3>${esc(titulo)}</h3><p class="mut" data-cg>${esc(txt)}</p></div>`;
    document.body.appendChild(w);
    return { set: t => { const p = w.querySelector('[data-cg]'); if (p) p.textContent = t; }, fim: () => w.remove() };
  }
  // O seletor de arquivo do computador só abre logo depois de um clique, por isso ele vem ANTES de ler o banco.
  async function destino(nome) {
    if (window.showSaveFilePicker) {
      try { return { h: await window.showSaveFilePicker({ suggestedName: nome, types: [{ description: 'Backup do GVC Capital (JSON)', accept: { 'application/json': ['.json'] } }] }) }; }
      catch (e) { if (e && e.name === 'AbortError') return null; }
    }
    return { nome };
  }
  async function gravar(d, texto) {
    const blob = new Blob([texto], { type: 'application/json' });
    if (d.h) { const w = await d.h.createWritable(); await w.write(blob); await w.close(); } else baixar(blob, d.nome);
  }
  function periodo(forcarTudo, pre = 'bk') {
    if (forcarTudo) return { de: null, ate: null, rot: 'tudo' };
    const k = $(`#${pre}Per`) ? $(`#${pre}Per`).value : 'tudo', h = hoje();
    if (k === 'mes') { const m = h.slice(0, 7); return { de: m + '-01', ate: ultimoDia(m), rot: m }; }
    if (k === 'mespass') { const m = addMes(h.slice(0, 7), -1); return { de: m + '-01', ate: ultimoDia(m), rot: m }; }
    if (k === 'ano') { const y = h.slice(0, 4); return { de: y + '-01-01', ate: y + '-12-31', rot: y }; }
    if (k === 'datas') {
      const de = $(`#${pre}De`).value, ate = $(`#${pre}Ate`).value;
      if (!de || !ate) { toast('Escolha as duas datas', true); return null; }
      if (de > ate) { toast('A data inicial vem antes da final', true); return null; }
      return { de, ate, rot: `${de}_a_${ate}` };
    }
    return { de: null, ate: null, rot: 'tudo' };
  }
  const cabecalho = (escopo, per, usuarios) => ({ formato: 'gvc-capital-backup', formato_versao: 2, escopo, periodo: per && per.de ? { de: per.de, ate: per.ate } : null, ...(usuarios ? { usuarios } : {}), leia_me: LEIA_ME });

  /* ---------- histórico dos backups feitos neste aparelho ---------- */
  const HIST = 'gvc.bk.hist';
  const historico = () => { try { return JSON.parse(localStorage.getItem(HIST) || '[]'); } catch { return []; } };
  const anotar = (q, per, n) => { try { localStorage.setItem(HIST, JSON.stringify([{ q, t: hoje(), p: per.rot, n }, ...historico()].slice(0, 8))); } catch { /* sem espaço: tudo bem */ } };
  const NOME_H = { minha: '💾 Minha conta', tudo: '👑 Todas as contas', conta: '👤 Uma conta' };
  const rotPer = p => (p === 'tudo' ? 'todo o período' : /^\d{4}-\d{2}$/.test(p) ? mesLabel(p) : /^\d{4}$/.test(p) ? 'ano ' + p : String(p).split('_a_').map(dataBR).join(' a '));

  /* ---------- BACKUP ---------- */
  async function coletar(escopo, per, cr, prog, conta) {
    const tabelas = {};
    const usuarios = escopo === 'tudo' ? (await banco('usuarios', cr)).usuarios : conta ? [{ id: conta.id, email: conta.email }] : undefined;
    for (const t of TAB) {
      let off = 0, linhas = [];
      for (let k = 0; k < 500; k++) {
        const r = conta ? await banco('admin_backup_conta', { user_id: conta.id, tabela: t, de: per.de, ate: per.ate, off, ...cr }) : await banco('backup', { escopo, tabela: t, de: per.de, ate: per.ate, off, ...cr });
        linhas = linhas.concat(r.linhas); off = r.off; prog(`${ROT[t]}: ${linhas.length}`);
        if (r.fim) break;
      }
      tabelas[t] = linhas;
    }
    return { tabelas, usuarios };
  }
  async function gerar(escopo, forcarTudo, perFixo) {
    const per = perFixo || periodo(forcarTudo, escopo === 'tudo' ? 'adm' : 'bk'); if (!per) return;
    let cr = {};
    if (escopo === 'tudo') {
      cr = await autenticar({ icone: '👑', titulo: 'Backup de todas as contas?', texto: 'O arquivo terá os dados financeiros de TODAS as contas. Guarde em lugar seguro e não envie para ninguém.', ok: 'Gerar backup' });
      if (!cr) return;
    }
    const nome = `gvc-capital-backup-${escopo === 'tudo' ? 'todas' : 'minha'}${per.rot !== 'tudo' ? '-' + per.rot : ''}-${hoje()}.json`;
    const d = await destino(nome); if (!d) return;
    const cg = carga('Gerando backup…', 'Lendo o banco de dados');
    try {
      const { tabelas, usuarios } = await coletar(escopo, per, cr, t => cg.set(t));
      const arq = Object.assign(await montarBackup(tabelas, VERSAO), cabecalho(escopo, per, usuarios));
      cg.set('Salvando o arquivo');
      await gravar(d, JSON.stringify(arq));
      const contagem = Object.fromEntries(TAB.map(t => [t, tabelas[t].length]));
      registrar(escopo === 'tudo' ? 'backup_tudo' : 'backup_minha', { periodo: per.rot, linhas: contagem });
      anotar(escopo, per, contagem.lancamentos);
      if (per.rot === 'tudo') localStorage.setItem(escopo === 'tudo' ? 'gvc.bk.tudo' : 'gvc.bk.minha', hoje());
      cg.fim();
      toast(`Backup salvo 💾 · ${contagem.lancamentos} lançamentos`);
      if (rota() === 'backup') view();
    } catch (e) { cg.fim(); falha(e); }
  }
  async function copiaSeguranca(escopo, cr, cg) {
    const { tabelas, usuarios } = await coletar(escopo, { de: null, ate: null }, cr, t => cg.set('Cópia de segurança antes de trocar: ' + t));
    const arq = Object.assign(await montarBackup(tabelas, VERSAO), cabecalho(escopo, null, usuarios));
    baixar(new Blob([JSON.stringify(arq)], { type: 'application/json' }), `gvc-capital-copia-antes-de-restaurar-${hoje()}.json`);
  }

  /* ---------- RESTAURAR ---------- */
  const escolherArquivo = () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = () => res(i.files[0] || null); i.oncancel = () => res(null); i.click(); });
  function lotes(dados, max = 2500000) {
    const out = []; let atual = {}, tam = 0;
    const fecha = () => { if (Object.keys(atual).length) out.push(atual); atual = {}; tam = 0; };
    for (const t of TAB) {
      let rows = dados[t] || [];
      if (t === 'lancamentos') rows = rows.slice().sort((a, b) => (a.estorno_de ? 1 : 0) - (b.estorno_de ? 1 : 0)); // original antes do estorno
      for (const r of rows) { const n = JSON.stringify(r).length + 1; if (tam + n > max && tam) fecha(); (atual[t] = atual[t] || []).push(r); tam += n; }
    }
    fecha(); return out.length ? out : [{}];
  }
  async function restaurar(escopo) {
    const tudo = escopo === 'tudo';
    const f = await escolherArquivo(); if (!f) return;
    let o; try { o = JSON.parse(await f.text()); } catch { return aviso('❌', 'Arquivo inválido', 'Não consegui ler esse arquivo.'); }
    const ver = await verificarBackup(o);
    if (!ver.ok) return aviso('❌', 'Backup com problema', ver.erro);
    const dele = o.escopo || 'minha';
    if (tudo && dele !== 'tudo') return aviso('🚫', 'Este backup é de uma conta só', 'Para restaurar todas as contas, use um backup gerado em “Backup de todas as contas”.');
    if (!tudo && dele === 'tudo') return aviso('🚫', 'Este backup é de todas as contas', 'Ele só pode ser restaurado por “Restaurar todas as contas”, na área do administrador.');
    const cfg = o.tabelas.config;
    const dados = { ...o.tabelas, config: Array.isArray(cfg) ? cfg : (cfg ? [cfg] : []) };
    const resumo = TAB.filter(t => (dados[t] || []).length).map(t => `<li>${EMO[t]} ${dados[t].length} ${ROT[t]}</li>`).join('') || '<li>Backup vazio</li>';
    const per = o.periodo ? ` · lançamentos de ${dataBR(o.periodo.de)} a ${dataBR(o.periodo.ate)}` : '';
    const { r: modo } = await popup({
      icone: '📂', titulo: 'Restaurar este backup?',
      texto: `Gerado em ${dataBR(String(o.gerado).slice(0, 10))} (v${ver.versao})${per}.`,
      html: `<ul style="list-style:none;margin:0 0 10px;text-align:left">${resumo}</ul><p class="hint"><b>Adicionar:</b> só entra o que ainda não existe, nada é apagado.<br><b>Substituir:</b> apaga ${tudo ? 'o banco inteiro' : 'tudo da sua conta'} e coloca o backup no lugar.</p>`,
      botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: '➕ Adicionar o que falta', r: 'add' }, { t: '♻️ Substituir tudo', r: 'sub', cls: 'perigo' }]
    });
    if (!modo) return;
    const substituir = modo === 'sub';
    let senha, cr = {};
    if (substituir) {
      const v = await confirmar({ icone: '♻️', titulo: 'Substituir TUDO pelo backup?', texto: tudo ? 'Isso apaga o banco de dados INTEIRO (todas as contas) e coloca o backup no lugar. Uma cópia de segurança será baixada antes.' : 'Tudo da sua conta será apagado e trocado pelo backup. Uma cópia de segurança será baixada antes.', ok: 'Substituir', palavra: 'SUBSTITUIR', senha: true });
      if (!v) return; senha = v.s;
    } else if (tudo) {
      cr = await autenticar({ icone: '➕', titulo: 'Adicionar dados do backup?', texto: 'Só entra o que ainda não existe. Nada do que já está aí é apagado ou alterado.', ok: 'Adicionar' });
      if (!cr) return;
    } else {
      const v = await confirmar({ icone: '➕', titulo: 'Adicionar dados do backup?', texto: 'Só entra o que ainda não existe. Nada do que já está aí é apagado ou alterado.', ok: 'Adicionar', perigo: false });
      if (!v) return;
    }
    const cg = carga('Restaurando…', 'Preparando');
    try {
      if (substituir && tudo) { if (!valida()) await liberarCom(senha); cr = { liberacao: lib.token }; }
      if (substituir) await copiaSeguranca(escopo, cr, cg);
      const partes = lotes(dados), total = { tabelas: {}, pulados: 0, sem_conta: [] };
      for (let i = 0; i < partes.length; i++) {
        cg.set(`Enviando parte ${i + 1} de ${partes.length}`);
        const r = await banco('importar', { escopo, dados: partes[i], usuarios: tudo ? o.usuarios : undefined, substituir: substituir && i === 0, ...cr, senha: substituir && i === 0 ? senha : undefined });
        const t = tudo ? r.tabelas : r;
        for (const k of Object.keys(t || {})) total.tabelas[k] = (total.tabelas[k] || 0) + (Number(t[k]) || 0);
        if (tudo) { total.pulados += r.pulados || 0; for (const e of r.sem_conta || []) if (!total.sem_conta.includes(e)) total.sem_conta.push(e); }
      }
      registrar(tudo ? 'importar_tudo' : 'importar_minha', { substituir, linhas: total.tabelas });
      cg.set('Atualizando o app'); await carregar(); cg.fim(); view();
      const n = soma(total.tabelas);
      const extra = tudo && (total.pulados || total.sem_conta.length) ? `<p class="hint">⚠️ ${total.pulados} linhas ficaram de fora porque a conta delas não existe neste banco${total.sem_conta.length ? ' (' + total.sem_conta.map(esc).join(', ') + ')' : ''}. Crie essas contas em Authentication > Users e restaure de novo com “Adicionar”.</p>` : '';
      aviso('✅', 'Backup restaurado', n ? `${n} registros entraram.` : 'Nada novo para adicionar: tudo do backup já estava aqui.', extra);
    } catch (e) { cg.fim(); falha(e); }
  }

  /* ---------- ADMINISTRADOR ---------- */
  async function apagarTudo() {
    const ult = localStorage.getItem('gvc.bk.tudo');
    const { r } = await popup({
      icone: '☢️', titulo: 'Apagar o banco de dados inteiro?',
      texto: 'Isso apaga os dados de TODAS as contas (rendas, contas, caixinhas, dívidas, gastos fixos e lançamentos). Os logins continuam existindo, só que vazios. Não dá para desfazer.',
      html: ult ? `<p class="hint">Último backup completo feito neste aparelho: ${dataBR(ult)}.</p>` : '<p class="hint neg">Você ainda não fez backup completo neste aparelho.</p>',
      botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: '💾 Fazer backup antes', r: 'bk' }, { t: 'Continuar', r: 'go', cls: 'perigo' }]
    });
    if (r === 'bk') return gerar('tudo', true);
    if (r !== 'go') return;
    const v = await confirmar({ icone: '☢️', titulo: 'Última confirmação', texto: 'Os dados de todas as contas serão apagados para sempre.', ok: 'Apagar banco inteiro', palavra: 'APAGAR TUDO', senha: true });
    if (!v) return;
    await banco('apagar_tudo', { senha: v.s, confirmacao: 'APAGAR TUDO' });
    await carregar(); view();
    aviso('✅', 'Banco apagado', 'Todos os dados foram apagados. Os logins continuam ativos.');
  }
  async function auditoria() {
    const cr = await autenticar({ icone: '🧾', titulo: 'Registro de ações', texto: 'Confirme para abrir o registro.', ok: 'Abrir' }); if (!cr) return;
    const { itens } = await banco('auditoria', cr);
    const lista = (itens || []).map(i => `<li style="margin-bottom:8px"><b>${esc(NOME_ACAO[i.acao] || i.acao)}</b><br><small class="mut">${esc(quando(i.quando))} · ${esc(i.email || '')}</small></li>`).join('');
    aviso('🧾', 'Registro de ações', itens && itens.length ? '' : 'Nenhuma ação registrada ainda.', itens && itens.length ? `<ul style="list-style:none;margin:0;text-align:left;max-height:50vh;overflow:auto">${lista}</ul>` : '');
  }

  /* ---------- painel do administrador ---------- */
  const KB = n => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const quando = iso => { if (!iso) return 'nunca'; const d = new Date(iso); return `${dataBR(String(iso).slice(0, 10))} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };
  function painelHtml(v, contas, checks, itens) {
    const total = TAB.reduce((n, t) => n + ((v.tabelas[t] || {}).linhas || 0), 0), ruins = checks.filter(x => !x.ok).length, maior = Math.max(1, ...TAB.map(t => (v.tabelas[t] || {}).bytes || 0));
    const tab = TAB.map(t => { const x = v.tabelas[t] || {}; return `<div style="margin-top:8px"><div class="kv" style="border:0;padding:0"><span>${EMO[t]} ${ROT[t]}</span><small class="mut">${x.linhas || 0} registros · ${KB(x.bytes || 0)}</small></div><div class="mini"><i style="width:${Math.max(2, Math.round((x.bytes || 0) / maior * 100))}%"></i></div></div>`; }).join('');
    const seg = checks.map(x => `<div class="kv"><span>${x.ok ? '✅' : '⚠️'} ${esc(x.titulo)}</span><small class="mut">${esc(x.detalhe)}</small></div>`).join('');
    const cts = contas.map(u => `<div class="adm-row"><div class="sp"><b>${esc(u.email)}</b>${u.voce ? ' <span class="badge">você</span>' : ''}<small class="mut" style="display:block">criada ${esc(dataBR(String(u.criada_em).slice(0, 10)))} · último acesso ${esc(quando(u.ultimo_acesso))}</small><small class="mut" style="display:block">${u.lancamentos} lançamentos · ${u.contas} contas · ${u.caixinhas} caixinhas · ${u.rendas} rendas · ${u.dividas} dívidas · ${u.fixos} fixos</small></div><button class="btn sm sec" data-a="admBkConta" data-id="${esc(u.id)}" data-email="${esc(u.email)}" aria-label="Backup desta conta">💾</button>${u.voce ? '' : `<button class="btn sm perigo" data-a="admApagaConta" data-id="${esc(u.id)}" data-email="${esc(u.email)}" aria-label="Apagar os dados desta conta">🗑️</button>`}</div>`).join('');
    const reg = itens.length ? itens.slice(0, 15).map(i => `<div class="kv"><span>${esc(NOME_ACAO[i.acao] || i.acao)}<small class="mut" style="display:block">${esc(quando(i.quando))} · ${esc(i.email || '')}</small></span></div>`).join('') : '<small class="mut">Nada registrado ainda.</small>';
    const ult = localStorage.getItem('gvc.bk.tudo');
    return `<div class="cols"><div class="col">
      <div class="card grid adm"><h2>Armazenamento 💽</h2>
        <div class="kv"><span>👥 Contas</span><b>${v.contas}</b></div>
        <div class="kv"><span>🗃️ Registros no banco</span><b>${total}</b></div>
        <div class="kv"><span>💽 Tamanho dos dados</span><b>${KB(v.bytes)}</b></div>
        <div class="kv"><span>🕒 Último lançamento</span><b>${esc(quando(v.ultimo_lancamento))}</b></div>
        ${tab}
        <p class="hint">Aqui só aparecem números e datas. Valores em dinheiro e descrições das contas não são mostrados.</p></div>
      <div class="card grid adm"><h2>Segurança 🛡️</h2>
        ${ruins ? `<b class="neg">⚠️ ${ruins} ${ruins === 1 ? 'item pede' : 'itens pedem'} atenção</b>` : '<b class="pos">✅ Tudo certo por dentro do banco</b>'}
        ${seg}
        <button class="btn sec" data-a="admRecarregar">🔄 Verificar de novo</button></div>
      <div class="card grid adm"><h2>Lembrete mensal ⏰</h2>
        <p class="hint">No último dia de cada mês o app avisa quando você abre (e nos 5 primeiros dias do mês, se esquecer) para fazer o backup de <b>todas as contas</b>.</p>
        <small class="mut">${ult ? `Último backup completo: ${dataBR(ult)}` : 'Nenhum backup completo feito neste aparelho ainda.'}</small>
        <button class="btn sec" data-a="bkIcs">📅 Lembrete no calendário do celular</button>
        <button class="btn sec" data-a="bkNotif">🔔 Ativar avisos neste aparelho</button>
        <small class="mut">Para ser avisado mesmo sem abrir o app, use o calendário.</small></div>
    </div><div class="col">
      <div class="card grid adm"><h2>Backup do banco de dados 📦</h2>
        <p class="hint">Todas as contas num arquivo só, pronto para levar para outro banco.</p>
        ${SELETOR('adm')}
        <button class="btn" data-a="bkTudo">👑 Backup de todas as contas</button>
        <button class="btn sec" data-a="bkRestTudo">📂 Subir backup de todas as contas</button>
        <button class="btn perigo" data-a="bkApagarTudo">☢️ Apagar o banco de dados inteiro</button>
        <button class="btn sec" data-a="admBloquear">🔒 Bloquear o painel agora</button></div>
      <div class="card grid adm"><h2>Contas 👥</h2><p class="hint">💾 baixa o backup da conta. 🗑️ apaga só os dados dela (o login continua).</p>${cts}</div>
      <div class="card grid adm"><h2>Registro de ações 🧾</h2>${reg}
        <button class="btn sec" data-a="bkAuditoria">Ver mais</button></div>
    </div></div>`;
  }
  async function carregarPainel() {
    if (!$('#admBox') || !valida()) return;
    const cr = { liberacao: lib.token }, abrir = !lib.aberto; lib.aberto = true;
    try {
      const [vis, ct, sg, au] = await Promise.all([banco('admin_visao', { ...cr, abrir }), banco('admin_contas', cr), banco('admin_seguranca', cr), banco('auditoria', cr)]);
      const box = $('#admBox'); if (box) box.innerHTML = painelHtml(vis, ct.contas || [], sg.checks || [], au.itens || []);
    } catch (e) { if (e.status === 423 || e.status === 403) { bloquear(); if (rota() === 'admin') view(); } falha(e); }
  }
  const painel = () => {
    if (!S.admin) { setTimeout(() => { location.hash = '#/home'; }, 0); return ''; }
    const cab = topo('Admin 🛡️', 'Só você enxerga esta aba', '#/mais');
    if (!valida()) return `${cab}<div class="card grid adm" style="max-width:520px"><h2>Área protegida 🔐</h2><p class="hint">Digite a sua senha para abrir. A liberação dura 10 minutos e some se você ficar fora do app por mais de 3 minutos.</p><button class="btn" data-a="admEntrar">🔓 Entrar com a minha senha</button></div>`;
    setTimeout(carregarPainel, 0);
    return `${cab}<div id="admBox"><div class="card"><small class="mut">Carregando o painel…</small></div></div>`;
  };
  async function backupConta(id, email) {
    const cr = await autenticar({ icone: '💾', titulo: 'Backup desta conta?', texto: `O arquivo terá os dados financeiros de ${email}. Guarde em lugar seguro.`, ok: 'Gerar backup' }); if (!cr) return;
    const d = await destino(`gvc-capital-backup-conta-${email.split('@')[0].replace(/[^a-z0-9._-]/gi, '')}-${hoje()}.json`); if (!d) return;
    const cg = carga('Gerando backup…', email), per = { de: null, ate: null };
    try {
      const { tabelas, usuarios } = await coletar('conta', per, cr, t => cg.set(t), { id, email });
      const arq = Object.assign(await montarBackup(tabelas, VERSAO), cabecalho('tudo', per, usuarios));
      await gravar(d, JSON.stringify(arq)); anotar('conta', per, (tabelas.lancamentos || []).length); cg.fim(); toast('Backup da conta salvo 💾');
    } catch (e) { cg.fim(); falha(e); }
  }
  async function apagarConta(id, email) {
    const v = await confirmar({ icone: '🗑️', titulo: 'Apagar os dados desta conta?', texto: `Tudo de ${email} será apagado (o login continua existindo). Uma cópia de segurança será baixada antes. Não dá para desfazer.`, ok: 'Apagar dados', palavra: 'APAGAR', senha: true });
    if (!v) return;
    const cg = carga('Apagando…', 'Fazendo a cópia de segurança'), per = { de: null, ate: null };
    try {
      if (!valida()) await liberarCom(v.s);
      const { tabelas, usuarios } = await coletar('conta', per, { liberacao: lib.token }, t => cg.set('Cópia de segurança: ' + t), { id, email });
      const arq = Object.assign(await montarBackup(tabelas, VERSAO), cabecalho('tudo', per, usuarios));
      baixar(new Blob([JSON.stringify(arq)], { type: 'application/json' }), `gvc-capital-copia-antes-de-apagar-${email.split('@')[0].replace(/[^a-z0-9._-]/gi, '')}-${hoje()}.json`);
      cg.set('Apagando os dados');
      await banco('admin_apagar_conta', { user_id: id, confirmacao: 'APAGAR', senha: v.s });
      cg.fim(); view(); aviso('✅', 'Dados apagados', `Os dados de ${email} foram apagados. O login continua ativo.`);
    } catch (e) { cg.fim(); falha(e); }
  }

  /* ---------- lembrete do último dia do mês (só administrador) ---------- */
  function lembreteMensal() {
    if (!S.admin) return;
    const h = hoje(), [y, m, d] = h.split('-').map(Number), ult = new Date(y, m, 0).getDate();
    const alvo = d === ult ? h.slice(0, 7) : d <= 5 ? addMes(h.slice(0, 7), -1) : null;
    if (!alvo) return;
    if ((localStorage.getItem('gvc.bk.tudo') || '') >= `${alvo}-25`) return;   // já fez o backup completo deste fim de mês
    if (localStorage.getItem('gvc.bk.lembrei') === h) return;                  // avisa 1 vez por dia
    localStorage.setItem('gvc.bk.lembrei', h);
    const texto = 'Faça o backup de TODAS as contas e guarde o arquivo em lugar seguro.';
    try {
      if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker)
        navigator.serviceWorker.ready.then(r => r.showNotification('GVC Capital · hora do backup 💾', { body: texto, icon: '/assets/icons/icon-192.png', badge: '/assets/icons/icon-192.png', tag: 'gvc-backup', data: { url: '/#/admin' } }));
    } catch { /* sem aviso do sistema */ }
    popup({ icone: '💾', titulo: d === ult ? 'Hoje é o último dia do mês' : 'Faltou o backup do mês', texto, botoes: [{ t: 'Depois', r: false, cls: 'sec' }, { t: 'Ir para o backup', r: true }] })
      .then(({ r }) => { if (r) location.hash = '#/admin'; });
  }
  const mostrarAdmin = () => { const a = document.querySelector('.side [data-r="admin"]'); if (a) a.style.display = S.admin ? '' : 'none'; };
  async function descobrirAdmin() {
    const antes = S.admin;
    try {
      const r = await banco('eu');
      S.admin = r.admin === true; S.bancoPronto = r.pronto !== false;
      localStorage.setItem('gvc.adm', S.admin ? '1' : '0');
    } catch { return; }
    mostrarAdmin();
    if ((antes !== S.admin || !S.bancoPronto) && ['admin', 'mais', 'backup'].includes(rota())) view();
    setTimeout(lembreteMensal, 1600);
  }

  /* ---------- aba Backup (para todo mundo) ---------- */
  const SELETOR = pre => `${campo('Período dos lançamentos', `<select id="${pre}Per"><option value="tudo">Todo o período</option><option value="mes">Este mês</option><option value="mespass">Mês passado</option><option value="ano">Este ano</option><option value="datas">Escolher datas…</option></select>`)}
        <div class="row2" id="${pre}Datas" style="display:none">${campo('De', `<input type="date" id="${pre}De">`)}${campo('Até', `<input type="date" id="${pre}Ate">`)}</div>`;
  const pagina = () => {
    const minha = localStorage.getItem('gvc.bk.minha'), hist = historico();
    const meses = {}; for (const l of S.lanc) { const m = String(l.data).slice(0, 7); meses[m] = (meses[m] || 0) + 1; }
    const lista = Object.keys(meses).sort().reverse();
    const linha = m => `<div class="adm-row"><div class="sp"><b>${esc(mesLabel(m))}</b><small class="mut" style="display:block">${meses[m]} ${meses[m] === 1 ? 'lançamento' : 'lançamentos'}</small></div><button class="btn sm sec" data-a="bkMes" data-m="${m}" aria-label="Backup de ${esc(mesLabel(m))}">💾 Baixar</button></div>`;
    const porMes = lista.length
      ? lista.slice(0, 6).map(linha).join('') + (lista.length > 6 ? `<details><summary class="mut">Meses anteriores (${lista.length - 6})</summary>${lista.slice(6).map(linha).join('')}</details>` : '')
      : '<small class="mut">Quando você tiver lançamentos, cada mês aparece aqui.</small>';
    const h = hist.length ? hist.map(i => `<div class="kv"><span>${NOME_H[i.q] || '💾 Backup'}<small class="mut" style="display:block">${esc(dataBR(i.t))} · ${esc(rotPer(i.p))}</small></span><small class="mut">${i.n} lanç.</small></div>`).join('') : '<small class="mut">Nenhum backup feito neste aparelho ainda.</small>';
    return `${topo('Backup 💾', 'Seus dados com você, em um arquivo seu', '#/mais')}
    ${S.bancoPronto ? '' : '<div class="card"><b>⚠️ Falta atualizar o banco de dados</b><p class="hint" style="margin-top:6px">Peça para quem administra o app rodar o SQL v1.5 no Supabase.</p></div>'}
    <div class="cols"><div class="col">
      <div class="card grid"><h2>Backup da minha conta 💾</h2>
        <p class="hint">Gera um arquivo <b>.json</b> só com os dados da <b>sua</b> conta. É um formato aberto: dá para guardar onde quiser e levar para outro sistema.</p>
        ${SELETOR('bk')}
        <p class="hint">O período vale para os lançamentos. Contas, caixinhas, rendas e o resto vão sempre completos.</p>
        <button class="btn" data-a="bkMinha">💾 Gerar backup</button>
        ${minha ? `<small class="mut">Último backup completo da sua conta: ${dataBR(minha)}</small>` : ''}
      </div>
      <div class="card grid"><h2>Backup de cada mês 🗓️</h2>
        <p class="hint">Um arquivo por mês, com um toque.</p>${porMes}
      </div>
      <div class="card grid"><h2>Últimos backups neste aparelho 🕘</h2>${h}</div>
    </div><div class="col">
      <div class="card grid"><h2>Subir um backup 📂</h2>
        <p class="hint">Escolha um arquivo de backup. Você decide se só adiciona o que falta ou se substitui tudo (a substituição baixa uma cópia de segurança antes).</p>
        <button class="btn sec" data-a="bkRestMinha">📂 Escolher arquivo</button>
      </div>
      <div class="card grid"><h2>Sobre o arquivo ℹ️</h2>
        <p class="hint">O backup é um JSON com uma lista por tabela, datas em AAAA-MM-DD e uma impressão digital (sha256) que detecta se o arquivo foi alterado. Qualquer banco de dados consegue importar. Ninguém além de você consegue baixar a sua conta.</p>
      </div>
      <div class="card grid"><h2>Zona de perigo ⚠️</h2>
        <p class="hint">Remove rendas, contas, caixinhas, dívidas, gastos fixos, lançamentos e perfil da sua conta. Não dá para desfazer. Faça um backup antes.</p>
        <button class="btn perigo" data-a="wipe">🗑️ Apagar todos os meus dados</button>
      </div>
    </div></div>`;
  };

  document.addEventListener('change', e => { const id = e.target && e.target.id; if (id === 'bkPer' || id === 'admPer') { const d = $(id === 'bkPer' ? '#bkDatas' : '#admDatas'); if (d) d.style.display = e.target.value === 'datas' ? 'grid' : 'none'; } });

  return {
    V: { backup: pagina, admin: painel, banco: () => { setTimeout(() => { location.hash = '#/backup'; }, 0); return ''; } },
    A: {
      bkMinha: () => gerar('minha'),
      bkTudo: () => gerar('tudo'),
      bkRestMinha: () => restaurar('minha'),
      bkRestTudo: () => restaurar('tudo'),
      bkApagarTudo: apagarTudo,
      bkAuditoria: auditoria,
      bkMes: el => { const m = el.dataset.m; return gerar('minha', false, { de: m + '-01', ate: ultimoDia(m), rot: m }); },
      admEntrar: async () => { if (await autenticar({ icone: '🔐', titulo: 'Entrar no painel', texto: 'Digite a sua senha para abrir o painel do administrador.', ok: 'Entrar' })) view(); },
      admBloquear: () => { bloquear(); view(); toast('Painel bloqueado 🔒'); },
      admRecarregar: () => carregarPainel(),
      admBkConta: el => backupConta(el.dataset.id, el.dataset.email),
      admApagaConta: el => apagarConta(el.dataset.id, el.dataset.email),
      bkNotif: async () => {
        if (!('Notification' in window)) return aviso('🔕', 'Sem suporte', 'Este navegador não permite avisos.');
        const p = await Notification.requestPermission();
        toast(p === 'granted' ? 'Avisos ativados 🔔' : 'Avisos não liberados', p !== 'granted');
      },
      bkIcs: () => {
        const p2 = n => String(n).padStart(2, '0'), n = new Date(), u = new Date(n.getFullYear(), n.getMonth() + 1, 0);
        const dia = `${u.getFullYear()}${p2(u.getMonth() + 1)}${p2(u.getDate())}`, agora = n.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
        const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GVC Capital//Backup//PT', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:gvc-capital-backup-mensal@gvc-capital', `DTSTAMP:${agora}`,
          `DTSTART:${dia}T090000`, `DTEND:${dia}T093000`, 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1', 'SUMMARY:💾 Backup do GVC Capital',
          'DESCRIPTION:Abra o GVC Capital > Conta > Opções avançadas > Banco de dados e faça o backup de todas as contas.',
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Backup do GVC Capital', 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
        baixar(new Blob([ics], { type: 'text/calendar' }), 'lembrete-backup-gvc-capital.ics');
        toast('Abra o arquivo para adicionar ao calendário 📅');
      }
    },
    MUT: ['bkRestMinha', 'bkRestTudo', 'bkApagarTudo', 'admApagaConta'],
    descobrirAdmin, lembreteMensal, registrar, mostrarAdmin
  };
}
