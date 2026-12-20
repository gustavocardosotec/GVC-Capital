// POST /api/login  { email, password }  ->  sessão do Supabase Auth
const { env, json, body, session } = require('./_lib');
const tentativas = new Map(); // freio simples contra força bruta (por instância)

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  if (!url || !key) return json(res, 503, { error: 'Servidor não configurado' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
  const h = tentativas.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - h.t > 15 * 60 * 1000) { h.n = 0; h.t = Date.now(); }
  if (h.n >= 6) return json(res, 429, { error: 'Muitas tentativas. Aguarde 15 minutos.' });

  const { email, password } = body(req);
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password ||
      email.length > 200 || password.length > 200)
    return json(res, 400, { error: 'Informe e-mail e senha' });

  try {
    const r = await fetch(url + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      h.n++; tentativas.set(ip, h);
      return json(res, 401, { error: 'E-mail ou senha incorretos' });
    }
    tentativas.delete(ip);
    return json(res, 200, session(j));
  } catch {
    return json(res, 502, { error: 'Não foi possível falar com o banco' });
  }
};
