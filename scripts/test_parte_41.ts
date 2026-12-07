// Parte 41: pagamentos a sócios lidos pela descrição (retirada, outro motivo ou sem descrição).
import type { Funcionario, Lancamento, SocioEmpresa } from '../src/types';
import { classificarMotivoRepasse, prolaboreCadastrado, sugerirRetiradas } from '../src/utils/retiradasSocios';

let passou = 0;
let falhou = 0;
function igual(o: unknown, e: unknown, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

const socios = [
  { nome: 'Marcos Aurelio Silva do Nascimento', participacao_percentual: 50 },
  { nome: 'Tiago Henrique Pereira dos Santos', participacao_percentual: 50 },
] as unknown as SocioEmpresa[];
const funcs = [{ id: 'f1', nome: 'Marcos Douglas Oliveira de Lima', tipo_contrato: 'clt' }] as unknown as Funcionario[];

let n = 0;
const base = (o: Partial<Lancamento>): Lancamento => ({
  id: `l${++n}`, descricao: 'x', tipo: 'despesa', valor: 100, status: 'pago', data_vencimento: '2026-12-01', data_pagamento: '2026-12-01', conta_id: 'c', categoria_id: 'k',
  forma_pagamento: 'PIX', recorrencia: 'nenhuma', origem: 'extrato', criado_em: '2026-12-01', ...o,
} as Lancamento);
// Importado do Sicoob (PDF): os detalhes trazem a mensagem
const sicoob = (nome: string, mensagem?: string, extra: Partial<Lancamento> = {}) => {
  const det = ['Pix enviado', nome, '***.559.484-**', ...(mensagem ? [mensagem] : []), 'DOC.: Pix'].join(' | ');
  return base({
    descricao: `Pix – Pix enviado ${nome}${mensagem ? ' ' + mensagem : ''}`,
    observacoes: `• [Origem: Extrato Bancário] • Detalhes do banco: ${det} • Banco: Sicoob (756)`,
    origem_importacao: { lote_id: 'a', banco_codigo: '756', conta_id: 'c', assinatura_fraca: 'x', formato: 'pdf', detalhes: det } as Lancamento['origem_importacao'],
    ...extra,
  });
};
const T = 'Tiago Henrique Pereira dos Santos';
const M = 'Marcos Aurelio Silva do Nascimento';

console.log('🧪 PARTE 41\n');

const mot = (l: Lancamento) => classificarMotivoRepasse(l, socios);
igual(mot(sicoob(T, 'pagamento do cartao e thais')).motivo, 'outro_motivo', 'mensagem de cartão: outro motivo');
igual(mot(sicoob(T, 'despesas do interior')).motivo, 'outro_motivo', '"despesas do interior": outro motivo');
igual(mot(sicoob(M, 'material do servico de janaina')).motivo, 'outro_motivo', 'material de serviço: outro motivo');
igual(mot(sicoob(T)).motivo, 'sem_descricao', 'Pix sem mensagem: sem descrição');
igual(mot(sicoob(T, 'pagamento')).motivo, 'sem_descricao', 'só "pagamento": sem descrição');
igual(mot(sicoob(M, 'despesas')).motivo, 'sem_descricao', 'só "despesas": sem descrição');
igual(mot(sicoob(T, 'pro-labore de dezembro')).motivo, 'retirada', 'pró-labore: retirada');
igual(mot(sicoob(T, 'pro-labore de dezembro')).sugestao, 'prolabore', 'pró-labore: tipo sugerido');
igual(mot(sicoob(M, 'adiantamento de lucros')).sugestao, 'adiantamento_lucros', 'adiantamento: tipo sugerido');
igual(mot(sicoob(M, 'distribuicao de lucros')).sugestao, 'lucros', 'lucros: tipo sugerido');
igual(mot(sicoob(T, 'reembolso')).sugestao, 'reembolso', 'reembolso: tipo sugerido');
igual(mot(sicoob(T, 'despesa pessoal')).motivo, 'retirada', 'despesa pessoal: retirada');
igual(mot(sicoob(T, 'despesa pessoal')).sugestao, undefined, 'despesa pessoal: o usuário escolhe o tipo');
igual(mot(sicoob(T, 'retirada')).motivo, 'retirada', '"retirada": retirada');

// Santander (OFX): só o nome, às vezes cortado
const sant = (txt: string) => base({ descricao: `Pix – ${txt}`, observacoes: '• [Origem: Extrato Bancário] • Histórico original: x • Banco: Santander (033)', origem_importacao: { lote_id: 'a', banco_codigo: '033', conta_id: 'c', assinatura_fraca: 'x', formato: 'ofx' } as Lancamento['origem_importacao'] });
igual(mot(sant('Pix Enviado TIAGO HENRIQUE PEREIRA D')).motivo, 'sem_descricao', 'Santander só com o nome cortado: sem descrição');
igual(mot(sant('Pix Enviado MARCOS AURELIO SILVA DO N')).motivo, 'sem_descricao', 'Santander, outro sócio: sem descrição');

igual(mot(base({ origem: 'manual', descricao: 'Título – Despesas de marcos', observacoes: undefined })).motivo, 'sem_descricao', 'rótulo "Título" do banco não é descrição');
igual(mot(base({ origem: 'manual', descricao: 'DÉB.TIT.COMPE.EFETI - Apartamento de marcos', observacoes: undefined })).motivo, 'outro_motivo', 'boleto com descrição própria: outro motivo');

// Lançamento manual
igual(mot(base({ origem: 'manual', descricao: 'Retirada do Tiago', observacoes: undefined })).motivo, 'retirada', 'manual "Retirada do Tiago"');
igual(mot(base({ origem: 'manual', descricao: 'Pagamento de material Tiago', observacoes: 'compra de cabos' })).motivo, 'outro_motivo', 'manual com outro motivo');

// Lista de sugestões
const lancs = [
  sicoob(T, 'pagamento do cartao e thais'),
  sicoob(T),
  sicoob(M, 'despesa pessoal'),
  sicoob(T, 'disjuntor de augusto'),
  sicoob('Marcos Douglas Oliveira de Lima'),
  sicoob('Tiago J de Almeida Silva'),
  sicoob(T, undefined, { retirada_descartada: true }),
  sicoob(T, 'pro-labore', { status: 'pendente', data_pagamento: null }),
];
const r = sugerirRetiradas(lancs, socios, funcs);
igual(r.length, 4, 'só pagamentos a sócios, sem funcionário homônimo, sem descartado e sem pendente');
igual(r.filter((c) => c.motivo === 'retirada').length, 1, 'uma parece retirada');
igual(r.filter((c) => c.motivo === 'sem_descricao').length, 1, 'uma para verificar');
igual(r.filter((c) => c.motivo === 'outro_motivo').length, 2, 'duas de outro motivo');
igual(r[0].motivo, 'retirada', 'ordem: retirada primeiro');
igual(r[1].motivo, 'sem_descricao', 'ordem: sem descrição depois');
igual(r[0].socio.nome.startsWith('Marcos Aurelio'), true, 'sócio certo na retirada');

// Pró-labore cadastrado em Funcionários vem preenchido no formulário
const fp = [
  { id: 'p1', nome: 'MARCOS AURÉLIO SILVA DO NASCIMENTO', tipo_contrato: 'prolabore', salario_base: 3242 },
  { id: 'p2', nome: 'TIAGO HENRIQUE PEREIRA DOS SANTOS', tipo_contrato: 'prolabore', salario_base: 3242 },
  { id: 'f1', nome: 'Marcos Douglas Oliveira de Lima', tipo_contrato: 'CLT', salario_base: 1621 },
] as unknown as Funcionario[];
igual(prolaboreCadastrado(socios[0].nome, socios, fp), 3242, 'pró-labore do Marcos Aurélio');
igual(prolaboreCadastrado(socios[1].nome, socios, fp), 3242, 'pró-labore do Tiago');
igual(prolaboreCadastrado(socios[0].nome, socios, [fp[2]]), null, 'funcionário homônimo CLT não conta');
igual(prolaboreCadastrado('Fulano', socios, fp), null, 'sócio que não existe');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
