// MT Solar - Gestão Financeira
// Classificação dos dias e valor da hora extra para conferência de RH/contabilidade (Parte 31).
// Regras usadas (CLT): jornada de 44h semanais = 220h/mês; hora extra em dia útil/sábado +50%;
// domingo e feriado +100%; a periculosidade (30%) integra a base de cálculo da hora extra.
// Convenção coletiva pode mudar os percentuais: valores são só de conferência.

import { feriadosNacionais, type FeriadoCalendario } from './diasUteis';

export type TipoDia = 'util' | 'sabado' | 'domingo' | 'feriado';

const r2 = (n: number) => Math.round(n * 100) / 100;

export function classificarDia(data: string, feriadosExtras: FeriadoCalendario[] = []): { tipo: TipoDia; feriado?: FeriadoCalendario } {
  const ano = Number(data.slice(0, 4));
  const feriado = [...feriadosNacionais(ano), ...feriadosExtras.filter((f) => f.abrangencia !== 'facultativo')].find((f) => f.data === data);
  if (feriado) return { tipo: 'feriado', feriado };
  const [a, m, d] = data.split('-').map(Number);
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  if (dow === 0) return { tipo: 'domingo' };
  if (dow === 6) return { tipo: 'sabado' };
  return { tipo: 'util' };
}

export interface ContagemDiasMes {
  util: number;
  sabado: number;
  domingo: number;
  feriado: number;
  feriadosNoMes: FeriadoCalendario[];
}

export function contarDiasDoMes(ano: number, mes: number, feriadosExtras: FeriadoCalendario[] = []): ContagemDiasMes {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const res: ContagemDiasMes = { util: 0, sabado: 0, domingo: 0, feriado: 0, feriadosNoMes: [] };
  for (let d = 1; d <= ultimo; d++) {
    const data = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const c = classificarDia(data, feriadosExtras);
    res[c.tipo] += 1;
    if (c.feriado) res.feriadosNoMes.push(c.feriado);
  }
  return res;
}

/** Valor da hora normal = (salário base + adicionais que integram a base) / jornada mensal. */
export function valorHoraNormal(salarioBase: number, adicionais: number, horasMes = 220): number {
  if (!(horasMes > 0)) return 0;
  return r2(((salarioBase || 0) + (adicionais || 0)) / horasMes);
}

/** Percentual de adicional da hora extra conforme o tipo do dia. */
export function percentualHoraExtra(tipo: TipoDia): number {
  return tipo === 'domingo' || tipo === 'feriado' ? 100 : 50;
}

export function valorHoraExtra(valorHora: number, tipo: TipoDia): number {
  return r2(valorHora * (1 + percentualHoraExtra(tipo) / 100));
}
