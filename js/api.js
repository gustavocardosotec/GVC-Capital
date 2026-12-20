// Comunicação com o backend (/api). Nenhuma chave existe no navegador:
// só os tokens de sessão do próprio usuário.
const K = 'gvc.session';
let sessao = null;
try { sessao = JSON.parse(localStorage.getItem(K) || sessionStorage.getItem(K) || 'null'); } catch { sessao = null; }

export const temSessao = () => !!(sessao && sessao.refresh_token);
// e-mail da conta, lido do próprio token de sessão (só para mostrar na tela Minha conta)
export const meuEmail = () => { try { return String(JSON.parse(atob(sessao.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''); } catch { return ''; } };
const guardar = (s, manter) => {
  const alvo = manter === false ? sessionStorage : (sessionStorage.getItem(K) ? sessionStorage : localStorage);
  sessao = s;
  localStorage.removeItem(K); sessionStorage.removeItem(K);
  if (s) (manter === false ? sessionStorage : alvo).setItem(K, JSON.stringify(s));
};

async function post(url, corpo, token) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(corpo || {})
  });
  let j = {}; try { j = await r.json(); } catch { /* vazio */ }
  if (!r.ok) { const e = new Error(j.error || 'Erro de conexão'); e.status = r.status; throw e; }
  return j;
}

export async function entrar(email, password, manter) {
  const s = await post('/api/login', { email, password });
  guardar(s, manter);
}

async function renovar() {
  if (!sessao) throw Object.assign(new Error('Sessão expirada'), { status: 401 });
  const modoSessao = !!sessionStorage.getItem(K);
  try {
    const s = await post('/api/refresh', { refresh_token: sessao.refresh_token });
    guardar(s, !modoSessao);
  } catch (e) {
    if (e.status === 401) guardar(null);
    throw e;
  }
}

async function autenticado(url, corpo) {
  if (!sessao) throw Object.assign(new Error('Sem sessão'), { status: 401 });
  if (sessao.expires_at * 1000 < Date.now() + 30000) await renovar();
  try { return await post(url, corpo, sessao.access_token); }
  catch (e) {
    if (e.status !== 401) throw e;
    await renovar();
    return post(url, corpo, sessao.access_token);
  }
}
export const db = (op, table, extra = {}) => autenticado('/api/db', { op, table, ...extra });
export const banco = (acao, extra = {}) => autenticado('/api/banco', { acao, ...extra });
export const trocarSenha = (atual, nova) => autenticado('/api/conta', { acao: 'senha', atual, nova });

// Remove a conta DESTE aparelho por completo (tokens, cache, service worker).
export async function sair(global = false) {
  try { if (sessao) await post('/api/logout', { global }, sessao.access_token); } catch { /* segue limpando */ }
  sessao = null;
  try { const inst = localStorage.getItem('gvc.inst'); localStorage.clear(); sessionStorage.clear(); if (inst) localStorage.setItem('gvc.inst', inst); } catch { /* */ }
  try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* */ }
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* */ }
  location.replace('/');
}
