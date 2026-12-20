import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { centavos, somarDias, somarMeses, proximoDiaUtil, taxaDiaria, taxaMensal,
  rendimentoPeriodo, vencimentoFixo, parcelaAtual, saldoDivida } from '../js/financas.mjs';
import { BANCOS, STREAMINGS, marcaPorNome } from '../js/marcas.mjs';

test('centavos e parcelas fecham o valor total', () => {
  const d = { valor_total: 100, valor_parcela: 33.33, parcelas: 3, pagas: 2 };
  assert.equal(centavos(0.01), 1);
  assert.equal(parcelaAtual(d), 33.34);
  assert.equal(saldoDivida(d), 33.34);
  assert.equal(saldoDivida({ ...d, pagas: 3 }), 0);
});
test('datas mensais e anuais respeitam o fim do mês', () => {
  assert.equal(somarMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(proximoDiaUtil('2026-12-18'), '2026-12-21');
  assert.equal(vencimentoFixo({ inicio: '2026-01-31', dia: 31 }, '2026-02'), '2026-02-28');
  assert.equal(vencimentoFixo({ inicio: '2026-04-10', frequencia: 'anual' }, '2027-03'), null);
  assert.equal(vencimentoFixo({ fim_teste: '2026-04-10', dia: 5 }, '2026-04'), '2026-04-10');
});
test('CDI aplica o percentual à taxa diária', () => {
  const diaria = taxaDiaria(14, 'ano', 100);
  assert.ok(Math.abs(Math.pow(1 + diaria, 252) - 1 - .14) < 1e-10);
  assert.ok(Math.abs(taxaMensal({ cdi_taxa: 14, cdi_periodo: 'ano', cdi_pct: 110 })
    - (Math.pow(1 + diaria * 1.1, 21) - 1)) < 1e-10);
});
test('rendimento considera movimentos e preserva centavos', () => {
  const taxas = [{ data: '2026-12-15', taxa: .05 }, { data: '2026-12-16', taxa: .05 }];
  assert.equal(rendimentoPeriodo({ saldo: 200, inicio: '2026-12-15', fim: '2026-12-17',
    percentual: 100, movimentos: [{ tipo: 'renda', valor: 100, data: '2026-12-16' }], taxas }), .15);
  assert.equal(rendimentoPeriodo({ saldo: 10, inicio: '2026-12-15', fim: '2026-12-16',
    percentual: 100, taxas: [{ data: '2026-12-15', taxa: .1 }] }), .01);
});
test('catálogos encontram nomes e arquivos locais', () => {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  assert.equal(marcaPorNome('Itaú Unibanco', 'banco').slug, 'itau');
  assert.equal(marcaPorNome('YouTube Music', 'streaming').slug, 'youtubemusic');
  assert.equal(marcaPorNome('Meu serviço', 'streaming'), null);
  for (const [nome, slug] of [...BANCOS, ...STREAMINGS]) {
    const marca = marcaPorNome(nome);
    assert.ok(marca && marca.slug === slug, nome);
    assert.ok(existsSync(join(raiz, marca.url)), marca.url);
  }
});
