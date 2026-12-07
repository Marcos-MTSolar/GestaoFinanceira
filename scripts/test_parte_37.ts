// MT Solar - Gestão Financeira
// Testes da PARTE 37: veículos e equipamentos (compra, custos, venda, lucro, vencimentos)
// Execução: npx tsx scripts/test_parte_37.ts
import {
  ativoForaDoResultado,
  custoTotalAtivo,
  montarLancamentoAtivo,
  resultadoVenda,
  resumirAtivos,
  statusInicial,
  sugerirVinculo,
  validarAtivo,
  vencimentosProximos,
  categoriaDoLancamentoAtivo,
  CATEGORIA_ATIVO,
} from '../src/utils/ativos';
import type { Ativo, Lancamento } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

const A = (o: Partial<Ativo> = {}): Ativo => ({
  id: 'a1', categoria: 'equipamento', finalidade: 'revenda', status: 'em_estoque', descricao: 'Inversor 5 kW',
  data_compra: '2026-01-10', valor_compra: 4000, custos: [], vencimentos: [], criado_em: '2026-01-10T00:00:00Z', ...o,
});

console.log('🧪 PARTE 37\n');

// --- Validação ---
igual(validarAtivo(A()), null, 'ativo válido');
igual(validarAtivo(A({ descricao: ' ' })) !== null, true, 'descrição vazia é recusada');
igual(validarAtivo(A({ valor_compra: 0 })), 'Informe o valor da compra.', 'valor zero é recusado');
igual(validarAtivo(A({ data_compra: '' })), 'Informe a data da compra.', 'sem data é recusado');
igual(validarAtivo(A({ ano: 1900 })), 'Ano inválido.', 'ano absurdo é recusado');
igual(validarAtivo(A({ custos: [{ id: 'c', descricao: '', valor: 10, data: '2026-02-01' }] })) !== null, true, 'custo sem descrição é recusado');
igual(validarAtivo(A({ vencimentos: [{ id: 'v', tipo: 'ipva', data: '' }] })) !== null, true, 'vencimento sem data é recusado');
igual(validarAtivo(A({ status: 'vendido' })) !== null, true, 'vendido sem dados da venda é recusado');
igual(validarAtivo(A({ status: 'vendido', data_venda: '2026-01-01', valor_venda: 5000 })) !== null, true, 'venda antes da compra é recusada');
igual(validarAtivo(A({ status: 'vendido', data_venda: '2026-03-01', valor_venda: 5000 })), null, 'venda completa é válida');

// --- Custo e resultado ---
igual(statusInicial('revenda'), 'em_estoque', 'revenda começa em estoque');
igual(statusInicial('uso'), 'em_uso', 'uso começa em uso');
const comCustos = A({ custos: [{ id: '1', descricao: 'Frete', valor: 150.5, data: '2026-01-12' }, { id: '2', descricao: 'Instalação', valor: 349.5, data: '2026-01-15' }] });
igual(custoTotalAtivo(comCustos), 4500, 'custo total = compra + custos');
const vendido = A({ ...comCustos, status: 'vendido', data_venda: '2026-02-09', valor_venda: 5400 });
const rv = resultadoVenda(vendido)!;
igual(rv.lucro, 900, 'lucro da venda');
igual(rv.margemSobreVenda, 16.67, 'margem sobre a venda');
igual(rv.retornoSobreCusto, 20, 'retorno sobre o custo');
igual(rv.diasAteVender, 30, 'dias até vender');
igual(resultadoVenda(A()), null, 'sem venda não há resultado');
igual(resultadoVenda(A({ ...comCustos, status: 'vendido', data_venda: '2026-02-09', valor_venda: 4000 }))!.lucro, -500, 'venda abaixo do custo dá prejuízo');

// --- Fora do DRE ---
const ref = (finalidade: 'uso' | 'revenda', papel: 'compra' | 'custo' | 'venda') => ({ ativo_ref: { ativo_id: 'a1', finalidade, papel } });
igual(ativoForaDoResultado(ref('uso', 'compra')), true, 'compra de bem de uso fica fora do DRE');
igual(ativoForaDoResultado(ref('uso', 'venda')), true, 'venda de bem de uso fica fora do DRE');
igual(ativoForaDoResultado(ref('uso', 'custo')), false, 'manutenção de bem de uso é despesa');
igual(ativoForaDoResultado(ref('revenda', 'compra')), false, 'compra para revenda é custo do DRE');
igual(ativoForaDoResultado(ref('revenda', 'venda')), false, 'venda para revenda é receita do DRE');
igual(ativoForaDoResultado({}), false, 'lançamento comum fica no DRE');

