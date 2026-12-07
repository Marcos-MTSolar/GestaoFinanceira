// MT Solar - Gestão Financeira
// Natureza da receita (venda de mercadoria x serviço) para separar Anexo I e Anexo III do Simples (Parte 35).

import type { Lancamento, NaturezaReceita, NotaFiscalProjeto } from '../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const ROTULO_NATUREZA: Record<NaturezaReceita, string> = {
  venda: 'Venda (mercadoria)',
  servico: 'Serviço',
};

/** Rótulo da nota fiscal: "produto" na NF é a nota de venda. */
export const ROTULO_TIPO_NOTA: Record<NotaFiscalProjeto['tipo'], string> = {
  servico: 'Serviço',
  produto: 'Venda (mercadoria)',
  mista: 'Mista (venda + serviço)',
};

/** Natureza que a nota representa; nota mista não tem uma só natureza. */
export function naturezaDaNota(tipo: NotaFiscalProjeto['tipo']): NaturezaReceita | null {
  return tipo === 'servico' ? 'servico' : tipo === 'produto' ? 'venda' : null;
}

export function validarNatureza(n: string | undefined | null): string | null {
  return n === 'venda' || n === 'servico' ? null : 'Informe se a receita foi venda ou serviço.';
}

export interface ResumoPorNatureza {
  venda: number;
  servico: number;
  /** Receitas sem natureza informada (precisam ser revisadas). */
  semNatureza: number;
  quantidade: { venda: number; servico: number; semNatureza: number };
  total: number;
}

export interface OpcoesResumoNatureza {
  inicio?: string;
  fim?: string;
  /** 'pago' usa a data de pagamento (caixa); 'todos' usa o vencimento e inclui pendentes. Padrão: 'pago'. */
  base?: 'pago' | 'todos';
}

/**
 * Soma as receitas por natureza. Maquineta entra pelo valor bruto (a taxa é despesa, não reduz a receita).
 * Cancelados e transferências ficam de fora.
 */
export function resumirReceitaPorNatureza(lancamentos: Lancamento[], op: OpcoesResumoNatureza = {}): ResumoPorNatureza {
  const base = op.base ?? 'pago';
  const res: ResumoPorNatureza = { venda: 0, servico: 0, semNatureza: 0, quantidade: { venda: 0, servico: 0, semNatureza: 0 }, total: 0 };
  for (const l of lancamentos) {
    if (l.tipo !== 'receita' || l.status === 'cancelado' || l.origem === 'transferencia') continue;
    if (base === 'pago' && l.status !== 'pago') continue;
    const data = base === 'pago' ? l.data_pagamento || l.data_vencimento : l.data_vencimento;
    if (op.inicio && data < op.inicio) continue;
    if (op.fim && data > op.fim) continue;
    const valor = l.maquineta ? l.maquineta.valor_bruto : l.valor;
    const chave: 'venda' | 'servico' | 'semNatureza' = l.natureza_receita === 'venda' || l.natureza_receita === 'servico' ? l.natureza_receita : 'semNatureza';
    res[chave] = r2(res[chave] + valor);
    res.quantidade[chave] += 1;
    res.total = r2(res.total + valor);
  }
  return res;
}
