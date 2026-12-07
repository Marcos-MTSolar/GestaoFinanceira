// MT Solar - Gestão Financeira
// Testes da PARTE 39: revisão de lançamentos em categorias genéricas
// Execução: npx tsx scripts/test_parte_39.ts
import { chaveDescricao, contarPorCategoria, ehCategoriaGenerica, lancamentoParaTransacao, lancamentosRevisados, montarCsvRevisao, revisarCategoriasGenericas } from '../src/utils/revisaoCategorias';
import type { Categoria, Lancamento } from '../src/types';
import type { RegraImportacao } from '../src/utils/extrato/classificarTransacao';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

const C = (id: string, nome: string, tipo: 'receita' | 'despesa'): Categoria => ({ id, nome, tipo, cor: '#000', padrao: false });
const categorias: Categoria[] = [
  C('g-d', 'Não lembro (despesa)', 'despesa'),
  C('g-r', 'Não sei o que foi (receita)', 'receita'),
  C('o-d', 'Outras despesas', 'despesa'),
  C('comb', 'Combustível/frota', 'despesa'),
  C('mat', 'Materiais elétricos', 'despesa'),
  C('ali', 'Alimentação', 'despesa'),
  C('imp', 'Encargos e impostos', 'despesa'),
  C('vend', 'Venda de sistemas fotovoltaicos', 'receita'),
];

const L = (id: string, o: Partial<Lancamento>): Lancamento => ({
  id, tipo: 'despesa', status: 'pago', origem: 'importacao', valor: 100, descricao: 'PIX ENVIADO', data_vencimento: '2026-03-10', data_pagamento: '2026-03-10', conta_id: 'c1', categoria_id: 'g-d', forma_pagamento: 'PIX', recorrencia: 'nenhuma', ...o,
} as Lancamento);
const com = (contraparte: string, doc?: string) => ({ origem_importacao: { lote_id: 'l', banco_codigo: '033', conta_id: 'c1', assinatura_fraca: 'x', formato: 'xlsx' as const, contraparte, documento: doc } });

console.log('🧪 PARTE 39\n');

// --- Categorias genéricas ---
igual(ehCategoriaGenerica({ nome: 'Não lembro (despesa)' }), true, '"não lembro" é genérica');
igual(ehCategoriaGenerica({ nome: 'NÃO SEI O QUE FOI (receita)' }), true, '"não sei o que foi" é genérica');
igual(ehCategoriaGenerica({ nome: 'Sem categoria' }), true, '"sem categoria" é genérica');
igual(ehCategoriaGenerica({ nome: 'Combustível/frota' }), false, 'categoria específica não é genérica');
igual(ehCategoriaGenerica({ nome: 'Outras despesas' }), false, '"outras despesas" só com a opção ligada');
igual(ehCategoriaGenerica({ nome: 'Outras despesas' }, true), true, '"outras despesas" com a opção ligada');
igual(ehCategoriaGenerica({ nome: 'Despesas diversas de obra' }), false, 'nome com "diversas" no meio não confunde');

// --- Conversão e chave ---
const t = lancamentoParaTransacao(L('x', { ...com('JOAO DA SILVA', '12345678901'), observacoes: 'almoço equipe' }));
igual(t.tipo, 'debito', 'despesa vira débito');
igual(t.contraparte, 'JOAO DA SILVA', 'contraparte passa adiante');
igual(t.documento, '12345678901', 'documento passa adiante');
igual(t.mensagemUsuario, 'almoço equipe', 'observação vira mensagem');
igual(lancamentoParaTransacao(L('y', { tipo: 'receita' })).tipo, 'credito', 'receita vira crédito');
igual(chaveDescricao(L('k', com('Posto Ipiranga 123'))), 'POSTO IPIRANGA', 'chave ignora números e acentos');
igual(chaveDescricao(L('k2', { descricao: 'Pix  enviado', origem_importacao: undefined })), '', 'sem contraparte não há chave (descrição do banco não prova nada)');
igual(chaveDescricao(L('k3', { ...com('AB') })), '', 'nome curto demais não vira chave');

