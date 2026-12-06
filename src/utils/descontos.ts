import type { DescontoRecorrente } from '../types';
import { calcularInssEmpregado, calcularInssProlabore } from './folha/inss';

const r2 = (n: number) => +n.toFixed(2);

export function calcularDescontosRecorrentes(
  lista: DescontoRecorrente[] | undefined,
  base: { salarioBase: number; bruto: number }
): Array<{ chave: string; descricao: string; valor: number }> {
  const saida: Array<{ chave: string; descricao: string; valor: number }> = [];
  for (const d of lista || []) {
    if (!d.ativo) continue;
    if (d.tipo === 'inss_clt' || d.tipo === 'inss_prolabore') {
      const inss = d.tipo === 'inss_clt' ? calcularInssEmpregado(base.bruto) : calcularInssProlabore(base.bruto);
      if (inss > 0) saida.push({ chave: `rec-${d.id}`, descricao: d.nome, valor: inss });
      continue;
    }
    const referencia = d.base === 'bruto' ? base.bruto : base.salarioBase;
    const bruto = d.tipo === 'percentual' ? (referencia * d.valor) / 100 : d.valor;
    const valor = r2(Math.max(bruto, 0));
    if (valor > 0) saida.push({ chave: `rec-${d.id}`, descricao: d.nome, valor });
  }
  return saida;
}
