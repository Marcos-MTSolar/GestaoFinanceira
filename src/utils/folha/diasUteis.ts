// MT Solar - Gestão Financeira
// Dias úteis, feriados nacionais e benefícios por dia trabalhado (vale-transporte e alimentação) - Parte 27
// Feriados nacionais: Confraternização, Sexta-feira Santa, Tiradentes, Trabalho, Independência, N. Sra. Aparecida,
// Finados, Proclamação da República, Consciência Negra (Lei 14.759/2023) e Natal.
// Carnaval e Corpus Christi são ponto facultativo (não entram); feriados municipais/estaduais vêm do cadastro.

export interface FeriadoCalendario {
  data: string; // YYYY-MM-DD
  nome: string;
  abrangencia: 'nacional' | 'estadual' | 'municipal' | 'facultativo';
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (a: number, m: number, d: number) => `${a}-${pad(m)}-${pad(d)}`;

/** Domingo de Páscoa (algoritmo gregoriano anônimo). */
export function domingoDePascoa(ano: number): { mes: number; dia: number } {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { mes, dia };
}

function somarDias(isoData: string, dias: number): string {
  const [a, m, d] = isoData.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function feriadosNacionais(ano: number): FeriadoCalendario[] {
  const p = domingoDePascoa(ano);
  const sextaSanta = somarDias(iso(ano, p.mes, p.dia), -2);
  const lista: Array<[string, string]> = [
    [iso(ano, 1, 1), 'Confraternização Universal'],
    [sextaSanta, 'Sexta-feira Santa'],
    [iso(ano, 4, 21), 'Tiradentes'],
    [iso(ano, 5, 1), 'Dia do Trabalho'],
    [iso(ano, 9, 7), 'Independência do Brasil'],
    [iso(ano, 10, 12), 'Nossa Senhora Aparecida'],
    [iso(ano, 11, 2), 'Finados'],
    [iso(ano, 11, 15), 'Proclamação da República'],
    [iso(ano, 11, 20), 'Consciência Negra'],
    [iso(ano, 12, 25), 'Natal'],
  ];
  return lista
    .map(([data, nome]) => ({ data, nome, abrangencia: 'nacional' as const }))
    .sort((x, y) => x.data.localeCompare(y.data));
}

/** 0 = domingo ... 6 = sábado */
function diaDaSemana(isoData: string): number {
  const [a, m, d] = isoData.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

export interface OpcoesDiasUteis {
  /** Feriados extras (municipais, estaduais, pontos facultativos) a descontar. */
  feriadosExtras?: FeriadoCalendario[];
  /** Quando true, sábado conta como dia de trabalho. Padrão: segunda a sexta. */
  trabalhaSabado?: boolean;
  /** Quando false, não desconta os feriados nacionais (padrão true). */
  descontarNacionais?: boolean;
}

/** Dias de trabalho do mês (mes de 1 a 12), descontando feriados. Retorna as datas ISO. */
export function diasDeTrabalhoDoMes(ano: number, mes: number, opcoes: OpcoesDiasUteis = {}): string[] {
  const feriados = new Set<string>();
  if (opcoes.descontarNacionais !== false) feriadosNacionais(ano).forEach(f => feriados.add(f.data));
  (opcoes.feriadosExtras || []).forEach(f => feriados.add(f.data));
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const dias: string[] = [];
  for (let d = 1; d <= ultimo; d++) {
    const data = iso(ano, mes, d);
    const dow = diaDaSemana(data);
    const util = dow >= 1 && dow <= 5;
    const sabado = dow === 6 && opcoes.trabalhaSabado === true;
    if ((util || sabado) && !feriados.has(data)) dias.push(data);
  }
  return dias;
}

export interface ParametrosVT {
  valorPassagem: number; // por viagem
  passagensPorDia: number; // ex.: 2 (ida e volta)
  diasTrabalhados: number;
  salarioBase: number;
  /** Desconto máximo do empregado sobre o salário base (padrão 6%). */
  percentualDescontoEmpregado?: number;
}

export interface ResultadoVT {
  quantidade: number;
  custoTotal: number;
  descontoEmpregado: number;
  custoEmpresa: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Vale-transporte do mês: o desconto do empregado é o menor entre 6% do salário base e o custo do VT. */
export function calcularValeTransporte(p: ParametrosVT): ResultadoVT {
  const quantidade = Math.max(0, Math.round(p.passagensPorDia * p.diasTrabalhados));
  const custoTotal = r2(quantidade * p.valorPassagem);
  const teto = Math.floor(p.salarioBase * (p.percentualDescontoEmpregado ?? 0.06) * 100 + 1e-6) / 100;
  const descontoEmpregado = r2(Math.min(custoTotal, teto));
  return { quantidade, custoTotal, descontoEmpregado, custoEmpresa: r2(custoTotal - descontoEmpregado) };
}

/** Alimentação por dia trabalhado (ex.: R$ 20,00/dia pago via iFood). */
export function calcularAlimentacao(valorDia: number, diasTrabalhados: number): number {
  return r2(Math.max(0, valorDia) * Math.max(0, diasTrabalhados));
}

export interface ParametrosBeneficiosPorDia {
  vtValorPassagem?: number;
  vtPassagensPorDia?: number;
  alimentacaoValorDia?: number;
  salarioBase: number;
  ano: number;
  mes: number; // 1 a 12
  feriadosExtras?: FeriadoCalendario[];
}

export interface ResultadoBeneficiosPorDia {
  diasTrabalhados: number;
  vt: ResultadoVT;
  alimentacao: number;
  /** Custo bruto dos dois benefícios (o desconto do VT do empregado é tratado na folha). */
  custoTotal: number;
}

/** VT e alimentação do mês a partir dos dias de trabalho (segunda a sexta, menos feriados). */
export function calcularBeneficiosPorDia(p: ParametrosBeneficiosPorDia): ResultadoBeneficiosPorDia {
  const dias = diasDeTrabalhoDoMes(p.ano, p.mes, { feriadosExtras: p.feriadosExtras }).length;
  const vt = calcularValeTransporte({
    valorPassagem: p.vtValorPassagem || 0,
    passagensPorDia: p.vtPassagensPorDia ?? 2,
    diasTrabalhados: dias,
    salarioBase: p.salarioBase,
  });
  const alimentacao = calcularAlimentacao(p.alimentacaoValorDia || 0, dias);
  return { diasTrabalhados: dias, vt, alimentacao, custoTotal: r2(vt.custoTotal + alimentacao) };
}
