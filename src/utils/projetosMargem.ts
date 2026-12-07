// MT Solar - Gestão Financeira
// Margem, preço mínimo e conferência de notas fiscais dos projetos (Parte 38).
// Funções puras: a tela e o armazenamento só chamam estas funções.

import type { CategoriaCustoProjeto, CustoPrevistoProjeto, ExecucaoProjeto, Lancamento, ModalidadeProjeto, NotaFiscalProjeto, Projeto } from '../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const MARGEM_MINIMA_PADRAO = 20;

export const ROTULO_MODALIDADE: Record<ModalidadeProjeto, string> = {
  venda_direta: 'Venda direta (kit + serviço, NF de venda)',
  financiado: 'Financiado (só o serviço é nosso, NF de serviço)',
  financiado_nf_completa: 'Financiado com NF completa (kit + serviço, pedido do banco)',
};

export const ROTULO_EXECUCAO: Record<ExecucaoProjeto, string> = {
  propria: 'Equipe própria',
  terceirizada: 'Terceirizada',
  mista: 'Própria e terceirizada',
};

export const ROTULO_CATEGORIA_CUSTO: Record<CategoriaCustoProjeto, string> = {
  kit: 'Kit (módulos, inversor, estrutura)',
  material_eletrico: 'Material elétrico (cabos, proteções)',
  mao_obra_propria: 'Mão de obra própria (rateio da equipe)',
  mao_obra_terceirizada: 'Mão de obra terceirizada',
  deslocamento: 'Deslocamento e hospedagem',
  projeto_art: 'Projeto, ART e homologação',
  comissao: 'Comissão',
  outros: 'Outros',
};

export const CATEGORIAS_CUSTO_PROJETO = Object.keys(ROTULO_CATEGORIA_CUSTO) as CategoriaCustoProjeto[];

/** Quanto da venda é receita da MT Solar. Projeto antigo, sem modalidade, usa o valor contratado. */
export function receitaDaEmpresa(p: Pick<Projeto, 'modalidade' | 'valor_contratado' | 'valor_servico'>): number {
  if (p.modalidade === 'financiado') return p.valor_servico && p.valor_servico > 0 ? r2(p.valor_servico) : r2(p.valor_contratado);
  return r2(p.valor_contratado);
}

export interface ParametrosMargem {
  /** Alíquota estimada de imposto sobre a receita, em %. */
  aliquotaImposto: number;
  /** Margem líquida mínima desejada, em %. */
  margemMinima: number;
}

export type SituacaoMargem = 'sem_custos' | 'prejuizo' | 'abaixo_da_meta' | 'ok';

export interface AnaliseProjeto {
  receita: number;
  impostoEstimado: number;
  custoPrevistoExterno: number;
  custoTerceirizadoPrevisto: number;
  custoMaoObraPropria: number;
  custoLancado: number;
  /** Compromissos previstos que ainda não viraram lançamento. */
  faltaLancar: number;
  custoExternoConsiderado: number;
  custoTotalEstimado: number;
  lucroEstimado: number;
  margemEstimada: number;
  /** Lucro antes de ratear a equipe própria (essa já está nos custos fixos). */
  lucroAntesDaEquipe: number;
  margemAntesDaEquipe: number;
  /** Menor preço que paga os custos e os impostos, sem lucro. */
  precoEquilibrio: number;
  /** Menor preço que atinge a margem desejada. */
  precoMinimo: number;
  /** receita - precoMinimo (negativo = faltou). */
  folgaSobreMinimo: number;
  /** Kit informado como custo em projeto financiado: não é custo da MT Solar. */
  kitIgnorado: number;
  situacao: SituacaoMargem;
}

const somaCategoria = (custos: CustoPrevistoProjeto[], cats: CategoriaCustoProjeto[]) =>
  r2(custos.filter((c) => cats.includes(c.categoria)).reduce((s, c) => s + (c.valor || 0), 0));

