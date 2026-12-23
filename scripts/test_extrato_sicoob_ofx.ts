// Extrato OFX do Sicoob (dados fictícios). Rodar: npm run test:sicoob-ofx
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lerExtrato } from '../src/utils/extrato';
import { classificarDuplicatas } from '../src/utils/extrato/classificarDuplicatas';
import { gerarAssinaturaFraca } from '../src/utils/extrato/assinatura';
import { gerarDescricaoCurta } from '../src/utils/extrato/observacoesHelper';
import { normalizarDescricao } from '../src/utils/extrato/tipos';
import { Lancamento } from '../src/types';

const bytes = fs.readFileSync(new URL('./fixtures/extrato_sintetico_sicoob.ofx', import.meta.url));
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const e = await lerExtrato(buffer, 'sicoob.ofx');

assert.equal(e.bancoCodigo, '756');
assert.equal(e.bancoNome, 'Sicoob');
assert.equal(e.agencia, '1111');
assert.equal(e.conta, '1234567');
assert.deepEqual(e.saldoFinal, { valor: 3059.6, data: '2026-01-09' });
assert.equal(e.transacoes.length, 8);

const [p1, p2, receb, boletoSemNome, boleto, transf, deposito, cartao] = e.transacoes;
assert.equal(p1.descricaoOriginal, 'PIX EMIT.OUTRA IF');
assert.equal(p1.contraparteNome, 'Pessoa Teste Um');
assert.equal(p2.contraparteNome, 'Posto Teste');
assert.deepEqual([p1.ordemNoDia, p2.ordemNoDia], [0, 1]);
assert.equal(receb.tipo, 'credito');
assert.equal(gerarDescricaoCurta(receb), 'Pix – Cliente Teste');
assert.equal(boletoSemNome.descricaoOriginal, 'DÉB.TIT.COMPE.EFETI');
assert.equal(gerarDescricaoCurta(boleto), 'Título – Conta de energia');
assert.equal(boleto.documento, '555');
assert.equal(gerarDescricaoCurta(transf), 'Transferência – COMERCIO TESTE LTDA');
assert.equal(deposito.descricaoOriginal, 'DEP DIN AG');
assert.equal(cartao.descricaoOriginal, 'CR ANTECIPAÇÃO VISA');

// Um lançamento já importado pelo PDF não pode entrar de novo pelo OFX
const doPdf = {
  id: 'pdf-1', conta_id: 'c1', tipo: 'despesa', valor: 80.5, descricao: 'Título',
  data_vencimento: '2026-01-08', data_pagamento: '2026-01-08', status: 'pago', origem: 'importacao',
  origem_importacao: {
    lote_id: 'l1', formato: 'pdf',
    assinatura_fraca: gerarAssinaturaFraca({
      conta: 'c1', data: '2026-01-08', tipo: 'debito', valor: 80.5,
      descricaoNormalizada: normalizarDescricao('DÉB.TIT.COMPE.EFETI'), ordemNoDia: 0,
    }),
  },
} as unknown as Lancamento;
const [r] = classificarDuplicatas([boletoSemNome], [doPdf], { contaId: 'c1', bancoCodigo: '756' });
assert.equal(r.status, 'duplicada_exata');

console.log('OK: extrato OFX do Sicoob');
