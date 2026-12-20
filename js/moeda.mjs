// Valores digitados como centavos, com separadores brasileiros.
const NOMES = new Set(['valor', 'saldo', 'saldo_banco', 'valor_total', 'valor_parcela', 'meta', 'guardado', 'aporte', 'ex', 'meta_mensal', 'valor_hora']);

export function formatarCentavos(texto) {
  const original = String(texto ?? '').trim();
  const sinal = original.startsWith('-') ? '-' : '';
  const digitos = original.replace(/\D/g, '').slice(0, 14);
  if (!digitos) return sinal;
  const n = digitos.replace(/^0+(?=\d)/, '').padStart(3, '0');
  const inteiro = n.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return sinal + inteiro + ',' + n.slice(-2);
}

export function formatarInicial(texto) {
  const s = String(texto ?? '').trim();
  if (!s) return '';
  const numero = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  if (!Number.isFinite(numero)) return '';
  const centavos = Math.round((Math.abs(numero) + Number.EPSILON) * 100);
  return formatarCentavos((numero < 0 ? '-' : '') + String(centavos));
}

export function prepararMoedas(raiz) {
  raiz.querySelectorAll('input[inputmode="decimal"]').forEach(input => {
    if (!NOMES.has(input.name) || input.dataset.moeda) return;
    input.dataset.moeda = '1';
    input.value = formatarInicial(input.value);
  });
}

export function instalarMoedas(documento) {
  documento.addEventListener('beforeinput', e => {
    const i = e.target;
    if (!i.dataset?.moeda || i.selectionStart !== i.selectionEnd) return;
    const p = i.selectionStart;
    if (e.inputType === 'deleteContentBackward' && p === i.value.length && p > 0) {
      e.preventDefault();
      const sinal = i.value.startsWith('-') ? '-' : '';
      const n = i.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, -1);
      i.value = n ? formatarCentavos(sinal + n) : '';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (e.inputType === 'deleteContentBackward' && p > 0 && /[.,]/.test(i.value[p - 1])) {
      i.setSelectionRange(Math.max(0, p - 2), p);
    } else if (e.inputType === 'deleteContentForward' && /[.,]/.test(i.value[p] || '')) {
      i.setSelectionRange(p, Math.min(i.value.length, p + 2));
    }
  }, true);
  documento.addEventListener('input', e => {
    const i = e.target;
    if (!i.dataset?.moeda || e.isComposing) return;
    const pos = i.selectionStart ?? i.value.length;
    const direita = (i.value.slice(pos).match(/\d/g) || []).length;
    const novo = formatarCentavos(i.value);
    if (novo === i.value) return;
    i.value = novo;
    let p = novo.length, restantes = direita;
    while (p > 0 && restantes > 0) { p--; if (/\d/.test(novo[p])) restantes--; }
    i.setSelectionRange(p, p);
  }, true);
  documento.addEventListener('focusout', e => { if (e.target.dataset?.moeda && e.target.value === '-') e.target.value = ''; });
}
