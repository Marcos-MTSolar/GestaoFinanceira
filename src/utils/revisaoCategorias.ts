// MT Solar - Gestão Financeira
// Revisão de lançamentos em categorias genéricas ("não lembro", "outras despesas"...) (Parte 39).
// Funções puras: sugerem uma categoria a partir do que o lançamento já traz (contraparte, descrição, mensagem,
// regras e histórico). Nada é gravado aqui: quem aplica é o armazenamento, só com confirmação do administrador.

import type { Categoria, Contato, Lancamento } from '../types';
import type { TransacaoExtrato } from './extrato/tipos';
import type { RegraImportacao } from './extrato/classificarTransacao';
import { sugerirCategoria, type OrigemSugestaoCategoria } from './extrato/sugerirCategoria';

function normalizar(s?: string | null): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERICA_FORTE = /(^| )(NAO (ME )?LEMBRO|NAO SEI|SEM CATEGORIA|A CLASSIFICAR|NAO CLASSIFICAD[AO]|INDEFINID[AO]|DIVERSOS?)( |$)/;
const GENERICA_OUTRAS = /^OUTRAS? (DESPESAS|RECEITAS)$/;

/** Categoria que não diz nada sobre a natureza do gasto ou da receita. "Outras despesas/receitas" só entra se pedido. */
export function ehCategoriaGenerica(c: Pick<Categoria, 'nome'>, incluirOutras = false): boolean {
  const n = normalizar(c.nome);
  return GENERICA_FORTE.test(n) || (incluirOutras && GENERICA_OUTRAS.test(n));
}

export type OrigemRevisao = OrigemSugestaoCategoria | 'descricao_repetida';

export const ROTULO_ORIGEM_REVISAO: Record<OrigemRevisao, string> = {
  regra_usuario: 'Regra de importação',
  contato: 'Contato conhecido',
  historico: 'Histórico (mesma mensagem ou documento)',
  palavra_chave: 'Palavra-chave da mensagem',
  regra_banco: 'Regra do banco',
  descricao_repetida: 'Mesma descrição já classificada',
  nenhuma: 'Sem sugestão',
};

export interface SugestaoRevisao {
  lancamento: Lancamento;
  categoriaId: string;
  categoriaNome: string;
  origem: OrigemRevisao;
  /** alta: regra, contato ou documento; media: palavra-chave, banco ou descrição repetida. */
  confianca: 'alta' | 'media';
  contatoId?: string;
  /** Quantos lançamentos já classificados sustentam a sugestão (para descrição repetida). */
  evidencias?: number;
}

export interface ResultadoRevisao {
  genericos: Lancamento[];
  sugestoes: SugestaoRevisao[];
  semSugestao: Lancamento[];
}

/** Monta, a partir do lançamento, os dados que o sugeridor da importação espera. */
export function lancamentoParaTransacao(l: Lancamento): TransacaoExtrato {
  const o = l.origem_importacao;
  const original = o?.descricao_original || l.descricao || '';
  const mensagem = [l.observacoes, o?.detalhes].filter(Boolean).join(' ').trim();
  return {
    idTemporario: l.id,
    data: l.data_pagamento || l.data_vencimento,
    valor: l.valor,
    tipo: l.tipo === 'receita' ? 'credito' : 'debito',
    descricaoOriginal: original,
    descricaoNormalizada: normalizar(original).replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim(),
    contraparte: o?.contraparte,
    contraparteNome: o?.contraparte,
    documento: o?.documento,
    detalhes: o?.detalhes,
    mensagemUsuario: mensagem || undefined,
    ordemNoDia: 0,
    linhaOrigem: 0,
  };
}

/**
 * Chave para reconhecer o mesmo favorecido em lançamentos diferentes. Usa só o nome da contraparte:
 * descrições do banco como "PIX RECEBIDO" são iguais para gastos de naturezas totalmente diferentes e não podem servir de prova.
 */
export function chaveDescricao(l: Lancamento): string {
  const base = l.origem_importacao?.contraparte || '';
  const k = normalizar(base).replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim();
  return k.length >= 4 ? k : '';
}

const CONFIANCA: Record<OrigemRevisao, 'alta' | 'media'> = {
  regra_usuario: 'alta',
  contato: 'alta',
  historico: 'alta',
  palavra_chave: 'media',
  regra_banco: 'media',
  descricao_repetida: 'media',
  nenhuma: 'media',
};

export interface ParametrosRevisao {
  lancamentos: Lancamento[];
  categorias: Categoria[];
  regras?: RegraImportacao[];
  contatos?: Contato[];
  /** Inclui "Outras despesas/receitas" entre as categorias a revisar. */
  incluirOutras?: boolean;
  /** Mínimo de lançamentos já classificados com a mesma descrição, e % que concordam. */
  minEvidencias?: number;
  minConcordancia?: number;
}

