// MT Solar - Gestão Financeira
// Retiradas dos sócios: pró-labore, distribuição de lucros, adiantamentos e reembolsos (Parte 36).
// Funções puras: a tela e o armazenamento só chamam estas funções.

import type { Funcionario, Lancamento, NaturezaRetirada, RetiradaSocio, SocioEmpresa } from '../types';
import { extrairNomeEMensagemPix } from './extrato/mensagemPix';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const NATUREZAS_RETIRADA: NaturezaRetirada[] = ['prolabore', 'lucros', 'adiantamento_lucros', 'reembolso'];

export const ROTULO_RETIRADA: Record<NaturezaRetirada, string> = {
  prolabore: 'Pró-labore',
  lucros: 'Distribuição de lucros',
  adiantamento_lucros: 'Adiantamento de lucros',
  reembolso: 'Reembolso / devolução ao sócio',
};

/** Categorias criadas para as retiradas (ids fixos, para não duplicar). */
export const CATEGORIA_RETIRADA: Record<NaturezaRetirada, { id: string; nome: string; cor: string }> = {
  prolabore: { id: 'cat-ret-prolabore', nome: 'Pró-labore dos sócios', cor: '#B91C1C' },
  lucros: { id: 'cat-ret-lucros', nome: 'Distribuição de lucros', cor: '#7C3AED' },
  adiantamento_lucros: { id: 'cat-ret-adiantamento', nome: 'Adiantamento de lucros', cor: '#9333EA' },
  reembolso: { id: 'cat-ret-reembolso', nome: 'Reembolso a sócios', cor: '#64748B' },
};

/** Só o pró-labore é despesa da empresa; lucros, adiantamentos e reembolsos ficam fora do resultado (DRE). */
export function retiradaForaDoResultado(l: Pick<Lancamento, 'retirada_socio'>): boolean {
  const n = l.retirada_socio?.natureza;
  return n === 'lucros' || n === 'adiantamento_lucros' || n === 'reembolso';
}

const STOP = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E']);

export function normalizarNome(s: string | undefined | null): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const tokens = (s: string) => normalizarNome(s).split(' ').filter((t) => t && !STOP.has(t));

export interface CasamentoSocio {
  socio: SocioEmpresa;
  /** alta: primeiro nome e mais um sobrenome conferem; baixa: só o primeiro nome (pode ser outra pessoa). */
  confianca: 'alta' | 'baixa';
}

/** Só o primeiro nome vale quando vem como posse: "despesas de marcos", "apartamento do tiago". Sem isso pode ser outra pessoa. */
function primeiroNomeComoPosse(textoNorm: string, primeiro: string): boolean {
  return new RegExp(`\\b(?:DE|DO|DA|PARA|P)\\s+${primeiro}\\b`).test(textoNorm) || /\bPESSOA(?:L|IS)\b/.test(textoNorm);
}

/**
 * Descobre de qual sócio é um nome ou texto livre.
 * Primeiro nome e mais um sobrenome = confiança alta. Só o primeiro nome = confiança baixa, e só se vier como posse
 * ("despesas de marcos") e se o texto não for o nome completo de um funcionário (ex.: Marcos Douglas não é o sócio Marcos Aurélio).
 */
export function casarSocio(texto: string, socios: SocioEmpresa[], funcionarios: Funcionario[] = []): CasamentoSocio | null {
  const t = new Set(tokens(texto));
  if (t.size === 0) return null;
  const textoNorm = normalizarNome(texto);
  let melhor: CasamentoSocio | null = null;
  for (const socio of socios) {
    const st = tokens(socio.nome);
    if (st.length === 0 || !t.has(st[0])) continue;
    const outros = st.slice(1).some((x) => t.has(x));
    if (!outros) {
      // Pode ser um funcionário com o mesmo primeiro nome (não é sócio).
      const ehFuncionario = funcionarios.some((f) => {
        if (f.tipo_contrato === 'prolabore') return false;
        const ft = tokens(f.nome);
        return ft.length > 1 && ft[0] === st[0] && ft.slice(1).some((x) => t.has(x) && !st.includes(x));
      });
      if (ehFuncionario) continue;
      if (!primeiroNomeComoPosse(textoNorm, st[0])) continue;
    }
    const c: CasamentoSocio = { socio, confianca: outros ? 'alta' : 'baixa' };
    if (!melhor || (c.confianca === 'alta' && melhor.confianca === 'baixa')) melhor = c;
  }
  return melhor;
}

