// Caixa de entrada "Vendas do MTSolar" (Parte 1).
// O app MTSolar grava eventos na coleção `vendas_mtsolar` (conta de serviço, só no servidor deles).
// Aqui o administrador vê e confirma. Nada é criado no financeiro sem a confirmação.
import {
  collection, doc, onSnapshot, setDoc, updateDoc, query, orderBy,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { dbService } from './storage';
import type { Contato, Lancamento, Projeto, Funcionario } from '../types';

export const COLECAO_VENDAS_MTSOLAR = 'vendas_mtsolar';

export type StatusCaixa = 'pendente' | 'confirmada' | 'ignorada';
export type FormaPagamentoMtsolar = 'financiamento' | 'cartao' | 'avista';

export interface VendaMtsolar {
  /** id do documento: `${project_id}-v${versao}` (reenvio do mesmo evento nunca duplica) */
  id: string;
  schema: number;
  tipo: 'venda_aprovada' | 'venda_cancelada';
  project_id: number | string;
  versao: number;
  status_caixa: StatusCaixa;
  criado_em: string;
  teste?: boolean;
  cliente: { nome: string; cpf_cnpj?: string; telefone?: string; email?: string };
  vendedor?: { id?: number | string; nome?: string; email?: string };
  valor_total: number;
  kit_fornecedor?: string | null;
  forma_pagamento: FormaPagamentoMtsolar;
  /** Mesmos campos do MTSolar: banco, banco_maquineta, parcelas_qtd, valor_parcela, modo, boleto_tipo, valor_total */
  pagamento?: Record<string, any>;
  carencia_dias?: number;
  nf_solicitada?: boolean | null;
  indicacao?: { ativa: boolean; nome_amigo?: string | null };
  /**
   * Comissão congelada pelo MTSolar no momento da aprovação (Parte 3 do MTSolar preenche):
   * { valor_vendedor, valor_amigo, percentual_vendedor, percentual_amigo, meta_batida_antes, premio_meta }.
   * O vendedor recebe valor_vendedor + valor_amigo e repassa o valor_amigo ao amigo que indicou.
   */
  comissao?: Record<string, any> | null;
  // Controle do financeiro
  projeto_id?: string;
  contato_id?: string;
  confirmada_em?: string;
  confirmada_por?: string;
  /** Avisos para o administrador (ex.: comissão já paga que deve ser descontada da próxima). */
  avisos_cancelamento?: string[];
}

export const ROTULO_FORMA: Record<FormaPagamentoMtsolar, string> = {
  financiamento: 'Financiamento',
  cartao: 'Cartão',
  avista: 'À vista',
};

/** Descrição curta do pagamento, só para exibir na tela. */
export function descreverPagamento(v: Pick<VendaMtsolar, 'forma_pagamento' | 'pagamento' | 'carencia_dias'>): string {
  const p = v.pagamento || {};
  const parc = p.parcelas_qtd && p.valor_parcela ? `${p.parcelas_qtd}x de R$ ${Number(p.valor_parcela).toFixed(2).replace('.', ',')}` : '';
  if (v.forma_pagamento === 'financiamento') {
    return ['Financiamento', p.banco, parc, v.carencia_dias ? `carência ${v.carencia_dias} dias` : ''].filter(Boolean).join(' · ');
  }
  if (v.forma_pagamento === 'cartao') {
    return ['Cartão', p.banco_maquineta ? `maquineta ${p.banco_maquineta}` : '', parc].filter(Boolean).join(' · ');
  }
  const modo = p.modo === 'uma_vez' ? 'de uma vez' : p.modo === 'parcelado' ? 'parcelado' : p.modo === 'boleto' ? 'boleto' : '';
  return ['À vista', modo, parc].filter(Boolean).join(' · ');
}

const apenasDigitos = (s?: string | null) => String(s || '').replace(/\D/g, '');

/** Ids determinísticos: confirmar duas vezes a mesma venda atualiza o mesmo projeto/contato. */
export function idProjetoDaVenda(projectId: number | string) { return `proj-mtsolar-${projectId}`; }
export function idContatoDaVenda(projectId: number | string) { return `contato-mtsolar-${projectId}`; }

/** Procura um contato já cadastrado pelo CPF/CNPJ (só dígitos). */
export function acharContatoPorDocumento(contatos: Contato[], cpfCnpj?: string | null): Contato | undefined {
  const d = apenasDigitos(cpfCnpj);
  if (d.length !== 11 && d.length !== 14) return undefined;
  return contatos.find((c) => apenasDigitos(c.cpf_cnpj) === d);
}

const r2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Valor que a MT Solar realmente recebe. Em financiamento é a NF de serviço; nos demais é o total. */
export function valorAReceber(v: Pick<VendaMtsolar, 'forma_pagamento' | 'pagamento' | 'valor_total'>): number {
  const total = Number(v.valor_total) || 0;
  if (v.forma_pagamento === 'financiamento') {
    const nf = Number(v.pagamento?.valor_nf_servico) || 0;
    return nf > 0 ? r2(Math.min(nf, total || nf)) : 0;
  }
  return r2(total);
}

/** Monta o Projeto a partir da venda. Financiamento: o kit é pago pelo banco direto ao fornecedor; a receita da empresa é só o serviço. */
export function montarProjetoDaVenda(v: VendaMtsolar, hojeISO: string): Projeto {
  const nomeCliente = v.cliente?.nome || 'Cliente';
  const total = r2(Number(v.valor_total) || 0);
  const base: Projeto = {
    id: idProjetoDaVenda(v.project_id),
    nome: `Venda MTSolar · ${nomeCliente}`,
    cliente: nomeCliente,
    valor_contratado: total,
    status: 'em_andamento',
    data_inicio: hojeISO,
    data_previsao_fim: '',
  };
  if (v.forma_pagamento === 'financiamento') {
    const servico = valorAReceber(v);
    return { ...base, modalidade: 'financiado', valor_servico: servico, valor_kit: r2(Math.max(total - servico, 0)) };
  }
  return { ...base, modalidade: 'venda_direta' };
}

/** Soma meses a uma data YYYY-MM-DD, mantendo o dia (ou o último dia do mês, se não existir). */
export function somarMesesISO(iso: string, meses: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const total = (m - 1) + meses;
  const ano = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return `${ano}-${String(mes + 1).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

export interface OpcoesLancamentosVenda {
  hojeISO: string;
  contaId: string;
  contatoId: string;
  funcionarioId?: string;
  /** categorias: ids existentes no app */
  categoriaReceitaVenda: string;
  categoriaReceitaServico: string;
  categoriaComissao: string;
}

/**
 * Lançamentos que a confirmação cria (todos pendentes; ids determinísticos, então confirmar de novo sobrescreve os mesmos).
 * Receita: financiamento = 1 recebimento do valor da NF de serviço; cartão = 1 recebimento do valor total (o parcelamento é entre
 * o cliente e a operadora); à vista parcelado/boleto = parcelas mensais; à vista de uma vez e boleto total = 1 recebimento. Comissão: despesa única (vendedor + repasse do amigo).
 */
export function montarLancamentosDaVenda(v: VendaMtsolar, o: OpcoesLancamentosVenda): Lancamento[] {
  const out: Lancamento[] = [];
  const projetoId = idProjetoDaVenda(v.project_id);
  const cliente = v.cliente?.nome || 'Cliente';
  const p = v.pagamento || {};
  const criado = new Date().toISOString();
  const base = {
    tipo: 'receita' as const, status: 'pendente' as const, data_pagamento: null, conta_id: o.contaId,
    contato_id: o.contatoId, projeto_id: projetoId, recorrencia: 'nenhuma' as Lancamento['recorrencia'],
    origem: 'manual' as const, criado_em: criado,
  };

  const parcelado = (qtd: number, valorParcela: number, forma: Lancamento['forma_pagamento'], rotulo: string, natureza: 'venda' | 'servico') => {
    const grupo = `grp-mtsolar-${v.project_id}`;
    for (let i = 1; i <= qtd; i++) {
      out.push({
        ...base, id: `lanc-mtsolar-${v.project_id}-rec-${i}`, descricao: `${rotulo} ${i}/${qtd} · ${cliente}`,
        valor: r2(valorParcela), data_vencimento: somarMesesISO(o.hojeISO, i), forma_pagamento: forma,
        categoria_id: natureza === 'servico' ? o.categoriaReceitaServico : o.categoriaReceitaVenda,
        recorrencia: 'parcelado', parcela_atual: i, total_parcelas: qtd, grupo_parcelas_id: grupo, natureza_receita: natureza,
        observacoes: 'Criado a partir da venda do MTSolar. Confira datas e valores.',
      });
    }
  };
  const unico = (valor: number, forma: Lancamento['forma_pagamento'], rotulo: string, natureza: 'venda' | 'servico', detalhe = '') => {
    out.push({
      ...base, id: `lanc-mtsolar-${v.project_id}-rec-1`, descricao: `${rotulo} · ${cliente}`, valor: r2(valor),
      data_vencimento: o.hojeISO, forma_pagamento: forma,
      categoria_id: natureza === 'servico' ? o.categoriaReceitaServico : o.categoriaReceitaVenda, natureza_receita: natureza,
      observacoes: `Criado a partir da venda do MTSolar. Confira a data e o valor.${detalhe}`,
    });
  };

  if (v.forma_pagamento === 'financiamento') {
    const nf = valorAReceber(v);
    if (nf > 0) unico(nf, 'transferencia', 'Serviço (NF) financiamento' + (p.banco ? ` ${p.banco}` : ''), 'servico');
  } else if (v.forma_pagamento === 'cartao') {
    // Quem parcela é o cliente com a operadora do cartão: a empresa recebe o valor total de uma vez.
    const q = Number(p.parcelas_qtd) || 0; const vp = Number(p.valor_parcela) || 0;
    const detalhe = q > 1 && vp > 0 ? ` Cliente paga à operadora em ${q}x de R$ ${r2(vp).toFixed(2).replace('.', ',')}.` : '';
    unico(valorAReceber(v), 'cartao', `Cartão${p.banco_maquineta ? ` ${p.banco_maquineta}` : ''}`, 'venda', detalhe);
  } else {
    const q = Number(p.parcelas_qtd) || 0; const vp = Number(p.valor_parcela) || 0;
    if (p.modo === 'parcelado' && q > 0 && vp > 0) parcelado(q, vp, 'PIX', 'Venda à vista parcelada', 'venda');
    else if (p.modo === 'boleto' && p.boleto_tipo !== 'total' && q > 0 && vp > 0) parcelado(q, vp, 'boleto', 'Boleto', 'venda');
    else if (p.modo === 'boleto') unico(Number(p.valor_total) || Number(v.valor_total) || 0, 'boleto', 'Boleto', 'venda');
    else unico(Number(v.valor_total) || 0, 'PIX', 'Venda à vista', 'venda');
  }

  const c = v.comissao || null;
  const comissaoTotal = c ? r2((Number(c.valor_vendedor) || 0) + (Number(c.valor_amigo) || 0)) : 0;
  if (comissaoTotal > 0) {
    const amigo = Number(c!.valor_amigo) > 0
      ? ` (inclui R$ ${r2(Number(c!.valor_amigo)).toFixed(2).replace('.', ',')} de repasse ao amigo${v.indicacao?.nome_amigo ? ' ' + v.indicacao.nome_amigo : ''})`
      : '';
    out.push({
      id: `lanc-mtsolar-${v.project_id}-com`, tipo: 'despesa', status: 'pendente', data_pagamento: null, conta_id: o.contaId,
      projeto_id: projetoId, funcionario_id: o.funcionarioId, recorrencia: 'nenhuma', origem: 'manual', criado_em: criado,
      descricao: `Comissão ${v.vendedor?.nome || 'vendedor'} · ${cliente}${amigo}`, valor: comissaoTotal,
      data_vencimento: o.hojeISO, forma_pagamento: 'PIX', categoria_id: o.categoriaComissao,
      observacoes: 'Comissão devida na aprovação da venda (valor congelado no MTSolar).',
    });
  }
  const premio = c ? r2(Number(c.premio_meta) || 0) : 0;
  if (premio > 0) {
    out.push({
      id: `lanc-mtsolar-${v.project_id}-premio`, tipo: 'despesa', status: 'pendente', data_pagamento: null, conta_id: o.contaId,
      projeto_id: projetoId, funcionario_id: o.funcionarioId, recorrencia: 'nenhuma', origem: 'manual', criado_em: criado,
      descricao: `Prêmio de meta ${v.vendedor?.nome || 'vendedor'} · ${cliente}`, valor: premio,
      data_vencimento: o.hojeISO, forma_pagamento: 'PIX', categoria_id: o.categoriaComissao,
      observacoes: 'Prêmio único por bater a meta do mês (esta venda cruzou a meta). Valor congelado no MTSolar.',
    });
  }
  return out;
}

export interface ResultadoCancelamento { cancelados: string[]; jaPagos: Lancamento[]; avisos: string[]; }

/** Cancelamento: o que está pendente é cancelado; o que já foi pago só gera aviso (comissão paga = descontar da próxima). */
export function planejarCancelamento(lancamentos: Lancamento[], projectId: number | string): ResultadoCancelamento {
  const projetoId = idProjetoDaVenda(projectId);
  const doProjeto = lancamentos.filter((l) => l.projeto_id === projetoId && l.id.startsWith(`lanc-mtsolar-${projectId}-`));
  const cancelados = doProjeto.filter((l) => l.status === 'pendente').map((l) => l.id);
  const jaPagos = doProjeto.filter((l) => l.status === 'pago');
  const avisos = jaPagos.map((l) => l.tipo === 'despesa' && l.id.endsWith('-com')
    ? `Comissão já paga (R$ ${r2(l.valor).toFixed(2).replace('.', ',')}): descontar na próxima comissão do vendedor.`
    : `Recebimento já recebido (R$ ${r2(l.valor).toFixed(2).replace('.', ',')}): ${l.descricao}. Trate o estorno à mão.`);
  return { cancelados, jaPagos, avisos };
}

export function assinarVendas(cb: (lista: VendaMtsolar[]) => void, onErro?: (e: unknown) => void): () => void {
  const q = query(collection(db, COLECAO_VENDAS_MTSOLAR), orderBy('criado_em', 'desc'));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as VendaMtsolar), id: d.id }))),
    (e) => { console.warn('Erro ao ler vendas_mtsolar:', e); onErro?.(e); }
  );
}

function escolherCategoria(preferida: string, tipo: 'receita' | 'despesa'): string {
  const todas = dbService.getCategorias();
  return todas.find((c) => c.id === preferida)?.id || todas.find((c) => c.tipo === tipo)?.id || preferida;
}

/** Confirma a venda: cria/atualiza Projeto, Contato e lançamentos pendentes, e marca a venda como confirmada. */
export async function confirmarVenda(
  v: VendaMtsolar, emailAdmin: string, hojeISO: string, contaId: string
): Promise<{ projetoId: string; contatoId: string; lancamentos: number }> {
  if (v.tipo !== 'venda_aprovada') throw new Error('Só vendas aprovadas podem ser confirmadas.');
  if (v.status_caixa === 'confirmada') throw new Error('Esta venda já foi confirmada.');
  if (!contaId) throw new Error('Escolha a conta bancária que vai receber.');
  if (v.forma_pagamento === 'financiamento' && !(valorAReceber(v) > 0)) {
    throw new Error('Financiamento sem o valor da NF de serviço. Peça ao vendedor para informar no MTSolar antes de confirmar.');
  }

  if (v.forma_pagamento === 'cartao' && !(valorAReceber(v) > 0)) {
    throw new Error('Venda no cartão com valor total zerado. Peça ao vendedor para corrigir o valor no MTSolar antes de confirmar.');
  }

  const projeto = dbService.saveProjeto(montarProjetoDaVenda(v, hojeISO));

  const existente = acharContatoPorDocumento(dbService.getContatos(), v.cliente?.cpf_cnpj);
  const contato = dbService.saveContato({
    id: existente?.id || idContatoDaVenda(v.project_id),
    nome: existente?.nome || v.cliente?.nome || 'Cliente',
    tipo: existente?.tipo === 'fornecedor' ? 'ambos' : (existente?.tipo || 'cliente'),
    cpf_cnpj: existente?.cpf_cnpj || v.cliente?.cpf_cnpj || '',
    telefone: existente?.telefone || v.cliente?.telefone || '',
    email: existente?.email || v.cliente?.email || '',
    cidade: existente?.cidade || '',
  });

  const emailVend = (v.vendedor?.email || '').trim().toLowerCase();
  const funcionario: Funcionario | undefined = emailVend
    ? dbService.getFuncionarios().find((f) => (f.email || '').trim().toLowerCase() === emailVend)
    : undefined;

  const lancs = montarLancamentosDaVenda(v, {
    hojeISO, contaId, contatoId: contato.id, funcionarioId: funcionario?.id,
    categoriaReceitaVenda: escolherCategoria('cat-rec-1', 'receita'),
    categoriaReceitaServico: escolherCategoria('cat-rec-2', 'receita'),
    categoriaComissao: escolherCategoria('cat-des-13', 'despesa'),
  });
  for (const l of lancs) dbService.saveLancamento(l);

  await updateDoc(doc(db, COLECAO_VENDAS_MTSOLAR, v.id), {
    status_caixa: 'confirmada',
    projeto_id: projeto.id,
    contato_id: contato.id,
    confirmada_em: new Date().toISOString(),
    confirmada_por: emailAdmin,
  });
  return { projetoId: projeto.id, contatoId: contato.id, lancamentos: lancs.length };
}

/** Cancelamento: cancela o que está pendente e deixa avisos sobre o que já foi pago. */
export async function confirmarCancelamento(v: VendaMtsolar, emailAdmin: string): Promise<ResultadoCancelamento> {
  if (v.tipo !== 'venda_cancelada') throw new Error('Esta não é uma venda cancelada.');
  const plano = planejarCancelamento(dbService.getLancamentos(), v.project_id);
  for (const id of plano.cancelados) {
    const l = dbService.getLancamentoById(id);
    if (l) dbService.saveLancamento({ ...l, status: 'cancelado' });
  }
  const proj = dbService.getProjetos().find((p) => p.id === idProjetoDaVenda(v.project_id));
  if (proj) dbService.saveProjeto({ ...proj, status: 'concluido', nome: proj.nome.startsWith('[CANCELADA]') ? proj.nome : `[CANCELADA] ${proj.nome}` });
  await updateDoc(doc(db, COLECAO_VENDAS_MTSOLAR, v.id), {
    status_caixa: 'confirmada',
    confirmada_em: new Date().toISOString(),
    confirmada_por: emailAdmin,
    avisos_cancelamento: plano.avisos,
  });
  return plano;
}

export async function marcarComoIgnorada(v: VendaMtsolar, emailAdmin: string): Promise<void> {
  await updateDoc(doc(db, COLECAO_VENDAS_MTSOLAR, v.id), {
    status_caixa: 'ignorada',
    confirmada_em: new Date().toISOString(),
    confirmada_por: emailAdmin,
  });
}

/** Venda falsa para testar a tela (marcada como teste). Só administrador (regras do Firestore). */
export async function criarVendaDeTeste(): Promise<string> {
  const n = Date.now();
  const id = `teste-${n}-v1`;
  const venda: VendaMtsolar = {
    id, schema: 1, tipo: 'venda_aprovada', project_id: `teste-${n}`, versao: 1,
    status_caixa: 'pendente', criado_em: new Date().toISOString(), teste: true,
    cliente: { nome: 'CLIENTE TESTE (apagar)', cpf_cnpj: '', telefone: '(81) 90000-0000', email: '' },
    vendedor: { nome: 'Vendedor Teste' },
    valor_total: 25000, kit_fornecedor: 'Fornecedor Teste',
    forma_pagamento: 'financiamento',
    pagamento: { banco: 'Banco Teste', parcelas_qtd: 60, valor_parcela: 520, valor_nf_servico: 9000 },
    carencia_dias: 90, nf_solicitada: true,
    comissao: { valor_vendedor: 250, valor_amigo: 0 },
    indicacao: { ativa: false },
  };
  await setDoc(doc(db, COLECAO_VENDAS_MTSOLAR, id), venda);
  return id;
}
