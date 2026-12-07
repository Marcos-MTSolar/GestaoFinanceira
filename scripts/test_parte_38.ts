// MT Solar - Gestão Financeira
// Testes da PARTE 38: margem, preço mínimo e conferência de NF dos projetos
// Execução: npx tsx scripts/test_parte_38.ts
import {
  analisarProjeto,
  custoLancadoDoProjeto,
  diagnosticarProjeto,
  receitaDaEmpresa,
  resumirCarteira,
  tiposNotaEsperados,
  validarCustoPrevisto,
  type ParametrosMargem,
} from '../src/utils/projetosMargem';
import type { Lancamento, Projeto } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

const params: ParametrosMargem = { aliquotaImposto: 6, margemMinima: 20 };
const P = (o: Partial<Projeto> = {}): Projeto => ({ id: 'p1', nome: 'Obra', cliente: 'Cliente', valor_contratado: 20000, status: 'em_andamento', data_inicio: '2026-01-01', data_previsao_fim: '', ...o });
const D = (o: Partial<Lancamento>): Lancamento => ({ id: Math.random().toString(36), tipo: 'despesa', status: 'pago', origem: 'manual', valor: 100, projeto_id: 'p1', ...o } as Lancamento);

console.log('🧪 PARTE 38\n');

// --- Receita da empresa ---
igual(receitaDaEmpresa(P()), 20000, 'projeto antigo usa o valor contratado');
igual(receitaDaEmpresa(P({ modalidade: 'venda_direta' })), 20000, 'venda direta: receita é o contrato inteiro');
igual(receitaDaEmpresa(P({ modalidade: 'financiado', valor_servico: 4000 })), 4000, 'financiado: receita é só o serviço');
igual(receitaDaEmpresa(P({ modalidade: 'financiado' })), 20000, 'financiado sem serviço informado cai no contratado');
igual(receitaDaEmpresa(P({ modalidade: 'financiado_nf_completa' })), 20000, 'NF completa: receita é o total');

// --- Análise: venda direta com equipe própria ---
const custos = [
  { id: '1', categoria: 'kit' as const, valor: 11000 },
  { id: '2', categoria: 'material_eletrico' as const, valor: 1500 },
  { id: '3', categoria: 'mao_obra_propria' as const, valor: 2500 },
  { id: '4', categoria: 'deslocamento' as const, valor: 500 },
];
const a = analisarProjeto(P({ modalidade: 'venda_direta', execucao: 'propria', custos_previstos: custos }), [], params);
igual(a.receita, 20000, 'receita');
igual(a.impostoEstimado, 1200, 'imposto de 6%');
igual(a.custoPrevistoExterno, 13000, 'custo externo previsto (sem equipe)');
igual(a.custoMaoObraPropria, 2500, 'rateio da equipe própria');
igual(a.custoTotalEstimado, 15500, 'custo total estimado');
igual(a.lucroEstimado, 3300, 'lucro estimado');
igual(a.margemEstimada, 16.5, 'margem estimada');
igual(a.lucroAntesDaEquipe, 5800, 'lucro antes da equipe');
igual(a.margemAntesDaEquipe, 29, 'margem antes da equipe');
igual(a.precoEquilibrio, 16489.36, 'preço de equilíbrio = custo / (1 - imposto)');
igual(a.precoMinimo, 20945.95, 'preço mínimo para a margem de 20%');
igual(a.folgaSobreMinimo, -945.95, 'faltaram R$ 945,95 para a meta');
igual(a.situacao, 'abaixo_da_meta', 'margem abaixo da meta');

// --- Custos lançados ---
const lancs = [
  D({ valor: 12000 }),
  D({ valor: 500, status: 'pendente' }),
  D({ valor: 999, status: 'cancelado' }),
  D({ valor: 700, projeto_id: 'outro' }),
  D({ valor: 800, origem: 'transferencia' }),
  D({ tipo: 'receita', valor: 5000 }),
];
igual(custoLancadoDoProjeto(lancs, 'p1'), 12500, 'soma despesas pagas e pendentes do projeto');
const a2 = analisarProjeto(P({ modalidade: 'venda_direta', custos_previstos: custos }), lancs, params);
igual(a2.custoLancado, 12500, 'custo lançado');
igual(a2.faltaLancar, 500, 'falta lançar = previsto - lançado');
const a3 = analisarProjeto(P({ modalidade: 'venda_direta', custos_previstos: custos }), [D({ valor: 14000 })], params);
igual(a3.custoExternoConsiderado, 14000, 'lançado acima do previsto prevalece');
igual(a3.faltaLancar, 0, 'nada a lançar quando já passou do previsto');