export interface ValoresRetirada {
  prolabore: number;
  lucros: number;
  adiantamento_lucros: number;
  reembolso: number;
  total: number;
}

const zerado = (): ValoresRetirada => ({ prolabore: 0, lucros: 0, adiantamento_lucros: 0, reembolso: 0, total: 0 });
const somar = (a: ValoresRetirada, n: NaturezaRetirada, v: number) => {
  a[n] = r2(a[n] + v);
  a.total = r2(a.total + v);
};

export interface ResumoSocio {
  nome: string;
  participacao: number;
  meses: ValoresRetirada[];
  totais: ValoresRetirada;
  quantidade: number;
  /** Quanto das retiradas sem deliberação registrada: base para o alerta de distribuição fora da participação. */
  lucrosSemDeliberacao: number;
}

export interface DesproporcaoLucros {
  socio: string;
  esperadoPercentual: number;
  realPercentual: number;
  /** Diferença em R$ entre o recebido e o proporcional. Positivo = recebeu a mais. */
  diferenca: number;
  /** Alguma das retiradas de lucros dele tem deliberação registrada. */
  comDeliberacao: boolean;
}

export interface ResumoRetiradas {
  ano: number;
  socios: ResumoSocio[];
  total: ValoresRetirada;
  lucrosDistribuidos: number;
  desproporcao: DesproporcaoLucros[];
  /** Retiradas pagas sem sócio identificado (nome que não casou com nenhum sócio). */
  semSocio: number;
}

/** Natureza e sócio de um lançamento pago: retirada marcada à mão ou pró-labore pago pela folha. */
export function identificarRetirada(
  l: Lancamento,
  socios: SocioEmpresa[],
  funcionarios: Funcionario[]
): { socio: SocioEmpresa | null; nome: string; natureza: NaturezaRetirada; deliberacao?: string } | null {
  if (l.tipo !== 'despesa' || l.status !== 'pago' || l.origem === 'transferencia') return null;
  if (l.retirada_socio) {
    const c = casarSocio(l.retirada_socio.socio_nome, socios);
    return { socio: c?.socio ?? null, nome: l.retirada_socio.socio_nome, natureza: l.retirada_socio.natureza, deliberacao: l.retirada_socio.deliberacao };
  }
  if (l.funcionario_id) {
    const f = funcionarios.find((x) => x.id === l.funcionario_id);
    if (f && f.tipo_contrato === 'prolabore') {
      const c = casarSocio(f.nome, socios);
      return { socio: c?.socio ?? null, nome: f.nome, natureza: 'prolabore' };
    }
  }
  return null;
}

