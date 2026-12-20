// POST /api/logout  { global? }  ->  encerra a sessão (global = todos os aparelhos)
const { env, json, body } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
  const { global } = body(req);
  if (url && key && tok) {
    try {
      await fetch(url + '/auth/v1/logout?scope=' + (global ? 'global' : 'local'), {
        method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + tok }
      });
    } catch { /* o aparelho limpa de qualquer jeito */ }
  }
  return json(res, 200, { ok: true });
};
