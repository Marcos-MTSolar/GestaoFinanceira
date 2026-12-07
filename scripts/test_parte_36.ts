// MT Solar - Gestão Financeira
// Testes da PARTE 36: retiradas dos sócios (pró-labore, lucros, adiantamentos, reembolsos)
// Execução: npx tsx scripts/test_parte_36.ts
import {
  casarSocio,
  retiradaForaDoResultado,
  identificarRetirada,
  resumirRetiradas,
  compararLucrosComResultado,
  sugerirRetiradas,
  validarRetirada,
  montarLancamentoRetirada,
  montarInformeSocio,
  CATEGORIA_RETIRADA,
} from '../src/utils/retiradasSocios';
import type { Funcionario, Lancamento, SocioEmpresa } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

const socios: SocioEmpresa[] = [
  { nome: 'Marcos Antonio da Silva', participacao_percentual: 60, administrador: true },
  { nome: 'Tiago Pereira Lima', participacao_percentual: 40, administrador: false },
];
const funcs = [{ id: 'f1', nome: 'Tiago Pereira Lima', tipo_contrato: 'prolabore' }] as unknown as Funcionario[];

const base = { tipo: 'despesa', status: 'pago', conta_id: 'c1', categoria_id: 'x', forma_pagamento: 'PIX', recorrencia: 'nenhuma', origem: 'manual' } as const;
const L = (o: Partial<Lancamento>): Lancamento => ({ ...base, id: Math.random().toString(36), descricao: 'x', valor: 100, data_vencimento: '2026-03-10', data_pagamento: '2026-03-10', ...o } as Lancamento);

console.log('🧪 PARTE 36\n');

// --- Casamento de nomes ---
igual(casarSocio('PIX ENVIADO MARCOS ANTONIO', socios)?.socio.nome, 'Marcos Antonio da Silva', 'casa sócio por nome parcial');
igual(casarSocio('PIX ENVIADO MARCOS ANTONIO', socios)?.confianca, 'alta', 'dois nomes = confiança alta');
igual(casarSocio('pagamento marcos', socios), null, 'só o primeiro nome, sem "de marcos", não casa (pode ser outra pessoa)');
igual(casarSocio('despesas de marcos', socios)?.confianca, 'baixa', 'primeiro nome como posse = confiança baixa');
igual(casarSocio('Despesa pessoal de Marcos', socios)?.socio.nome, 'Marcos Antonio da Silva', 'despesa pessoal de marcos casa o sócio');
// Parte 40: funcionário com o mesmo primeiro nome não é sócio
const funcMarcos = [{ id: 'f9', nome: 'Marcos Douglas Oliveira de Lima', tipo_contrato: 'clt' }] as unknown as Funcionario[];
igual(casarSocio('PIX ENVIADO MARCOS DOUGLAS OLIVEIRA D', socios, funcMarcos), null, 'Marcos Douglas (funcionário) não é o sócio Marcos');
igual(casarSocio('Despesas de marcos', socios, funcMarcos)?.socio.nome, 'Marcos Antonio da Silva', 'posse de marcos continua valendo com funcionário homônimo cadastrado');
igual(casarSocio('PIX ENVIADO MARCOS ANTONIO', socios, funcMarcos)?.confianca, 'alta', 'nome completo do sócio continua alta');
igual(sugerirRetiradas([L({ descricao: 'Pix enviado Marcos Douglas Oliveira de Lima' }), L({ descricao: 'Pix enviado Tiago J de Almeida Silva' }), L({ descricao: 'Despesa pessoal de marcos' })], socios, funcMarcos).length, 1, 'só a despesa pessoal do sócio é sugerida');
igual(casarSocio('MÁRCIO SOUZA', socios), null, 'nome diferente não casa');
igual(casarSocio('', socios), null, 'texto vazio não casa');
igual(casarSocio('Tiago de Lima', socios)?.socio.nome, 'Tiago Pereira Lima', 'ignora "de" e acentos/maiúsculas');

// --- Fora do resultado ---
igual(retiradaForaDoResultado(L({})), false, 'despesa comum fica no DRE');
igual(retiradaForaDoResultado(L({ retirada_socio: { socio_nome: 'Tiago Pereira Lima', natureza: 'prolabore' } })), false, 'pró-labore é despesa');
igual(retiradaForaDoResultado(L({ retirada_socio: { socio_nome: 'Tiago Pereira Lima', natureza: 'lucros' } })), true, 'lucros ficam fora do DRE');
igual(retiradaForaDoResultado(L({ retirada_socio: { socio_nome: 'Tiago Pereira Lima', natureza: 'adiantamento_lucros' } })), true, 'adiantamento fica fora do DRE');
igual(retiradaForaDoResultado(L({ retirada_socio: { socio_nome: 'Tiago Pereira Lima', natureza: 'reembolso' } })), true, 'reembolso fica fora do DRE');

