// Utilitários do backend (Vercel). Arquivos com "_" não viram rota.
// As chaves vêm SOMENTE das variáveis de ambiente da Vercel.
exports.env = () => ({
  url: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  key: process.env.SUPABASE_PUBLISHABLE_KEY || ''
});

exports.json = (res, code, obj) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(code).json(obj);
};

exports.body = (req) => {
  const b = req.body;
  if (b && typeof b === 'object') return b;
  try { return JSON.parse(b || '{}'); } catch { return {}; }
};

exports.session = (j) => ({
  access_token: j.access_token,
  refresh_token: j.refresh_token,
  expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600)
});

// Confere a senha atual do usuário logado (usada em "alterar senha" e "apagar tudo").
// Freio simples contra tentativas em sequência (por usuário, por instância).
const freio = new Map();
exports.verificarSenha = async (url, key, tok, senha) => {
  let sub = 'x';
  try { sub = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).sub || 'x'; } catch { /* segue */ }
  const h = freio.get(sub) || { n: 0, t: Date.now() };
  if (Date.now() - h.t > 15 * 60 * 1000) { h.n = 0; h.t = Date.now(); }
  if (h.n >= 6) return { ok: false, status: 429, msg: 'Muitas tentativas. Aguarde 15 minutos.' };
  if (typeof senha !== 'string' || !senha || senha.length > 200) return { ok: false, status: 400, msg: 'Informe sua senha atual' };
  try {
    const u = await fetch(url + '/auth/v1/user', { headers: { apikey: key, Authorization: 'Bearer ' + tok } });
    const uj = await u.json().catch(() => ({}));
    if (!u.ok || !uj.email) return { ok: false, status: 401, msg: 'Sessão expirada' };
    const r = await fetch(url + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: uj.email, password: senha })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) { h.n++; freio.set(sub, h); return { ok: false, status: 403, msg: 'Senha incorreta' }; }
    freio.delete(sub);
    // encerra a sessão extra criada só para conferir a senha
    fetch(url + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + j.access_token } }).catch(() => {});
    return { ok: true };
  } catch { return { ok: false, status: 502, msg: 'Não foi possível falar com o banco' }; }
};

// "Liberação de administrador": depois de conferir a senha UMA vez, o servidor entrega um selo que vale 30 minutos.
// O selo é assinado (HMAC) e amarrado ao usuário; sem ele (ou sem a senha) as rotas sensíveis recusam.
// Segredo: ADMIN_SECRET (recomendado). Se faltar, usa a chave do Supabase, que só existe no servidor.
const crypto = require('crypto');
const segredo = () => process.env.ADMIN_SECRET || process.env.SUPABASE_PUBLISHABLE_KEY || '';
const subDe = tok => { try { return JSON.parse(Buffer.from(String(tok).split('.')[1], 'base64url').toString()).sub || ''; } catch { return ''; } };
const DURACAO = 30 * 60 * 1000;   // v1.9: o painel pede a senha de novo só a cada 30 minutos
exports.LIBERACAO_MS = DURACAO;
exports.emitirLiberacao = tok => {
  const exp = Date.now() + DURACAO, mac = crypto.createHmac('sha256', segredo()).update(`${subDe(tok)}.${exp}`).digest('base64url');
  return `${exp}.${mac}`;
};
exports.conferirLiberacao = (tok, lib) => {
  if (typeof lib !== 'string' || !segredo()) return false;
  const [exp, mac] = lib.split('.'), sub = subDe(tok);
  if (!exp || !mac || !sub || !(Number(exp) > Date.now()) || Number(exp) > Date.now() + DURACAO + 5000) return false;
  const esperado = crypto.createHmac('sha256', segredo()).update(`${sub}.${exp}`).digest();
  let recebido; try { recebido = Buffer.from(mac, 'base64url'); } catch { return false; }
  return recebido.length === esperado.length && crypto.timingSafeEqual(recebido, esperado);
};

