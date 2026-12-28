// POST /api/banco  { acao, ... }
// Backup, restauração e administração do banco. Usa o token do próprio usuário: quem decide
// o que cada pessoa pode fazer é o banco (funções do SQL v1.5 + RLS), nunca este arquivo.
// Sensíveis: pedem a senha (valendo uma "liberação" de 30 min) ou, se destrutivas, a senha na hora.
const { env, json, body, verificarSenha, emitirLiberacao, conferirLiberacao, LIBERACAO_MS } = require('./_lib');

const TABELAS = ['config', 'rendas', 'contas', 'caixinhas', 'dividas', 'fixos', 'testes', 'lancamentos', 'anexos'];
const EVENTOS = ['backup_minha', 'backup_tudo', 'importar_minha', 'importar_tudo', 'apagar_minha'];
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITE_CORPO = 4000000;   // a Vercel aceita ~4,5 MB por pedido
const LIMITE_RESPOSTA = 3000000;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  if (!url || !key) return json(res, 503, { error: 'Servidor não configurado' });
  const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!tok) return json(res, 401, { error: 'Não autenticado' });

  const b = body(req);
  const acao = String(b.acao || '');
  const H = { apikey: key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };

  const rpc = async (nome, args = {}) => {
    const r = await fetch(url + '/rest/v1/rpc/' + nome, { method: 'POST', headers: H, body: JSON.stringify(args) });
    const t = await r.text();
    let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* vazio */ }
    if (!r.ok) {
      let msg = (j && j.message) || 'Erro no banco';
      let st = r.status === 401 ? 401 : r.status === 403 || /sem permiss/i.test(msg) || /permission denied/i.test(msg) ? 403 : 400;
      if (j && j.code === 'PGRST202') { msg = nome === 'gvc_admin_uso' ? 'Falta rodar o setup.sql no Supabase (pasta LOCAL/sql/setup.sql).' : 'Falta rodar o SQL v1.5 no Supabase (pasta LOCAL/sql/v1.5.sql).'; st = 501; }
      if (st === 403) msg = 'Só o administrador pode fazer isso.';
      const e = new Error(msg); e.status = st; throw e;
    }
    return j;
  };
  // fresco = ação destrutiva: exige a senha NESTE pedido. Senão basta a liberação de 30 min (ou a senha).
  const senhaOk = async (fresco) => {
    if (!fresco && conferirLiberacao(tok, b.liberacao)) return null;
    if (!fresco && !b.senha) return json(res, 423, { error: 'Área protegida: digite a sua senha de novo.' });
    const v = await verificarSenha(url, key, tok, b.senha);
    return v.ok ? null : json(res, v.status, { error: v.msg });
  };
  // lê uma tabela em páginas até acabar ou chegar a ~3 MB
  const paginar = async (fn, extra, tabela, de, ate) => {
    const lim = tabela === 'lancamentos' ? 500 : tabela === 'anexos' ? 2 : 25;   // as outras têm logos; anexos são imagens (~0,5 MB cada)
    let off = Math.max(0, parseInt(b.off, 10) || 0), linhas = [], bytes = 0, fim = false;
    for (let k = 0; k < 60; k++) {
      const lote = (await rpc(fn, { ...extra, p_tabela: tabela, p_de: de, p_ate: ate, p_off: off, p_lim: lim })) || [];
      linhas = linhas.concat(lote); off += lote.length; bytes += JSON.stringify(lote).length;
      if (lote.length < lim) { fim = true; break; }
      if (bytes > LIMITE_RESPOSTA) break;
    }
    return { linhas, off, fim };
  };
  const checaTabela = () => {
    const tabela = String(b.tabela || ''), de = b.de || null, ate = b.ate || null;
    if (!TABELAS.includes(tabela)) return { erro: json(res, 400, { error: 'Tabela inválida' }) };
    if ((de && !DATA.test(de)) || (ate && !DATA.test(ate))) return { erro: json(res, 400, { error: 'Data inválida' }) };
    return { tabela, de, ate };
  };

  try {
    // ---- sou administrador? (quem decide é o banco; isto só mostra ou esconde os botões) ----
    if (acao === 'eu') {
      let admin = false, pronto = true;
      try { admin = (await rpc('gvc_eh_admin')) === true; } catch (e) { if (e.status === 501) pronto = false; if (e.status === 401) throw e; }
      return json(res, 200, { admin, pronto });
    }

    // ---- lê uma tabela, em páginas (cada pedido devolve até ~3 MB) ----
    if (acao === 'backup') {
      const tudo = b.escopo === 'tudo', c = checaTabela(); if (c.erro) return c.erro;
      if (tudo) { const f = await senhaOk(); if (f) return f; }
      return json(res, 200, await paginar(tudo ? 'gvc_backup_tudo' : 'gvc_backup_minha', {}, c.tabela, c.de, c.ate));
    }

    // ---- liberação de administrador: confere a senha 1 vez e entrega um selo de 10 minutos ----
    if (acao === 'liberar') {
      if ((await rpc('gvc_eh_admin')) !== true) return json(res, 403, { error: 'Só o administrador pode fazer isso.' });
      const f = await senhaOk(true); if (f) return f;
      return json(res, 200, { token: emitirLiberacao(tok), dur: LIBERACAO_MS });
    }

    if (acao === 'usuarios') {
      const f = await senhaOk(); if (f) return f;
      return json(res, 200, { usuarios: (await rpc('gvc_usuarios_backup')) || [] });
    }

    // ---- restaura (um pedaço por vez; o app divide o arquivo) ----
    if (acao === 'importar') {
      const tudo = b.escopo === 'tudo', dados = b.dados;
      if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return json(res, 400, { error: 'Backup inválido' });
      if (JSON.stringify(dados).length > LIMITE_CORPO) return json(res, 413, { error: 'Pedaço grande demais' });
      let linhas = 0;
      for (const k of Object.keys(dados)) {
        if (!TABELAS.includes(k)) return json(res, 400, { error: `Tabela desconhecida no backup: ${String(k).slice(0, 30)}` });
        if (!Array.isArray(dados[k]) || dados[k].some(x => !x || typeof x !== 'object' || Array.isArray(x))) return json(res, 400, { error: `Lista inválida no backup: ${k}` });
        linhas += dados[k].length;
      }
      if (linhas > 30000) return json(res, 413, { error: 'Pedaço grande demais' });
      const substituir = b.substituir === true;
      if (substituir) { const f = await senhaOk(true); if (f) return f; }
      else if (tudo) { const f = await senhaOk(); if (f) return f; }
      if (tudo) {
        const us = Array.isArray(b.usuarios) ? b.usuarios.filter(u => u && typeof u.id === 'string' && typeof u.email === 'string').slice(0, 500).map(u => ({ id: u.id, email: u.email })) : [];
        return json(res, 200, await rpc('gvc_importar_tudo', { p_dados: dados, p_usuarios: us, p_substituir: substituir }));
      }
      return json(res, 200, await rpc('gvc_importar_minha', { p_dados: dados, p_substituir: substituir }));
    }

    // ---- apagar o banco inteiro (administrador) ----
    if (acao === 'apagar_tudo') {
      if (String(b.confirmacao || '').trim().toUpperCase() !== 'APAGAR TUDO') return json(res, 400, { error: 'Confirmação incorreta' });
      const f = await senhaOk(true); if (f) return f;
      return json(res, 200, await rpc('gvc_apagar_tudo'));
    }

    if (acao === 'auditoria') {
      const f = await senhaOk(); if (f) return f;
      return json(res, 200, { itens: (await rpc('gvc_auditoria_lista', { p_lim: 40 })) || [] });
    }

    // ---- painel do administrador (números e datas; nunca valores em dinheiro) ----
    if (acao === 'admin_visao')    { const f = await senhaOk(); if (f) return f; return json(res, 200, await rpc('gvc_admin_visao', { p_abrir: b.abrir === true })); }
    if (acao === 'admin_uso')      { const f = await senhaOk(); if (f) return f; return json(res, 200, await rpc('gvc_admin_uso')); }
    if (acao === 'admin_contas')   { const f = await senhaOk(); if (f) return f; return json(res, 200, { contas: (await rpc('gvc_admin_contas')) || [] }); }
    if (acao === 'admin_seguranca') { const f = await senhaOk(); if (f) return f; return json(res, 200, { checks: (await rpc('gvc_checar_seguranca')) || [] }); }
    if (acao === 'admin_backup_conta') {
      if (!UUID.test(String(b.user_id || ''))) return json(res, 400, { error: 'Conta inválida' });
      const c = checaTabela(); if (c.erro) return c.erro;
      const f = await senhaOk(); if (f) return f;
      return json(res, 200, await paginar('gvc_backup_conta', { p_user: b.user_id }, c.tabela, c.de, c.ate));
    }
    if (acao === 'admin_apagar_conta') {
      if (!UUID.test(String(b.user_id || ''))) return json(res, 400, { error: 'Conta inválida' });
      if (String(b.confirmacao || '').trim().toUpperCase() !== 'APAGAR') return json(res, 400, { error: 'Confirmação incorreta' });
      const f = await senhaOk(true); if (f) return f;
      return json(res, 200, await rpc('gvc_apagar_conta', { p_user: b.user_id }));
    }

    if (acao === 'registrar') {
      if (!EVENTOS.includes(b.evento)) return json(res, 400, { error: 'Evento inválido' });
      const det = b.detalhe && typeof b.detalhe === 'object' && !Array.isArray(b.detalhe) ? b.detalhe : {};
      await rpc('gvc_registrar', { p_acao: b.evento, p_detalhe: det });
      return json(res, 200, { ok: true });
    }

    return json(res, 400, { error: 'Operação inválida' });
  } catch (e) {
    return json(res, e.status || 500, { error: e.status === 401 ? 'Sessão expirada' : (e.message || 'Erro') });
  }
};
