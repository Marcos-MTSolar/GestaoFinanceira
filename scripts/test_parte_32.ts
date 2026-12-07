// MT Solar - Gestão Financeira
// Testes da PARTE 32: leitor do espelho de ponto, cálculo do banco de horas e decisão do RH
// Execução: npx tsx scripts/test_parte_32.ts
import { agruparLinhas, parsearEspelhoPonto, ErroEspelhoPonto, horasDecimaisParaMin } from '../src/utils/ponto/espelhoPonto';
import {
  calcularDia, calcularPeriodo, formatarSaldoHoras, avaliarDecisaoHoras, divisorMensalPorJornadaSemanal,
  horasSemanaisDoTexto, jornadaSemanalDoExpediente, valorHoraBase, hhmmParaMin,
} from '../src/utils/ponto/bancoHoras';
import type { PeriodoPonto } from '../src/types';
import type { ItemPdf } from '../src/utils/extrato/tipos';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

// Espelho sintético (batidas reais de um mês de teste; nome e CPF fictícios)
const LINHAS = [
  'MT Solar ESPELHO DE PONTO',
  'Período: 01/11/2026 a 30/11/2026',
  'Colaborador: Maria Teste CPF: 000.000.000-00',
  'Cargo: Administrador Admissão: 11/06/2026 Emitido em: 05/12/2026',
  'Expediente Esperado: Entrada: 08:00:00 | Almoço: 12:00:00 às 13:00:00 | Saída: 17:00:00',
  'DIA/MÊS SEMANA ENTRADA S.ALM. R.ALM. SAÍDA TOTAL TIPO DO DIA OBSERVAÇÕES',
  '02/11 Seg - - - - - Feriado Feriado Nacional',
  '03/11 Ter 08:08 12:04 12:56 17:18 8.3h H.Extra 50% Intervalo 52 min',
  '04/11 Qua 08:06 11:56 13:01 17:04 7.9h Normal Atraso abonado',
  '05/11 Qui 08:38 12:10 13:00 17:04 7.6h Jornada Incompleta Intervalo 50 min',
  '06/11 Sex 08:17 11:53 13:05 17:10 7.7h Jornada Incompleta Com GPS',
  '09/11 Seg 08:06 11:54 12:50 16:58 7.9h Normal Intervalo 56 min · Abonado',
  '10/11 Ter 08:15 12:00 12:51 17:08 8.0h H.Extra 50% Intervalo 51 min',
  '11/11 Qua 07:56 11:36 12:38 17:23 8.4h H.Extra 50% Com GPS',
  '12/11 Qui 07:51 12:07 13:09 17:24 8.5h H.Extra 50% Com GPS',
  '13/11 Sex 08:10 12:08 13:06 14:26 5.3h Jornada Incompleta Intervalo 58 min',
  '15/11 Dom - - - - - Feriado Feriado Nacional',
  '16/11 Seg 08:09 12:30 13:23 17:33 8.5h H.Extra 50% Intervalo 53 min',
  '17/11 Ter 08:11 12:31 13:08 17:06 8.3h H.Extra 50% Intervalo 37 min',
  '18/11 Qua 08:06 12:00 12:39 17:09 8.4h H.Extra 50% Intervalo 39 min',
  '19/11 Qui 08:09 12:17 13:01 17:06 8.2h H.Extra 50% Intervalo 44 min',
  '20/11 Sex - - - - - Feriado Feriado Nacional',
  '23/11 Seg 08:03 12:08 13:08 17:01 8.0h Normal Tolerância',
  '24/11 Ter 08:07 11:46 12:44 17:04 8.0h Normal Intervalo 58 min · Abonado',
  '25/11 Qua 08:09 12:13 13:04 16:52 7.9h Normal Intervalo 51 min · Abonado',
  '26/11 Qui 08:11 12:01 12:53 17:05 8.0h H.Extra 50% Intervalo 52 min',
  '27/11 Sex 08:17 12:15 12:58 17:02 8.0h H.Extra 50% Intervalo 43 min',
  '30/11 Seg 07:59 12:51 13:31 17:08 8.5h H.Extra 50% Intervalo 40 min',
  'Total de horas trabalhadas: 151.5h',
  'RESUMO DO BANCO DE HORAS',
  '• Horas Extras (50% — Dias Úteis): +4.87h',
  '• Horas Extras (100% — Domingos e Feriados): +0.00h',
  '• Faltas / Horas Devendo: -3.42h',
  '• Dias Abonados (Feriados e Atestados): 3 dia(s)',
  '• Saldo do Período: +1.46h',
  '• Saldo anterior (até 31/10/2026): -9.35h',
  '• Saldo acumulado: -7.90h',
  'ANEXO – AJUSTES E SOLICITAÇÕES DE REGISTRO DE PONTO',
  'Nº Data Batida Reg. orig. Hor. solic. Motivo Solicitação Situação',
  'AJ-2026-000002 27/11/2026 Entrada 08:17 08:17 Falha do aplicativo Aprovado — decidido por Marcos em 27/11/2026, 11:27',
  'Declaro que as informações acima são verdadeiras',
];

