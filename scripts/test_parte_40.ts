// Parte 40: o sugeridor lê a mensagem digitada no Pix (Sicoob) e não confunde CPF mascarado com outra pessoa.
import type { Categoria, Lancamento } from '../src/types';
import type { TransacaoExtrato } from '../src/utils/extrato/tipos';
import { extrairNomeEMensagemPix } from '../src/utils/extrato/mensagemPix';
import { categoriaPorMensagem, sugerirCategoria } from '../src/utils/extrato/sugerirCategoria';

let passou = 0;
let falhou = 0;
function igual(o: unknown, e: unknown, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

const cat = (id: string, nome: string, tipo: 'despesa' | 'receita' = 'despesa'): Categoria => ({ id, nome, tipo, cor: '#000' });
const categorias: Categoria[] = [
  cat('terc', 'serviço terceirizado'), cat('tin', 'Terceirizado - Tininho'), cat('alim', 'Alimentação'), cat('almeq', 'almoço da equipe'),
  cat('comb', 'Combustivel'), cat('almcomb', 'Almoço e combustivel'), cat('q1', '1° quinzena'), cat('q2', '2 quinzena'),
  cat('mat', 'material'), cat('matel', 'Compra de material eletrico'), cat('outras', 'Outras despesas'), cat('int', 'despesa interior'),
  cat('almr', 'almoço', 'receita'), cat('nl', 'não lembro'), cat('ali2', 'alimentação da equipe'),
];

console.log('🧪 PARTE 40\n');

// --- Separar nome e mensagem ---
const f = extrairNomeEMensagemPix('Pix enviado | Fabiolo Alves Lins | ***.107.454-** | servico terceirizado | DOC.: Pix');
igual(f.nome, 'Fabiolo Alves Lins', 'nome do Pix enviado');
igual(f.mensagem, 'servico terceirizado', 'mensagem do Pix enviado');
const r = extrairNomeEMensagemPix('Pix recebido | Janaina Ferreira Campos de Miranda LTDA | 68.908.530 0001-76 | DOC.: Pix');
igual(r.nome, 'Janaina Ferreira Campos de Miranda LTDA', 'nome do Pix recebido');
igual(r.mensagem, undefined, 'Pix recebido sem mensagem');
igual(extrairNomeEMensagemPix('Pix enviado | Italo Angelo dos Santos | ***.029.794-** | Almoco e combustivel | DOC.: Pix').mensagem, 'Almoco e combustivel', 'mensagem com várias palavras');
igual(extrairNomeEMensagemPix('Pix enviado | Tiago Henrique | ***.559.484-** | DOC.: Pix').mensagem, undefined, 'sem mensagem digitada');
igual(extrairNomeEMensagemPix('NOME: MT SOLUCOES | CPF CNPJ: 51.713.487 0001-90 | DOC.: 0412').nome, undefined, 'não é Pix: não separa');
igual(extrairNomeEMensagemPix(undefined).nome, undefined, 'sem detalhes');

// --- Mensagem x nome de categoria ---
igual(categoriaPorMensagem('servico terceirizado', categorias, 'debito')?.id, 'terc', '"servico terceirizado" casa a categoria serviço terceirizado');
igual(categoriaPorMensagem('Servico Terceirizado', categorias, 'debito')?.id, 'terc', 'ignora maiúsculas');
igual(categoriaPorMensagem('almoco equipe', categorias, 'debito')?.id, 'almeq', '"almoco equipe" casa almoço da equipe');
igual(categoriaPorMensagem('almoco da equipe', categorias, 'debito')?.id, 'almeq', '"almoco da equipe" casa almoço da equipe');
igual(categoriaPorMensagem('Almoco e combustivel', categorias, 'debito')?.id, 'almcomb', 'duas palavras vencem uma');
igual(categoriaPorMensagem('alimentacao no interior', categorias, 'debito')?.id, 'alim', '"alimentacao no interior" casa Alimentação');
igual(categoriaPorMensagem('referente a quinzena do mes 11', categorias, 'debito'), undefined, 'duas categorias empatam: não sugere');
igual(categoriaPorMensagem('compra de material', categorias, 'debito')?.id, 'mat', '"compra de material" casa material (a outra tem "eletrico")');
igual(categoriaPorMensagem('almoco', categorias, 'credito')?.id, 'almr', 'entrada só casa categoria de receita');
igual(categoriaPorMensagem('almoco', categorias, 'debito'), undefined, 'saída não casa categoria de receita');
igual(categoriaPorMensagem('despesa', categorias, 'debito'), undefined, 'categoria vaga nunca casa');
igual(categoriaPorMensagem('', categorias, 'debito'), undefined, 'mensagem vazia');
igual(categoriaPorMensagem('pagamento do cartao e thais', categorias, 'debito'), undefined, 'sem categoria parecida: não inventa');

// --- Sugestão completa: o caso do Fabiolo ---
const T = (o: Partial<TransacaoExtrato>): TransacaoExtrato => ({
  idTemporario: 't', data: '2026-12-07', valor: 3800, tipo: 'debito', descricaoOriginal: 'PIX EMIT.OUTRA IF', descricaoNormalizada: 'PIX EMIT OUTRA IF',
  ordemNoDia: 0, linhaOrigem: 1, ...o,
});
const lanc = (o: Partial<Lancamento>): Lancamento => ({
  id: Math.random().toString(36), descricao: 'x', tipo: 'despesa', valor: 10, status: 'pago', data_vencimento: '2026-10-01', data_pagamento: '2026-10-01', conta_id: 'c', categoria_id: 'comb',
  forma_pagamento: 'PIX', recorrencia: 'nenhuma', origem: 'extrato', criado_em: '2026-10-01', ...o,
} as Lancamento);

// Outro lançamento com o MESMO CPF mascarado (outra pessoa) foi classificado como Combustivel
const historico = [lanc({ descricao: 'Pix – Pix enviado Joao Carlos Alves', observacoes: '• Documento da contraparte: ***.107.454-** • Mensagem: Pix enviado Joao Carlos Alves', categoria_id: 'comb' })];
const fabiolo = T({
  mensagemUsuario: 'Pix enviado Fabiolo Alves Lins servico terceirizado', contraparteDocumento: '***.107.454-**', documentoMascarado: true,
  detalhes: 'Pix enviado | Fabiolo Alves Lins | ***.107.454-** | servico terceirizado | DOC.: Pix', contraparte: 'Pix enviado',
});
const s1 = sugerirCategoria({ transacao: fabiolo, bancoCodigo: '756', contaId: 'c', categorias, historicoLancamentos: historico });
igual(s1.categoriaId, 'terc', 'Fabiolo: a mensagem vence o histórico por CPF mascarado');
igual(s1.rotuloBadge, 'Sugerida (mensagem)', 'Fabiolo: o selo mostra que veio da mensagem');
// Mesmo resultado pelos campos novos
const s2 = sugerirCategoria({ transacao: { ...fabiolo, nomeContraparte: 'Fabiolo Alves Lins', mensagemLimpa: 'servico terceirizado' }, bancoCodigo: '756', contaId: 'c', categorias, historicoLancamentos: historico });
igual(s2.categoriaId, 'terc', 'Fabiolo com campos novos');

// Sem mensagem: o CPF mascarado de outra pessoa não decide
const semMsg = T({ mensagemUsuario: 'Pix enviado Fabiolo Alves Lins', contraparteDocumento: '***.107.454-**', documentoMascarado: true, detalhes: 'Pix enviado | Fabiolo Alves Lins | ***.107.454-** | DOC.: Pix' });
igual(sugerirCategoria({ transacao: semMsg, bancoCodigo: '756', contaId: 'c', categorias, historicoLancamentos: historico }).categoriaId === 'comb', false, 'CPF mascarado de outra pessoa não vira Combustivel (cai na regra genérica do banco)');

// Mesma pessoa (nome + CPF mascarado): o histórico vale
const mesmoNome = [lanc({ descricao: 'Pix – Pix enviado Fabiolo Alves Lins', observacoes: '• Documento da contraparte: ***.107.454-**', categoria_id: 'terc' }), lanc({ descricao: 'Pix – Pix enviado Fabiolo Alves Lins', observacoes: '• Documento da contraparte: ***.107.454-**', categoria_id: 'terc' })];
igual(sugerirCategoria({ transacao: semMsg, bancoCodigo: '756', contaId: 'c', categorias, historicoLancamentos: mesmoNome }).categoriaId, 'terc', 'mesma pessoa: histórico por nome e CPF');

// Santander: só o nome (sem mensagem). O histórico pelo nome decide, ignorando categoria genérica.
const sant = T({ valor: 500, descricaoOriginal: 'Pix Enviado WITALLY BRUNO CAVALCANTI', descricaoNormalizada: 'PIX ENVIADO WITALLY BRUNO CAVALCANTI', contraparte: 'WITALLY BRUNO CAVALCANTI' });
const histSant = [
  lanc({ descricao: 'Pix – WITALLY BRUNO CAVALCANTI', categoria_id: 'q1', origem_importacao: { contraparte: 'WITALLY BRUNO CAVALCANTI' } as Lancamento['origem_importacao'] }),
  lanc({ descricao: 'Pix – WITALLY BRUNO CAVALCANTI', categoria_id: 'q1', origem_importacao: { contraparte: 'WITALLY BRUNO CAVALCANTI' } as Lancamento['origem_importacao'] }),
  lanc({ descricao: 'Pix – WITALLY BRUNO CAVALCANTI', categoria_id: 'nl', origem_importacao: { contraparte: 'WITALLY BRUNO CAVALCANTI' } as Lancamento['origem_importacao'] }),
];
igual(sugerirCategoria({ transacao: sant, bancoCodigo: '033', contaId: 'c', categorias, historicoLancamentos: histSant }).categoriaId, 'q1', 'Santander: categoria mais usada para o mesmo nome, sem contar "não lembro"');
igual(sugerirCategoria({ transacao: T({ contraparte: 'PIX RECEBIDO', descricaoNormalizada: 'PIX RECEBIDO' }), bancoCodigo: '033', contaId: 'c', categorias, historicoLancamentos: histSant }).categoriaId, undefined, 'descrição genérica não vira prova');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
