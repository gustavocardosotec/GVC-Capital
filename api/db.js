// POST /api/db  { op, table, id, data }
// Ponte segura para o banco: usa o token do próprio usuário, então o RLS do
// Supabase garante que cada pessoa só enxerga e altera o que é dela.
const { env, json, body } = require('./_lib');

const TABELAS = ['config', 'rendas', 'contas', 'caixinhas', 'lancamentos'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  if (!url || !key) return json(res, 503, { error: 'Servidor não configurado' });
  const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!tok) return json(res, 401, { error: 'Não autenticado' });

  const { op, table, id, data } = body(req);
  if (JSON.stringify(data || {}).length > 400000) return json(res, 413, { error: 'Dados grandes demais' });

  let uid = null;
  try { uid = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).sub; } catch { /* RLS valida */ }

  const H = { apikey: key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const rest = async (path, opt = {}) => {
    const r = await fetch(url + '/rest/v1/' + path, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
    const t = await r.text();
    let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* vazio */ }
    if (!r.ok) {
      const e = new Error((j && j.message) || 'Erro no banco');
      e.status = r.status === 401 ? 401 : 400;
      throw e;
    }
    return { j, r };
  };
  // PostgREST limita 1000 linhas por pedido: pagina até acabar
  const tudo = async (path) => {
    let out = [];
    for (let i = 0; i < 20; i++) {
      const { j } = await rest(path, { headers: { 'Range-Unit': 'items', Range: `${i * 1000}-${i * 1000 + 999}` } });
      out = out.concat(j || []);
      if (!j || j.length < 1000) break;
    }
    return out;
  };

  try {
    if (op === 'all') {
      const [cfg, rendas, contas, caixinhas, lancamentos] = await Promise.all([
        tudo('config?select=*'),
        tudo('rendas?select=*&order=created_at.asc'),
        tudo('contas?select=*&order=created_at.asc'),
        tudo('caixinhas?select=*&order=created_at.asc'),
        tudo('lancamentos?select=*&order=data.desc,created_at.desc')
      ]);
      return json(res, 200, { config: cfg[0] || null, rendas, contas, caixinhas, lancamentos });
    }
    if (op === 'wipe') {
      await rest('rpc/wipe_my_data', { method: 'POST', body: '{}' });
      return json(res, 200, { ok: true });
    }
    if (!TABELAS.includes(table)) return json(res, 400, { error: 'Tabela inválida' });
    const d = { ...(data || {}) };
    delete d.id; delete d.created_at; delete d.user_id;

    if (op === 'insert') {
      const { j } = await rest(table, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...d, user_id: uid }) });
      return json(res, 200, j[0]);
    }
    if (op === 'upsert' && table === 'config') {
      d.updated_at = new Date().toISOString();
      const { j } = await rest('config?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ ...d, user_id: uid }) });
      return json(res, 200, j[0]);
    }
    if (op === 'update' || op === 'delete') {
      if (!UUID.test(String(id))) return json(res, 400, { error: 'Identificador inválido' });
      const q = `${table}?id=eq.${id}`;
      if (op === 'delete') { await rest(q, { method: 'DELETE' }); return json(res, 200, { ok: true }); }
      const { j } = await rest(q, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(d) });
      return json(res, 200, j[0] || {});
    }
    return json(res, 400, { error: 'Operação inválida' });
  } catch (e) {
    return json(res, e.status || 500, { error: e.status === 401 ? 'Sessão expirada' : (e.message || 'Erro') });
  }
};
