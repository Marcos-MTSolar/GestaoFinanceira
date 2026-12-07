// MT Solar - Gestão Financeira
// Faturamento de maquinetas (cartão): bruto, taxa e líquido que cai na conta vinculada (Parte 30).

import type { Lancamento, Maquineta, NaturezaReceita } from '../types';
import { validarNatureza } from './naturezaReceita';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface ResultadoMaquineta {
  bruto: number;
  taxaValor: number;
  liquido: number;
}

/** Líquido = bruto - taxa. A taxa percentual incide sobre o bruto e é arredondada ao centavo. */
export function calcularLiquidoMaquineta(bruto: number, taxaPercentual: number): ResultadoMaquineta {
  const b = Math.max(0, bruto || 0);
  const t = Math.min(100, Math.max(0, taxaPercentual || 0));
  const taxaValor = r2((b * t) / 100);
  return { bruto: r2(b), taxaValor, liquido: r2(b - taxaValor) };
}

export interface ParamsFaturamentoMaquineta {
  maquineta: Maquineta;
  dataVenda: string; // YYYY-MM-DD
  /** Data em que a operadora credita no banco; padrão = dataVenda. */
  dataCredito?: string;
  bruto: number;
  /** Quando omitido, usa a taxa cadastrada na maquineta. */
  taxaPercentual?: number;
  categoriaId: string;
  /** Venda de mercadoria ou serviço (obrigatório). */
  natureza: NaturezaReceita;
  projetoId?: string;
  observacoes?: string;
  /** Já caiu no banco? Padrão: não (fica pendente para conciliar com o extrato). */
  recebido?: boolean;
  idUnico?: string;
}

export function validarFaturamentoMaquineta(p: Pick<ParamsFaturamentoMaquineta, 'bruto' | 'dataVenda' | 'categoriaId'> & { maquineta?: Maquineta; natureza?: string }): string | null {
  if (!p.maquineta) return 'Escolha a maquineta.';
  if (!p.maquineta.conta_id) return 'Esta maquineta não tem conta bancária vinculada. Ajuste o cadastro em Configurações.';
  if (!(p.bruto > 0)) return 'Informe o valor bruto do faturamento.';
  if (!p.dataVenda) return 'Informe a data.';
  if (!p.categoriaId) return 'Escolha a categoria da receita.';
  const n = validarNatureza(p.natureza);
  if (n) return n;
  return null;
}

/** Monta a receita (valor líquido) na conta da maquineta, pronta para conciliar com a linha do extrato. */
export function montarLancamentoMaquineta(p: ParamsFaturamentoMaquineta): Lancamento {
  const taxa = p.taxaPercentual ?? p.maquineta.taxa_percentual ?? 0;
  const calc = calcularLiquidoMaquineta(p.bruto, taxa);
  const credito = p.dataCredito || p.dataVenda;
  const recebido = p.recebido === true;
  return {
    id: p.idUnico || `maq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo: 'receita',
    descricao: `Maquineta ${p.maquineta.nome} – faturamento ${p.dataVenda.split('-').reverse().join('/')}`,
    valor: calc.liquido,
    valor_original: calc.bruto,
    desconto: calc.taxaValor > 0 ? calc.taxaValor : undefined,
    data_vencimento: credito,
    data_pagamento: recebido ? credito : null,
    status: recebido ? 'pago' : 'pendente',
    conta_id: p.maquineta.conta_id,
    categoria_id: p.categoriaId,
    projeto_id: p.projetoId,
    natureza_receita: p.natureza,
    forma_pagamento: 'cartao',
    recorrencia: 'nenhuma',
    origem: 'manual',
    observacoes: p.observacoes,
    maquineta: {
      maquineta_id: p.maquineta.id,
      valor_bruto: calc.bruto,
      taxa_percentual: taxa,
      taxa_valor: calc.taxaValor,
      data_venda: p.dataVenda,
    },
    competencia: p.dataVenda.slice(0, 7),
    criado_em: new Date().toISOString(),
  } as Lancamento;
}

export interface ResumoMaquinetas {
  /** Bruto por natureza; faturamentos antigos, sem natureza, ficam em semNatureza. */
  porNatureza: { venda: number; servico: number; semNatureza: number };
  totalBruto: number;
  totalTaxas: number;
  totalLiquido: number;
  porMaquineta: Record<string, { bruto: number; taxas: number; liquido: number; quantidade: number }>;
}

/** Soma o faturamento de maquinetas num período (data da venda), ignorando cancelados. */
export function resumirFaturamentoMaquinetas(lancamentos: Lancamento[], inicio?: string, fim?: string): ResumoMaquinetas {
  const res: ResumoMaquinetas = { porNatureza: { venda: 0, servico: 0, semNatureza: 0 }, totalBruto: 0, totalTaxas: 0, totalLiquido: 0, porMaquineta: {} };
  for (const l of lancamentos) {
    if (!l.maquineta || l.status === 'cancelado') continue;
    const dv = l.maquineta.data_venda;
    if (inicio && dv < inicio) continue;
    if (fim && dv > fim) continue;
    const m = (res.porMaquineta[l.maquineta.maquineta_id] ||= { bruto: 0, taxas: 0, liquido: 0, quantidade: 0 });
    m.bruto = r2(m.bruto + l.maquineta.valor_bruto);
    m.taxas = r2(m.taxas + l.maquineta.taxa_valor);
    m.liquido = r2(m.liquido + l.valor);
    m.quantidade += 1;
    const nat = l.natureza_receita === 'venda' || l.natureza_receita === 'servico' ? l.natureza_receita : 'semNatureza';
    res.porNatureza[nat] = r2(res.porNatureza[nat] + l.maquineta.valor_bruto);
    res.totalBruto = r2(res.totalBruto + l.maquineta.valor_bruto);
    res.totalTaxas = r2(res.totalTaxas + l.maquineta.taxa_valor);
    res.totalLiquido = r2(res.totalLiquido + l.valor);
  }
  return res;
}
