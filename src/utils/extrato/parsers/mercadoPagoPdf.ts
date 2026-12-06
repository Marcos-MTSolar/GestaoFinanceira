// MT Solar - Gestão Financeira
// Parser de extrato PDF do Mercado Pago (Parte 28)
//
// Layout esperado ("EXTRATO DE CONTA"): colunas Data (dd-mm-aaaa), Descrição (pode ter várias linhas),
// ID da operação, Valor e Saldo. Valores negativos são saídas. Função PURA: não executa pdfjs.

import {
  ExtratoLido,
  ItemPdf,
  TransacaoExtrato,
  arredondar2Casas,
  normalizarDescricao,
  ErroBancoNaoSuportado,
} from '../tipos';
import { extrairPrefixoDescricao } from '../assinatura';

export const CODIGO_MERCADO_PAGO = '323';

const ROTULOS_TABELA = new Set(['Data', 'Descrição', 'ID da operação', 'Valor', 'Saldo']);
const RE_DATA = /^(\d{2})-(\d{2})-(\d{4})$/;
const RE_VALOR = /^R\$\s*(-)?\s*([\d.]+),(\d{2})$/;
const RE_PERIODO = /De\s+(\d{2})-(\d{2})-(\d{4})\s+al\s+(\d{2})-(\d{2})-(\d{4})/i;

function paraNumero(texto: string): number | null {
  const m = texto.trim().match(RE_VALOR);
  if (!m) return null;
  const abs = Number(m[2].replace(/\./g, '') + '.' + m[3]);
  return arredondar2Casas(m[1] ? -abs : abs);
}

function iso(dd: string, mm: string, aaaa: string): string {
  return `${aaaa}-${mm}-${dd}`;
}

/** Detecta o layout do extrato Mercado Pago pelo conteúdo (usado em bancos.ts). */
export function pareceExtratoMercadoPago(itens: ItemPdf[]): boolean {
  const texto = itens.slice(0, 80).map(i => i.texto.toUpperCase()).join(' ');
  return texto.includes('MERCADO PAGO') && texto.includes('EXTRATO DE CONTA') && texto.includes('DETALHE DOS MOVIMENTOS');
}

/** Valor do item imediatamente à direita de um rótulo, na mesma linha. */
function valorAoLado(itens: ItemPdf[], rotulo: ItemPdf): string | undefined {
  const candidatos = itens
    .filter(i => i.pagina === rotulo.pagina && Math.abs(i.y - rotulo.y) < 2.5 && i !== rotulo && i.x >= rotulo.xFim - 1)
    .sort((a, b) => a.x - b.x);
  return candidatos[0]?.texto;
}

