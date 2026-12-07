// MT Solar - Gestão Financeira
// Veículos e equipamentos: compra, custos, venda, lucro e vencimentos (Parte 37).
// Funções puras: a tela e o armazenamento só chamam estas funções.

import type { Ativo, CategoriaAtivo, FinalidadeAtivo, Lancamento, StatusAtivo, TipoVencimentoAtivo } from '../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const ROTULO_CATEGORIA_ATIVO: Record<CategoriaAtivo, string> = { veiculo: 'Veículo', equipamento: 'Equipamento' };
export const ROTULO_FINALIDADE_ATIVO: Record<FinalidadeAtivo, string> = { uso: 'Uso da empresa', revenda: 'Compra para revenda' };
export const ROTULO_STATUS_ATIVO: Record<StatusAtivo, string> = { em_estoque: 'Em estoque', em_uso: 'Em uso', vendido: 'Vendido', baixado: 'Baixado' };
export const ROTULO_VENCIMENTO: Record<TipoVencimentoAtivo, string> = {
  ipva: 'IPVA',
  seguro: 'Seguro',
  licenciamento: 'Licenciamento',
  revisao: 'Revisão',
  garantia: 'Fim da garantia',
  outro: 'Outro',
};

/** Categorias criadas para compra e venda de ativos (ids fixos, para não duplicar). */
export const CATEGORIA_ATIVO = {
  compra_uso: { id: 'cat-ativo-compra-uso', nome: 'Aquisição de veículos e equipamentos (investimento)', tipo: 'despesa' as const, cor: '#0F766E' },
  compra_revenda: { id: 'cat-ativo-compra-revenda', nome: 'Compra de equipamentos para revenda', tipo: 'despesa' as const, cor: '#0E7490' },
  custo: { id: 'cat-ativo-custo', nome: 'Custos de veículos e equipamentos', tipo: 'despesa' as const, cor: '#B45309' },
  venda_uso: { id: 'cat-ativo-venda-uso', nome: 'Venda de veículos e equipamentos usados', tipo: 'receita' as const, cor: '#15803D' },
  venda_revenda: { id: 'cat-ativo-venda-revenda', nome: 'Venda de equipamentos (revenda)', tipo: 'receita' as const, cor: '#16A34A' },
};

/** Status inicial coerente com a finalidade. */
export function statusInicial(finalidade: FinalidadeAtivo): StatusAtivo {
  return finalidade === 'revenda' ? 'em_estoque' : 'em_uso';
}

/** Compra e venda de ativo de uso não são despesa nem receita da operação: ficam fora do DRE. Revenda e custos ficam. */
export function ativoForaDoResultado(l: Pick<Lancamento, 'ativo_ref'>): boolean {
  const ref = l.ativo_ref;
  return !!ref && ref.finalidade === 'uso' && (ref.papel === 'compra' || ref.papel === 'venda');
}

export function validarAtivo(a: Partial<Ativo>): string | null {
  if (!a.descricao?.trim()) return 'Informe a descrição (ex.: Fiat Strada 2022, Inversor 5 kW).';
  if (!a.categoria) return 'Escolha se é veículo ou equipamento.';
  if (!a.finalidade) return 'Informe se é de uso da empresa ou para revenda.';
  if (!a.data_compra) return 'Informe a data da compra.';
  if (!(Number(a.valor_compra) > 0)) return 'Informe o valor da compra.';
  if (a.ano !== undefined && a.ano !== null && (a.ano < 1950 || a.ano > 2100)) return 'Ano inválido.';
  for (const c of a.custos ?? []) {
    if (!c.descricao?.trim() || !(c.valor > 0) || !c.data) return 'Todo custo adicional precisa de descrição, valor e data.';
  }
  for (const v of a.vencimentos ?? []) {
    if (!v.data) return 'Todo vencimento precisa de data.';
  }
  if (a.status === 'vendido') {
    if (!a.data_venda || !(Number(a.valor_venda) > 0)) return 'Ativo vendido precisa de data e valor da venda.';
    if (a.data_venda < (a.data_compra ?? '')) return 'A venda não pode ser antes da compra.';
  }
  return null;
}

export function custoTotalAtivo(a: Pick<Ativo, 'valor_compra' | 'custos'>): number {
  return r2(a.valor_compra + (a.custos ?? []).reduce((s, c) => s + c.valor, 0));
}

function diasEntre(ini: string, fim: string): number {
  const d = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((d(fim) - d(ini)) / 86400000);
}

export interface ResultadoVendaAtivo {
  custoTotal: number;
  valorVenda: number;
  lucro: number;
  /** Lucro sobre o valor de venda (%). */
  margemSobreVenda: number;
  /** Lucro sobre o que foi investido (%). */
  retornoSobreCusto: number;
  diasAteVender: number;
}

export function resultadoVenda(a: Ativo): ResultadoVendaAtivo | null {
  if (a.status !== 'vendido' || !a.data_venda || !(a.valor_venda && a.valor_venda > 0)) return null;
  const custo = custoTotalAtivo(a);
  const lucro = r2(a.valor_venda - custo);
  return {
    custoTotal: custo,
    valorVenda: a.valor_venda,
    lucro,
    margemSobreVenda: r2((lucro / a.valor_venda) * 100),
    retornoSobreCusto: custo > 0 ? r2((lucro / custo) * 100) : 0,
    diasAteVender: diasEntre(a.data_compra, a.data_venda),
  };
}

export interface AlertaVencimento {
  ativoId: string;
  ativo: string;
  tipo: TipoVencimentoAtivo;
  data: string;
  valor?: number;
  /** Negativo = já venceu. */
  dias: number;
}