/** Despesas ligadas ao projeto (pagas ou pendentes, sem canceladas nem transferências). */
export function custoLancadoDoProjeto(lancamentos: Lancamento[], projetoId: string): number {
  return r2(
    lancamentos
      .filter((l) => l.projeto_id === projetoId && l.tipo === 'despesa' && l.status !== 'cancelado' && l.origem !== 'transferencia')
      .reduce((s, l) => s + l.valor, 0)
  );
}

export function analisarProjeto(p: Projeto, lancamentos: Lancamento[], params: ParametrosMargem): AnaliseProjeto {
  const receita = receitaDaEmpresa(p);
  const custos = p.custos_previstos ?? [];
  const financiado = p.modalidade === 'financiado';
  const kitIgnorado = financiado ? somaCategoria(custos, ['kit']) : 0;
  const externosCats = CATEGORIAS_CUSTO_PROJETO.filter((c) => c !== 'mao_obra_propria' && !(financiado && c === 'kit'));
  const custoPrevistoExterno = somaCategoria(custos, externosCats);
  const custoTerceirizadoPrevisto = somaCategoria(custos, ['mao_obra_terceirizada']);
  const custoMaoObraPropria = somaCategoria(custos, ['mao_obra_propria']);
  const custoLancado = custoLancadoDoProjeto(lancamentos, p.id);
  const custoExternoConsiderado = Math.max(custoPrevistoExterno, custoLancado);
  const custoTotalEstimado = r2(custoExternoConsiderado + custoMaoObraPropria);
  const imposto = r2((receita * params.aliquotaImposto) / 100);
  const lucro = r2(receita - imposto - custoTotalEstimado);
  const lucroAntes = r2(receita - imposto - custoExternoConsiderado);
  const aliq = params.aliquotaImposto / 100;
  const meta = params.margemMinima / 100;
  const eq = 1 - aliq > 0 ? r2(custoTotalEstimado / (1 - aliq)) : 0;
  const min = 1 - aliq - meta > 0 ? r2(custoTotalEstimado / (1 - aliq - meta)) : 0;
  const margem = receita > 0 ? r2((lucro / receita) * 100) : 0;
  const margemAntes = receita > 0 ? r2((lucroAntes / receita) * 100) : 0;
  let situacao: SituacaoMargem = 'ok';
  if (custoTotalEstimado <= 0) situacao = 'sem_custos';
  else if (lucro < 0) situacao = 'prejuizo';
  else if (margem < params.margemMinima) situacao = 'abaixo_da_meta';
  return {
    receita,
    impostoEstimado: imposto,
    custoPrevistoExterno,
    custoTerceirizadoPrevisto,
    custoMaoObraPropria,
    custoLancado,
    faltaLancar: r2(Math.max(0, custoPrevistoExterno - custoLancado)),
    custoExternoConsiderado: r2(custoExternoConsiderado),
    custoTotalEstimado,
    lucroEstimado: lucro,
    margemEstimada: margem,
    lucroAntesDaEquipe: lucroAntes,
    margemAntesDaEquipe: margemAntes,
    precoEquilibrio: eq,
    precoMinimo: min,
    folgaSobreMinimo: r2(receita - min),
    kitIgnorado,
    situacao,
  };
}

/** Tipos de nota aceitos para cada modalidade. */
export function tiposNotaEsperados(m: ModalidadeProjeto | undefined): NotaFiscalProjeto['tipo'][] {
  if (m === 'financiado') return ['servico'];
  if (m === 'financiado_nf_completa') return ['mista'];
  return ['produto', 'mista'];
}

export const ROTULO_NOTA_ESPERADA: Record<ModalidadeProjeto, string> = {
  venda_direta: 'nota de venda',
  financiado: 'nota de serviço',
  financiado_nf_completa: 'nota mista (kit + serviço)',
};

export interface Diagnostico {
  nivel: 'erro' | 'aviso' | 'info';
  texto: string;
}