export function parsearMercadoPagoPdf(itens: ItemPdf[]): ExtratoLido {
  if (!itens || itens.length === 0) {
    throw new ErroBancoNaoSuportado('Extrato Mercado Pago vazio: nenhum item de texto encontrado.');
  }
  const avisos: string[] = [];
  const achar = (t: string) => itens.find(i => i.texto.trim().toLowerCase() === t.toLowerCase());

  // ─── Cabeçalho ───────────────────────────────────────────────────────────
  const itemPeriodo = itens.find(i => RE_PERIODO.test(i.texto));
  const mP = itemPeriodo?.texto.match(RE_PERIODO);
  if (!mP) throw new ErroBancoNaoSuportado('Extrato Mercado Pago: período não encontrado (esperado "De dd-mm-aaaa al dd-mm-aaaa").');
  const periodo = { inicio: iso(mP[1], mP[2], mP[3]), fim: iso(mP[4], mP[5], mP[6]) };

  const rotCnpj = achar('CPF/CNPJ:');
  const rotAg = achar('Agência:');
  const rotConta = achar('Conta:');
  const cnpjTitular = rotCnpj ? valorAoLado(itens, rotCnpj)?.replace(/\D/g, '') : undefined;
  const agencia = rotAg ? valorAoLado(itens, rotAg) : undefined;
  const conta = rotConta ? valorAoLado(itens, rotConta)?.replace(/\D/g, '') : undefined;

  const rotTitulo = achar('EXTRATO DE CONTA');
  const yTitulo = rotTitulo?.y ?? 0;
  const yCnpj = rotCnpj?.y ?? yTitulo + 40;
  const titular = itens
    .filter(i => i.pagina === (rotTitulo?.pagina ?? 1) && i.y > yTitulo + 2 && i.y < yCnpj - 2)
    .sort((a, b) => a.y - b.y)
    .map(i => i.texto.trim())
    .join(' ') || undefined;

  const rotSaldoIni = achar('Saldo inicial:');
  const rotSaldoFim = achar('Saldo final:');
  const saldoInicial = rotSaldoIni ? paraNumero(valorAoLado(itens, rotSaldoIni) || '') : null;
  const saldoFinalValor = rotSaldoFim ? paraNumero(valorAoLado(itens, rotSaldoFim) || '') : null;

  // ─── Colunas (pelos cabeçalhos da tabela) ────────────────────────────────
  const hDesc = achar('Descrição');
  const hId = achar('ID da operação');
  const hValor = achar('Valor');
  const hSaldo = achar('Saldo');
  if (!hDesc || !hId || !hValor || !hSaldo) {
    throw new ErroBancoNaoSuportado('Extrato Mercado Pago: cabeçalho da tabela de movimentos não encontrado.');
  }
  const xDesc = hDesc.x - 3;
  const xId = hId.x - 3;
  const dentroDe = (i: ItemPdf, xFimAlvo: number) => Math.abs(i.xFim - xFimAlvo) <= 14;

  // ─── Linhas: cada data na primeira coluna ancora uma transação ───────────
  const ancoras = itens.filter(i => i.x < xDesc - 5 && RE_DATA.test(i.texto.trim()));
  if (ancoras.length === 0) avisos.push('Nenhuma movimentação encontrada no extrato Mercado Pago.');

  const brutos = ancoras.map((a, idx) => {
    const mesmaPagina = itens.filter(i => i.pagina === a.pagina);
    const outrasAncoras = ancoras.filter(o => o.pagina === a.pagina);
    const proxima = (i: ItemPdf) =>
      outrasAncoras.reduce((melhor, o) => (Math.abs(o.y - i.y) < Math.abs(melhor.y - i.y) ? o : melhor), outrasAncoras[0]);

    const descItens = mesmaPagina
      .filter(i => i.x >= xDesc && i.x < xId && i.y > yDescMin(hDesc, a) && proxima(i) === a && !ROTULOS_TABELA.has(i.texto.trim()))
      .sort((p, q) => p.y - q.y);
    const linhaItens = mesmaPagina.filter(i => Math.abs(i.y - a.y) < 3.5);
    const idItem = linhaItens.find(i => i.x >= xId && i.x < hValor.x - 40 && /^\d+$/.test(i.texto.trim()));
    const valorItem = linhaItens.find(i => dentroDe(i, hValor.xFim) && RE_VALOR.test(i.texto.trim()));
    const saldoItem = linhaItens.find(i => dentroDe(i, hSaldo.xFim) && RE_VALOR.test(i.texto.trim()));
    const m = a.texto.trim().match(RE_DATA)!;
    return {
      idx,
      data: iso(m[1], m[2], m[3]),
      descricao: descItens.map(i => i.texto.trim()).join(' ').replace(/\s+/g, ' ').trim(),
      id: idItem?.texto.trim(),
      valor: valorItem ? paraNumero(valorItem.texto) : null,
      saldo: saldoItem ? paraNumero(saldoItem.texto) : null,
      linha: idx + 1,
    };
  });

  // ─── Conferência de saldo corrido ────────────────────────────────────────
  let acumulado = saldoInicial ?? null;
  for (const b of brutos) {
    if (b.valor === null) {
      throw new ErroBancoNaoSuportado(`Extrato Mercado Pago: valor não encontrado na linha ${b.linha} (${b.data}).`);
    }
    if (acumulado !== null) {
      acumulado = arredondar2Casas(acumulado + b.valor);
      if (b.saldo !== null && Math.abs(acumulado - b.saldo) > 0.005) {
        throw new ErroBancoNaoSuportado(
          `Extrato Mercado Pago: divergência de saldo na linha ${b.linha} (${b.data}): extrato ${b.saldo.toFixed(2)}, calculado ${acumulado.toFixed(2)}.`
        );
      }
    }
  }
  if (saldoFinalValor !== null && acumulado !== null && Math.abs(acumulado - saldoFinalValor) > 0.005) {
    throw new ErroBancoNaoSuportado(
      `Extrato Mercado Pago: saldo final ${saldoFinalValor.toFixed(2)} difere do calculado ${acumulado.toFixed(2)}.`
    );
  }
  if (saldoInicial === null) avisos.push('Saldo inicial não encontrado: conferência de saldo corrido não realizada.');

  // ─── Transações ──────────────────────────────────────────────────────────
  const titularNorm = normalizarDescricao(titular || '');
  const ordemMap = new Map<string, number>();
  const transacoes: TransacaoExtrato[] = brutos.map(b => {
    const valor = b.valor as number;
    const tipo = valor < 0 ? 'debito' : 'credito';
    const abs = Math.abs(valor);
    const descNorm = normalizarDescricao(b.descricao);
    const chave = `${b.data}_${tipo}_${abs.toFixed(2)}_${extrairPrefixoDescricao(descNorm)}`;
    const ordem = ordemMap.get(chave) ?? 0;
    ordemMap.set(chave, ordem + 1);

    const mPix = b.descricao.match(/^Pix\s+(recebido|enviado)\s*(.*)$/i);
    const contraparteNome = mPix?.[2]?.trim() || undefined;
    const contraNorm = normalizarDescricao(contraparteNome || '');
    const ehPropria = !!contraNorm && (
      (!!titularNorm && (contraNorm.startsWith(titularNorm.slice(0, 20)) || titularNorm.startsWith(contraNorm.slice(0, 20)))) ||
      contraNorm.includes('MT SOLAR ENERGIA')
    );

    return {
      idTemporario: `mp_${b.data}_L${b.linha}_${ordem}`,
      fitid: b.id,
      data: b.data,
      valor: abs,
      tipo,
      descricaoOriginal: b.descricao,
      descricaoNormalizada: descNorm,
      contraparte: contraparteNome,
      documento: b.id,
      ordemNoDia: ordem,
      linhaOrigem: b.linha,
      tipoOperacaoBanco: mPix ? (mPix[1].toLowerCase() === 'recebido' ? 'pix_recebido' : 'pix_emitido') : 'outro',
      contraparteNome,
      ehPropriaEmpresa: ehPropria,
    } as TransacaoExtrato;
  });

  return {
    formato: 'pdf',
    bancoCodigo: CODIGO_MERCADO_PAGO,
    bancoNome: 'Mercado Pago',
    agencia,
    conta,
    acctIdBruto: conta,
    titular,
    cnpjTitular,
    periodo,
    saldoFinal: saldoFinalValor !== null ? { valor: saldoFinalValor, data: periodo.fim } : undefined,
    transacoes,
    avisos,
  };
}

/** Limite superior da região de dados da tabela: abaixo do cabeçalho da coluna (na mesma página da âncora). */
function yDescMin(hDesc: ItemPdf, ancora: ItemPdf): number {
  return ancora.pagina === hDesc.pagina ? hDesc.y + 2 : -Infinity;
}
