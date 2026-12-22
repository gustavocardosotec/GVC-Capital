// POST /api/db  { op, table, id, data }
// Ponte segura para o banco: usa o token do próprio usuário, então o RLS do
// Supabase garante que cada pessoa só enxerga e altera o que é dela.
const { env, json, body, verificarSenha } = require('./_lib');

const TABELAS = ['config', 'rendas', 'contas', 'caixinhas', 'lancamentos', 'dividas', 'fixos', 'testes', 'anexos', 'transferencias'];
// logos: só imagem em data URL, pequena
const FOTO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const ANX_COLS = 'id,lancamento_id,renda_id,divida_id,nome,mime,tamanho,nota,created_at'; // sem "dados": a imagem só vem quando abre
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido' });
  const { url, key } = env();
  if (!url || !key) return json(res, 503, { error: 'Servidor não configurado' });
  const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!tok) return json(res, 401, { error: 'Não autenticado' });

  const { op, table, id, data, senha, sessao } = body(req);
  if (JSON.stringify(data || {}).length > (table === 'anexos' ? 600000 : table === 'transferencias' ? 1100000 : 400000)) return json(res, 413, { error: 'Dados grandes demais' });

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
      const opc = p => tudo(p).catch(() => []); // tabelas da v1.1: não derrubam o app se o SQL 005 ainda não rodou
      const [cfg, rendas, contas, caixinhas, lancamentos, dividas, fixos, testes, anexos] = await Promise.all([
        tudo('config?select=*'),
        tudo('rendas?select=*&order=created_at.asc'),
        tudo('contas?select=*&order=created_at.asc'),
        tudo('caixinhas?select=*&order=created_at.asc'),
        tudo('lancamentos?select=*&order=data.desc,created_at.desc'),
        opc('dividas?select=*&order=created_at.asc'),
        opc('fixos?select=*&order=created_at.asc'),
        opc('testes?select=*&order=fim.asc'),
        opc('anexos?select=' + ANX_COLS + '&order=created_at.asc') // v1.7: só a lista, sem as imagens
      ]);
      return json(res, 200, { config: cfg[0] || null, rendas, contas, caixinhas, lancamentos, dividas, fixos, testes, anexos });
    }
    if (op === 'anexo') { // devolve a imagem de UM comprovante (o RLS garante que é do próprio usuário)
      if (!UUID.test(String(id))) return json(res, 400, { error: 'Identificador inválido' });
      const { j } = await rest(`anexos?select=dados,nome,mime&id=eq.${id}`);
      if (!j || !j[0]) return json(res, 404, { error: 'Comprovante não encontrado' });
      return json(res, 200, j[0]);
    }
    if (op === 'transf_pegar') { // PC: pega a próxima foto enviada pelo celular nesta sessão (QR code)
      if (!UUID.test(String(sessao))) return json(res, 400, { error: 'Sessão inválida' });
      const { j } = await rest(`transferencias?select=id,dados&sessao=eq.${sessao}&order=created_at.asc&limit=1`);
      return json(res, 200, (j && j[0]) || {});
    }
    if (op === 'wipe') {
      const v = await verificarSenha(url, key, tok, senha);
      if (!v.ok) return json(res, v.status, { error: v.msg });
      await rest('rpc/wipe_my_data', { method: 'POST', body: '{}' });
      return json(res, 200, { ok: true });
    }
    if (!TABELAS.includes(table)) return json(res, 400, { error: 'Tabela inválida' });
    const d = { ...(data || {}) };
    const nid = d.id; delete d.id; delete d.created_at; delete d.user_id;
    // livro-razão: lançamento nunca é apagado (use estorno). Só o "apagar tudo" limpa.
    if (d.regras != null && (!Array.isArray(d.regras) || d.regras.length > 60 || d.regras.some(r => !r || typeof r.p !== 'string' || typeof r.c !== 'string' || r.p.length > 40 || r.c.length > 40))) return json(res, 400, { error: 'Regras inválidas' });
    // mexer no fechamento de mês exige a senha (é a "chave de pânico")
    if (table === 'config' && 'fechado_ate' in d) { const v = await verificarSenha(url, key, tok, senha); if (!v.ok) return json(res, v.status, { error: v.msg }); }
    if (table === 'transferencias') {
      if (op !== 'insert' && op !== 'delete') return json(res, 400, { error: 'Operação inválida' });
      if (op === 'insert') {
        if (!UUID.test(String(d.sessao)) || typeof d.dados !== 'string' || d.dados.length > 1000000 || !FOTO.test(d.dados)) return json(res, 400, { error: 'Foto inválida ou grande demais' });
        for (const k of Object.keys(d)) if (k !== 'sessao' && k !== 'dados') delete d[k];
        rest('transferencias?created_at=lt.' + encodeURIComponent(new Date(Date.now() - 2 * 3600e3).toISOString()), { method: 'DELETE' }).catch(() => {}); // limpa sobras
      }
    }
    if (table === 'anexos') {
      if (op === 'update') { const n = d.nota; for (const k of Object.keys(d)) delete d[k]; d.nota = n == null ? null : String(n).slice(0, 300); } // só a descrição muda
      if (op === 'insert') {
        const L = d.lancamento_id || null, R = d.renda_id || null, D = d.divida_id || null;
        if ([L, R, D].filter(Boolean).length !== 1 || !UUID.test(String(L || R || D))) return json(res, 400, { error: 'Comprovante sem item válido' });
        if (typeof d.dados !== 'string' || d.dados.length > 480000 || !FOTO.test(d.dados)) return json(res, 400, { error: 'Imagem inválida ou grande demais' });
        d.mime = d.dados.slice(5, d.dados.indexOf(';')); d.tamanho = d.dados.length;
        d.nome = d.nome == null ? null : String(d.nome).slice(0, 120); d.nota = d.nota == null ? null : String(d.nota).slice(0, 300);
        const { j: ja } = await rest(`anexos?select=id&${L ? 'lancamento_id=eq.' + L : R ? 'renda_id=eq.' + R : 'divida_id=eq.' + D}&limit=12`);
        if ((ja || []).length >= 10 && !(ja || []).some(x => x.id === nid)) return json(res, 400, { error: 'Máximo de 10 comprovantes por item' });
      }
    }
    if (d.foto != null && (typeof d.foto !== 'string' || d.foto.length > 150000 || !FOTO.test(d.foto))) return json(res, 400, { error: 'Imagem inválida ou grande demais' });

    if (op === 'insert') {
      // id gerado no aparelho = clique duplo/reenvio não duplica (a 2ª tentativa bate na chave e vira "ok")
      const idc = UUID.test(String(nid)) ? { id: nid } : {};
      try {
        const { j } = await rest(table + (table === 'anexos' ? '?select=' + ANX_COLS : table === 'transferencias' ? '?select=id' : ''), { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...d, ...idc, user_id: uid }) });
        return json(res, 200, j[0]);
      } catch (e) { if (idc.id && /duplicate key/i.test(e.message)) return json(res, 200, { id: idc.id, repetido: true }); throw e; }
    }
    if (op === 'upsert' && table === 'config') {
      d.updated_at = new Date().toISOString();
      const { j } = await rest('config?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ ...d, user_id: uid }) });
      return json(res, 200, j[0]);
    }
    if (op === 'update' || op === 'delete') {
      if (!UUID.test(String(id))) return json(res, 400, { error: 'Identificador inválido' });
      const q = `${table}?id=eq.${id}`;
      if (op === 'delete') {
        const coluna = table === 'config' ? 'user_id' : 'id';
        const { j } = await rest(q + '&select=' + coluna, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!Array.isArray(j) || !j.length) return json(res, 404, { error: 'Registro não encontrado ou já excluído' });
        return json(res, 200, { ok: true });
      }
      const { j } = await rest(q + (table === 'anexos' ? '&select=' + ANX_COLS : ''), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(d) });
      return json(res, 200, j[0] || {});
    }
    return json(res, 400, { error: 'Operação inválida' });
  } catch (e) {
    return json(res, e.status || 500, { error: e.status === 401 ? 'Sessão expirada' : (e.message || 'Erro') });
  }
};
