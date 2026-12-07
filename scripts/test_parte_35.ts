// MT Solar - Gestão Financeira
// Testes da PARTE 35: natureza da receita (venda x serviço) e dados dos documentos da empresa
// Execução: npx tsx scripts/test_parte_35.ts
import { ROTULO_NATUREZA, ROTULO_TIPO_NOTA, naturezaDaNota, validarNatureza, resumirReceitaPorNatureza } from '../src/utils/naturezaReceita';
import { montarLancamentoMaquineta, validarFaturamentoMaquineta, resumirFaturamentoMaquinetas } from '../src/utils/maquineta';
import { dadosCadastraisPadrao, validarDadosCadastrais, VERSAO_DOCUMENTOS, formatarCnae } from '../src/utils/dadosEmpresa';
import type { Lancamento, Maquineta } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

console.log('🧪 PARTE 35\n');

// --- Natureza ---
igual(validarNatureza('venda'), null, 'venda é válida');
igual(validarNatureza('servico'), null, 'serviço é válido');
igual(validarNatureza(''), 'Informe se a receita foi venda ou serviço.', 'vazio é recusado');
igual(validarNatureza(undefined), 'Informe se a receita foi venda ou serviço.', 'undefined é recusado');
igual(validarNatureza('mista'), 'Informe se a receita foi venda ou serviço.', 'valor desconhecido é recusado');
igual(naturezaDaNota('servico'), 'servico', 'nota de serviço = serviço');
igual(naturezaDaNota('produto'), 'venda', 'nota de produto = venda');
igual(naturezaDaNota('mista'), null, 'nota mista não tem uma natureza só');
igual(ROTULO_TIPO_NOTA.produto, 'Venda (mercadoria)', 'rótulo da nota de produto');
igual(ROTULO_NATUREZA.servico, 'Serviço', 'rótulo de serviço');

// --- Maquineta exige natureza ---
const mp: Maquineta = { id: 'mp', nome: 'Mercado Pago', conta_id: 'c1', taxa_percentual: 4, ativa: true };
const base = { maquineta: mp, bruto: 1000, dataVenda: '2026-12-01', categoriaId: 'cat' };
igual(validarFaturamentoMaquineta(base), 'Informe se a receita foi venda ou serviço.', 'maquineta sem natureza é recusada');
igual(validarFaturamentoMaquineta({ ...base, natureza: 'servico' }), null, 'maquineta com natureza passa');
igual(validarFaturamentoMaquineta({ ...base, bruto: 0 }), 'Informe o valor bruto do faturamento.', 'erro de valor vem antes do da natureza');
const lv = montarLancamentoMaquineta({ maquineta: mp, dataVenda: '2026-12-01', bruto: 1000, categoriaId: 'cat', natureza: 'venda', recebido: true, idUnico: 'a' });
const ls = montarLancamentoMaquineta({ maquineta: mp, dataVenda: '2026-12-02', bruto: 500, categoriaId: 'cat', natureza: 'servico', recebido: true, idUnico: 'b' });
igual(lv.natureza_receita, 'venda', 'faturamento grava a natureza venda');
igual(ls.natureza_receita, 'servico', 'faturamento grava a natureza serviço');
igual(lv.valor, 960, 'líquido continua bruto - taxa');
const rm = resumirFaturamentoMaquinetas([lv, ls, { ...lv, id: 'c', natureza_receita: undefined }]);
igual(rm.porNatureza.venda, 1000, 'resumo da maquineta: bruto de vendas');
igual(rm.porNatureza.servico, 500, 'resumo da maquineta: bruto de serviços');
igual(rm.porNatureza.semNatureza, 1000, 'resumo da maquineta: antigos sem natureza');
igual(rm.totalBruto, 2500, 'resumo da maquineta: total bruto');

// --- Receita por natureza ---
const rec = (id: string, valor: number, nat: Lancamento['natureza_receita'], pago: string | null, extra: Partial<Lancamento> = {}): Lancamento =>
  ({ id, tipo: 'receita', descricao: id, valor, data_vencimento: pago || '2026-12-20', data_pagamento: pago, status: pago ? 'pago' : 'pendente',
     conta_id: 'c1', categoria_id: 'x', forma_pagamento: 'PIX', recorrencia: 'nenhuma', origem: 'manual', natureza_receita: nat, criado_em: '', ...extra } as Lancamento);