// --- Financiado: kit não é custo nosso ---
const fin = P({ modalidade: 'financiado', valor_servico: 4000, execucao: 'terceirizada', custos_previstos: [
  { id: '1', categoria: 'kit', valor: 11000 },
  { id: '2', categoria: 'mao_obra_terceirizada', valor: 2000, terceiro_nome: 'Equipe do João' },
  { id: '3', categoria: 'material_eletrico', valor: 600 },
] });
const af = analisarProjeto(fin, [], params);
igual(af.receita, 4000, 'financiado: receita é o serviço');
igual(af.kitIgnorado, 11000, 'kit é ignorado e sinalizado');
igual(af.custoPrevistoExterno, 2600, 'custo externo sem o kit');
igual(af.custoTerceirizadoPrevisto, 2000, 'terceirizado previsto');
igual(af.impostoEstimado, 240, 'imposto só sobre o serviço');
igual(af.lucroEstimado, 1160, 'lucro do serviço financiado');
igual(af.margemEstimada, 29, 'margem do serviço financiado');
igual(af.situacao, 'ok', 'margem acima da meta');

// --- Situações ---
igual(analisarProjeto(P({ modalidade: 'venda_direta' }), [], params).situacao, 'sem_custos', 'sem custos não calcula margem');
igual(analisarProjeto(P({ modalidade: 'venda_direta', valor_contratado: 12000, custos_previstos: [{ id: '1', categoria: 'kit', valor: 13000 }] }), [], params).situacao, 'prejuizo', 'custo maior que a receita é prejuízo');
igual(analisarProjeto(P({ valor_contratado: 0 }), [], params).margemEstimada, 0, 'receita zero não divide por zero');
igual(analisarProjeto(P({ custos_previstos: [{ id: '1', categoria: 'kit', valor: 1000 }] }), [], { aliquotaImposto: 80, margemMinima: 30 }).precoMinimo, 0, 'parâmetros impossíveis não geram preço absurdo');

// --- Notas esperadas ---
igual(tiposNotaEsperados('venda_direta').join(), 'produto,mista', 'venda direta: nota de venda');
igual(tiposNotaEsperados('financiado').join(), 'servico', 'financiado: nota de serviço');
igual(tiposNotaEsperados('financiado_nf_completa').join(), 'mista', 'NF completa: nota mista');

// --- Diagnóstico ---
const textos = (p: Projeto, l: Lancamento[] = []) => diagnosticarProjeto(p, analisarProjeto(p, l, params), params).map((x) => x.texto).join(' | ');
igual(textos(P()).includes('Informe a modalidade'), true, 'pede a modalidade');
igual(textos(P()).includes('Nenhum custo previsto'), true, 'pede custos previstos');
igual(textos(P({ modalidade: 'financiado' })).includes('sem valor do serviço'), true, 'financiado sem valor do serviço');
igual(textos(P({ modalidade: 'venda_direta', valor_kit: 10000, valor_servico: 5000 })).includes('não fecham'), true, 'kit + serviço diferente do contrato');
igual(textos(P({ modalidade: 'venda_direta', valor_kit: 15000, valor_servico: 5000 })).includes('não fecham'), false, 'kit + serviço fecha');
igual(textos(fin).includes('distribuidora cobra o kit'), true, 'explica por que o kit não é custo');
igual(textos(P({ execucao: 'terceirizada', custos_previstos: [{ id: '1', categoria: 'kit', valor: 100 }] })).includes('sem o valor do terceiro'), true, 'terceirizada sem valor');
igual(textos(P({ execucao: 'terceirizada', custos_previstos: [{ id: '1', categoria: 'mao_obra_terceirizada', valor: 100 }] })).includes('sem o nome'), true, 'terceirizada sem nome');
igual(textos(P({ execucao: 'propria', custos_previstos: [{ id: '1', categoria: 'kit', valor: 100 }] })).includes('sem rateio'), true, 'equipe própria sem rateio');