// --- Revisão ---
const classificados = [
  L('h1', { categoria_id: 'comb', ...com('POSTO IPIRANGA') }),
  L('h2', { categoria_id: 'comb', ...com('POSTO IPIRANGA') }),
  L('h3', { categoria_id: 'comb', ...com('POSTO IPIRANGA') }),
  L('h4', { categoria_id: 'mat', ...com('ELETRICA CENTRAL') }),
  L('h4b', { categoria_id: 'mat', ...com('ELETRICA CENTRAL') }),
  L('h5', { categoria_id: 'ali', ...com('LANCHONETE X') }),
  L('h6', { categoria_id: 'mat', ...com('LANCHONETE X') }),
  L('h7', { categoria_id: 'ali', ...com('PADARIA Y') }),
  L('h8', { categoria_id: 'mat', ...com('PADARIA Y') }),
];
const genericos = [
  L('a', com('POSTO IPIRANGA')),
  L('b', com('LANCHONETE X')),
  L('c', com('FULANO DESCONHECIDO')),
  L('d', { ...com('ELETRICA CENTRAL'), categoria_id: 'o-d' }),
  L('e', { tipo: 'receita', categoria_id: 'g-r', ...com('CLIENTE NOVO') }),
  L('f', { observacoes: 'almoço da equipe', ...com('RESTAURANTE Z') }),
  L('canc', { status: 'cancelado', ...com('POSTO IPIRANGA') }),
  L('transf', { origem: 'transferencia', ...com('POSTO IPIRANGA') }),
];
const r = revisarCategoriasGenericas({ lancamentos: [...classificados, ...genericos], categorias });
igual(r.genericos.length, 5, 'acha os 5 genéricos (ignora cancelado, transferência e "outras")');
const sug = (id: string) => r.sugestoes.find((s) => s.lancamento.id === id);
igual(sug('a')?.categoriaId, 'comb', 'mesma contraparte 3x em combustível sugere combustível');
igual(sug('a')?.origem, 'descricao_repetida', 'origem: descrição repetida');
igual(sug('a')?.evidencias, 3, 'conta as evidências');
igual(sug('a')?.confianca, 'media', 'descrição repetida é confiança média');
igual(sug('b'), undefined, 'contraparte dividida 50/50 não sugere');
igual(r.semSugestao.some((l) => l.id === 'b'), true, 'dividida vai para manual');
igual(sug('c'), undefined, 'desconhecido não sugere');
igual(sug('f')?.categoriaId, 'ali', 'mensagem com "almoço" sugere alimentação pela palavra-chave');
igual(sug('f')?.origem, 'palavra_chave', 'origem: palavra-chave');
igual(r.semSugestao.some((l) => l.id === 'e'), true, 'receita nova sem histórico fica manual');
igual(r.sugestoes.every((s) => s.categoriaId !== 'g-d' && s.categoriaId !== 'g-r' && s.categoriaId !== 'o-d'), true, 'nunca sugere categoria genérica (nem "outras despesas")');
igual(r.sugestoes.every((s) => categorias.find((c) => c.id === s.categoriaId)?.tipo === s.lancamento.tipo), true, 'sugestão sempre do mesmo tipo');
igual(r.sugestoes.length + r.semSugestao.length, r.genericos.length, 'tudo é sugestão ou manual');

// Com "outras despesas" ligado
const r2 = revisarCategoriasGenericas({ lancamentos: [...classificados, ...genericos], categorias, incluirOutras: true });
igual(r2.genericos.length, 6, 'com a opção ligada entra o lançamento em "outras despesas"');
igual(r2.sugestoes.find((s) => s.lancamento.id === 'd')?.categoriaId, 'mat', 'e é reclassificado pelo histórico');

// Regra de importação do usuário tem precedência
const regra: RegraImportacao = { id: 'r1', banco_codigo: '*', conta_id: '*', campo: 'contraparte', operador: 'contem', valor: 'FULANO DESCONHECIDO', categoria_id: 'imp', ativa: true, criadoEm: '2026-01-01', usos: 0 };
const r3 = revisarCategoriasGenericas({ lancamentos: [...classificados, ...genericos], categorias, regras: [regra] });
igual(r3.sugestoes.find((s) => s.lancamento.id === 'c')?.categoriaId, 'imp', 'regra do usuário classifica');
igual(r3.sugestoes.find((s) => s.lancamento.id === 'c')?.confianca, 'alta', 'regra do usuário é confiança alta');

// Mínimo de evidências
const r4 = revisarCategoriasGenericas({ lancamentos: [L('u1', { categoria_id: 'comb', ...com('OFICINA NOVA') }), L('u2', com('OFICINA NOVA'))], categorias });
igual(r4.sugestoes.length, 0, 'uma única evidência não basta');
igual(r4.semSugestao.length, 1, 'fica manual');

// Sem categoria nenhuma
const r5 = revisarCategoriasGenericas({ lancamentos: [L('s1', { categoria_id: '' , ...com('POSTO IPIRANGA') }), ...classificados], categorias });
igual(r5.genericos.some((l) => l.id === 's1'), true, 'lançamento sem categoria também é revisado');

// --- Resumo, revisados, CSV ---
const cont = contarPorCategoria(r.genericos, categorias);
igual(cont[0].nome, 'Não lembro (despesa)', 'resumo começa pela categoria com mais lançamentos');
igual(cont[0].quantidade, 4, 'quatro em "não lembro (despesa)"');
igual(cont.find((x) => x.nome.startsWith('Não sei'))?.quantidade, 1, 'um em "não sei o que foi"');
igual(lancamentosRevisados([L('r', { revisao_categoria: { categoria_anterior_id: 'g-d', revisado_em: '2026-12-07', origem: 'x' } }), L('n', {})]).length, 1, 'acha os já revisados');
const csv = montarCsvRevisao([{ lancamento: L('z', { descricao: 'Posto "Central"', valor: 1234.5 }), categoriaAnterior: 'Não lembro (despesa)', categoriaNova: 'Combustível/frota', origem: 'x' }]);
igual(csv.split('\r\n').length, 2, 'CSV tem cabeçalho e uma linha');
igual(csv.includes('"1234,50"'), true, 'valor com vírgula decimal');
igual(csv.includes('"Posto ""Central"""'), true, 'aspas escapadas');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
