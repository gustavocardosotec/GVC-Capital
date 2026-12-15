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
