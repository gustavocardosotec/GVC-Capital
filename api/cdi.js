// Série pública de CDI do Banco Central. Nenhum dado financeiro do usuário é enviado.
const iso = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return null;
  const d = new Date(s + 'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s ? d : null;
};
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ erro: 'Método inválido' });
  const inicio = iso(req.query.inicio), fim = iso(req.query.fim);
  if (!inicio || !fim || inicio > fim || (fim - inicio) / 864e5 > 3650)
    return res.status(400).json({ erro: 'Informe um período de até dez anos.' });
  const br = d => d.toISOString().slice(0, 10).split('-').reverse().join('/');
  const url = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json'
    + '&dataInicial=' + encodeURIComponent(br(inicio)) + '&dataFinal=' + encodeURIComponent(br(fim));
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('BCB indisponível');
    const dados = await r.json();
    if (!Array.isArray(dados)) throw new Error('Série indisponível');
    const taxas = dados.map(x => ({
      data: String(x.data).split('/').reverse().join('-'), taxa: Number(x.valor)
    })).filter(x => iso(x.data) && Number.isFinite(x.taxa) && x.taxa >= 0);
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=21600');
    return res.status(200).json({ taxas });
  } catch {
    return res.status(503).json({ erro: 'Não foi possível consultar o Banco Central agora.' });
  }
};