/** Consolida as retiradas pagas do ano por sócio e mês (data de pagamento). */
export function resumirRetiradas(lancamentos: Lancamento[], socios: SocioEmpresa[], funcionarios: Funcionario[], ano: number): ResumoRetiradas {
  const mapa = new Map<string, ResumoSocio>();
  for (const s of socios) {
    mapa.set(s.nome, {
      nome: s.nome,
      participacao: s.participacao_percentual,
      meses: Array.from({ length: 12 }, zerado),
      totais: zerado(),
      quantidade: 0,
      lucrosSemDeliberacao: 0,
    });
  }
  const total = zerado();
  let semSocio = 0;
  const comDelib = new Set<string>();

  for (const l of lancamentos) {
    const id = identificarRetirada(l, socios, funcionarios);
    if (!id) continue;
    const data = l.data_pagamento || l.data_vencimento;
    if (!data.startsWith(`${ano}-`)) continue;
    const mes = Number(data.slice(5, 7)) - 1;
    if (!id.socio) {
      semSocio += 1;
      continue;
    }
    const r = mapa.get(id.socio.nome)!;
    somar(r.meses[mes], id.natureza, l.valor);
    somar(r.totais, id.natureza, l.valor);
    somar(total, id.natureza, l.valor);
    r.quantidade += 1;
    if (id.natureza === 'lucros' || id.natureza === 'adiantamento_lucros') {
      if (id.deliberacao?.trim()) comDelib.add(id.socio.nome);
      else r.lucrosSemDeliberacao = r2(r.lucrosSemDeliberacao + l.valor);
    }
  }

  const lista = [...mapa.values()];
  const lucrosDistribuidos = r2(lista.reduce((a, s) => a + s.totais.lucros + s.totais.adiantamento_lucros, 0));
  const desproporcao: DesproporcaoLucros[] = [];
  if (lucrosDistribuidos > 0) {
    const somaPart = lista.reduce((a, s) => a + s.participacao, 0) || 100;
    for (const s of lista) {
      const recebido = r2(s.totais.lucros + s.totais.adiantamento_lucros);
      const esperado = (s.participacao / somaPart) * 100;
      const real = (recebido / lucrosDistribuidos) * 100;
      if (Math.abs(real - esperado) > 0.5) {
        desproporcao.push({
          socio: s.nome,
          esperadoPercentual: r2(esperado),
          realPercentual: r2(real),
          diferenca: r2(recebido - (lucrosDistribuidos * esperado) / 100),
          comDeliberacao: comDelib.has(s.nome),
        });
      }
    }
  }
  return { ano, socios: lista, total, lucrosDistribuidos, desproporcao, semSocio };
}

export interface AlertaLucros {
  excede: boolean;
  /** Quanto os lucros distribuídos passam do resultado apurado (0 se não passam). */
  excedente: number;
}

/**
 * Compara o que foi distribuído como lucro com o resultado apurado no período.
 * O resultado é uma estimativa de caixa: a isenção real depende da escrituração do contador.
 */
export function compararLucrosComResultado(lucrosDistribuidos: number, resultadoApurado: number): AlertaLucros {
  const disponivel = Math.max(0, resultadoApurado);
  const excedente = r2(Math.max(0, lucrosDistribuidos - disponivel));
  return { excede: excedente > 0.005, excedente };
}

/**
 * O que a descrição diz sobre um pagamento a sócio (Parte 41):
 * - retirada: a descrição fala de pró-labore, lucros, adiantamento, retirada, despesa pessoal, reembolso etc.;
 * - outro_motivo: a descrição fala de outra coisa (ex.: "pagamento do cartao", "despesas do interior");
 * - sem_descricao: não há descrição útil (só o nome do sócio, ou só "despesas"/"pagamento"); precisa ser conferido.
 */
export type MotivoRepasse = 'retirada' | 'outro_motivo' | 'sem_descricao';

export interface CandidatoRetirada {
  lancamento: Lancamento;
  socio: SocioEmpresa;
  confianca: 'alta' | 'baixa';
  sugestao?: NaturezaRetirada;
  motivo: MotivoRepasse;
  /** O que sobrou da descrição depois de tirar o nome do sócio e palavras sem significado (para mostrar na tela). */
  descricaoLida: string;
}

const textoDoLancamento = (l: Lancamento) =>
  [l.descricao, l.observacoes, l.origem_importacao?.contraparte, l.origem_importacao?.descricao_original, l.origem_importacao?.detalhes].filter(Boolean).join(' ');

const RE_RETIRADA = /\b(?:PRO ?LABORE|LUCROS?|ADIANT\w*|RETIRADAS?|DISTRIBUI\w*|DIVIDENDOS?|PESSOA(?:L|IS)|REEMBOLSO|DEVOLU\w*|SALARIO)\b/;

/** Palavras que não dizem o motivo do pagamento. */
const RUIDO = new Set([
  'PIX', 'ENVIADO', 'ENVIADA', 'RECEBIDO', 'RECEBIDA', 'TRANSFERENCIA', 'TRANSF', 'TED', 'DOC', 'PAGAMENTO', 'PAGAMENTOS', 'PAG', 'PGTO',
  'PARA', 'DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'A', 'O', 'EM', 'NO', 'NA', 'REFERENTE', 'REF', 'DESPESA', 'DESPESAS', 'VALOR', 'SOCIO', 'EMIT', 'OUTRA', 'IF',
  // Rótulos do banco (Santander/Sicoob) que vêm na frente da descrição
  'TITULO', 'TIT', 'COMPE', 'EFETI', 'DEB', 'DEBITO', 'CREDITO', 'CONV',
]);

