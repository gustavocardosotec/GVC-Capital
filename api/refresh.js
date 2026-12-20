// POST /api/refresh  { refresh_token }  ->  nova sessão (login automático)
const { env, json, body, session } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  if (!url || !key) return json(res, 503, { error: 'Servidor não configurado' });
  const { refresh_token } = body(req);
  if (typeof refresh_token !== 'string' || !refresh_token || refresh_token.length > 500)
    return json(res, 401, { error: 'Sessão expirada' });
  try {
    const r = await fetch(url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) return json(res, 401, { error: 'Sessão expirada' });
    return json(res, 200, session(j));
  } catch {
    return json(res, 502, { error: 'Sem conexão com o banco' });
  }
};
