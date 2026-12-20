// Datas e cálculos usados nas telas de contas e recorrências.
export const centavos = v => Math.round((Number(v) + Number.EPSILON) * 100);
export const dinheiro = v => centavos(v) / 100;
const isoUTC = d => d.toISOString().slice(0, 10);
export function somarDias(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return isoUTC(d);
}
export function somarMeses(iso, n) {
  const [a, m, dia] = iso.split('-').map(Number);
  const primeiro = new Date(Date.UTC(a, m - 1 + n, 1, 12));
  const ultimo = new Date(Date.UTC(primeiro.getUTCFullYear(), primeiro.getUTCMonth() + 1, 0)).getUTCDate();
  primeiro.setUTCDate(Math.min(dia, ultimo));
  return isoUTC(primeiro);
}
export const proximoDiaUtil = iso => {
  let d = somarDias(iso, 1);
  while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = somarDias(d, 1);
  return d;
};
export function taxaDiaria(taxa, periodo = 'ano', percentual = 100) {
  const t = Math.max(0, Number(taxa) || 0) / 100;
  const p = Math.max(0, Number(percentual) || 0) / 100;
  return (Math.pow(1 + t, periodo === 'mes' ? 12 / 252 : 1 / 252) - 1) * p;
}
export const taxaMensal = x => Math.pow(1 + taxaDiaria(x.cdi_taxa, x.cdi_periodo, x.cdi_pct), 21) - 1;
export function valorMovimento(l) {
  const sinal = { renda: 1, resgate: 1, gasto: -1, aporte: -1 }[l.tipo] || 0;
  return sinal * centavos(l.valor);
}
export function parcelaAtual(d) {
  const total = centavos(d.valor_total), base = centavos(d.valor_parcela), n = Number(d.parcelas);
  if (n > 0 && Number(d.pagas) === n - 1 && Math.abs(base - Math.round(total / n)) <= 1)
    return Math.max(0, total - base * (n - 1)) / 100;
  return base / 100;
}
export function saldoDivida(d) {
  const restantes = Math.max(0, Number(d.parcelas) - Number(d.pagas));
  if (!restantes) return 0;
  const base = centavos(d.valor_parcela), total = centavos(d.valor_total), n = Number(d.parcelas);
  if (Math.abs(base - Math.round(total / n)) <= 1) return Math.max(0, total - base * Number(d.pagas)) / 100;
  return restantes * base / 100;
}
// Reconstitui o saldo antes do período a partir dos movimentos registrados.
// As taxas são percentuais diários publicados pelo BCB, em ordem de data.
export function rendimentoPeriodo({ saldo, inicio, fim, percentual, movimentos = [], taxas = [] }) {
  if (!inicio || !fim || inicio >= fim || !(percentual > 0)) return 0;
  const mov = movimentos.filter(l => l.data >= inicio).sort((a, b) => a.data.localeCompare(b.data));
  let base = centavos(saldo) - mov.reduce((s, l) => s + valorMovimento(l), 0);
  let pos = 0, ganho = 0;
  const serie = taxas.filter(t => t.data >= inicio && t.data < fim && Number.isFinite(t.taxa) && t.taxa >= 0)
    .sort((a, b) => a.data.localeCompare(b.data));
  for (const t of serie) {
    while (pos < mov.length && mov[pos].data <= t.data) base += valorMovimento(mov[pos++]);
    ganho += Math.max(0, base + ganho) * t.taxa / 100 * Number(percentual) / 100;
  }
  return Math.round(ganho) / 100;
}
export function vencimentoFixo(f, mes) {
  const ancora = f.fim_teste || f.inicio || null;
  if (ancora && mes < ancora.slice(0, 7)) return null;
  if (ancora && f.frequencia === 'anual' && mes.slice(5) !== ancora.slice(5, 7)) return null;
  const dia = f.fim_teste ? +f.fim_teste.slice(8, 10) : Number(f.dia) || (ancora ? +ancora.slice(8, 10) : 0);
  if (!dia) return null;
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return mes + '-' + String(Math.min(dia, ultimo)).padStart(2, '0');
}
export function valorMensalFixo(f) {
  return Number(f.valor || 0) / (f.frequencia === 'anual' ? 12 : 1);
}
