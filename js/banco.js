// Banco de dados (v1.5): backup, restauração, administrador e lembrete mensal.
// Fica fora do app.js para o arquivo principal não crescer demais. Quem recebe as peças do app é criarBanco().
import { banco } from './api.js';
import { montarBackup, verificarBackup } from './calc.js';

const TAB = ['config', 'rendas', 'contas', 'caixinhas', 'dividas', 'fixos', 'testes', 'lancamentos'];
const ROT = { config: 'perfil', rendas: 'rendas', contas: 'contas', caixinhas: 'caixinhas', dividas: 'dívidas', fixos: 'gastos fixos', testes: 'testes grátis', lancamentos: 'lançamentos' };
const EMO = { config: '⚙️', rendas: '💰', contas: '🏦', caixinhas: '🎯', dividas: '💳', fixos: '📌', testes: '🎁', lancamentos: '🧾' };
const LEIA_ME = 'Backup do GVC Capital. Cada chave de "tabelas" é uma tabela com uma lista de linhas (objetos). Datas em AAAA-MM-DD, dinheiro como número, ids em UUID. Para levar para outro banco, importe cada lista na tabela de mesmo nome (ex.: jsonb_populate_recordset no Postgres, insertMany no MongoDB). A chave "sha256" confere se o arquivo foi alterado.';