console.log('🧪 PARTE 32\n');
console.log('--- Leitor ---');
const e = parsearEspelhoPonto(LINHAS);
igual(e.colaborador, 'Maria Teste', 'colaborador');
igual(e.cpf, '00000000000', 'CPF só com dígitos');
igual(e.admissao, '2026-06-11', 'admissão em ISO');
igual(e.periodo.id, '2026-11', 'competência AAAA-MM');
igual(e.periodo.competencia, '11/2026', 'competência MM/AAAA');
igual(e.periodo.dias.length, 22, '22 linhas diárias');
igual(e.periodo.dias[0].tipo_dia, 'Feriado', 'feriado sem batidas');
igual(e.periodo.dias[0].entrada, undefined, 'traço vira vazio');
igual(e.periodo.dias[1].tipo_dia, 'H.Extra 50%', 'tipo composto');
igual(e.periodo.dias[1].observacoes, 'Intervalo 52 min', 'observação');
igual(e.periodo.dias[3].tipo_dia, 'Jornada Incompleta', 'jornada incompleta');
igual(e.periodo.expediente.almoco_fim, '13:00', 'expediente');
igual(e.periodo.resumo_relatorio.he50_min, 292, 'HE 50% do relatório = 4,87h = 292 min');
igual(e.periodo.resumo_relatorio.faltas_min, -205, 'faltas = -3,42h = -205 min');
igual(e.periodo.resumo_relatorio.saldo_anterior_min, -561, 'saldo anterior = -9,35h');
igual(e.periodo.resumo_relatorio.saldo_acumulado_min, -474, 'saldo acumulado = -7,90h');
igual(e.periodo.resumo_relatorio.dias_abonados, 3, 'dias abonados');
igual(e.periodo.ajustes.length, 1, 'um ajuste no anexo');
igual(e.periodo.ajustes[0].situacao, 'Aprovado', 'ajuste aprovado');
igual(horasDecimaisParaMin('+0.00h'), 0, 'zero horas');
let erro = '';
try { parsearEspelhoPonto(['Extrato Santander']); } catch (x) { erro = x instanceof ErroEspelhoPonto ? x.message : 'outro'; }
igual(erro, 'Este PDF não parece um Espelho de Ponto da MT Solar.', 'rejeita PDF de outro tipo');

const itens: ItemPdf[] = [
  { pagina: 1, texto: '03/11', x: 10, xFim: 40, y: 100 }, { pagina: 1, texto: 'Ter', x: 50, xFim: 70, y: 100.4 },
  { pagina: 1, texto: '02/11', x: 10, xFim: 40, y: 80 }, { pagina: 1, texto: 'Seg', x: 50, xFim: 70, y: 80.2 },
];
const l = agruparLinhas(itens);
igual(l.join('|'), '02/11 Seg|03/11 Ter', 'agrupa itens por altura e ordena por posição');

console.log('\n--- Cálculo ---');
const periodo = { ...e.periodo, importado_em: '2026-12-07' } as PeriodoPonto;
const calc = calcularPeriodo(periodo);
igual(calc.totais.trabalhadoMin, 9088, 'trabalhado pelas batidas = 151h28');
igual(calc.totais.extra50Min, 189, 'extras 50% com tolerância (8 dias) = 189 min');
igual(calc.totais.debitoMin, 205, 'débitos (3 jornadas incompletas) = 205 min');
igual(calc.totais.saldoPeriodoMin, -16, 'saldo do período pelas batidas = -16 min');
igual(calc.totais.intervaloSuprimidoMin, 154, 'intervalo não gozado = 154 min (13/11 trabalhou menos de 6h: não conta)');
const conf = Object.fromEntries(calc.conferencia.map((c) => [c.campo, c]));
igual(conf['Faltas / horas devendo'].confere, true, 'faltas conferem com o relatório');
igual(conf['Total trabalhado'].confere, true, 'total trabalhado confere (2 min de arredondamento)');
igual(conf['Horas extras 50%'].confere, false, 'HE 50% NÃO confere com o relatório');
igual(conf['Horas extras 50%'].diferencaMin, 103, 'diferença de 103 min nas extras');
igual(conf['Saldo do período'].diferencaMin, 104, 'diferença de 104 min no saldo');
igual(calc.alertasGerais.some((a) => a.includes('intervalo de almoço menor que 1h')), true, 'alerta de intervalo');
igual(calc.alertasGerais.some((a) => a.includes('tolerância da CLT')), true, 'alerta de H.Extra dentro da tolerância');