export function revisarCategoriasGenericas(p: ParametrosRevisao): ResultadoRevisao {
  const { lancamentos, categorias, regras = [], contatos = [], incluirOutras = false, minEvidencias = 2, minConcordancia = 0.8 } = p;
  const genericasIds = new Set(categorias.filter((c) => ehCategoriaGenerica(c, incluirOutras)).map((c) => c.id));
  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  // Nunca sugere uma categoria genérica (inclusive "Outras despesas/receitas"): não traria informação nova.
  const elegivel = (id: string | undefined, tipo: Lancamento['tipo']) => {
    const c = id ? catPorId.get(id) : undefined;
    return !!c && c.tipo === tipo && !ehCategoriaGenerica(c, true);
  };

  const ativos = lancamentos.filter((l) => l.status !== 'cancelado' && l.origem !== 'transferencia');
  const genericos = ativos.filter((l) => !l.categoria_id || genericasIds.has(l.categoria_id));
  const classificados = ativos.filter((l) => l.categoria_id && !genericasIds.has(l.categoria_id) && catPorId.has(l.categoria_id));

  // Índice de descrições já classificadas: chave+tipo -> categoria -> quantidade
  const indice = new Map<string, Map<string, number>>();
  for (const l of classificados) {
    const k = `${l.tipo}|${chaveDescricao(l)}`;
    if (k.endsWith('|')) continue;
    const m = indice.get(k) ?? new Map<string, number>();
    m.set(l.categoria_id, (m.get(l.categoria_id) ?? 0) + 1);
    indice.set(k, m);
  }

  const sugestoes: SugestaoRevisao[] = [];
  const semSugestao: Lancamento[] = [];

  for (const l of genericos) {
    const tipoCats = categorias.filter((c) => c.tipo === l.tipo && !genericasIds.has(c.id));
    const r = sugerirCategoria({
      transacao: lancamentoParaTransacao(l),
      bancoCodigo: l.origem_importacao?.banco_codigo ?? '',
      contaId: l.conta_id,
      categorias: tipoCats,
      regrasUsuario: regras,
      contatos,
      historicoLancamentos: classificados.filter((x) => x.id !== l.id && x.tipo === l.tipo),
      usarHistoricoPorNome: false,
    });
    const forte = r.origemSugestao === 'regra_usuario' || r.origemSugestao === 'contato' || r.origemSugestao === 'historico';
    if (forte && r.categoriaId && elegivel(r.categoriaId, l.tipo)) {
      sugestoes.push({
        lancamento: l,
        categoriaId: r.categoriaId,
        categoriaNome: catPorId.get(r.categoriaId)!.nome,
        origem: r.origemSugestao,
        confianca: CONFIANCA[r.origemSugestao],
        contatoId: r.contatoId,
      });
      continue;
    }
    // A mesma descrição já classificada várias vezes vale mais que uma palavra-chave ou regra genérica do banco.
    const k = `${l.tipo}|${chaveDescricao(l)}`;
    const m = k.endsWith('|') ? undefined : indice.get(k);
    if (m) {
      const total = [...m.values()].reduce((a, b) => a + b, 0);
      const [topId, topN] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
      if (total >= minEvidencias && topN / total >= minConcordancia && elegivel(topId, l.tipo)) {
        sugestoes.push({ lancamento: l, categoriaId: topId, categoriaNome: catPorId.get(topId)!.nome, origem: 'descricao_repetida', confianca: 'media', evidencias: total, contatoId: r.contatoId });
        continue;
      }
    }
    if (r.categoriaId && elegivel(r.categoriaId, l.tipo)) {
      sugestoes.push({
        lancamento: l,
        categoriaId: r.categoriaId,
        categoriaNome: catPorId.get(r.categoriaId)!.nome,
        origem: r.origemSugestao,
        confianca: CONFIANCA[r.origemSugestao],
        contatoId: r.contatoId,
      });
      continue;
    }
    semSugestao.push(l);
  }
  return { genericos, sugestoes, semSugestao };
}

/** Resumo por categoria genérica, para mostrar quanto há a revisar. */
export function contarPorCategoria(genericos: Lancamento[], categorias: Categoria[]): { nome: string; quantidade: number; valor: number }[] {
  const nomes = new Map(categorias.map((c) => [c.id, c.nome]));
  const m = new Map<string, { nome: string; quantidade: number; valor: number }>();
  for (const l of genericos) {
    const nome = nomes.get(l.categoria_id) ?? 'Sem categoria';
    const x = m.get(nome) ?? { nome, quantidade: 0, valor: 0 };
    x.quantidade += 1;
    x.valor = Math.round((x.valor + l.valor) * 100) / 100;
    m.set(nome, x);
  }
  return [...m.values()].sort((a, b) => b.quantidade - a.quantidade);
}

/** Lançamentos que já foram trocados pela revisão e ainda podem ser desfeitos. */
export function lancamentosRevisados(lancamentos: Lancamento[]): Lancamento[] {
  return lancamentos.filter((l) => !!l.revisao_categoria);
}

/** Linhas de CSV com o antes e o depois, para guardar antes de aplicar. */
export function montarCsvRevisao(itens: { lancamento: Lancamento; categoriaNova: string; categoriaAnterior: string; origem: string }[]): string {
  const esc = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const linhas = [['id', 'data', 'tipo', 'valor', 'descricao', 'categoria_anterior', 'categoria_nova', 'origem_sugestao'].map(esc).join(';')];
  for (const i of itens) {
    const l = i.lancamento;
    linhas.push([l.id, l.data_pagamento || l.data_vencimento, l.tipo, l.valor.toFixed(2).replace('.', ','), l.descricao, i.categoriaAnterior, i.categoriaNova, i.origem].map(esc).join(';'));
  }
  return linhas.join('\r\n');
}