/** Texto digitado pelo usuário: mensagem do Pix (Sicoob) ou, na falta dela, a descrição do lançamento. */
function textoDeDescricao(l: Lancamento): string {
  const det = l.origem_importacao?.detalhes ?? /Detalhes do banco:\s*([^•]+)/.exec(l.observacoes ?? '')?.[1]?.trim();
  if (det) {
    const pix = extrairNomeEMensagemPix(det);
    if (pix.nome !== undefined) return pix.mensagem ?? '';
  }
  // Lançamento importado: observações só têm dados técnicos do banco, não servem como descrição.
  const importado = !!l.origem_importacao || l.origem === 'extrato' || l.origem === 'importacao';
  return importado ? l.descricao ?? '' : [l.descricao, l.observacoes].filter(Boolean).join(' ');
}

/** Lê a descrição de um pagamento a sócio e diz se é retirada, outro motivo ou sem descrição. */
export function classificarMotivoRepasse(l: Lancamento, socios: SocioEmpresa[]): { motivo: MotivoRepasse; descricaoLida: string; sugestao?: NaturezaRetirada } {
  const norm = normalizarNome(textoDeDescricao(l));
  const tokensNome = socios.flatMap((s) => tokens(s.nome));
  // Nome do sócio (inclusive cortado pelo banco, como "PEREIRA D") não é descrição.
  const restantes = norm
    .split(' ')
    .filter((t) => t && !RUIDO.has(t) && t.length > 1 && !tokensNome.some((n) => n.startsWith(t)));
  const descricaoLida = restantes.join(' ').toLowerCase();
  if (RE_RETIRADA.test(norm)) {
    const sugestao: NaturezaRetirada | undefined = /PRO ?LABORE|SALARIO/.test(norm)
      ? 'prolabore'
      : /ADIANT/.test(norm)
        ? 'adiantamento_lucros'
        : /LUCRO|DISTRIBUI|DIVIDENDO/.test(norm)
          ? 'lucros'
          : /REEMBOLSO|DEVOLU/.test(norm)
            ? 'reembolso'
            : undefined;
    return { motivo: 'retirada', descricaoLida: descricaoLida || norm.toLowerCase(), sugestao };
  }
  if (restantes.length === 0) return { motivo: 'sem_descricao', descricaoLida: '' };
  return { motivo: 'outro_motivo', descricaoLida };
}

/**
 * Despesas pagas que têm o nome de um sócio, ainda não marcadas como retirada. Cada uma vem com o motivo lido da descrição:
 * a tela mostra as que "parecem retirada", separa as "sem descrição" para conferência e esconde as de "outro motivo".
 * Lançamentos que o usuário já disse que não são retirada (retirada_descartada) ficam de fora.
 */
export function sugerirRetiradas(lancamentos: Lancamento[], socios: SocioEmpresa[], funcionarios: Funcionario[]): CandidatoRetirada[] {
  const saida: CandidatoRetirada[] = [];
  for (const l of lancamentos) {
    if (l.tipo !== 'despesa' || l.status !== 'pago' || l.origem === 'transferencia' || l.origem === 'folha') continue;
    if (l.retirada_descartada) continue;
    if (identificarRetirada(l, socios, funcionarios)) continue;
    const c = casarSocio(textoDoLancamento(l), socios, funcionarios);
    if (!c) continue;
    const { motivo, descricaoLida, sugestao } = classificarMotivoRepasse(l, socios);
    saida.push({ lancamento: l, socio: c.socio, confianca: c.confianca, sugestao, motivo, descricaoLida });
  }
  const peso = (m: MotivoRepasse) => (m === 'retirada' ? 0 : m === 'sem_descricao' ? 1 : 2);
  return saida.sort((a, b) => {
    if (a.motivo !== b.motivo) return peso(a.motivo) - peso(b.motivo);
    if (a.confianca !== b.confianca) return a.confianca === 'alta' ? -1 : 1;
    return (b.lancamento.data_pagamento || '').localeCompare(a.lancamento.data_pagamento || '');
  });
}

