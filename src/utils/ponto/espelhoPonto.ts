// MT Solar - Gestão Financeira
// Leitor do PDF "Espelho de Ponto" (relatório do ponto eletrônico da MT Solar) - Parte 32.
// Lê cabeçalho, linhas diárias, resumo do banco de horas e o anexo de ajustes.

import type { ItemPdf } from '../extrato/tipos';
import type { AjustePonto, DiaPonto, PeriodoPonto } from '../../types';

export class ErroEspelhoPonto extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroEspelhoPonto';
  }
}

export interface EspelhoPontoLido {
  colaborador: string;
  cpf: string; // só dígitos
  cargo: string;
  admissao?: string; // YYYY-MM-DD
  emitido_em?: string;
  periodo: Omit<PeriodoPonto, 'importado_em' | 'importado_por' | 'nome_arquivo' | 'decisao'>;
}

const SEMANAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Sab', 'Dom'];
const TIPOS_CONHECIDOS = ['Jornada Incompleta', 'H.Extra 100%', 'H.Extra 50%', 'Feriado', 'Normal', 'Falta', 'Atestado', 'Folga', 'Abonado'];
const RE_HORA = /^\d{2}:\d{2}$/;

/** Junta os itens do PDF em linhas de texto (mesma página e mesma altura), da esquerda para a direita. */
export function agruparLinhas(itens: ItemPdf[], tolerancia = 2.5): string[] {
  const porPagina = new Map<number, ItemPdf[]>();
  for (const it of itens) {
    const lista = porPagina.get(it.pagina) || [];
    lista.push(it);
    porPagina.set(it.pagina, lista);
  }
  const linhas: string[] = [];
  for (const pagina of Array.from(porPagina.keys()).sort((a, b) => a - b)) {
    const doc = porPagina.get(pagina)!.slice().sort((a, b) => a.y - b.y || a.x - b.x);
    let atual: ItemPdf[] = [];
    let yAtual = -999;
    const fechar = () => {
      if (atual.length) linhas.push(atual.sort((a, b) => a.x - b.x).map((i) => i.texto.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim());
      atual = [];
    };
    for (const it of doc) {
      if (Math.abs(it.y - yAtual) > tolerancia) {
        fechar();
        yAtual = it.y;
      }
      atual.push(it);
    }
    fechar();
  }
  return linhas.filter(Boolean);
}

const dataBRparaISO = (s: string): string => {
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

/** "+4.87h" / "-3.42h" / "151.5h" -> minutos (arredondados). */
export function horasDecimaisParaMin(texto: string): number {
  const m = texto.replace(',', '.').match(/([+-])?\s*(\d+(?:\.\d+)?)\s*h/);
  if (!m) return 0;
  const v = Math.round(parseFloat(m[2]) * 60);
  return m[1] === '-' ? -v : v;
}

function valorResumo(linhas: string[], rotulo: RegExp): string | undefined {
  const l = linhas.find((x) => rotulo.test(x));
  return l;
}

export function parsearEspelhoPonto(linhas: string[]): EspelhoPontoLido {
  const texto = linhas.join('\n');
  if (!/ESPELHO DE PONTO/i.test(texto) || !/Per[ií]odo:/i.test(texto)) {
    throw new ErroEspelhoPonto('Este PDF não parece um Espelho de Ponto da MT Solar.');
  }

  const per = texto.match(/Per[ií]odo:\s*(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/i);
  if (!per) throw new ErroEspelhoPonto('Não encontrei o período do espelho de ponto.');
  const inicio = dataBRparaISO(per[1]);
  const fim = dataBRparaISO(per[2]);

  const cab = texto.match(/Colaborador:\s*(.+?)\s+CPF:\s*([\d.\-]+)/i);
  if (!cab) throw new ErroEspelhoPonto('Não encontrei o colaborador e o CPF no espelho de ponto.');
  const cargoM = texto.match(/Cargo:\s*(.+?)\s+Admiss[aã]o:\s*(\d{2}\/\d{2}\/\d{4})(?:\s+Emitido em:\s*(\d{2}\/\d{2}\/\d{4}))?/i);

  const exp = texto.match(/Entrada:\s*(\d{2}:\d{2})(?::\d{2})?\s*\|\s*Almo[cç]o:\s*(\d{2}:\d{2})(?::\d{2})?\s*[àa]s\s*(\d{2}:\d{2})(?::\d{2})?\s*\|\s*Sa[ií]da:\s*(\d{2}:\d{2})/i);
  if (!exp) throw new ErroEspelhoPonto('Não encontrei o expediente esperado no espelho de ponto.');

  // Linhas diárias
  const [ai, mi] = [Number(inicio.slice(0, 4)), Number(inicio.slice(5, 7))];
  const af = Number(fim.slice(0, 4));
  const dias: DiaPonto[] = [];
  for (const linha of linhas) {
    const t = linha.split(/\s+/);
    if (t.length < 8 || !/^\d{2}\/\d{2}$/.test(t[0]) || !SEMANAS.includes(t[1])) continue;
    const punches = t.slice(2, 6);
    if (!punches.every((p) => p === '-' || RE_HORA.test(p))) continue;
    const total = t[6];
    if (!(total === '-' || /^\d+(\.\d+)?h$/.test(total))) continue;
    const [dd, mm] = t[0].split('/').map(Number);
    const ano = af !== ai && mm < mi ? af : ai;
    const resto = t.slice(7).join(' ');
    const tipo = TIPOS_CONHECIDOS.find((k) => resto.toLowerCase().startsWith(k.toLowerCase())) || resto.split(' ')[0];
    const obs = resto.slice(tipo.length).trim();
    const v = (x: string) => (x === '-' ? undefined : x);
    dias.push({
      data: `${ano}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`,
      semana: t[1] === 'Sab' ? 'Sáb' : t[1],
      entrada: v(punches[0]),
      saida_almoco: v(punches[1]),
      retorno_almoco: v(punches[2]),
      saida: v(punches[3]),
      total_horas: total === '-' ? undefined : parseFloat(total),
      tipo_dia: tipo,
      observacoes: obs,
    });
  }
  if (dias.length === 0) throw new ErroEspelhoPonto('Não encontrei nenhuma linha de ponto no espelho.');

  // Resumo do banco de horas
  const lHe50 = valorResumo(linhas, /Horas Extras \(50%/i);
  const lHe100 = valorResumo(linhas, /Horas Extras \(100%/i);
  const lFaltas = valorResumo(linhas, /Faltas\s*\/\s*Horas Devendo/i);
  const lAbon = valorResumo(linhas, /Dias Abonados/i);
  const lSaldoP = valorResumo(linhas, /Saldo do Per[ií]odo/i);
  const lSaldoA = valorResumo(linhas, /Saldo anterior/i);
  const lSaldoAc = valorResumo(linhas, /Saldo acumulado/i);
  const lTotal = valorResumo(linhas, /Total de horas trabalhadas/i);
  if (!lSaldoP || !lSaldoA || !lSaldoAc) throw new ErroEspelhoPonto('Não encontrei o resumo do banco de horas no espelho de ponto.');
  const ult = (l: string | undefined) => (l ? l.slice(l.lastIndexOf(':') + 1) : '');
  const faltas = horasDecimaisParaMin(ult(lFaltas));

  // Ajustes (anexo)
  const ajustes: AjustePonto[] = [];
  const idxAjustes = linhas.map((l, i) => (/AJ-\d{4}-\d+/.test(l) ? i : -1)).filter((i) => i >= 0);
  for (let k = 0; k < idxAjustes.length; k++) {
    const ini = idxAjustes[k];
    const fimBloco = k + 1 < idxAjustes.length ? idxAjustes[k + 1] : linhas.findIndex((l, i) => i > ini && /^Declaro/i.test(l));
    const bloco = linhas.slice(ini, fimBloco > ini ? fimBloco : ini + 6).join(' ');
    const m = bloco.match(/(AJ-\d{4}-\d+)\s+(\d{2}\/\d{2}\/\d{4})\s+(\S+)\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})/);
    if (!m) continue;
    const sit = bloco.match(/(Aprovad[oa]|Reprovad[oa]|Negad[oa]|Rejeitad[oa]|Pendente)[^]*?(?=$)/i);
    ajustes.push({
      numero: m[1],
      data: dataBRparaISO(m[2]),
      batida: m[3],
      horario_original: m[4],
      horario_solicitado: m[5],
      situacao: sit ? sit[1] : 'Não identificada',
      texto: bloco.slice(m[0].length).trim().slice(0, 400),
    });
  }

  const mesFim = fim.slice(0, 7);
  return {
    colaborador: cab[1].trim(),
    cpf: cab[2].replace(/\D/g, ''),
    cargo: cargoM ? cargoM[1].trim() : '',
    admissao: cargoM ? dataBRparaISO(cargoM[2]) : undefined,
    emitido_em: cargoM && cargoM[3] ? dataBRparaISO(cargoM[3]) : undefined,
    periodo: {
      id: mesFim,
      competencia: `${mesFim.slice(5, 7)}/${mesFim.slice(0, 4)}`,
      inicio,
      fim,
      expediente: { entrada: exp[1], almoco_inicio: exp[2], almoco_fim: exp[3], saida: exp[4] },
      dias,
      resumo_relatorio: {
        he50_min: horasDecimaisParaMin(ult(lHe50)),
        he100_min: horasDecimaisParaMin(ult(lHe100)),
        faltas_min: faltas > 0 ? -faltas : faltas,
        dias_abonados: Number((ult(lAbon).match(/\d+/) || ['0'])[0]),
        saldo_periodo_min: horasDecimaisParaMin(ult(lSaldoP)),
        saldo_anterior_min: horasDecimaisParaMin(ult(lSaldoA)),
        saldo_acumulado_min: horasDecimaisParaMin(ult(lSaldoAc)),
        total_trabalhado_min: horasDecimaisParaMin(ult(lTotal)),
      },
      ajustes,
    },
  };
}

/** Lê um PDF de espelho de ponto (navegador ou Node). */
export async function lerEspelhoPonto(buffer: ArrayBuffer): Promise<EspelhoPontoLido> {
  const { extrairItensPdf } = await import('../extrato/leitorPdf');
  const itens = await extrairItensPdf(buffer);
  return parsearEspelhoPonto(agruparLinhas(itens));
}
