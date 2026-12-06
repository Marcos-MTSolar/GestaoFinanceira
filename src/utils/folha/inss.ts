// MT Solar - Gestão Financeira
// INSS do empregado (tabela progressiva) e do sócio/pró-labore (11% limitado ao teto) - Parte 27
// Valores 2026: Portaria Interministerial MPS/MF nº 13/2026 e Decreto 12.797/2025 (salário mínimo).
// A contabilidade trunca cada faixa em centavos; esta função faz o mesmo para bater com o extrato mensal dela.

export const SALARIO_MINIMO_2026 = 1621;
export const TETO_INSS_2026 = 8475.55;

export interface FaixaInss {
  ate: number;
  aliquota: number; // 0.075 = 7,5%
}

export const TABELA_INSS_2026: FaixaInss[] = [
  { ate: 1621.0, aliquota: 0.075 },
  { ate: 2902.84, aliquota: 0.09 },
  { ate: 4354.27, aliquota: 0.12 },
  { ate: 8475.55, aliquota: 0.14 },
];

/** Trunca (não arredonda) para 2 casas, com proteção contra ruído de ponto flutuante. */
export function truncar2(n: number): number {
  return Math.floor(n * 100 + 1e-6) / 100;
}

/** INSS do empregado CLT: alíquotas progressivas por faixa sobre o salário de contribuição (bruto com adicionais). */
export function calcularInssEmpregado(salarioContribuicao: number, tabela: FaixaInss[] = TABELA_INSS_2026): number {
  if (!(salarioContribuicao > 0)) return 0;
  let total = 0;
  let anterior = 0;
  for (const faixa of tabela) {
    if (salarioContribuicao > anterior) {
      const base = Math.min(salarioContribuicao, faixa.ate) - anterior;
      total += truncar2(base * faixa.aliquota);
    }
    anterior = faixa.ate;
  }
  return Math.round(total * 100) / 100;
}

/** INSS do sócio sobre o pró-labore: 11% limitado ao teto previdenciário. */
export function calcularInssProlabore(prolabore: number, teto: number = TETO_INSS_2026, aliquota = 0.11): number {
  if (!(prolabore > 0)) return 0;
  return truncar2(Math.min(prolabore, teto) * aliquota);
}
