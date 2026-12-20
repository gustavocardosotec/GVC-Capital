import { somarDias, proximoDiaUtil } from './financas.mjs';
let cache = null, pedido = null;
export function consultarCdi(inicio, fim, forcar = false) {
  if (!forcar && cache && cache.inicio <= inicio && cache.fim >= fim && Date.now() - cache.em < 3600000)
    return Promise.resolve(cache.taxas);
  if (!forcar && pedido && pedido.inicio <= inicio && pedido.fim >= fim) return pedido.promessa;
  const promessa = fetch('/api/cdi?inicio=' + encodeURIComponent(inicio) + '&fim=' + encodeURIComponent(fim))
    .then(async r => {
      if (!r.ok) throw new Error('CDI indisponível no momento.');
      const j = await r.json();
      if (!Array.isArray(j.taxas) || !j.taxas.length) throw new Error('Nenhuma taxa publicada nesse período.');
      cache = { inicio, fim, taxas: j.taxas, em: Date.now() };
      return j.taxas;
    }).finally(() => { if (pedido && pedido.promessa === promessa) pedido = null; });
  pedido = { inicio, fim, promessa };
  return promessa;
}
export function inicioConsulta(inicio, hoje) {
  const limite = somarDias(hoje, -3649);
  return inicio && inicio > limite ? inicio : limite;
}
export function ultimaTaxa(taxas) {
  return (taxas || []).slice().sort((a, b) => b.data.localeCompare(a.data))[0] || null;
}
export function anualizar(taxaDiariaPercentual) {
  return (Math.pow(1 + Number(taxaDiariaPercentual) / 100, 252) - 1) * 100;
}
export function proximaEstimativa(taxas, hoje) {
  const ultima = ultimaTaxa(taxas);
  return ultima ? { data: proximoDiaUtil(hoje), taxa: ultima.taxa } : null;
}
