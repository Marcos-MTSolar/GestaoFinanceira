// MT Solar - Gestão Financeira
// Notas fiscais vinculadas a projetos/serviços (Parte 29): totais emitidos, saldo a emitir e validação.

import type { NotaFiscalProjeto } from '../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface ResumoNotasFiscais {
  quantidade: number;
  totalEmitido: number;
  /** valor contratado - total emitido (pode ficar negativo se emitiu a mais). */
  saldoAEmitir: number;
  /** % do valor contratado já coberto por notas (0 se não há valor contratado). */
  percentualEmitido: number;
  excedeContrato: boolean;
  porTipo: { servico: number; produto: number; mista: number };
}

export function resumirNotasFiscais(notas: NotaFiscalProjeto[] | undefined, valorContratado: number): ResumoNotasFiscais {
  const lista = (notas || []).filter((n) => !n.cancelada);
  const porTipo = { servico: 0, produto: 0, mista: 0 };
  let total = 0;
  for (const n of lista) {
    total += n.valor || 0;
    porTipo[n.tipo] = r2(porTipo[n.tipo] + (n.valor || 0));
  }
  total = r2(total);
  const contratado = valorContratado || 0;
  return {
    quantidade: lista.length,
    totalEmitido: total,
    saldoAEmitir: r2(contratado - total),
    percentualEmitido: contratado > 0 ? r2((total / contratado) * 100) : 0,
    excedeContrato: contratado > 0 && total > contratado + 0.005,
    porTipo,
  };
}

/** Retorna mensagem de erro ou null. Número único por projeto (ignorando canceladas) e valor positivo. */
export function validarNotaFiscal(nova: Pick<NotaFiscalProjeto, 'numero' | 'valor' | 'data_emissao'>, existentes: NotaFiscalProjeto[]): string | null {
  const numero = (nova.numero || '').trim();
  if (!numero) return 'Informe o número da nota fiscal.';
  if (!(nova.valor > 0)) return 'Informe um valor maior que zero.';
  if (!nova.data_emissao) return 'Informe a data de emissão.';
  if (existentes.some((n) => !n.cancelada && n.numero.trim() === numero)) return `A nota ${numero} já está cadastrada neste projeto.`;
  return null;
}