export function criarBanco(c) {
  const { S, $, esc, toast, popup, aviso, confirmar, hoje, dataBR, addMes, view, rota, carregar, falha, topo, campo, baixar, VERSAO } = c;
  S.admin = localStorage.getItem('gvc.adm') === '1'; // só mostra/esconde botões; quem manda é o banco
  S.bancoPronto = true;

  const ultimoDia = m => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}`; };
  const soma = o => Object.values(o).reduce((s, n) => s + (Number(n) || 0), 0);
  const registrar = (evento, detalhe) => banco('registrar', { evento, detalhe: detalhe || {} }).catch(() => {});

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
  function periodo(forcarTudo) {
    if (forcarTudo) return { de: null, ate: null, rot: 'tudo' };
    const k = $('#bkPer') ? $('#bkPer').value : 'tudo', h = hoje();
    if (k === 'mes') { const m = h.slice(0, 7); return { de: m + '-01', ate: ultimoDia(m), rot: m }; }
    if (k === 'mespass') { const m = addMes(h.slice(0, 7), -1); return { de: m + '-01', ate: ultimoDia(m), rot: m }; }
    if (k === 'ano') { const y = h.slice(0, 4); return { de: y + '-01-01', ate: y + '-12-31', rot: y }; }
    if (k === 'datas') {
      const de = $('#bkDe').value, ate = $('#bkAte').value;
      if (!de || !ate) { toast('Escolha as duas datas', true); return null; }
      if (de > ate) { toast('A data inicial vem antes da final', true); return null; }
      return { de, ate, rot: `${de}_a_${ate}` };
    }
    return { de: null, ate: null, rot: 'tudo' };
  }
  const cabecalho = (escopo, per, usuarios) => ({ formato: 'gvc-capital-backup', formato_versao: 2, escopo, periodo: per && per.de ? { de: per.de, ate: per.ate } : null, ...(usuarios ? { usuarios } : {}), leia_me: LEIA_ME });

  /* ---------- BACKUP ---------- */
  async function coletar(escopo, per, senha, prog) {
    const tabelas = {};
    const usuarios = escopo === 'tudo' ? (await banco('usuarios', { senha })).usuarios : undefined;
    for (const t of TAB) {
      let off = 0, linhas = [];
      for (let k = 0; k < 500; k++) {
        const r = await banco('backup', { escopo, tabela: t, de: per.de, ate: per.ate, off, senha });
        linhas = linhas.concat(r.linhas); off = r.off; prog(`${ROT[t]}: ${linhas.length}`);
        if (r.fim) break;
      }
      tabelas[t] = linhas;
    }
    return { tabelas, usuarios };
  }
  async function gerar(escopo, forcarTudo) {
    const per = periodo(forcarTudo); if (!per) return;
    let senha;
    if (escopo === 'tudo') {
      const v = await confirmar({ icone: '👑', titulo: 'Backup de todas as contas?', texto: 'O arquivo terá os dados financeiros de TODAS as contas. Guarde em lugar seguro e não envie para ninguém.', ok: 'Gerar backup', senha: true, perigo: false });
      if (!v) return; senha = v.s;
    }
    const nome = `gvc-capital-backup-${escopo === 'tudo' ? 'todas' : 'minha'}${per.rot !== 'tudo' ? '-' + per.rot : ''}-${hoje()}.json`;
    const d = await destino(nome); if (!d) return;
    const cg = carga('Gerando backup…', 'Lendo o banco de dados');
    try {
      const { tabelas, usuarios } = await coletar(escopo, per, senha, t => cg.set(t));
      const arq = Object.assign(await montarBackup(tabelas, VERSAO), cabecalho(escopo, per, usuarios));
      cg.set('Salvando o arquivo');
      await gravar(d, JSON.stringify(arq));
      const contagem = Object.fromEntries(TAB.map(t => [t, tabelas[t].length]));
      registrar(escopo === 'tudo' ? 'backup_tudo' : 'backup_minha', { periodo: per.rot, linhas: contagem });
      if (per.rot === 'tudo') localStorage.setItem(escopo === 'tudo' ? 'gvc.bk.tudo' : 'gvc.bk.minha', hoje());
      cg.fim();
      toast(`Backup salvo 💾 · ${contagem.lancamentos} lançamentos`);
      if (rota() === 'banco') view();
    } catch (e) { cg.fim(); falha(e); }
  }
  async function copiaSeguranca(escopo, senha, cg) {
    const { tabelas, usuarios } = await coletar(escopo, { de: null, ate: null }, senha, t => cg.set('Cópia de segurança antes de trocar: ' + t));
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
    let senha;
    if (substituir) {
      const v = await confirmar({ icone: '♻️', titulo: 'Substituir TUDO pelo backup?', texto: tudo ? 'Isso apaga o banco de dados INTEIRO (todas as contas) e coloca o backup no lugar. Uma cópia de segurança será baixada antes.' : 'Tudo da sua conta será apagado e trocado pelo backup. Uma cópia de segurança será baixada antes.', ok: 'Substituir', palavra: 'SUBSTITUIR', senha: true });
      if (!v) return; senha = v.s;
    } else {
      const v = await confirmar({ icone: '➕', titulo: 'Adicionar dados do backup?', texto: 'Só entra o que ainda não existe. Nada do que já está aí é apagado ou alterado.', ok: 'Adicionar', senha: tudo, perigo: false });
      if (!v) return; if (tudo) senha = v.s;
    }
    const cg = carga('Restaurando…', 'Preparando');
    try {
      if (substituir) await copiaSeguranca(escopo, senha, cg);
      const partes = lotes(dados), total = { tabelas: {}, pulados: 0, sem_conta: [] };
      for (let i = 0; i < partes.length; i++) {
        cg.set(`Enviando parte ${i + 1} de ${partes.length}`);
        const r = await banco('importar', { escopo, dados: partes[i], usuarios: tudo ? o.usuarios : undefined, substituir: substituir && i === 0, senha: (tudo || (substituir && i === 0)) ? senha : undefined });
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
    const { itens } = await banco('auditoria');
    const NOME = { backup_minha: '💾 Backup (própria conta)', backup_tudo: '👑 Backup de todas as contas', importar_minha: '📂 Restaurou na própria conta', importar_tudo: '👑 Restaurou todas as contas', apagar_minha: '🗑️ Apagou os próprios dados', apagar_tudo: '☢️ Apagou o banco inteiro' };
    const lista = (itens || []).map(i => `<li style="margin-bottom:8px"><b>${esc(NOME[i.acao] || i.acao)}</b><br><small class="mut">${esc(dataBR(String(i.quando).slice(0, 10)))} ${esc(new Date(i.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))} · ${esc(i.email || '')}</small></li>`).join('');
    aviso('🧾', 'Registro de ações', itens && itens.length ? '' : 'Nenhuma ação registrada ainda.', itens && itens.length ? `<ul style="list-style:none;margin:0;text-align:left;max-height:50vh;overflow:auto">${lista}</ul>` : '');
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
        navigator.serviceWorker.ready.then(r => r.showNotification('GVC Capital · hora do backup 💾', { body: texto, icon: '/assets/icons/icon-192.png', badge: '/assets/icons/icon-192.png', tag: 'gvc-backup', data: { url: '/#/banco' } }));
    } catch { /* sem aviso do sistema */ }
    popup({ icone: '💾', titulo: d === ult ? 'Hoje é o último dia do mês' : 'Faltou o backup do mês', texto, botoes: [{ t: 'Depois', r: false, cls: 'sec' }, { t: 'Ir para o backup', r: true }] })
      .then(({ r }) => { if (r) location.hash = '#/banco'; });
  }
  async function descobrirAdmin() {
    try {
      const r = await banco('eu');
      S.admin = r.admin === true; S.bancoPronto = r.pronto !== false;
      localStorage.setItem('gvc.adm', S.admin ? '1' : '0');
    } catch { return; }
    if (rota() === 'banco') view();
    setTimeout(lembreteMensal, 1600);
  }

  /* ---------- a tela ---------- */
  const pagina = () => {
    const adm = S.admin === true, ult = localStorage.getItem('gvc.bk.tudo'), minha = localStorage.getItem('gvc.bk.minha');
    return `${topo('Banco de dados 🗄️', 'Backup, restauração e dados da conta', '#/conta')}
    ${S.bancoPronto ? '' : '<div class="card"><b>⚠️ Falta rodar o SQL v1.5</b><p class="hint" style="margin-top:6px">No Supabase, abra o SQL Editor e rode o arquivo <b>LOCAL/sql/v1.5.sql</b> para liberar o backup e a restauração.</p></div>'}
    <div class="cols"><div class="col">
      <div class="card grid"><h2>Backup 💾</h2>
        <p class="hint">Gera um arquivo <b>.json</b> com os dados da <b>sua</b> conta. É um formato aberto: dá para levar para qualquer outro banco de dados.</p>
        ${campo('Período dos lançamentos', '<select id="bkPer"><option value="tudo">Todo o período</option><option value="mes">Este mês</option><option value="mespass">Mês passado</option><option value="ano">Este ano</option><option value="datas">Escolher datas…</option></select>')}
        <div class="row2" id="bkDatas" style="display:none">${campo('De', '<input type="date" id="bkDe">')}${campo('Até', '<input type="date" id="bkAte">')}</div>
        <p class="hint">O período vale para os lançamentos. Contas, caixinhas, rendas e o resto vão sempre completos.</p>
        <button class="btn" data-a="bkMinha">💾 Backup da minha conta</button>
        ${minha ? `<small class="mut">Último backup completo da sua conta: ${dataBR(minha)}</small>` : ''}
      </div>
      <div class="card grid"><h2>Restaurar 📂</h2>
        <p class="hint">Escolha um arquivo de backup. Você decide se só adiciona o que falta ou se substitui tudo (a substituição baixa uma cópia de segurança antes).</p>
        <button class="btn sec" data-a="bkRestMinha">📂 Restaurar na minha conta</button>
      </div>
      <div class="card grid"><h2>Apagar 🗑️</h2>
        <p class="hint">Remove rendas, contas, caixinhas, dívidas, gastos fixos, lançamentos e perfil da sua conta. Não dá para desfazer. Faça um backup antes.</p>
        <button class="btn perigo" data-a="wipe">🗑️ Apagar todos os meus dados</button>
      </div>
    </div><div class="col">
      ${adm ? `<div class="card grid adm"><h2>Administrador 👑</h2>
        <p class="hint">Só o seu e-mail enxerga esta área. Tudo aqui pede a sua senha de novo.</p>
        <button class="btn" data-a="bkTudo">👑 Backup de todas as contas</button>
        <small class="mut" style="margin-top:-4px">Usa o período escolhido em “Backup”.</small>
        <button class="btn sec" data-a="bkRestTudo">📂 Restaurar todas as contas</button>
        <button class="btn sec" data-a="bkAuditoria">🧾 Registro de ações</button>
        <button class="btn perigo" data-a="bkApagarTudo">☢️ Apagar o banco de dados inteiro</button>
      </div>
      <div class="card grid adm"><h2>Lembrete mensal ⏰</h2>
        <p class="hint">No último dia de cada mês o app avisa quando você abre (e nos 5 primeiros dias do mês, se esquecer). O aviso pede o backup de <b>todas as contas</b>, com todo o período.</p>
        <small class="mut">${ult ? `Último backup completo: ${dataBR(ult)}` : 'Nenhum backup completo feito neste aparelho ainda.'}</small>
        <button class="btn sec" data-a="bkIcs">📅 Lembrete no calendário do celular</button>
        <button class="btn sec" data-a="bkNotif">🔔 Ativar avisos neste aparelho</button>
        <small class="mut">Para ser avisado mesmo sem abrir o app, use o calendário.</small>
      </div>` : ''}
      <div class="card grid"><h2>Sobre o arquivo ℹ️</h2>
        <p class="hint">O backup é um JSON com uma lista por tabela, datas em AAAA-MM-DD e uma impressão digital (sha256) que detecta se o arquivo foi alterado. Qualquer banco de dados consegue importar. Seus dados continuam só seus: ninguém consegue baixar a sua conta além de você${adm ? ' e do administrador' : ''}.</p>
      </div>
    </div></div>`;
  };

  document.addEventListener('change', e => { if (e.target && e.target.id === 'bkPer') { const d = $('#bkDatas'); if (d) d.style.display = e.target.value === 'datas' ? 'grid' : 'none'; } });

  return {
    V: { banco: pagina },
    A: {
      bkMinha: () => gerar('minha'),
      bkTudo: () => gerar('tudo'),
      bkRestMinha: () => restaurar('minha'),
      bkRestTudo: () => restaurar('tudo'),
      bkApagarTudo: apagarTudo,
      bkAuditoria: auditoria,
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
    MUT: ['bkRestMinha', 'bkRestTudo', 'bkApagarTudo'],
    descobrirAdmin, lembreteMensal, registrar
  };
}