/** Vencimentos vencidos ou que chegam nos próximos dias, só de ativos que a empresa ainda tem. */
export function vencimentosProximos(ativos: Ativo[], hoje: string, janelaDias = 30): AlertaVencimento[] {
  const saida: AlertaVencimento[] = [];
  for (const a of ativos) {
    if (a.status === 'vendido' || a.status === 'baixado') continue;
    for (const v of a.vencimentos ?? []) {
      const dias = diasEntre(hoje, v.data);
      if (dias <= janelaDias) saida.push({ ativoId: a.id, ativo: a.descricao, tipo: v.tipo, data: v.data, valor: v.valor, dias });
    }
  }
  return saida.sort((x, y) => x.dias - y.dias);
}

export interface ResumoAtivos {
  estoqueQuantidade: number;
  estoqueInvestido: number;
  usoQuantidade: number;
  usoInvestido: number;
  vendidosNoAno: number;
  lucroVendasNoAno: number;
  prejuizoVendasNoAno: number;
  /** Parado há mais de 90 dias em estoque (revenda). */
  paradosMais90Dias: number;
}

export function resumirAtivos(ativos: Ativo[], ano: number, hoje: string): ResumoAtivos {
  const r: ResumoAtivos = { estoqueQuantidade: 0, estoqueInvestido: 0, usoQuantidade: 0, usoInvestido: 0, vendidosNoAno: 0, lucroVendasNoAno: 0, prejuizoVendasNoAno: 0, paradosMais90Dias: 0 };
  for (const a of ativos) {
    if (a.status === 'em_estoque') {
      r.estoqueQuantidade += 1;
      r.estoqueInvestido = r2(r.estoqueInvestido + custoTotalAtivo(a));
      if (diasEntre(a.data_compra, hoje) > 90) r.paradosMais90Dias += 1;
    } else if (a.status === 'em_uso') {
      r.usoQuantidade += 1;
      r.usoInvestido = r2(r.usoInvestido + custoTotalAtivo(a));
    } else if (a.status === 'vendido' && a.data_venda?.startsWith(`${ano}-`)) {
      const res = resultadoVenda(a);
      if (!res) continue;
      r.vendidosNoAno += 1;
      if (res.lucro >= 0) r.lucroVendasNoAno = r2(r.lucroVendasNoAno + res.lucro);
      else r.prejuizoVendasNoAno = r2(r.prejuizoVendasNoAno + res.lucro);
    }
  }
  return r;
}

export interface CandidatoVinculo {
  lancamento: Lancamento;
  diasDeDiferenca: number;
}

/** Lançamentos já registrados que podem ser a compra ou a venda deste ativo (mesmo valor, datas próximas). */
export function sugerirVinculo(
  lancamentos: Lancamento[],
  papel: 'compra' | 'venda',
  valor: number,
  data: string,
  janelaDias = 20
): CandidatoVinculo[] {
  const tipo = papel === 'compra' ? 'despesa' : 'receita';
  return lancamentos
    .filter((l) => l.tipo === tipo && l.status === 'pago' && l.origem !== 'transferencia' && !l.ativo_ref && !l.retirada_socio && Math.abs(l.valor - valor) < 0.005)
    .map((l) => ({ lancamento: l, diasDeDiferenca: Math.abs(diasEntre(data, l.data_pagamento || l.data_vencimento)) }))
    .filter((c) => c.diasDeDiferenca <= janelaDias)
    .sort((a, b) => a.diasDeDiferenca - b.diasDeDiferenca);
}

export interface ParamsLancamentoAtivo {
  ativoId: string;
  descricao: string;
  finalidade: FinalidadeAtivo;
  papel: 'compra' | 'custo' | 'venda';
  valor: number;
  data: string;
  contaId: string;
  forma: Lancamento['forma_pagamento'];
  idUnico?: string;
}

export function categoriaDoLancamentoAtivo(finalidade: FinalidadeAtivo, papel: 'compra' | 'custo' | 'venda') {
  if (papel === 'custo') return CATEGORIA_ATIVO.custo;
  if (papel === 'compra') return finalidade === 'uso' ? CATEGORIA_ATIVO.compra_uso : CATEGORIA_ATIVO.compra_revenda;
  return finalidade === 'uso' ? CATEGORIA_ATIVO.venda_uso : CATEGORIA_ATIVO.venda_revenda;
}

/** Monta o lançamento pago de compra, custo ou venda. Venda de equipamento para revenda entra como receita de venda (Simples Anexo I). */
export function montarLancamentoAtivo(p: ParamsLancamentoAtivo): Lancamento {
  const cat = categoriaDoLancamentoAtivo(p.finalidade, p.papel);
  const rotulo = p.papel === 'compra' ? 'Compra' : p.papel === 'venda' ? 'Venda' : 'Custo';
  const l = {
    id: p.idUnico || `ativo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo: cat.tipo,
    descricao: `${rotulo} – ${p.descricao}`,
    valor: r2(p.valor),
    data_vencimento: p.data,
    data_pagamento: p.data,
    status: 'pago',
    conta_id: p.contaId,
    categoria_id: cat.id,
    forma_pagamento: p.forma,
    recorrencia: 'nenhuma',
    origem: 'manual',
    ativo_ref: { ativo_id: p.ativoId, papel: p.papel, finalidade: p.finalidade },
    competencia: p.data.slice(0, 7),
    criado_em: new Date().toISOString(),
  } as Lancamento;
  if (p.papel === 'venda' && p.finalidade === 'revenda') l.natureza_receita = 'venda';
  return l;
}
