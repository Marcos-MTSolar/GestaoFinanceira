// Parte 42 (serviço): liga o pagamento do app ao lançamento do extrato usando o serviço de dados de verdade,
// com um Firestore falso em memória (scripts/_mock). Rodar com: npm run test:42s
const memoria = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => memoria.get(k) ?? null,
  setItem: (k: string, v: string) => { memoria.set(k, v); },
  removeItem: (k: string) => { memoria.delete(k); },
};

import type { ContaBancaria, Lancamento, RegistroImportacao, UsuarioAutorizado } from '../src/types';

let passou = 0;
let falhou = 0;
function igual(o: unknown, e: unknown, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}
const espera = () => new Promise((r) => setTimeout(r, 20));

const fs = await import('./_mock/firestore.mjs');
const { dbService } = await import('../src/services/storage');
const banco = fs.__banco as Map<string, unknown>;

const orig = { lote_id: 'lote1', banco_codigo: '756', conta_id: 'sicoob', assinatura_fraca: 'x', formato: 'pdf', fitid: 'f1', nome_arquivo: 'a.pdf', data_importacao: '2026-12-07' };
const L = (o: Partial<Lancamento>): Lancamento => ({
  id: 'l', tipo: 'despesa', descricao: 'x', valor: 100, status: 'pago', data_vencimento: '2026-12-03', data_pagamento: '2026-12-03', conta_id: 'sicoob',
  categoria_id: 'cat-des-9', forma_pagamento: 'PIX', recorrencia: 'nenhuma', origem: 'manual', criado_em: '2026-12-01', ...o,
} as Lancamento);
const conta = (id: string): ContaBancaria => ({ id, nome: id, banco: id, tipo: 'corrente', saldo_inicial: 1000, data_saldo_inicial: '2026-01-01', ativa: true, limite_cheque_especial: 0, criado_em: '2026-01-01' } as unknown as ContaBancaria);
const lote: RegistroImportacao = { id: 'lote1', data: '2026-12-07', usuario: 'a@a', banco_codigo: '756', conta_id: 'sicoob', status: 'concluida', criado_em: '2026-12-07', snapshot_enriquecidos: [] } as unknown as RegistroImportacao;

const semear = (ls: Lancamento[]) => {
  banco.set('contas_bancarias/sicoob', conta('sicoob'));
  banco.set('contas_bancarias/santander', conta('santander'));
  banco.set('importacoes/lote1', lote);
  for (const l of ls) banco.set(`lancamentos/${l.id}`, l);
};

semear([
  L({ id: 'app1', status: 'pendente', data_pagamento: null, data_vencimento: '2026-12-05', descricao: 'Energisa', valor: 350.5, projeto_id: 'pj1' }),
  L({ id: 'imp1', origem: 'importacao', descricao: 'Pix – ENERGISA', valor: 350.5, origem_importacao: orig as Lancamento['origem_importacao'] }),
  L({ id: 'app2', status: 'pendente', data_pagamento: null, data_vencimento: '2026-12-05', descricao: 'Seguro', valor: 710.23 }),
  L({ id: 'imp2', origem: 'importacao', descricao: 'Pix – TOKIO', valor: 710.23, origem_importacao: orig as Lancamento['origem_importacao'] }),
  L({ id: 'rec1', tipo: 'receita', origem: 'importacao', descricao: 'Pix recebido', valor: 350.5, origem_importacao: orig as Lancamento['origem_importacao'] }),
]);

dbService.iniciarListeners();
await espera();
const admin = { email: 'a@a', papel: 'administrador' } as unknown as UsuarioAutorizado;
dbService.setUsuarioAtual(admin);
const pegar = (id: string) => dbService.getLancamentos().find((l) => l.id === id);
const saldoReal = (id: string) => dbService.calcularResumoConta(dbService.getContas().find((c) => c.id === id)!).saldo_real;

console.log('🧪 PARTE 42 (serviço)\n');
igual(dbService.isCarregado(), true, 'serviço carregado com os dados de teste');
igual(dbService.getLancamentos().length, 5, 'cinco lançamentos de teste');
const saldoInicial = saldoReal('sicoob');

console.log('\n— Busca pelo serviço');
const achados = dbService.buscarPagamentosImportados({ tipo: 'despesa', valor: 350.5, data: '2026-12-05', contaId: 'sicoob', descricao: 'Energisa', ignorarIds: ['app1'] });
igual(achados.length, 1, 'acha só o pagamento (a receita de mesmo valor não entra)');
igual(achados[0]?.lancamento.id, 'imp1', 'é o lançamento do extrato');
igual(dbService.listarDuplicidadesProvaveis().length, 0, 'ainda a pagar: não é duplicidade');

console.log('\n— Juntar pagamento a pagar com o do extrato');
igual(dbService.vincularPagamentoAoImportado('app1', 'rec1'), null, 'tipo diferente (receita): recusa');
igual(dbService.vincularPagamentoAoImportado('app1', 'app2'), null, 'lançamento que não veio do extrato: recusa');
const r = dbService.vincularPagamentoAoImportado('app1', 'imp1');
igual(r?.id, 'app1', 'devolve o lançamento do app');
igual(pegar('app1')?.status, 'pago', 'app1 ficou pago');
igual(pegar('app1')?.data_pagamento, '2026-12-03', 'com a data do banco');
igual(pegar('app1')?.descricao, 'Energisa', 'mantém a descrição');
igual(pegar('app1')?.projeto_id, 'pj1', 'mantém o projeto');
igual(pegar('app1')?.origem_importacao?.lote_id, 'lote1', 'guarda os dados do banco');
igual(pegar('imp1'), undefined, 'a cópia do extrato foi apagada do cache');
igual(banco.has('lancamentos/imp1'), false, 'e do banco de dados');
igual((banco.get('lancamentos/app1') as Lancamento).status, 'pago', 'app1 gravado como pago');
igual(+(saldoInicial - saldoReal('sicoob')).toFixed(2), 0, 'saldo continua igual ao do banco (não desconta os R$ 350,50 de novo)');
igual(dbService.getLancamentos().filter((l) => l.valor === 350.5 && l.tipo === 'despesa').length, 1, 'só um lançamento de R$ 350,50 na despesa');

