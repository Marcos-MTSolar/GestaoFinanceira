// Parte 42: pagamento lançado ou baixado no app que já veio do extrato do banco (evita duplicar e descontar duas vezes).
import type { Lancamento } from '../src/types';
import {
  acharDuplicidadesProvaveis,
  buscarPagamentosImportados,
  buscarTransferenciasImportadas,
  ehImportadoSemVinculo,
  mesclarPagamentoComImportado,
} from '../src/utils/pagamentoImportado';

let passou = 0;
let falhou = 0;
function igual(o: unknown, e: unknown, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

let n = 0;
const base = (o: Partial<Lancamento>): Lancamento => ({
  id: `l${++n}`, descricao: 'x', tipo: 'despesa', valor: 100, status: 'pago', data_vencimento: '2026-12-01', data_pagamento: '2026-12-01',
  conta_id: 'sicoob', categoria_id: 'k', forma_pagamento: 'PIX', recorrencia: 'nenhuma', origem: 'manual', criado_em: '2026-12-01', ...o,
} as Lancamento);
const orig = { lote_id: 'lote1', banco_codigo: '756', conta_id: 'sicoob', assinatura_fraca: 'x', formato: 'pdf' } as Lancamento['origem_importacao'];
// Lançamento que nasceu do extrato
const importado = (o: Partial<Lancamento> = {}) => base({ origem: 'importacao', descricao: 'Pix – Pix enviado ENERGISA', origem_importacao: orig, ...o });
// Lançamento do app ainda a pagar
const aPagar = (o: Partial<Lancamento> = {}) => base({ status: 'pendente', data_pagamento: null, descricao: 'Energisa', data_vencimento: '2026-12-05', ...o });

console.log('🧪 PARTE 42\n');

console.log('— Quem conta como "veio do extrato"');
igual(ehImportadoSemVinculo(importado()), true, 'importado puro conta');
igual(ehImportadoSemVinculo(importado({ origem: 'extrato' })), true, 'origem "extrato" também conta');
igual(ehImportadoSemVinculo(base({ origem_importacao: orig })), false, 'lançamento do app já conciliado não conta');
igual(ehImportadoSemVinculo(base({ origem: 'folha', origem_importacao: orig })), false, 'folha conciliada não conta');
igual(ehImportadoSemVinculo(importado({ status: 'pendente' })), false, 'só pago conta');
igual(ehImportadoSemVinculo(base({})), false, 'lançamento sem dado do banco não conta');
igual(ehImportadoSemVinculo(importado({ origem: 'transferencia' })), false, 'transferência importada não conta (tem regra própria)');

console.log('\n— Busca do mesmo pagamento no extrato');
const imp = importado({ id: 'imp1', valor: 350.5, data_pagamento: '2026-12-03', data_vencimento: '2026-12-03' });
const p = { tipo: 'despesa' as const, valor: 350.5, data: '2026-12-03', contaId: 'sicoob', descricao: 'Energisa' };
let r = buscarPagamentosImportados([imp], p);
igual(r.length, 1, 'mesmo valor, conta e data: acha');
igual(r[0]?.forte, true, 'mesma conta e mesma data: correspondência forte');
igual(buscarPagamentosImportados([imp], { ...p, valor: 350.51 }).length, 0, 'valor diferente em 1 centavo: não acha');
igual(buscarPagamentosImportados([imp], { ...p, tipo: 'receita' }).length, 0, 'tipo diferente (receita x despesa): não acha');
igual(buscarPagamentosImportados([imp], { ...p, data: '2026-12-09' }).length, 1, '6 dias de diferença: ainda acha');
igual(buscarPagamentosImportados([imp], { ...p, data: '2026-12-09' })[0]?.forte, false, '6 dias de diferença: não é forte');
igual(buscarPagamentosImportados([imp], { ...p, data: '2026-12-12' }).length, 1, '9 dias de diferença: acha (esqueceu de lançar)');
igual(buscarPagamentosImportados([imp], { ...p, data: '2026-12-23' }).length, 1, '20 dias de diferença: ainda acha');
igual(buscarPagamentosImportados([imp], { ...p, data: '2026-12-24' }).length, 0, '21 dias de diferença: não acha');
igual(buscarPagamentosImportados([imp], { ...p, data: '2026-12-23' })[0]?.forte, false, '20 dias de diferença: não é forte');
r = buscarPagamentosImportados([imp], { ...p, contaId: 'santander' });
igual(r.length, 1, 'conta diferente dentro da janela: acha');
igual(r[0]?.forte, false, 'conta diferente: não é forte (a pessoa escolhe)');
igual(buscarPagamentosImportados([imp], { ...p, ignorarIds: ['imp1'] }).length, 0, 'ignora o que já foi usado');
igual(buscarPagamentosImportados([imp], { ...p, valor: 340, valoresAlternativos: [350.5] }).length, 1, 'valor original do título também vale');
igual(buscarPagamentosImportados([base({ origem_importacao: orig, valor: 350.5, data_pagamento: '2026-12-03' })], p).length, 0, 'lançamento do app já ligado ao banco não é candidato');
igual(buscarPagamentosImportados([importado({ valor: 350.5, status: 'pendente' })], p).length, 0, 'importado não pago não é candidato');

console.log('\n— Ordem das sugestões');
const longe = importado({ id: 'longe', valor: 350.5, data_pagamento: '2026-12-06' });
const perto = importado({ id: 'perto', valor: 350.5, data_pagamento: '2026-12-03' });
const outraConta = importado({ id: 'outra', valor: 350.5, data_pagamento: '2026-12-03', conta_id: 'santander' });
r = buscarPagamentosImportados([longe, outraConta, perto], p);
igual(r.map((x) => x.lancamento.id).join(','), 'perto,longe,outra', 'mesma conta e mais perto vem primeiro; conta diferente vem por último');
const parecido = importado({ id: 'parecido', valor: 350.5, data_pagamento: '2026-12-04', descricao: 'Pix – ENERGISA MATO GROSSO' });
const neutro = importado({ id: 'neutro', valor: 350.5, data_pagamento: '2026-12-04', descricao: 'Pix – Pix enviado FULANO' });
igual(buscarPagamentosImportados([neutro, parecido], p)[0]?.lancamento.id, 'parecido', 'nome parecido desempata');

console.log('\n— Juntar o pagamento do app com o do extrato');
const app = aPagar({ id: 'app1', valor: 350.5, categoria_id: 'cat-energia', projeto_id: 'proj1', observacoes: 'Fatura de dezembro' });
const banco = importado({ id: 'imp2', valor: 350.5, data_pagamento: '2026-12-03', conta_id: 'sicoob', observacoes: '• [Origem: Extrato] Banco: Sicoob' });
let m = mesclarPagamentoComImportado(app, banco, '2026-12-07T10:00:00.000Z');
igual(m.id, 'app1', 'continua sendo o lançamento do app');
igual(m.descricao, 'Energisa', 'fica a descrição do app');
igual(m.categoria_id, 'cat-energia', 'fica a categoria do app');
igual(m.projeto_id, 'proj1', 'fica o projeto do app');
igual(m.status, 'pago', 'passa a pago');
igual(m.data_pagamento, '2026-12-03', 'data de pagamento é a do banco');
igual(m.conta_id, 'sicoob', 'conta é a do banco');
igual(m.valor, 350.5, 'valor é o do banco');
igual(m.origem_importacao?.lote_id, 'lote1', 'guarda os dados do banco');
igual(m.origem, 'manual', 'origem continua a do app');
igual((m.observacoes ?? '').includes('Fatura de dezembro') && (m.observacoes ?? '').includes('Sicoob'), true, 'observações juntas');
igual(m.valor_original, undefined, 'sem diferença de valor: não mexe em valor original');
igual(mesclarPagamentoComImportado(m, banco).observacoes, m.observacoes, 'juntar de novo não repete as observações');

const mJuros = mesclarPagamentoComImportado(aPagar({ valor: 350.5 }), importado({ valor: 360.5 }));
igual(mJuros.valor, 360.5, 'valor do banco maior: fica o do banco');
igual(mJuros.valor_original, 350.5, 'guarda o valor original');
igual(mJuros.juros_multa, 10, 'diferença para mais vira juros/multa');
const mDesc = mesclarPagamentoComImportado(aPagar({ valor: 350.5 }), importado({ valor: 340.5 }));
igual(mDesc.desconto, 10, 'diferença para menos vira desconto');

const comAgenda = aPagar({ agendamento: { data: '2026-12-03', conta_id: 'sicoob', criado_em: '2026-12-01', status: 'ativo' } });
igual(mesclarPagamentoComImportado(comAgenda, importado()).agendamento?.status, 'confirmado', 'agendamento passa a confirmado');
igual(mesclarPagamentoComImportado(aPagar({ retirada_socio: { natureza: 'lucros', socio_nome: 'Tiago' } as Lancamento['retirada_socio'] }), importado()).retirada_socio?.natureza, 'lucros', 'marca de retirada do app continua');
igual(mesclarPagamentoComImportado(aPagar({}), importado({ retirada_socio: { natureza: 'prolabore', socio_nome: 'Marcos' } as Lancamento['retirada_socio'] })).retirada_socio?.natureza, 'prolabore', 'marca de retirada do extrato é aproveitada');

console.log('\n— Saldo: o pagamento não pode sair duas vezes');
const saldo = (ls: Lancamento[]) => ls.filter((l) => l.status === 'pago').reduce((a, l) => a + (l.tipo === 'receita' ? l.valor : -l.valor), 0);
const antes = [banco, { ...app, status: 'pago' as const, data_pagamento: '2026-12-03', conta_id: 'sicoob' }];
igual(saldo(antes), -701, 'sem a regra: o valor sairia duas vezes');
igual(saldo([mesclarPagamentoComImportado(app, banco)]), -350.5, 'com a regra: sai uma vez só');

console.log('\n— Transferência entre contas');
const saidaBanco = importado({ id: 't1', tipo: 'despesa', valor: 1000, conta_id: 'santander', data_pagamento: '2026-12-02', origem: 'transferencia' });
const entradaBanco = importado({ id: 't2', tipo: 'receita', valor: 1000, conta_id: 'sicoob', data_pagamento: '2026-12-02', origem: 'transferencia' });
const t = { contaOrigemId: 'santander', contaDestinoId: 'sicoob', valor: 1000, data: '2026-12-02' };
igual(buscarTransferenciasImportadas([saidaBanco, entradaBanco], t).length, 2, 'acha a saída e a entrada já importadas');
igual(buscarTransferenciasImportadas([saidaBanco], { ...t, valor: 999 }).length, 0, 'valor diferente: não acha');
igual(buscarTransferenciasImportadas([saidaBanco], { ...t, contaOrigemId: 'sicoob', contaDestinoId: 'santander' }).length, 0, 'sentido contrário: não acha');
igual(buscarTransferenciasImportadas([saidaBanco], { ...t, data: '2026-12-10' }).length, 1, '8 dias de diferença: acha');
igual(buscarTransferenciasImportadas([saidaBanco], { ...t, data: '2026-12-25' }).length, 0, '23 dias de diferença: não acha');
igual(buscarTransferenciasImportadas([base({ id: 't3', tipo: 'despesa', valor: 1000, conta_id: 'santander', origem: 'transferencia' })], t).length, 0, 'transferência feita no app (sem dado do banco) não conta');

console.log('\n— Duplicidades que já existem');
const appPago = base({ id: 'a1', descricao: 'Seguro Toro', valor: 710.23, data_pagamento: '2026-12-01', conta_id: 'sicoob' });
const bancoToro = importado({ id: 'b1', descricao: 'Pix – Tokio Marine', valor: 710.23, data_pagamento: '2026-12-02', conta_id: 'sicoob' });
let d = acharDuplicidadesProvaveis([appPago, bancoToro]);
igual(d.length, 1, 'acha o par do app com o do extrato');
igual(d[0]?.pagamentoApp.id, 'a1', 'par: lançamento do app');
igual(d[0]?.importado.lancamento.id, 'b1', 'par: lançamento do extrato');
igual(acharDuplicidadesProvaveis([appPago, { ...bancoToro, conta_id: 'santander' }]).length, 0, 'conta diferente: não é duplicidade provável');
igual(acharDuplicidadesProvaveis([appPago, { ...bancoToro, data_pagamento: '2026-12-15' }]).length, 1, '14 dias de diferença: é duplicidade provável');
igual(acharDuplicidadesProvaveis([appPago, { ...bancoToro, data_pagamento: '2026-12-25' }]).length, 0, '24 dias de diferença: não é duplicidade provável');
igual(acharDuplicidadesProvaveis([{ ...appPago, origem_importacao: orig }, bancoToro]).length, 0, 'lançamento do app já ligado ao banco: não é duplicidade');
igual(acharDuplicidadesProvaveis([{ ...appPago, status: 'pendente' as const }, bancoToro]).length, 0, 'a pagar não é duplicidade');
const app2 = base({ id: 'a2', descricao: 'Seguro Toro', valor: 710.23, data_pagamento: '2026-12-01', conta_id: 'sicoob' });
d = acharDuplicidadesProvaveis([appPago, app2, bancoToro]);
igual(d.length, 1, 'um lançamento do extrato só serve para um do app');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