/** Pró-labore (bruto) que o sócio tem cadastrado em Funcionários, ou null se não houver. */
export function prolaboreCadastrado(socioNome: string, socios: SocioEmpresa[], funcionarios: Funcionario[]): number | null {
  const socio = socios.find((x) => x.nome === socioNome);
  if (!socio) return null;
  for (const f of funcionarios) {
    if (f.tipo_contrato !== 'prolabore') continue;
    const c = casarSocio(f.nome, [socio]);
    if (c?.confianca === 'alta' && f.salario_base > 0) return r2(f.salario_base);
  }
  return null;
}

export interface ParamsRetirada {
  socioNome: string;
  natureza: NaturezaRetirada | '';
  valor: number;
  data: string;
  contaId: string;
}

/** Retorna a mensagem de erro ou null. */
export function validarRetirada(p: ParamsRetirada, socios: SocioEmpresa[]): string | null {
  if (!p.socioNome || !socios.some((s) => s.nome === p.socioNome)) return 'Escolha o sócio.';
  if (!p.natureza || !NATUREZAS_RETIRADA.includes(p.natureza)) return 'Escolha o tipo da retirada.';
  if (!(p.valor > 0)) return 'Informe um valor maior que zero.';
  if (!p.data) return 'Informe a data.';
  if (!p.contaId) return 'Escolha a conta de onde saiu o dinheiro.';
  return null;
}

export function montarRetirada(natureza: NaturezaRetirada, socioNome: string, deliberacao?: string): RetiradaSocio {
  return { socio_nome: socioNome, natureza, ...(deliberacao?.trim() ? { deliberacao: deliberacao.trim() } : {}) };
}

export interface ParamsLancamentoRetirada extends ParamsRetirada {
  natureza: NaturezaRetirada;
  pago: boolean;
  formaPagamento: Lancamento['forma_pagamento'];
  deliberacao?: string;
  observacoes?: string;
  idUnico?: string;
}

/** Monta a despesa que representa a retirada, já com a categoria própria. */
export function montarLancamentoRetirada(p: ParamsLancamentoRetirada): Lancamento {
  return {
    id: p.idUnico || `ret-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo: 'despesa',
    descricao: `${ROTULO_RETIRADA[p.natureza]} – ${p.socioNome}`,
    valor: r2(p.valor),
    data_vencimento: p.data,
    data_pagamento: p.pago ? p.data : null,
    status: p.pago ? 'pago' : 'pendente',
    conta_id: p.contaId,
    categoria_id: CATEGORIA_RETIRADA[p.natureza].id,
    forma_pagamento: p.formaPagamento,
    recorrencia: 'nenhuma',
    origem: 'manual',
    observacoes: p.observacoes,
    retirada_socio: montarRetirada(p.natureza, p.socioNome, p.deliberacao),
    competencia: p.data.slice(0, 7),
    criado_em: new Date().toISOString(),
  } as Lancamento;
}

/** Texto do informe anual de um sócio (para imprimir ou mandar ao contador). */
export function montarInformeSocio(resumo: ResumoSocio, ano: number, empresa: { razaoSocial: string; cnpj: string }): string[] {
  const m = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const linhas = [
    `${empresa.razaoSocial} • CNPJ ${empresa.cnpj}`,
    `Informe de retiradas de ${ano}: ${resumo.nome} (${resumo.participacao}% do capital)`,
    `Pró-labore pago: ${m(resumo.totais.prolabore)}`,
    `Distribuição de lucros: ${m(resumo.totais.lucros)}`,
    `Adiantamento de lucros: ${m(resumo.totais.adiantamento_lucros)}`,
    `Reembolsos e devoluções: ${m(resumo.totais.reembolso)}`,
    `Total retirado: ${m(resumo.totais.total)}`,
  ];
  return linhas;
}
