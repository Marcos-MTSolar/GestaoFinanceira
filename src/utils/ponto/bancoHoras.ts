// MT Solar - Gestão Financeira
// Cálculo do banco de horas a partir do espelho de ponto, conferência com o resumo impresso e decisão de pagamento (Parte 32).
// Regras (CLT): tolerância de 5 min por batida, no máximo 10 min por dia (art. 58 §1º): dentro disso não vira extra nem débito;
// passou do limite, conta o tempo todo. Hora extra: +50% em dia útil/sábado, +100% em domingo/feriado.
// Convenção coletiva ou acordo de banco de horas pode mudar tudo isso: a decisão final é do RH/contabilidade.

import type { DiaPonto, PeriodoPonto, DecisaoBancoHoras } from '../../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const hhmmParaMin = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** 292 -> "+4h52" ; -205 -> "-3h25" ; 0 -> "0h00" */
export function formatarSaldoHoras(min: number): string {
  const sinal = min > 0 ? '+' : min < 0 ? '-' : '';
  const abs = Math.abs(Math.round(min));
  return `${sinal}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, '0')}`;
}

export type ClasseDiaPonto =
  | 'normal'
  | 'tolerancia'
  | 'extra50'
  | 'extra100'
  | 'devendo'
  | 'abonado'
  | 'feriado'
  | 'folga'
  | 'sem_batida'
  | 'batida_incompleta';

export interface DiaCalculado {
  dia: DiaPonto;
  trabalhadoMin: number | null;
  deltaMin: number;
  classe: ClasseDiaPonto;
  /** minutos que entram no banco (+) ou saem (-), já aplicada a tolerância */
  efeitoMin: number;
  intervaloMin: number | null;
  intervaloSuprimidoMin: number;
  alertas: string[];
}

export interface OpcoesCalculoPonto {
  jornadaDiariaMin?: number;
  toleranciaDiariaMin?: number;
  intervaloMinimoMin?: number;
}

export interface TotaisPonto {
  trabalhadoMin: number;
  extra50Min: number;
  extra100Min: number;
  debitoMin: number; // positivo
  saldoPeriodoMin: number;
  intervaloSuprimidoMin: number;
  diasComBatida: number;
}

export interface ItemConferencia {
  campo: string;
  relatorioMin: number;
  calculadoMin: number;
  diferencaMin: number;
  confere: boolean;
}

export interface ResultadoPeriodo {
  dias: DiaCalculado[];
  totais: TotaisPonto;
  conferencia: ItemConferencia[];
  alertasGerais: string[];
}

const ehFeriado = (d: DiaPonto) => /feriado/i.test(d.tipo_dia);
const ehAbonoSemBatida = (d: DiaPonto) => /atestado|abonad|folga/i.test(d.tipo_dia);

export function calcularDia(dia: DiaPonto, opc: OpcoesCalculoPonto = {}): DiaCalculado {
  const jornada = opc.jornadaDiariaMin ?? 480;
  const tol = opc.toleranciaDiariaMin ?? 10;
  const intMin = opc.intervaloMinimoMin ?? 60;
  const alertas: string[] = [];
  const temAlgum = !!(dia.entrada || dia.saida_almoco || dia.retorno_almoco || dia.saida);
  const completa = !!(dia.entrada && dia.saida_almoco && dia.retorno_almoco && dia.saida);
  const base = { dia, trabalhadoMin: null as number | null, deltaMin: 0, efeitoMin: 0, intervaloMin: null as number | null, intervaloSuprimidoMin: 0 };

  if (!temAlgum) {
    if (ehFeriado(dia)) return { ...base, classe: 'feriado', alertas };
    if (ehAbonoSemBatida(dia)) return { ...base, classe: /folga/i.test(dia.tipo_dia) ? 'folga' : 'abonado', alertas };
    if (dia.semana === 'Sáb' || dia.semana === 'Dom') return { ...base, classe: 'folga', alertas };
    alertas.push('Dia útil sem nenhuma batida e sem abono.');
    return { ...base, classe: 'sem_batida', deltaMin: -jornada, efeitoMin: -jornada, alertas };
  }
  if (!completa) {
    alertas.push('Batidas incompletas: o dia não foi calculado. Confira com o funcionário.');
    return { ...base, classe: 'batida_incompleta', alertas };
  }

  const trabalhado = hhmmParaMin(dia.saida_almoco!) - hhmmParaMin(dia.entrada!) + (hhmmParaMin(dia.saida!) - hhmmParaMin(dia.retorno_almoco!));
  const intervalo = hhmmParaMin(dia.retorno_almoco!) - hhmmParaMin(dia.saida_almoco!);
  const suprimido = trabalhado > 360 && intervalo < intMin ? intMin - intervalo : 0;
  if (suprimido > 0) alertas.push(`Intervalo de ${intervalo} min (menor que ${intMin} min): ${suprimido} min de intervalo não gozado.`);

  const domingoOuFeriado = dia.semana === 'Dom' || ehFeriado(dia);
  const trabalhoNoDescanso = domingoOuFeriado || dia.semana === 'Sáb';
  const esperado = trabalhoNoDescanso ? 0 : jornada;
  const delta = trabalhado - esperado;
  const resultado = { ...base, trabalhadoMin: trabalhado, deltaMin: delta, intervaloMin: intervalo, intervaloSuprimidoMin: suprimido, alertas };

  if (trabalhoNoDescanso) {
    alertas.push(domingoOuFeriado ? 'Trabalho em domingo/feriado.' : 'Trabalho em sábado.');
    return { ...resultado, classe: domingoOuFeriado ? 'extra100' : 'extra50', efeitoMin: trabalhado };
  }
  if (Math.abs(delta) <= tol) {
    return { ...resultado, classe: delta === 0 ? 'normal' : 'tolerancia', efeitoMin: 0 };
  }
  if (delta > 0) return { ...resultado, classe: 'extra50', efeitoMin: delta };
  if (/abonad/i.test(dia.observacoes) || /abonad/i.test(dia.tipo_dia)) {
    alertas.push('Débito abonado pela empresa: não desconta do banco.');
    return { ...resultado, classe: 'abonado', efeitoMin: 0 };
  }
  return { ...resultado, classe: 'devendo', efeitoMin: delta };
}

