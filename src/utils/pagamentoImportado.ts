// MT Solar - Gestão Financeira
// Parte 42: evita pagar duas vezes o que já veio do extrato do banco.
// Quando um pagamento é lançado ou baixado no app, procura o mesmo pagamento já importado do extrato.
// Funções puras: a tela e o armazenamento só chamam estas funções.

import type { Lancamento, TipoLancamento } from '../types';

/** Dias de diferença aceitos entre a data digitada no app e a data do banco. */
export const JANELA_DIAS_PAGAMENTO_IMPORTADO = 20;

/** Dias até os quais, na mesma conta, a correspondência é considerada forte (vem marcada por padrão). */
export const DIAS_CORRESPONDENCIA_FORTE = 3;

const emCentavos = (n: number) => Math.round(n * 100);

function diasEntre(a: string, b: string): number {
  if (!a || !b) return 999;
  const t1 = new Date(`${a}T00:00:00Z`).getTime();
  const t2 = new Date(`${b}T00:00:00Z`).getTime();
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 999;
  return Math.abs(Math.round((t1 - t2) / 86_400_000));
}

const normalizar = (s?: string) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Lançamento que nasceu do extrato e ainda não foi ligado a nenhum pagamento do app.
 * Os lançamentos do app (manual, folha, transferência, ajuste) que já foram conciliados também têm
 * `origem_importacao`, mas mantêm a origem deles, então não contam aqui.
 */
export function ehImportadoSemVinculo(l: Lancamento): boolean {
  if (!l.origem_importacao) return false;
  if (l.status !== 'pago') return false;
  return l.origem === 'importacao' || l.origem === 'extrato';
}

export interface PagamentoParaConferir {
  tipo: TipoLancamento;
  /** Valor que vai sair (ou entrar) de fato, já com juros, multa e desconto. */
  valor: number;
  /** Outros valores aceitos (ex.: valor original do título antes de juros). */
  valoresAlternativos?: number[];
  /** Data do pagamento digitada no app. */
  data: string;
  /** Vencimento do título, se houver (ajuda quando a data de pagamento digitada difere do banco). */
  dataVencimento?: string;
  contaId?: string;
  descricao?: string;
  /** Ids que não devem ser considerados (o próprio lançamento, ou extratos já usados em outro item do mesmo lote). */
  ignorarIds?: string[];
}

export interface CorrespondenciaImportada {
  lancamento: Lancamento;
  diferencaDias: number;
  mesmaConta: boolean;
  /** Mesma conta e até 3 dias de diferença: vem marcada por padrão na tela. */
  forte: boolean;
  motivos: string[];
  pontuacao: number;
}

/** Procura, entre os lançamentos importados, os que parecem ser este mesmo pagamento. Do mais provável para o menos. */
export function buscarPagamentosImportados(
  lancamentos: Lancamento[],
  p: PagamentoParaConferir,
  janelaDias: number = JANELA_DIAS_PAGAMENTO_IMPORTADO
): CorrespondenciaImportada[] {
  const valores = new Set([p.valor, ...(p.valoresAlternativos ?? [])].filter((v) => v > 0).map(emCentavos));
  if (valores.size === 0 || !p.data) return [];
  const ignorar = new Set(p.ignorarIds ?? []);
  const palavras = normalizar(p.descricao).split(' ').filter((x) => x.length >= 4);

  const saida: CorrespondenciaImportada[] = [];
  for (const l of lancamentos) {
    if (ignorar.has(l.id) || l.tipo !== p.tipo || !ehImportadoSemVinculo(l)) continue;
    if (!valores.has(emCentavos(l.valor))) continue;

    const dataBanco = l.data_pagamento || l.data_vencimento;
    const dif = Math.min(diasEntre(dataBanco, p.data), p.dataVencimento ? diasEntre(dataBanco, p.dataVencimento) : 999);
    if (dif > janelaDias) continue;

    const mesmaConta = !!p.contaId && l.conta_id === p.contaId;
    const motivos = ['Mesmo valor'];
    let pontuacao = 50;
    if (dif === 0) { pontuacao += 30; motivos.push('mesma data'); }
    else if (dif <= 1) { pontuacao += 25; motivos.push('1 dia de diferença'); }
    else { pontuacao += Math.max(0, 25 - dif * 3); motivos.push(`${dif} dias de diferença`); }
    if (mesmaConta) { pontuacao += 20; motivos.push('mesma conta'); } else if (p.contaId) motivos.push('conta diferente');

    if (palavras.length > 0) {
      const textoBanco = normalizar(`${l.descricao} ${l.origem_importacao?.contraparte ?? ''} ${l.origem_importacao?.detalhes ?? ''}`);
      const iguais = palavras.filter((x) => textoBanco.includes(x)).length;
      if (iguais >= 1) { pontuacao += 5 + Math.min(iguais, 3) * 3; motivos.push('nome parecido'); }
    }

    saida.push({ lancamento: l, diferencaDias: dif, mesmaConta, forte: mesmaConta && dif <= DIAS_CORRESPONDENCIA_FORTE, motivos, pontuacao });
  }

  return saida.sort((a, b) => b.pontuacao - a.pontuacao || a.diferencaDias - b.diferencaDias || a.lancamento.id.localeCompare(b.lancamento.id));
}

