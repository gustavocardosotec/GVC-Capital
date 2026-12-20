import test from 'node:test';
import assert from 'node:assert/strict';
import { formatarCentavos, formatarInicial, instalarMoedas } from '../js/moeda.mjs';

test('digitação adiciona centavos automaticamente', () => {
  assert.equal(formatarCentavos('1'), '0,01');
  assert.equal(formatarCentavos('0,010'), '0,10');
  assert.equal(formatarCentavos('0,100'), '1,00');
  assert.equal(formatarCentavos('123456'), '1.234,56');
  assert.equal(formatarCentavos('-123'), '-1,23');
  assert.equal(formatarCentavos(''), '');
});

test('valores existentes mantêm o valor em reais', () => {
  assert.equal(formatarInicial('12,5'), '12,50');
  assert.equal(formatarInicial('1234.56'), '1.234,56');
  assert.equal(formatarInicial('1.234,56'), '1.234,56');
  assert.equal(formatarInicial('-0,01'), '-0,01');
  assert.equal(formatarInicial(''), '');
});

test('digitação e retrocesso atualizam o campo', () => {
  const eventos = {};
  instalarMoedas({ addEventListener: (nome, fn) => { eventos[nome] = fn; } });
  const campo = {
    dataset: { moeda: '1' }, value: '', selectionStart: 0, selectionEnd: 0,
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
    dispatchEvent() { eventos.input({ target: this }); }
  };
  const digitar = c => {
    const p = campo.selectionStart;
    campo.value = campo.value.slice(0, p) + c + campo.value.slice(campo.selectionEnd);
    campo.setSelectionRange(p + 1, p + 1);
    eventos.input({ target: campo });
  };
  digitar('1'); assert.equal(campo.value, '0,01');
  digitar('0'); assert.equal(campo.value, '0,10');
  digitar('0'); assert.equal(campo.value, '1,00');
  for (const esperado of ['0,10', '0,01', '']) {
    let cancelado = false;
    eventos.beforeinput({ target: campo, inputType: 'deleteContentBackward', preventDefault() { cancelado = true; } });
    assert.equal(cancelado, true);
    assert.equal(campo.value, esperado);
  }
});