const fmt = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Aponta o que está vago, faltando ou fora do esperado no projeto. */
export function diagnosticarProjeto(p: Projeto, a: AnaliseProjeto, params: ParametrosMargem): Diagnostico[] {
  const d: Diagnostico[] = [];
  const custos = p.custos_previstos ?? [];
  if (!p.modalidade) d.push({ nivel: 'aviso', texto: 'Informe a modalidade (venda direta ou financiado). Sem ela, o app usa o valor contratado inteiro como receita.' });
  if (p.modalidade === 'financiado' && !(p.valor_servico && p.valor_servico > 0)) d.push({ nivel: 'aviso', texto: 'Projeto financiado sem valor do serviço: a receita da empresa está igual ao valor contratado, o que pode incluir o kit.' });
  if (p.modalidade === 'venda_direta' && p.valor_kit && p.valor_servico && Math.abs(p.valor_kit + p.valor_servico - p.valor_contratado) > 0.01) {
    d.push({ nivel: 'aviso', texto: `Kit (${fmt(p.valor_kit)}) + serviço (${fmt(p.valor_servico)}) não fecham com o valor contratado (${fmt(p.valor_contratado)}).` });
  }
  if (a.kitIgnorado > 0) d.push({ nivel: 'info', texto: `O kit (${fmt(a.kitIgnorado)}) não entra como custo: em projeto financiado a distribuidora cobra o kit direto do cliente.` });
  if (!p.execucao) d.push({ nivel: 'aviso', texto: 'Informe se a execução é da equipe própria, terceirizada ou mista.' });
  if (custos.length === 0) d.push({ nivel: 'aviso', texto: 'Nenhum custo previsto: a margem não pode ser calculada. Cadastre kit, material, mão de obra e demais custos.' });
  if ((p.execucao === 'terceirizada' || p.execucao === 'mista') && a.custoTerceirizadoPrevisto <= 0) d.push({ nivel: 'aviso', texto: 'Execução terceirizada sem o valor do terceiro. Informe quanto será pago e a quem.' });
  if (custos.some((c) => c.categoria === 'mao_obra_terceirizada' && !c.terceiro_nome?.trim())) d.push({ nivel: 'aviso', texto: 'Há mão de obra terceirizada sem o nome de quem executa.' });
  if ((p.execucao === 'propria' || p.execucao === 'mista') && a.custoMaoObraPropria <= 0 && custos.length > 0) {
    d.push({ nivel: 'info', texto: 'Mão de obra própria sem rateio: a margem mostrada não considera o custo da equipe, que já está nos custos fixos.' });
  }
  if (a.faltaLancar > 0 && p.status !== 'orcamento') d.push({ nivel: 'info', texto: `Há ${fmt(a.faltaLancar)} de custos previstos ainda sem lançamento ligado ao projeto.` });
  if (a.custoLancado > a.custoPrevistoExterno && a.custoPrevistoExterno > 0) d.push({ nivel: 'aviso', texto: `Os custos lançados (${fmt(a.custoLancado)}) passaram do previsto (${fmt(a.custoPrevistoExterno)}). Atualize a previsão.` });

  if (p.status !== 'orcamento' && p.modalidade) {
    const ativas = (p.notas_fiscais ?? []).filter((n) => !n.cancelada);
    const esperados = tiposNotaEsperados(p.modalidade);
    if (ativas.length === 0) {
      d.push({ nivel: 'aviso', texto: `Nenhuma nota fiscal informada. Para esta modalidade a nota esperada é de ${ROTULO_NOTA_ESPERADA[p.modalidade]}.` });
    } else {
      const fora = ativas.filter((n) => !esperados.includes(n.tipo));
      if (fora.length > 0) d.push({ nivel: 'aviso', texto: `Nota(s) ${fora.map((n) => n.numero).join(', ')} com tipo diferente do esperado (${ROTULO_NOTA_ESPERADA[p.modalidade]}).` });
      const total = r2(ativas.reduce((s, n) => s + n.valor, 0));
      const alvo = p.modalidade === 'financiado' ? receitaDaEmpresa(p) : r2(p.valor_contratado);
      if (alvo > 0 && Math.abs(total - alvo) > 0.01) d.push({ nivel: 'aviso', texto: `Notas somam ${fmt(total)}, mas o esperado para esta modalidade é ${fmt(alvo)}.` });
    }
  }

  if (a.situacao === 'prejuizo') d.push({ nivel: 'erro', texto: `Prejuízo estimado de ${fmt(-a.lucroEstimado)}. O preço mínimo para cobrir os custos e impostos é ${fmt(a.precoEquilibrio)}.` });
  else if (a.situacao === 'abaixo_da_meta') d.push({ nivel: 'aviso', texto: `Margem de ${a.margemEstimada}% abaixo da meta de ${params.margemMinima}%. Para chegar na meta o preço seria ${fmt(a.precoMinimo)}.` });
  return d;
}

