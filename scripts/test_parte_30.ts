// MT Solar - Gestão Financeira
// Testes da PARTE 30: faturamento de maquineta (bruto, taxa, líquido e vínculo com a conta)
// Execução: npx tsx scripts/test_parte_30.ts
import { calcularLiquidoMaquineta, montarLancamentoMaquineta, validarFaturamentoMaquineta, resumirFaturamentoMaquinetas } from '../src/utils/maquineta';
import type { Maquineta } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}
const mp: Maquineta = { id: 'maq1', nome: 'Mercado Pago Point', conta_id: 'conta-mp', taxa_percentual: 4.98, ativa: true };
const pg: Maquineta = { id: 'maq2', nome: 'PagSeguro', conta_id: 'conta-pg', taxa_percentual: 3, ativa: true };

console.log('🧪 PARTE 30\n');
const c = calcularLiquidoMaquineta(1000, 4.98);
igual(c.taxaValor, 49.8, 'taxa 4,98% de 1.000 = 49,80');
igual(c.liquido, 950.2, 'líquido 950,20');
igual(calcularLiquidoMaquineta(333.33, 3.99).liquido, 320.03, 'arredonda ao centavo (333,33 a 3,99%)');
igual(calcularLiquidoMaquineta(-5, 3).liquido, 0, 'valor negativo vira zero');
igual(calcularLiquidoMaquineta(100, 150).liquido, 0, 'taxa limitada a 100%');

igual(validarFaturamentoMaquineta({ maquineta: mp, bruto: 100, dataVenda: '2026-12-01', categoriaId: 'x', natureza: 'servico' }), null, 'válido');
igual(validarFaturamentoMaquineta({ maquineta: mp, bruto: 100, dataVenda: '2026-12-01', categoriaId: 'x' }), 'Informe se a receita foi venda ou serviço.', 'sem natureza é recusado (Parte 35)');
igual(validarFaturamentoMaquineta({ bruto: 100, dataVenda: '2026-12-01', categoriaId: 'x' }), 'Escolha a maquineta.', 'sem maquineta');
igual(validarFaturamentoMaquineta({ maquineta: { ...mp, conta_id: '' }, bruto: 100, dataVenda: '2026-12-01', categoriaId: 'x' })?.includes('conta bancária'), true, 'sem conta vinculada');
igual(validarFaturamentoMaquineta({ maquineta: mp, bruto: 0, dataVenda: '2026-12-01', categoriaId: 'x' }), 'Informe o valor bruto do faturamento.', 'bruto zero');

const l = montarLancamentoMaquineta({ maquineta: mp, dataVenda: '2026-12-01', dataCredito: '2026-12-02', bruto: 1000, categoriaId: 'cat-rec-1', natureza: 'venda', idUnico: 'maq-teste' });
igual(l.valor, 950.2, 'lançamento com valor líquido');
igual(l.conta_id, 'conta-mp', 'na conta da maquineta');
igual(l.status, 'pendente', 'pendente para conciliar com o extrato');
igual(l.data_vencimento, '2026-12-02', 'vence na data do crédito');
igual(l.data_pagamento, null, 'sem data de pagamento');
igual(l.valor_original, 1000, 'bruto em valor_original');
igual(l.desconto, 49.8, 'taxa em desconto');
igual(l.competencia, '2026-12', 'competência pela data da venda');
igual(l.descricao, 'Maquineta Mercado Pago Point – faturamento 01/12/2026', 'descrição');
const rec = montarLancamentoMaquineta({ maquineta: pg, dataVenda: '2026-12-03', bruto: 200, categoriaId: 'x', natureza: 'venda', recebido: true, taxaPercentual: 0 });
igual(rec.status, 'pago', 'recebido marca como pago');
igual(rec.data_pagamento, '2026-12-03', 'pago na data do crédito');
igual(rec.desconto, undefined, 'sem taxa não grava desconto');

const r = resumirFaturamentoMaquinetas([l, rec, { ...l, id: 'cancelada', status: 'cancelado' }], '2026-12-01', '2026-12-31');
igual(r.totalBruto, 1200, 'total bruto 1.200');
igual(r.totalTaxas, 49.8, 'total de taxas 49,80');
igual(r.totalLiquido, 1150.2, 'total líquido 1.150,20');
igual(r.porMaquineta['maq1'].quantidade, 1, 'uma venda no Mercado Pago');
igual(resumirFaturamentoMaquinetas([l], '2026-12-02').totalBruto, 0, 'filtro por data da venda');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