const nf = (tipo: 'servico' | 'produto' | 'mista', valor: number, cancelada = false) => ({ id: 'n' + tipo + valor, numero: String(valor), data_emissao: '2026-02-01', valor, tipo, cancelada });
igual(textos(P({ modalidade: 'venda_direta' })).includes('Nenhuma nota fiscal'), true, 'andamento sem nota');
igual(textos(P({ modalidade: 'venda_direta', status: 'orcamento' })).includes('Nenhuma nota fiscal'), false, 'orçamento não exige nota');
igual(textos(P({ modalidade: 'venda_direta', notas_fiscais: [nf('servico', 20000)] })).includes('tipo diferente'), true, 'venda direta com nota de serviço');
igual(textos(P({ modalidade: 'venda_direta', notas_fiscais: [nf('produto', 20000)] })).includes('tipo diferente'), false, 'venda direta com nota de venda');
igual(textos(P({ modalidade: 'venda_direta', notas_fiscais: [nf('produto', 15000)] })).includes('Notas somam'), true, 'soma das notas diferente do contrato');
igual(textos(P({ modalidade: 'venda_direta', notas_fiscais: [nf('produto', 20000)] })).includes('Notas somam'), false, 'soma das notas confere');
igual(textos(P({ modalidade: 'venda_direta', notas_fiscais: [nf('produto', 20000), nf('produto', 5000, true)] })).includes('Notas somam'), false, 'nota cancelada não conta');
igual(textos({ ...fin, notas_fiscais: [nf('servico', 4000)] }).includes('Notas somam'), false, 'financiado confere a nota com o serviço, não com o total');
igual(textos({ ...fin, notas_fiscais: [nf('servico', 20000)] }).includes('Notas somam'), true, 'financiado com nota do valor total é apontado');
igual(textos(P({ modalidade: 'venda_direta', valor_contratado: 12000, custos_previstos: [{ id: '1', categoria: 'kit', valor: 13000 }] })).includes('Prejuízo estimado'), true, 'aponta prejuízo');
igual(textos(P({ modalidade: 'venda_direta', custos_previstos: custos })).includes('abaixo da meta'), true, 'aponta margem abaixo da meta');

// --- Validação do custo ---
igual(validarCustoPrevisto({ categoria: 'kit', valor: 100 }), null, 'custo válido');
igual(validarCustoPrevisto({ categoria: 'kit', valor: 0 }), 'Informe um valor maior que zero.', 'valor zero recusado');
igual(validarCustoPrevisto({ categoria: 'mao_obra_terceirizada', valor: 100 }), 'Informe quem executa a mão de obra terceirizada.', 'terceirizado sem nome recusado');

// --- Carteira ---
const pa = P({ id: 'a', modalidade: 'venda_direta', custos_previstos: custos });
const pb = P({ ...fin, id: 'b', valor_contratado: 20000 });
const pc = P({ id: 'c', modalidade: 'venda_direta', status: 'orcamento', custos_previstos: custos });
const pd = P({ id: 'd', modalidade: 'venda_direta', valor_contratado: 12000, custos_previstos: [{ id: '1', categoria: 'kit', valor: 13000 }] });
const pe = P({ id: 'e', modalidade: 'venda_direta' });
const todos = [pa, pb, pc, pd, pe].map((p) => ({ projeto: p, analise: analisarProjeto(p, [], params) }));
const cart = resumirCarteira(todos, 36433.22);
igual(cart.projetosAnalisados, 3, 'ignora orçamento e projeto sem custos');
igual(cart.semCustos, 1, 'conta projeto sem custos');
igual(cart.receitaTotal, 36000, 'receita da carteira');
igual(cart.emPrejuizo, 1, 'um projeto em prejuízo');
igual(cart.abaixoDaMeta, 1, 'um abaixo da meta');
igual(cart.ticketMedio, 12000, 'ticket médio');
igual(cart.margemDeContribuicao > 0, true, 'margem de contribuição positiva');
igual(cart.faturamentoEquilibrioMensal > 0, true, 'há faturamento de equilíbrio');
igual(resumirCarteira([], 1000).faturamentoEquilibrioMensal, 0, 'sem projetos não há equilíbrio');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