/**
 * Junta o pagamento do app (`p`) com o lançamento vindo do extrato (`i`) em um só.
 * Fica a descrição, a categoria, o projeto e demais dados do app; entram a data, a conta, o valor e os dados do banco.
 * Quem chama apaga o lançamento `i` (senão haveria dois).
 */
export function mesclarPagamentoComImportado(p: Lancamento, i: Lancamento, agora: string = new Date().toISOString()): Lancamento {
  const obsP = (p.observacoes ?? '').trim();
  const obsI = (i.observacoes ?? '').trim();
  const observacoes = !obsI ? obsP : obsP.includes(obsI) ? obsP : obsP ? `${obsP}\n${obsI}` : obsI;
  const diferenca = Math.round((i.valor - p.valor) * 100) / 100;

  const mesclado: Lancamento = {
    ...p,
    status: 'pago',
    data_pagamento: i.data_pagamento || i.data_vencimento,
    conta_id: i.conta_id,
    valor: i.valor,
    observacoes: observacoes || undefined,
    origem_importacao: i.origem_importacao,
    retirada_socio: p.retirada_socio ?? i.retirada_socio,
    ativo_ref: p.ativo_ref ?? i.ativo_ref,
  };
  if (diferenca !== 0) {
    mesclado.valor_original = p.valor_original ?? p.valor;
    if (diferenca > 0) mesclado.juros_multa = Math.round(((p.juros_multa ?? 0) + diferenca) * 100) / 100;
    else mesclado.desconto = Math.round(((p.desconto ?? 0) - diferenca) * 100) / 100;
  }
  if (p.agendamento) mesclado.agendamento = { ...p.agendamento, status: 'confirmado', ultima_verificacao: agora };
  return mesclado;
}

/**
 * Transferência entre contas digitada no app que talvez já esteja no extrato (uma saída na conta de origem
 * ou uma entrada na conta de destino, com o mesmo valor e data próxima). Só serve de aviso.
 */
export function buscarTransferenciasImportadas(
  lancamentos: Lancamento[],
  p: { contaOrigemId: string; contaDestinoId: string; valor: number; data: string },
  janelaDias: number = JANELA_DIAS_PAGAMENTO_IMPORTADO
): CorrespondenciaImportada[] {
  const centavos = emCentavos(p.valor);
  const saida: CorrespondenciaImportada[] = [];
  for (const l of lancamentos) {
    if (!l.origem_importacao || l.status !== 'pago' || emCentavos(l.valor) !== centavos) continue;
    if (l.origem !== 'importacao' && l.origem !== 'extrato' && l.origem !== 'transferencia') continue;
    const ladoCerto = (l.tipo === 'despesa' && l.conta_id === p.contaOrigemId) || (l.tipo === 'receita' && l.conta_id === p.contaDestinoId);
    if (!ladoCerto) continue;
    const dif = diasEntre(l.data_pagamento || l.data_vencimento, p.data);
    if (dif > janelaDias) continue;
    saida.push({
      lancamento: l,
      diferencaDias: dif,
      mesmaConta: true,
      forte: true,
      motivos: ['Mesmo valor', dif === 0 ? 'mesma data' : `${dif} dia(s) de diferença`, l.tipo === 'despesa' ? 'saída na conta de origem' : 'entrada na conta de destino'],
      pontuacao: 100 - dif,
    });
  }
  return saida.sort((a, b) => b.pontuacao - a.pontuacao);
}

export interface DuplicidadeProvavel {
  pagamentoApp: Lancamento;
  importado: CorrespondenciaImportada;
}

/**
 * Pagamentos que já estão duplicados hoje: um lançamento do app, pago e sem ligação com o banco,
 * e um lançamento importado do extrato com o mesmo valor, na mesma conta e até 20 dias de diferença (quem lança com atraso digita outra data).
 * Só entram os pares fortes e sem dúvida (cada lançamento aparece em um único par).
 */
export function acharDuplicidadesProvaveis(lancamentos: Lancamento[]): DuplicidadeProvavel[] {
  const usados = new Set<string>();
  const saida: DuplicidadeProvavel[] = [];
  const doApp = lancamentos
    .filter((l) => l.status === 'pago' && !l.origem_importacao && (l.origem === 'manual' || l.origem === 'folha') && l.valor > 0)
    .sort((a, b) => (a.data_pagamento || a.data_vencimento).localeCompare(b.data_pagamento || b.data_vencimento));
  for (const p of doApp) {
    const achados = buscarPagamentosImportados(lancamentos, {
      tipo: p.tipo,
      valor: p.valor,
      data: p.data_pagamento || p.data_vencimento,
      contaId: p.conta_id,
      descricao: p.descricao,
      ignorarIds: [p.id, ...usados],
    }).filter((c) => c.mesmaConta);
    if (achados.length === 0) continue;
    usados.add(achados[0].lancamento.id);
    saida.push({ pagamentoApp: p, importado: achados[0] });
  }
  return saida;
}