export function calcularPeriodo(periodo: PeriodoPonto, opc: OpcoesCalculoPonto = {}): ResultadoPeriodo {
  const dias = periodo.dias.map((d) => calcularDia(d, opc));
  const totais: TotaisPonto = { trabalhadoMin: 0, extra50Min: 0, extra100Min: 0, debitoMin: 0, saldoPeriodoMin: 0, intervaloSuprimidoMin: 0, diasComBatida: 0 };
  for (const d of dias) {
    if (d.trabalhadoMin !== null) {
      totais.trabalhadoMin += d.trabalhadoMin;
      totais.diasComBatida += 1;
    }
    totais.intervaloSuprimidoMin += d.intervaloSuprimidoMin;
    if (d.classe === 'extra50') totais.extra50Min += d.efeitoMin;
    else if (d.classe === 'extra100') totais.extra100Min += d.efeitoMin;
    else if (d.efeitoMin < 0) totais.debitoMin += -d.efeitoMin;
  }
  totais.saldoPeriodoMin = totais.extra50Min + totais.extra100Min - totais.debitoMin;

  const rr = periodo.resumo_relatorio;
  const item = (campo: string, relatorioMin: number, calculadoMin: number): ItemConferencia => ({
    campo,
    relatorioMin,
    calculadoMin,
    diferencaMin: relatorioMin - calculadoMin,
    confere: Math.abs(relatorioMin - calculadoMin) <= 3,
  });
  const conferencia = [
    item('Horas extras 50%', rr.he50_min, totais.extra50Min),
    item('Horas extras 100%', rr.he100_min, totais.extra100Min),
    item('Faltas / horas devendo', rr.faltas_min, -totais.debitoMin),
    item('Saldo do período', rr.saldo_periodo_min, totais.saldoPeriodoMin),
    item('Total trabalhado', rr.total_trabalhado_min, totais.trabalhadoMin),
  ];

  const alertasGerais: string[] = [];
  for (const c of conferencia) {
    if (!c.confere) alertasGerais.push(`${c.campo}: o relatório mostra ${formatarSaldoHoras(c.relatorioMin)} e as batidas dão ${formatarSaldoHoras(c.calculadoMin)} (diferença de ${formatarSaldoHoras(c.diferencaMin)}).`);
  }
  const curtos = dias.filter((d) => d.intervaloSuprimidoMin > 0).length;
  if (curtos > 0) alertasGerais.push(`${curtos} dia(s) com intervalo de almoço menor que 1h (${totais.intervaloSuprimidoMin} min no total): a contabilidade precisa decidir como tratar.`);
  const incompletos = dias.filter((d) => d.classe === 'batida_incompleta' || d.classe === 'sem_batida').length;
  if (incompletos > 0) alertasGerais.push(`${incompletos} dia(s) com batidas incompletas ou sem registro.`);
  const rotuloExtraMarcado = periodo.dias.filter((d) => /h\.?extra/i.test(d.tipo_dia));
  const extraPequeno = rotuloExtraMarcado.filter((d) => {
    const c = dias.find((x) => x.dia.data === d.data)!;
    return c.classe === 'tolerancia' || (c.classe === 'normal');
  });
  if (extraPequeno.length > 0) alertasGerais.push(`${extraPequeno.length} dia(s) marcados como "H.Extra" no relatório têm até 10 min a mais, dentro da tolerância da CLT (art. 58 §1º).`);
  return { dias, totais, conferencia, alertasGerais };
}

