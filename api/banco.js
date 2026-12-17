// POST /api/banco  { acao, ... }
// Backup, restauração e administração do banco. Usa o token do próprio usuário: quem decide
// o que cada pessoa pode fazer é o banco (funções do SQL v1.5 + RLS), nunca este arquivo.
// Operações sensíveis (todas as contas, restaurar substituindo, apagar tudo) pedem a senha de novo.
const { env, json, body, verificarSenha } = require('./_lib');

const TABELAS = ['config', 'rendas', 'contas', 'caixinhas', 'dividas', 'fixos', 'testes', 'lancamentos'];
const EVENTOS = ['backup_minha', 'backup_tudo', 'importar_minha', 'importar_tudo', 'apagar_minha'];
const DATA = /^\d{4}-\d{2}-\d{2}$/;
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
      if (j && j.code === 'PGRST202') { msg = 'Falta rodar o SQL v1.5 no Supabase (pasta LOCAL/sql/v1.5.sql).'; st = 501; }
      if (st === 403) msg = 'Só o administrador pode fazer isso.';
      const e = new Error(msg); e.status = st; throw e;
    }
    return j;
  };
  const senhaOk = async () => { const v = await verificarSenha(url, key, tok, b.senha); return v.ok ? null : json(res, v.status, { error: v.msg }); };

  try {
    // ---- sou administrador? (quem decide é o banco; isto só mostra ou esconde os botões) ----
    if (acao === 'eu') {
      let admin = false, pronto = true;
      try { admin = (await rpc('gvc_eh_admin')) === true; } catch (e) { if (e.status === 501) pronto = false; if (e.status === 401) throw e; }
      return json(res, 200, { admin, pronto });
    }

    // ---- lê uma tabela, em páginas (cada pedido devolve até ~3 MB) ----
    if (acao === 'backup') {
      const tabela = String(b.tabela || ''), tudo = b.escopo === 'tudo';
      if (!TABELAS.includes(tabela)) return json(res, 400, { error: 'Tabela inválida' });
      const de = b.de || null, ate = b.ate || null;
      if ((de && !DATA.test(de)) || (ate && !DATA.test(ate))) return json(res, 400, { error: 'Data inválida' });
      if (tudo) { const f = await senhaOk(); if (f) return f; }
      const fn = tudo ? 'gvc_backup_tudo' : 'gvc_backup_minha';
      const lim = tabela === 'lancamentos' ? 500 : 25;   // as outras têm logos (pesadas)
      let off = Math.max(0, parseInt(b.off, 10) || 0), linhas = [], bytes = 0, fim = false;
      for (let k = 0; k < 60; k++) {
        const lote = (await rpc(fn, { p_tabela: tabela, p_de: de, p_ate: ate, p_off: off, p_lim: lim })) || [];
        linhas = linhas.concat(lote); off += lote.length; bytes += JSON.stringify(lote).length;
        if (lote.length < lim) { fim = true; break; }
        if (bytes > LIMITE_RESPOSTA) break;
      }
      return json(res, 200, { linhas, off, fim });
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
      if (tudo || substituir) { const f = await senhaOk(); if (f) return f; }
      if (tudo) {
        const us = Array.isArray(b.usuarios) ? b.usuarios.filter(u => u && typeof u.id === 'string' && typeof u.email === 'string').slice(0, 500).map(u => ({ id: u.id, email: u.email })) : [];
        return json(res, 200, await rpc('gvc_importar_tudo', { p_dados: dados, p_usuarios: us, p_substituir: substituir }));
      }
      return json(res, 200, await rpc('gvc_importar_minha', { p_dados: dados, p_substituir: substituir }));
    }

    // ---- apagar o banco inteiro (administrador) ----
    if (acao === 'apagar_tudo') {
      if (String(b.confirmacao || '').trim().toUpperCase() !== 'APAGAR TUDO') return json(res, 400, { error: 'Confirmação incorreta' });
      const f = await senhaOk(); if (f) return f;
      return json(res, 200, await rpc('gvc_apagar_tudo'));
    }

    if (acao === 'auditoria') return json(res, 200, { itens: (await rpc('gvc_auditoria_lista', { p_lim: 30 })) || [] });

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
