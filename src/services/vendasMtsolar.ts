// Caixa de entrada "Vendas do MTSolar" (Parte 1).
// O app MTSolar grava eventos na coleção `vendas_mtsolar` (conta de serviço, só no servidor deles).
// Aqui o administrador vê e confirma. Nada é criado no financeiro sem a confirmação.
import {
  collection, doc, onSnapshot, setDoc, updateDoc, query, orderBy,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { dbService } from './storage';
import type { Contato, Projeto } from '../types';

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
  /** Percentuais e valores congelados no evento (preenchidos na Parte 3; não usados na Parte 1) */
  comissao?: Record<string, any> | null;
  // Controle do financeiro
  projeto_id?: string;
  contato_id?: string;
  confirmada_em?: string;
  confirmada_por?: string;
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

/** Monta o Projeto a partir da venda. A modalidade fica em branco até a Parte 2 (decisão do Marcos). */
export function montarProjetoDaVenda(v: VendaMtsolar, hojeISO: string): Projeto {
  const nomeCliente = v.cliente?.nome || 'Cliente';
  return {
    id: idProjetoDaVenda(v.project_id),
    nome: `Venda MTSolar · ${nomeCliente}`,
    cliente: nomeCliente,
    valor_contratado: Number(v.valor_total) || 0,
    status: 'em_andamento',
    data_inicio: hojeISO,
    data_previsao_fim: '',
  };
}

export function assinarVendas(cb: (lista: VendaMtsolar[]) => void, onErro?: (e: unknown) => void): () => void {
  const q = query(collection(db, COLECAO_VENDAS_MTSOLAR), orderBy('criado_em', 'desc'));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as VendaMtsolar), id: d.id }))),
    (e) => { console.warn('Erro ao ler vendas_mtsolar:', e); onErro?.(e); }
  );
}

/** Confirma a venda: cria/atualiza Projeto e Contato e marca a venda como confirmada. */
export async function confirmarVenda(v: VendaMtsolar, emailAdmin: string, hojeISO: string): Promise<{ projetoId: string; contatoId: string }> {
  if (v.tipo !== 'venda_aprovada') throw new Error('Só vendas aprovadas podem ser confirmadas.');
  if (v.status_caixa === 'confirmada') throw new Error('Esta venda já foi confirmada.');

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

  await updateDoc(doc(db, COLECAO_VENDAS_MTSOLAR, v.id), {
    status_caixa: 'confirmada',
    projeto_id: projeto.id,
    contato_id: contato.id,
    confirmada_em: new Date().toISOString(),
    confirmada_por: emailAdmin,
  });
  return { projetoId: projeto.id, contatoId: contato.id };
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
    pagamento: { banco: 'Banco Teste', parcelas_qtd: 60, valor_parcela: 520 },
    carencia_dias: 90, nf_solicitada: true,
    indicacao: { ativa: false },
  };
  await setDoc(doc(db, COLECAO_VENDAS_MTSOLAR, id), venda);
  return id;
}
