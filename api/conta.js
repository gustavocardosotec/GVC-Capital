// POST /api/conta  { acao: 'senha', atual, nova }  ->  altera a senha do usuário logado
const { env, json, body, verificarSenha } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  if (!url || !key) return json(res, 503, { error: 'Servidor não configurado' });
  const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!tok) return json(res, 401, { error: 'Não autenticado' });
  const { acao, atual, nova } = body(req);
  if (acao !== 'senha') return json(res, 400, { error: 'Operação inválida' });
  if (typeof nova !== 'string' || nova.length < 8 || nova.length > 72) return json(res, 400, { error: 'A nova senha precisa ter de 8 a 72 caracteres' });
  if (nova === atual) return json(res, 400, { error: 'A nova senha precisa ser diferente da atual' });
  const v = await verificarSenha(url, key, tok, atual);
  if (!v.ok) return json(res, v.status, { error: v.msg });
  try {
    const r = await fetch(url + '/auth/v1/user', {
      method: 'PUT',
      headers: { apikey: key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: nova })
    });
    if (!r.ok) return json(res, 400, { error: 'Não foi possível alterar. Tente uma senha mais forte.' });
    return json(res, 200, { ok: true });
  } catch {
    return json(res, 502, { error: 'Não foi possível falar com o banco' });
  }
};