// --- Identificação ---
igual(identificarRetirada(L({ retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' } }), socios, funcs)?.natureza, 'lucros', 'identifica retirada marcada');
igual(identificarRetirada(L({ funcionario_id: 'f1', origem: 'folha' }), socios, funcs)?.natureza, 'prolabore', 'pró-labore da folha vira retirada do sócio');
igual(identificarRetirada(L({ funcionario_id: 'f1', origem: 'folha' }), socios, funcs)?.socio?.nome, 'Tiago Pereira Lima', 'pró-labore da folha casa com o sócio');
igual(identificarRetirada(L({ retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' }, status: 'pendente', data_pagamento: null }), socios, funcs), null, 'pendente não conta');
igual(identificarRetirada(L({ retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' }, origem: 'transferencia' }), socios, funcs), null, 'transferência não conta');
igual(identificarRetirada(L({}), socios, funcs), null, 'despesa comum não é retirada');

// --- Resumo ---
const lancs: Lancamento[] = [
  L({ valor: 3000, retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' } }),
  L({ valor: 2000, data_pagamento: '2026-04-05', retirada_socio: { socio_nome: 'Tiago Pereira Lima', natureza: 'lucros' } }),
  L({ valor: 1500, funcionario_id: 'f1', origem: 'folha', data_pagamento: '2026-03-05' }),
  L({ valor: 500, retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'reembolso' } }),
  L({ valor: 999, data_pagamento: '2025-03-05', data_vencimento: '2025-03-05', retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' } }),
  L({ valor: 70, retirada_socio: { socio_nome: 'Fulano Qualquer', natureza: 'lucros' } }),
];
const r = resumirRetiradas(lancs, socios, funcs, 2026);
const m = r.socios.find((s) => s.nome.startsWith('Marcos'))!;
const t = r.socios.find((s) => s.nome.startsWith('Tiago'))!;
igual(m.totais.lucros, 3000, 'lucros do Marcos');
igual(m.totais.reembolso, 500, 'reembolso do Marcos');
igual(m.totais.total, 3500, 'total do Marcos');
igual(m.meses[2].lucros, 3000, 'lucro de março no mês certo');
igual(t.totais.prolabore, 1500, 'pró-labore do Tiago veio da folha');
igual(t.totais.lucros, 2000, 'lucros do Tiago');
igual(t.meses[3].lucros, 2000, 'lucro de abril no mês certo');
igual(r.total.total, 7000, 'total geral ignora outro ano e nome desconhecido');
igual(r.semSocio, 1, 'conta retirada sem sócio conhecido');
igual(r.lucrosDistribuidos, 5000, 'lucros distribuídos somam os dois sócios');

// --- Desproporção ---
igual(r.desproporcao.length, 0, '3000/2000 com participação 60/40 não gera alerta');
const lancs2: Lancamento[] = [
  L({ valor: 5000, retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' } }),
  L({ valor: 1000, retirada_socio: { socio_nome: 'Tiago Pereira Lima', natureza: 'adiantamento_lucros', deliberacao: 'Ata 03/2026' } }),
];
const r2 = resumirRetiradas(lancs2, socios, funcs, 2026);
igual(r2.desproporcao.length, 2, 'divisão fora da participação alerta os dois sócios');
const dm = r2.desproporcao.find((d) => d.socio.startsWith('Marcos'))!;
const dt = r2.desproporcao.find((d) => d.socio.startsWith('Tiago'))!;
igual(dm.realPercentual, 83.33, 'percentual real do Marcos');
igual(dm.esperadoPercentual, 60, 'percentual esperado do Marcos');
igual(dm.diferenca, 1400, 'Marcos recebeu R$ 1.400 a mais que o proporcional');
igual(dt.diferenca, -1400, 'Tiago recebeu R$ 1.400 a menos');
igual(dt.comDeliberacao, true, 'deliberação registrada é reconhecida');
igual(dm.comDeliberacao, false, 'sem deliberação é apontado');
igual(m.lucrosSemDeliberacao, 3000, 'lucros sem deliberação somados');

// --- Lucros x resultado ---
igual(compararLucrosComResultado(5000, 8000).excede, false, 'lucro menor que o resultado não alerta');
igual(compararLucrosComResultado(5000, 3000).excedente, 2000, 'excedente sobre o resultado');
igual(compararLucrosComResultado(5000, -400).excedente, 5000, 'resultado negativo: tudo é excedente');
igual(compararLucrosComResultado(0, -400).excede, false, 'sem distribuição não alerta');

// --- Sugestões ---
const sug = sugerirRetiradas([
  L({ id: 'a', descricao: 'PIX ENVIADO MARCOS ANTONIO' }),
  L({ id: 'b', descricao: 'despesas de marcos' }),
  L({ id: 'c', descricao: 'Pró-labore Tiago Lima' }),
  L({ id: 'd', descricao: 'Compra de cabos' }),
  L({ id: 'e', descricao: 'PIX MARCOS ANTONIO', retirada_socio: { socio_nome: 'Marcos Antonio da Silva', natureza: 'lucros' } }),
  L({ id: 'f', descricao: 'PIX MARCOS ANTONIO', origem: 'transferencia' }),
  L({ id: 'g', descricao: 'PIX MARCOS ANTONIO', status: 'pendente', data_pagamento: null }),
], socios, funcs);
igual(sug.length, 3, 'só despesas pagas ainda não marcadas e que citam sócio');
igual(sug[0].confianca, 'alta', 'confiança alta vem primeiro');
igual(sug.find((c) => c.lancamento.id === 'c')?.sugestao, 'prolabore', 'texto de pró-labore sugere a natureza');
igual(sug.find((c) => c.lancamento.id === 'a')?.sugestao, undefined, 'sem palavra-chave não sugere natureza');

// --- Validação ---
const ok = { socioNome: 'Tiago Pereira Lima', natureza: 'lucros' as const, valor: 100, data: '2026-03-10', contaId: 'c1' };
igual(validarRetirada(ok, socios), null, 'retirada válida');
igual(validarRetirada({ ...ok, socioNome: 'Outro' }, socios), 'Escolha o sócio.', 'sócio fora do contrato é recusado');
igual(validarRetirada({ ...ok, natureza: '' }, socios), 'Escolha o tipo da retirada.', 'tipo vazio é recusado');
igual(validarRetirada({ ...ok, valor: 0 }, socios), 'Informe um valor maior que zero.', 'valor zero é recusado');
igual(validarRetirada({ ...ok, data: '' }, socios), 'Informe a data.', 'sem data é recusado');
igual(validarRetirada({ ...ok, contaId: '' }, socios), 'Escolha a conta de onde saiu o dinheiro.', 'sem conta é recusado');

// --- Lançamento gerado ---
const nl = montarLancamentoRetirada({ ...ok, pago: true, formaPagamento: 'PIX', deliberacao: ' Ata 03/2026 ' });
igual(nl.tipo, 'despesa', 'retirada é despesa');
igual(nl.status, 'pago', 'registrada como paga');
igual(nl.data_pagamento, '2026-03-10', 'data de pagamento igual à data');
igual(nl.categoria_id, CATEGORIA_RETIRADA.lucros.id, 'categoria própria de lucros');
igual(nl.retirada_socio?.deliberacao, 'Ata 03/2026', 'deliberação limpa de espaços');
igual(nl.competencia, '2026-03', 'competência do mês');
const nl2 = montarLancamentoRetirada({ ...ok, natureza: 'prolabore', pago: false, formaPagamento: 'PIX' });
igual(nl2.status, 'pendente', 'retirada pendente');
igual(nl2.data_pagamento, null, 'pendente sem data de pagamento');
igual(nl2.retirada_socio?.deliberacao, undefined, 'sem deliberação não grava o campo');
igual('deliberacao' in (nl2.retirada_socio ?? {}), false, 'campo ausente, não undefined');

// --- Informe ---
const inf = montarInformeSocio(m, 2026, { razaoSocial: 'MT Soluções', cnpj: '00.000.000/0001-00' });
igual(inf.length, 7, 'informe tem 7 linhas');
igual(inf[1].includes('Marcos Antonio da Silva') && inf[1].includes('2026'), true, 'informe cita sócio e ano');
igual(inf[6].replace(/\s/g, '').includes('3.500,00'), true, 'informe traz o total retirado');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