const lista: Lancamento[] = [
  rec('r1', 10000, 'servico', '2026-12-03'),
  rec('r2', 4000, 'venda', '2026-12-05'),
  rec('r3', 700, undefined, '2026-12-06'),
  lv,
  rec('r4', 3000, 'servico', null),
  rec('r5', 999, 'venda', '2026-12-07', { status: 'cancelado' }),
  rec('r6', 888, 'venda', '2026-12-08', { origem: 'transferencia' }),
  rec('r7', 5000, 'venda', '2026-11-30'),
  { ...rec('d1', 300, 'venda', '2026-12-09'), tipo: 'despesa' } as Lancamento,
];
const r = resumirReceitaPorNatureza(lista, { inicio: '2026-12-01', fim: '2026-12-31' });
igual(r.servico, 10000, 'serviço pago em dezembro');
igual(r.venda, 5000, 'venda em dezembro = 4.000 + maquineta bruta 1.000 (taxa não reduz a receita)');
igual(r.semNatureza, 700, 'receita sem natureza aparece à parte');
igual(r.total, 15700, 'total pago em dezembro, sem pendente, cancelado, transferência, despesa e novembro');
igual(r.quantidade.venda, 2, 'duas vendas');
const rt = resumirReceitaPorNatureza(lista, { inicio: '2026-12-01', fim: '2026-12-31', base: 'todos' });
igual(rt.servico, 13000, 'base "todos" inclui o pendente de serviço');
igual(resumirReceitaPorNatureza([]).total, 0, 'lista vazia soma zero');

// --- Dados dos documentos (versão 2) ---
const d = dadosCadastraisPadrao();
igual(VERSAO_DOCUMENTOS >= 2, true, 'carga dos documentos na versão 2 ou maior');
igual(d.versao_documentos, VERSAO_DOCUMENTOS, 'padrão carrega a versão');
igual(d.origem, 'documentos', 'padrão vem dos documentos');
igual(d.nire, '26203118288', 'NIRE do contrato social');
igual(d.cep, '54410310', 'CEP da sede');
igual(d.situacao_cadastral, 'Ativa', 'situação cadastral ativa');
igual(d.nome_empresarial_anterior, 'M A S DO NASCIMENTO LTDA', 'nome anterior');
igual(d.ultima_alteracao_contratual, '2025-07-10', 'última alteração em 10/07/2025');
igual(d.natureza_juridica.includes('206-2'), true, 'natureza jurídica com o código 206-2');
igual(d.socios[0].quotas, 50000, 'Marcos tem 50.000 quotas');
igual(d.socios[1].quotas, 50000, 'Tiago tem 50.000 quotas');
igual(d.socios[1].data_ingresso, '2025-07-10', 'Tiago entrou em 10/07/2025');
igual(d.socios[0].data_ingresso, undefined, 'Marcos é sócio desde a abertura');
igual(d.cnaes_secundarios.find((c) => c.codigo === '4669999')?.descricao.endsWith('partes e peças'), true, 'CNAE 46.69-9-99 com a descrição completa do cartão');
igual(d.cnaes_secundarios.find((c) => formatarCnae(c.codigo) === '77.39-0-99')?.descricao.includes('não especificados anteriormente'), true, 'CNAE 77.39-0-99 com a descrição completa');
igual(validarDadosCadastrais(d).length, 0, 'dados dos documentos passam na validação');
igual(d.observacoes?.includes('26203118288'), true, 'observações citam o registro da JUCEPE');
igual(d.observacoes?.includes('Tiago'), true, 'observações citam a situação do pró-labore do Tiago');
const clone = () => JSON.parse(JSON.stringify(d)) as typeof d;
let x = clone(); x.nire = '123';
igual(validarDadosCadastrais(x).some((e) => e.includes('NIRE')), true, 'NIRE curto é recusado');
x = clone(); x.cep = '5441';
igual(validarDadosCadastrais(x).some((e) => e.includes('CEP')), true, 'CEP curto é recusado');
x = clone(); x.socios[0].quotas = 40000;
igual(validarDadosCadastrais(x).some((e) => e.includes('quotas somam')), true, 'quotas que não fecham o capital são recusadas');
x = clone(); x.socios[0].quotas = undefined;
igual(validarDadosCadastrais(x).some((e) => e.includes('quotas somam')), false, 'sem quotas em todos os sócios não valida quotas');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
