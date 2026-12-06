// MT Solar - Gestão Financeira
// Testes da PARTE 28: parser do extrato PDF do Mercado Pago (itens posicionais reais do extrato de 11/2026)
// Execução: npx tsx scripts/test_parte_28.ts

import { parsearMercadoPagoPdf, pareceExtratoMercadoPago } from '../src/utils/extrato/parsers/mercadoPagoPdf';
import { BANCOS_REGISTRADOS } from '../src/utils/extrato/bancos';
import type { ItemPdf } from '../src/utils/extrato/tipos';

let passou = 0;
let falhou = 0;
function asserir(cond: boolean, desc: string, det?: string): void {
  if (cond) { console.log(`  [PASSOU] ${desc}`); passou++; }
  else { console.error(`  [FALHOU] ${desc}${det ? ` -> ${det}` : ''}`); falhou++; }
}
function igual<T>(obtido: T, esperado: T, desc: string): void {
  asserir(obtido === esperado, desc, `esperado ${String(esperado)}, obtido ${String(obtido)}`);
}

// [x, xFim, y, texto] — copiados do extrato real (conta e CNPJ da própria empresa)
const L: Array<[number, number, number, string]> = [
  [31.5, 108.9, 560.6, 'Data de geração: 06-12-2026'],
  [31.5, 411.7, 575.6, 'Você tem alguma dúvida? Conte com o nosso Portal de ajuda'],
  [31.5, 406.8, 605.6, 'Mercado Pago Instituição de Pagamento Ltda. CNPJ n.º 10.573.521/0001-91.'],
  [329.1, 416.2, 38.4, 'EXTRATO DE CONTA'],
  [264.7, 416.2, 48.0, 'MT SOLUCOES EM ENERGIA, ENGENHARIA E'],
  [340.7, 416.2, 57.0, 'CONSULTORIAS LTDA'],
  [211.4, 248.1, 66.3, 'CPF/CNPJ:'],
  [250.1, 305.4, 66.3, '51713487000190'],
  [339.6, 342.2, 66.3, '1'],
  [369.1, 416.2, 66.3, '67428826348'],
  [308.4, 337.7, 66.3, 'Agência:'],
  [345.2, 367.1, 66.3, 'Conta:'],
  [324.4, 416.1, 75.6, 'De 01-11-2026 al 30-11-2026'],
  [294.6, 322.5, 75.6, 'Periodo:'],
  [44.3, 86.2, 122.3, 'Saldo inicial:'],
  [88.1, 114.6, 122.3, 'R$ 0,00'],
  [178.3, 209.7, 115.8, 'Entradas:'],
  [211.6, 249.8, 115.8, 'R$ 3.106,47'],
  [178.3, 202.3, 128.9, 'Saidas:'],
  [204.3, 244.7, 128.9, 'R$ -3.106,47'],
  [175.3, 297.1, 173.6, 'DETALHE DOS MOVIMENTOS'],
  [40.5, 56.3, 198.5, 'Data'],
  [89.0, 122.2, 198.5, 'Descrição'],
  [197.4, 248.4, 198.5, 'ID da operação'],
  [312.2, 330.0, 198.5, 'Valor'],
  [383.8, 402.8, 198.5, 'Saldo'],
  [40.5, 74.6, 237.3, '13-11-2026'],
  [89.0, 182.8, 224.5, 'Pix recebido MT SOLUCOES'],
  [89.0, 185.9, 236.5, 'EM ENERGIA ENGENHARIA E'],
  [89.0, 164.5, 248.5, 'CONSULTORIAS LTDA'],
  [197.4, 245.1, 237.3, '189464339172'],
  [306.2, 332.2, 237.3, 'R$ 3,00'],
  [379.0, 405.0, 237.3, 'R$ 3,00'],
  [40.5, 74.6, 276.0, '13-11-2026'],
  [89.0, 186.7, 275.1, 'Dinheiro reservado Poupança'],
  [197.4, 246.3, 276.0, '189464509104'],
  [305.6, 332.2, 276.0, 'R$ -1,00'],
  [378.7, 405.0, 276.0, 'R$ 2,00'],
  [40.5, 74.6, 306.0, '13-11-2026'],
  [89.0, 177.6, 305.1, 'Pagamento Mtsolarenergia'],
  [197.4, 247.4, 306.0, '189464540834'],
  [305.6, 332.2, 306.0, 'R$ -1,00'],
  [380.6, 405.0, 306.0, 'R$ 1,00'],
  [40.5, 76.8, 336.0, '26-11-2026'],
  [89.0, 160.8, 335.1, 'Liberação de dinheiro'],
  [197.4, 243.5, 336.0, '191867474100'],
  [294.3, 332.2, 336.0, 'R$ 3.103,47'],
  [367.1, 405.0, 336.0, 'R$ 3.104,47'],
  [40.5, 76.7, 368.6, '30-11-2026'],
  [89.0, 182.8, 361.8, 'Pix enviado Mt Solar Energia'],
  [89.0, 123.4, 373.8, 'Renovavel'],
  [197.4, 247.8, 368.6, '192578402982'],
  [292.0, 332.2, 368.6, 'R$ -3.104,47'],
  [378.6, 405.0, 368.6, 'R$ 0,00'],
  [334.4, 371.3, 114.3, 'Saldo final:'],
  [373.3, 399.7, 114.3, 'R$ 0,00'],
];
const itens: ItemPdf[] = L.map(([x, xFim, y, texto]) => ({ pagina: 1, texto, x, xFim, y }));