export interface ResumoCarteira {
  projetosAnalisados: number;
  receitaTotal: number;
  lucroTotal: number;
  margemMedia: number;
  emPrejuizo: number;
  abaixoDaMeta: number;
  semCustos: number;
  /** (receita - imposto - custos externos) / receita, em %: o que sobra para pagar custos fixos e dar lucro. */
  margemDeContribuicao: number;
  ticketMedio: number;
  /** Faturamento mensal necessário para pagar os custos fixos. 0 se não houver margem de contribuição positiva. */
  faturamentoEquilibrioMensal: number;
  projetosPorMesEquilibrio: number;
}

/** Visão da carteira (projetos que não estão só em orçamento). Usa a margem antes da equipe, porque a folha já está nos custos fixos. */
export function resumirCarteira(analises: { projeto: Projeto; analise: AnaliseProjeto }[], custoFixoMensal: number): ResumoCarteira {
  const ativos = analises.filter((x) => x.projeto.status !== 'orcamento');
  const comCusto = ativos.filter((x) => x.analise.situacao !== 'sem_custos');
  const receita = r2(comCusto.reduce((s, x) => s + x.analise.receita, 0));
  const lucro = r2(comCusto.reduce((s, x) => s + x.analise.lucroEstimado, 0));
  const contribuicao = r2(comCusto.reduce((s, x) => s + x.analise.lucroAntesDaEquipe, 0));
  const margemContrib = receita > 0 ? r2((contribuicao / receita) * 100) : 0;
  const ticket = comCusto.length > 0 ? r2(receita / comCusto.length) : 0;
  const equilibrio = margemContrib > 0 ? r2(custoFixoMensal / (margemContrib / 100)) : 0;
  return {
    projetosAnalisados: comCusto.length,
    receitaTotal: receita,
    lucroTotal: lucro,
    margemMedia: receita > 0 ? r2((lucro / receita) * 100) : 0,
    emPrejuizo: comCusto.filter((x) => x.analise.situacao === 'prejuizo').length,
    abaixoDaMeta: comCusto.filter((x) => x.analise.situacao === 'abaixo_da_meta').length,
    semCustos: ativos.length - comCusto.length,
    margemDeContribuicao: margemContrib,
    ticketMedio: ticket,
    faturamentoEquilibrioMensal: equilibrio,
    projetosPorMesEquilibrio: equilibrio > 0 && ticket > 0 ? r2(equilibrio / ticket) : 0,
  };
}

/** Retorna a mensagem de erro de um custo previsto ou null. */
export function validarCustoPrevisto(c: Pick<CustoPrevistoProjeto, 'categoria' | 'valor' | 'terceiro_nome'>): string | null {
  if (!CATEGORIAS_CUSTO_PROJETO.includes(c.categoria)) return 'Escolha a categoria do custo.';
  if (!(c.valor > 0)) return 'Informe um valor maior que zero.';
  if (c.categoria === 'mao_obra_terceirizada' && !c.terceiro_nome?.trim()) return 'Informe quem executa a mão de obra terceirizada.';
  return null;
}