// --- Lançamentos gerados ---
const base = { ativoId: 'a1', descricao: 'Inversor 5 kW', contaId: 'c1', forma: 'PIX' as const };
const compraRev = montarLancamentoAtivo({ ...base, finalidade: 'revenda', papel: 'compra', valor: 4000, data: '2026-01-10' });
igual(compraRev.tipo, 'despesa', 'compra é despesa');
igual(compraRev.status, 'pago', 'compra já paga');
igual(compraRev.categoria_id, CATEGORIA_ATIVO.compra_revenda.id, 'categoria de compra para revenda');
igual(compraRev.ativo_ref?.papel, 'compra', 'guarda o vínculo com o ativo');
igual(compraRev.competencia, '2026-01', 'competência do mês');
const compraUso = montarLancamentoAtivo({ ...base, finalidade: 'uso', papel: 'compra', valor: 90000, data: '2026-01-10' });
igual(compraUso.categoria_id, CATEGORIA_ATIVO.compra_uso.id, 'categoria de investimento para bem de uso');
const vendaRev = montarLancamentoAtivo({ ...base, finalidade: 'revenda', papel: 'venda', valor: 5400, data: '2026-02-09' });
igual(vendaRev.tipo, 'receita', 'venda é receita');
igual(vendaRev.natureza_receita, 'venda', 'venda de revenda tem natureza venda');
const vendaUso = montarLancamentoAtivo({ ...base, finalidade: 'uso', papel: 'venda', valor: 30000, data: '2026-02-09' });
igual(vendaUso.natureza_receita, undefined, 'venda de bem de uso não vira receita de venda');
igual(categoriaDoLancamentoAtivo('uso', 'custo').id, CATEGORIA_ATIVO.custo.id, 'custo usa categoria própria');

// --- Vencimentos ---
const comVenc = [
  A({ id: 'x', descricao: 'Strada', categoria: 'veiculo', finalidade: 'uso', status: 'em_uso', vencimentos: [
    { id: '1', tipo: 'ipva', data: '2026-12-20', valor: 1800 },
    { id: '2', tipo: 'seguro', data: '2026-12-01' },
    { id: '3', tipo: 'licenciamento', data: '2027-03-31' },
  ] }),
  A({ id: 'y', descricao: 'Mobi vendido', status: 'vendido', data_venda: '2026-05-01', valor_venda: 1, vencimentos: [{ id: '4', tipo: 'ipva', data: '2026-12-10' }] }),
];
const al = vencimentosProximos(comVenc, '2026-12-07', 30);
igual(al.length, 2, 'só vencidos e dos próximos 30 dias de ativos que a empresa tem');
igual(al[0].tipo, 'seguro', 'o vencido vem primeiro');
igual(al[0].dias, -6, 'seguro venceu há 6 dias');
igual(al[1].dias, 13, 'IPVA vence em 13 dias');

// --- Resumo ---
const resumo = resumirAtivos([
  A({ id: '1', data_compra: '2026-01-10', valor_compra: 4000 }),
  A({ id: '2', data_compra: '2026-11-20', valor_compra: 2000 }),
  A({ id: '3', finalidade: 'uso', status: 'em_uso', valor_compra: 50000 }),
  vendido,
  A({ id: '5', status: 'vendido', data_venda: '2026-06-01', valor_venda: 800, valor_compra: 1000, data_compra: '2026-05-01' }),
  A({ id: '6', status: 'vendido', data_venda: '2025-06-01', valor_venda: 800, valor_compra: 500, data_compra: '2025-05-01' }),
], 2026, '2026-12-07');
igual(resumo.estoqueQuantidade, 2, 'dois itens em estoque');
igual(resumo.estoqueInvestido, 6000, 'valor parado em estoque');
igual(resumo.paradosMais90Dias, 1, 'um item parado há mais de 90 dias');
igual(resumo.usoInvestido, 50000, 'investido em bens de uso');
igual(resumo.vendidosNoAno, 2, 'vendidos no ano (ignora 2025)');
igual(resumo.lucroVendasNoAno, 900, 'lucro das vendas do ano');
igual(resumo.prejuizoVendasNoAno, -200, 'prejuízo das vendas do ano');

// --- Vínculo com lançamentos existentes ---
const L = (o: Partial<Lancamento>): Lancamento => ({ id: 'l', tipo: 'despesa', status: 'pago', origem: 'importacao', valor: 4000, data_vencimento: '2026-01-11', data_pagamento: '2026-01-11', descricao: 'PIX', ...o } as Lancamento);
const cands = sugerirVinculo([
  L({ id: 'ok1', data_pagamento: '2026-01-12' }),
  L({ id: 'ok2', data_pagamento: '2026-01-10' }),
  L({ id: 'longe', data_pagamento: '2026-04-10' }),
  L({ id: 'outroValor', valor: 3999 }),
  L({ id: 'receita', tipo: 'receita' }),
  L({ id: 'pendente', status: 'pendente', data_pagamento: null }),
  L({ id: 'transf', origem: 'transferencia' }),
  L({ id: 'jaLigado', ativo_ref: { ativo_id: 'z', papel: 'compra', finalidade: 'uso' } }),
  L({ id: 'retirada', retirada_socio: { socio_nome: 'X', natureza: 'lucros' } }),
], 'compra', 4000, '2026-01-10');
igual(cands.length, 2, 'só despesas pagas, mesmo valor, datas próximas e ainda sem vínculo');
igual(cands[0].lancamento.id, 'ok2', 'o mais próximo da data vem primeiro');
igual(sugerirVinculo([L({ id: 'r', tipo: 'receita', valor: 5400, data_pagamento: '2026-02-09' })], 'venda', 5400, '2026-02-09').length, 1, 'venda procura receita');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