console.log('🧪 PARTE 28 — Mercado Pago PDF\n');
console.log('--- Detecção ---');
asserir(pareceExtratoMercadoPago(itens), 'reconhece o layout do Mercado Pago');
asserir(!pareceExtratoMercadoPago([{ pagina: 1, texto: 'EXTRATO CONTA CORRENTE SICOOB', x: 0, xFim: 10, y: 10 }]), 'não confunde com Sicoob');
asserir(BANCOS_REGISTRADOS.some(b => b.codigo === '323'), 'banco 323 registrado');

console.log('\n--- Cabeçalho ---');
const ex = parsearMercadoPagoPdf(itens);
igual(ex.bancoCodigo, '323', 'código do banco');
igual(ex.bancoNome, 'Mercado Pago', 'nome do banco');
igual(ex.agencia, '1', 'agência');
igual(ex.conta, '67428826348', 'conta');
igual(ex.cnpjTitular, '51713487000190', 'CNPJ do titular');
igual(ex.titular, 'MT SOLUCOES EM ENERGIA, ENGENHARIA E CONSULTORIAS LTDA', 'titular em duas linhas');
igual(ex.periodo.inicio, '2026-11-01', 'início do período');
igual(ex.periodo.fim, '2026-11-30', 'fim do período');
igual(ex.saldoFinal?.valor, 0, 'saldo final');

console.log('\n--- Transações ---');
igual(ex.transacoes.length, 5, '5 movimentos');
const [t1, t2, t3, t4, t5] = ex.transacoes;
igual(t1.descricaoOriginal, 'Pix recebido MT SOLUCOES EM ENERGIA ENGENHARIA E CONSULTORIAS LTDA', 'descrição de 3 linhas juntada');
igual(t1.tipo, 'credito', 'Pix recebido é crédito');
igual(t1.valor, 3, 'valor 3,00');
igual(t1.fitid, '189464339172', 'ID da operação vira fitid');
igual(t1.data, '2026-11-13', 'data dd-mm-aaaa');
igual(t1.tipoOperacaoBanco, 'pix_recebido', 'tipo pix_recebido');
igual(t1.ehPropriaEmpresa, true, 'Pix da própria empresa');
igual(t2.tipo, 'debito', 'reserva é débito');
igual(t2.valor, 1, 'valor 1,00');
igual(t3.descricaoOriginal, 'Pagamento Mtsolarenergia', 'pagamento');
igual(t4.valor, 3103.47, 'liberação de dinheiro 3.103,47');
igual(t4.tipo, 'credito', 'liberação é crédito');
igual(t5.valor, 3104.47, 'Pix enviado 3.104,47');
igual(t5.tipo, 'debito', 'Pix enviado é débito');
igual(t5.descricaoOriginal, 'Pix enviado Mt Solar Energia Renovavel', 'descrição de 2 linhas');
igual(t5.ehPropriaEmpresa, true, 'envio para a própria empresa (outra conta)');
igual(t5.tipoOperacaoBanco, 'pix_emitido', 'tipo pix_emitido');
const soma = ex.transacoes.reduce((s, t) => s + (t.tipo === 'credito' ? t.valor : -t.valor), 0);
igual(Math.round(soma * 100), 0, 'saldo corrido fecha em R$ 0,00');
igual(new Set(ex.transacoes.map(t => t.fitid)).size, 5, 'IDs únicos');

console.log('\n--- Conferência de saldo ---');
const quebrado = itens.map(i => (i.texto === 'R$ 3.104,47' && i.x < 370 ? { ...i, texto: 'R$ 3.999,99' } : i));
let erro = '';
try { parsearMercadoPagoPdf(quebrado); } catch (e) { erro = (e as Error).message; }
asserir(/divergência de saldo/i.test(erro), 'saldo divergente é rejeitado', erro);

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