/** Divisor mensal da hora normal pela jornada semanal: 44h = 220, 40h = 200. */
export function divisorMensalPorJornadaSemanal(horasSemana: number): number {
  return horasSemana > 0 ? Math.round(horasSemana * 5) : 220;
}

/** Extrai o número de horas semanais de textos como "44h semanais". */
export function horasSemanaisDoTexto(texto: string | undefined): number | null {
  const m = (texto || '').match(/(\d{2})\s*h/i);
  return m ? Number(m[1]) : null;
}

/** Jornada semanal que o espelho espera: (saída - entrada - almoço) x dias úteis da semana (5 se não há sábado). */
export function jornadaSemanalDoExpediente(exp: PeriodoPonto['expediente'], diasPorSemana = 5): number {
  const diaMin = hhmmParaMin(exp.saida) - hhmmParaMin(exp.entrada) - (hhmmParaMin(exp.almoco_fim) - hhmmParaMin(exp.almoco_inicio));
  return r2((diaMin * diasPorSemana) / 60);
}

export function valorHoraBase(salarioBase: number, adicionais: number, divisorMensal: number): number {
  return divisorMensal > 0 ? r2(((salarioBase || 0) + (adicionais || 0)) / divisorMensal) : 0;
}

export interface EntradaDecisao {
  base: 'relatorio' | 'calculado';
  saldoAnteriorMin: number;
  saldoPeriodoMin: number;
  extra50PeriodoMin: number;
  extra100PeriodoMin: number;
  pagarHe50Min: number;
  pagarHe100Min: number;
  valorHora: number;
}

export interface ResultadoDecisao {
  valorTotal: number;
  saldoAcumuladoMin: number;
  saldoFinalMin: number;
  erro: string | null;
}

/** Horas pagas saem do banco. Só se paga hora extra se o banco estiver positivo e dentro do que o mês gerou. */
export function avaliarDecisaoHoras(e: EntradaDecisao): ResultadoDecisao {
  const acumulado = e.saldoAnteriorMin + e.saldoPeriodoMin;
  const pagar = e.pagarHe50Min + e.pagarHe100Min;
  let erro: string | null = null;
  if (e.pagarHe50Min < 0 || e.pagarHe100Min < 0) erro = 'As horas a pagar não podem ser negativas.';
  else if (pagar > 0 && acumulado <= 0) erro = 'O banco de horas está negativo ou zerado: não há hora extra a pagar.';
  else if (pagar > acumulado) erro = `Não dá para pagar mais que o saldo do banco (${formatarSaldoHoras(acumulado)}).`;
  else if (e.pagarHe50Min > Math.max(0, e.extra50PeriodoMin)) erro = 'As horas a 50% pagas passam do que o mês gerou a 50%.';
  else if (e.pagarHe100Min > Math.max(0, e.extra100PeriodoMin)) erro = 'As horas a 100% pagas passam do que o mês gerou a 100%.';
  const valorTotal = r2(e.valorHora * 1.5 * (e.pagarHe50Min / 60) + e.valorHora * 2 * (e.pagarHe100Min / 60));
  return { valorTotal, saldoAcumuladoMin: acumulado, saldoFinalMin: acumulado - pagar, erro };
}

export function montarDecisao(e: EntradaDecisao, quem: string, observacoes?: string, lancamentoFolhaId?: string): DecisaoBancoHoras {
  const r = avaliarDecisaoHoras(e);
  return {
    base: e.base,
    saldo_anterior_min: e.saldoAnteriorMin,
    saldo_periodo_min: e.saldoPeriodoMin,
    pagar_he50_min: e.pagarHe50Min,
    pagar_he100_min: e.pagarHe100Min,
    valor_hora: e.valorHora,
    valor_total: r.valorTotal,
    saldo_final_min: r.saldoFinalMin,
    lancamento_folha_id: lancamentoFolhaId,
    decidido_por: quem,
    decidido_em: new Date().toISOString(),
    observacoes,
  };
}