console.log('\n— Retorno guardado no lote (desfazer importação)');
const snap1 = (dbService.getImportacoes().find((i) => i.id === 'lote1')?.snapshot_enriquecidos ?? []);
igual(snap1.length, 1, 'lote guardou o estado anterior do app1');
igual(snap1[0]?.statusAnterior, 'pendente', 'estado anterior: pendente');
igual(snap1[0]?.valorAnterior, 350.5, 'valor anterior guardado');

console.log('\n— Dois vínculos seguidos do mesmo lote não se sobrescrevem');
dbService.vincularPagamentoAoImportado('app2', 'imp2');
const snap2 = (dbService.getImportacoes().find((i) => i.id === 'lote1')?.snapshot_enriquecidos ?? []);
igual(snap2.length, 2, 'dois retornos guardados');
igual(snap2.map((s) => s.lancamentoId).sort().join(','), 'app1,app2', 'um de cada pagamento');

console.log('\n— Desfazer a importação devolve os pagamentos do app');
await dbService.desfazerImportacao('lote1');
await espera();
igual(pegar('app1')?.status, 'pendente', 'app1 voltou a pendente');
igual(pegar('app1')?.data_pagamento ?? null, null, 'sem data de pagamento');
igual(pegar('app1')?.origem_importacao ?? null, null, 'sem dado do banco sobrando');
igual(pegar('app1')?.descricao, 'Energisa', 'descrição intacta');
igual(pegar('app2')?.status, 'pendente', 'app2 voltou a pendente');
igual(pegar('imp1'), undefined, 'a cópia do extrato não volta (o lote inteiro foi desfeito)');

console.log('\n— Valor diferente (juros) e desfazer devolve o valor');
semear([
  L({ id: 'app3', status: 'pendente', data_pagamento: null, data_vencimento: '2026-12-05', descricao: 'Boleto', valor: 500 }),
  L({ id: 'imp3', origem: 'importacao', descricao: 'Pix – BOLETO', valor: 512.4, origem_importacao: { ...orig, lote_id: 'lote2' } as Lancamento['origem_importacao'] }),
]);
banco.set('importacoes/lote2', { ...lote, id: 'lote2', snapshot_enriquecidos: [] });
dbService.pararListeners();
dbService.iniciarListeners();
await espera();
dbService.setUsuarioAtual(admin);
const j = dbService.vincularPagamentoAoImportado('app3', 'imp3');
igual(j?.valor, 512.4, 'fica o valor do banco');
igual(j?.valor_original, 500, 'guarda o valor original');
igual(j?.juros_multa, 12.4, 'diferença vira juros/multa');
await dbService.desfazerImportacao('lote2');
await espera();
igual(pegar('app3')?.valor, 500, 'desfazer devolve o valor original');
igual(pegar('app3')?.juros_multa ?? null, null, 'e tira os juros');

console.log('\n— Retirada de sócio ligada ao extrato');
semear([
  L({ id: 'imp4', origem: 'importacao', descricao: 'Pix – Pix enviado TIAGO', valor: 1500, data_pagamento: '2026-12-04', data_vencimento: '2026-12-04', origem_importacao: { ...orig, lote_id: 'lote3' } as Lancamento['origem_importacao'] }),
]);
banco.set('importacoes/lote3', { ...lote, id: 'lote3', snapshot_enriquecidos: [] });
dbService.pararListeners();
dbService.iniciarListeners();
await espera();
dbService.setUsuarioAtual(admin);
const socio = dbService.getDadosCadastrais().socios[0]?.nome ?? '';
const achRet = dbService.buscarPagamentosImportados({ tipo: 'despesa', valor: 1500, data: '2026-12-04', contaId: 'sicoob', descricao: socio });
igual(achRet.length, 1, 'retirada de R$ 1.500 acha o Pix já importado');
const antesQtd = dbService.getLancamentos().length;
const rr = dbService.registrarRetirada({ socioNome: socio, natureza: 'lucros', valor: 1500, data: '2026-12-04', contaId: 'sicoob', pago: true, formaPagamento: 'PIX', deliberacao: '' }, 'imp4');
igual(rr.ok, true, 'retirada registrada');
igual(dbService.getLancamentos().length, antesQtd, 'sem lançamento a mais (a retirada ficou no lugar do Pix importado)');
const ret = dbService.getLancamentos().find((l) => l.retirada_socio);
igual(ret?.valor, 1500, 'a retirada tem o valor');
igual(ret?.origem_importacao?.lote_id, 'lote3', 'e os dados do banco');
igual(pegar('imp4'), undefined, 'o Pix importado não aparece separado');

console.log('\n— Sem permissão');
dbService.setUsuarioAtual({ email: 'v@v', papel: 'visualizador' } as unknown as UsuarioAutorizado);
igual(dbService.vincularPagamentoAoImportado('app3', 'imp3'), null, 'visualizador não altera nada');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
process.exit(0);