const dia = (extra: Partial<PeriodoPonto['dias'][0]>) => ({ data: '2026-11-03', semana: 'Ter', tipo_dia: 'Normal', observacoes: '', ...extra });
igual(calcularDia(dia({ entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '13:00', saida: '17:10' })).classe, 'tolerancia', '+10 min: tolerância');
igual(calcularDia(dia({ entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '13:00', saida: '17:11' })).efeitoMin, 11, '+11 min: conta tudo');
igual(calcularDia(dia({ entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '13:00', saida: '16:30' })).efeitoMin, -30, '-30 min: débito');
igual(calcularDia(dia({ entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '13:00', saida: '16:30', observacoes: 'Abonado' })).efeitoMin, 0, 'débito abonado não desconta');
igual(calcularDia(dia({ entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '13:00' })).classe, 'batida_incompleta', 'batida faltando');
igual(calcularDia(dia({})).classe, 'sem_batida', 'dia útil sem batida e sem abono');
igual(calcularDia(dia({ tipo_dia: 'Feriado' })).classe, 'feriado', 'feriado sem batida é neutro');
igual(calcularDia(dia({ tipo_dia: 'Atestado' })).classe, 'abonado', 'atestado é abonado');
igual(calcularDia(dia({ data: '2026-11-15', semana: 'Dom', tipo_dia: 'Feriado', entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '13:00', saida: '17:00' })).classe, 'extra100', 'trabalho em domingo/feriado = 100%');
igual(calcularDia(dia({ data: '2026-11-07', semana: 'Sáb', entrada: '08:00', saida_almoco: '12:00', retorno_almoco: '12:00', saida: '12:00' })).classe, 'extra50', 'sábado trabalhado = 50%');
igual(formatarSaldoHoras(292), '+4h52', 'formata +4h52');
igual(formatarSaldoHoras(-205), '-3h25', 'formata -3h25');
igual(formatarSaldoHoras(0), '0h00', 'formata zero');
igual(hhmmParaMin('08:30'), 510, 'hh:mm em minutos');

console.log('\n--- Valor da hora e decisão ---');
igual(divisorMensalPorJornadaSemanal(44), 220, '44h semanais = 220');
igual(divisorMensalPorJornadaSemanal(40), 200, '40h semanais = 200');
igual(horasSemanaisDoTexto('44h semanais'), 44, 'lê horas semanais do cadastro');
igual(jornadaSemanalDoExpediente(e.periodo.expediente), 40, 'expediente 8-17 com 1h de almoço = 40h/semana');
igual(valorHoraBase(1621, 0, 200), 8.11, 'hora normal 1.621/200');
const base = { base: 'relatorio' as const, saldoAnteriorMin: 120, saldoPeriodoMin: 100, extra50PeriodoMin: 100, extra100PeriodoMin: 0, pagarHe50Min: 60, pagarHe100Min: 0, valorHora: 10 };
const d1 = avaliarDecisaoHoras(base);
igual(d1.erro, null, 'pagar 1h de um banco positivo');
igual(d1.valorTotal, 15, '1h a 50% de R$ 10,00 = R$ 15,00');
igual(d1.saldoFinalMin, 160, 'saldo final = 220 - 60');
igual(avaliarDecisaoHoras({ ...base, saldoAnteriorMin: -561, saldoPeriodoMin: 88, pagarHe50Min: 30 }).erro !== null, true, 'banco negativo: não paga hora extra');
igual(avaliarDecisaoHoras({ ...base, pagarHe50Min: 300 }).erro !== null, true, 'não paga mais que o saldo');
igual(avaliarDecisaoHoras({ ...base, saldoAnteriorMin: 500, pagarHe50Min: 150 }).erro !== null, true, 'não paga mais que as extras do mês');
igual(avaliarDecisaoHoras({ ...base, extra100PeriodoMin: 120, pagarHe50Min: 0, pagarHe100Min: 60 }).valorTotal, 20, '1h a 100% de R$ 10,00 = R$ 20,00');
igual(avaliarDecisaoHoras({ ...base, pagarHe50Min: 0 }).saldoFinalMin, 220, 'decidir compensar no banco: saldo não muda');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
