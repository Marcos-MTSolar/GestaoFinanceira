// MT Solar - Gestão Financeira
// Custos fixos mensais: a folha entra automática e os demais itens são cadastrados à mão (Parte 33).

import type { CustoFixo, Funcionario, StatusFuncionario } from '../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const CATEGORIAS_CUSTO_FIXO = [
  'Aluguel',
  'Internet e telefone',
  'Contabilidade',
  'Energia e água',
  'Seguro',
  'Financiamento e empréstimo',
  'Equipe terceirizada',
  'Sistemas e assinaturas',
  'Impostos e taxas',
  'Outros',
] as const;

/** Status de funcionário que ainda geram custo mensal para a empresa. */
const STATUS_COM_CUSTO: StatusFuncionario[] = ['ativo', 'ferias', 'afastado'];

interface ContaSimples {
  id: string;
  nome: string;
}

function acharConta(contas: ContaSimples[], trecho: string): string | undefined {
  const t = trecho.toLowerCase();
  return contas.find((c) => c.nome.toLowerCase().includes(t))?.id;
}

/**
 * Itens que já vêm preenchidos (valores e dias conferidos nos lançamentos de set a dez/2026).
 * Os ids são fixos para não duplicar se a gravação rodar em dois aparelhos.
 */
export function custosFixosPadrao(contas: ContaSimples[] = []): CustoFixo[] {
  return [
    {
      id: 'cf-aluguel-escritorio',
      descricao: 'Aluguel do escritório',
      categoria: 'Aluguel',
      valor: 1400,
      dia_vencimento: 15,
      forma_pagamento: 'boleto',
      conta_id: acharConta(contas, 'sicoob'),
      ativo: true,
    },
    {
      id: 'cf-aluguel-deposito',
      descricao: 'Aluguel do depósito',
      categoria: 'Aluguel',
      valor: 800,
      dia_vencimento: 20,
      forma_pagamento: 'PIX',
      conta_id: acharConta(contas, 'sicoob'),
      ativo: true,
    },
    {
      id: 'cf-internet-escritorio',
      descricao: 'Internet do escritório',
      categoria: 'Internet e telefone',
      valor: 89.9,
      dia_vencimento: 21,
      forma_pagamento: 'boleto',
      conta_id: acharConta(contas, 'santander'),
      favorecido: 'USE Telecomunicações',
      ativo: true,
    },
    {
      id: 'cf-internet-deposito',
      descricao: 'Internet do depósito',
      categoria: 'Internet e telefone',
      valor: 65,
      dia_vencimento: 3,
      forma_pagamento: 'boleto',
      conta_id: acharConta(contas, 'sicoob'),
      ativo: true,
    },
    {
      id: 'cf-contabilidade',
      descricao: 'Contabilidade',
      categoria: 'Contabilidade',
      valor: 1200,
      dia_vencimento: 10,
      forma_pagamento: 'boleto',
      conta_id: acharConta(contas, 'santander'),
      favorecido: 'Resistência Contábil Ltda',
      ativo: true,
    },
  ];
}

/**
 * Lê o valor digitado: aceita "1.400,00", "1400,5", "89.90" (ponto decimal) e "R$ 65".
 * Texto vazio ou inválido vira 0.
 */
export function lerValorMonetario(texto: string): number {
  const t = (texto || '').replace(/[^\d.,-]/g, '');
  if (!t) return 0;
  let normal: string;
  if (t.includes(',')) normal = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+\.\d{1,2}$/.test(t)) normal = t;
  else normal = t.replace(/\./g, '');
  const n = parseFloat(normal);
  return isFinite(n) ? r2(n) : 0;
}

/** Valida um custo fixo. Devolve a mensagem de erro, ou null se estiver correto. */
export function validarCustoFixo(c: Partial<CustoFixo>, existentes: CustoFixo[] = []): string | null {
  const descricao = (c.descricao || '').trim();
  if (!descricao) return 'Informe a descrição do custo.';
  if (!c.categoria || !c.categoria.trim()) return 'Escolha a categoria.';
  if (!(typeof c.valor === 'number') || !isFinite(c.valor) || c.valor <= 0) return 'Informe um valor maior que zero.';
  const dia = c.dia_vencimento;
  if (!(typeof dia === 'number') || !Number.isInteger(dia) || dia < 1 || dia > 31) return 'O dia do vencimento deve ficar entre 1 e 31.';
  const repetido = existentes.some((e) => e.id !== c.id && e.descricao.trim().toLowerCase() === descricao.toLowerCase());
  if (repetido) return 'Já existe um custo fixo com essa descrição.';
  return null;
}

/** Dia efetivo do vencimento no mês (ex.: dia 31 em fevereiro vira 28 ou 29). `mes` vai de 1 a 12. */
export function diaNoMes(dia: number, ano: number, mes: number): number {
  const ultimo = new Date(ano, mes, 0).getDate();
  return Math.min(Math.max(1, Math.trunc(dia)), ultimo);
}

export type GrupoFolhaFixa = 'clt' | 'prolabore' | 'outros_contratos';

export interface LinhaFolhaFixa {
  funcionario_id: string;
  nome: string;
  cargo: string;
  grupo: GrupoFolhaFixa;
  remuneracaoBruta: number;
  beneficios: number;
  /** INSS patronal pago à parte (zero no Simples, exceto Anexo IV). É dinheiro que sai todo mês e entra no fixo. */
  inssPatronal: number;
  /** O que a empresa realmente paga por mês: remuneração + benefícios + INSS patronal + FGTS. Entra no custo fixo. */
  pagoMensal: number;
  /** FGTS do mês (guia própria, recolhida todo mês). Já está dentro de pagoMensal. */
  fgts: number;
  /** Reserva de 13º e férias (provisão que se guarda quando o caixa permitir). Fica fora do custo fixo. */
  reserva: number;
  /** Custo completo: pago + reserva (o mesmo "custo c/ encargos" da tela Funcionários). */
  custoComEncargos: number;
}

/** Cálculo de custo de um funcionário (o mesmo que a tela Funcionários usa). */
export type CalculoCustoFuncionario = (f: Funcionario) => {
  remuneracaoBruta: number;
  totalBeneficios: number;
  inssPatronal?: number;
  fgts?: number;
  provisaoFerias?: number;
  provisao13?: number;
  outrosEncargos?: number;
  totalEncargosProvisoes: number;
  custoTotalMensal: number;
};

/** Monta as linhas da folha automática a partir dos funcionários que ainda geram custo. */
export function montarLinhasFolhaFixa(funcionarios: Funcionario[], calcular: CalculoCustoFuncionario): LinhaFolhaFixa[] {
  return funcionarios
    .filter((f) => STATUS_COM_CUSTO.includes(f.status))
    .map((f) => {
      const c = calcular(f);
      const grupo: GrupoFolhaFixa = f.tipo_contrato === 'CLT' ? 'clt' : f.tipo_contrato === 'prolabore' ? 'prolabore' : 'outros_contratos';
      const inssPatronal = r2(c.inssPatronal ?? 0);
      const fgts = r2(c.fgts ?? 0);
      const reserva = r2(c.provisaoFerias ?? 0) + r2(c.provisao13 ?? 0) + r2(c.outrosEncargos ?? 0);
      return {
        funcionario_id: f.id,
        nome: f.nome,
        cargo: f.cargo,
        grupo,
        remuneracaoBruta: r2(c.remuneracaoBruta),
        beneficios: r2(c.totalBeneficios),
        inssPatronal,
        pagoMensal: r2(c.remuneracaoBruta + c.totalBeneficios + inssPatronal + fgts),
        fgts,
        reserva: r2(reserva),
        custoComEncargos: r2(c.custoTotalMensal),
      };
    })
    .sort((a, b) => {
      const ordem: Record<GrupoFolhaFixa, number> = { clt: 0, outros_contratos: 1, prolabore: 2 };
      return ordem[a.grupo] - ordem[b.grupo] || a.nome.localeCompare(b.nome, 'pt-BR');
    });
}

export interface ResumoCustosFixos {
  /** Folha paga por mês, por grupo (remuneração + benefícios + INSS patronal + FGTS). */
  folhaClt: number;
  folhaOutrosContratos: number;
  prolabore: number;
  totalFolha: number;
  /** FGTS do mês (informativo: já está dentro da folha paga). */
  totalFgts: number;
  /** Reserva de 13º e férias: fica fora do custo fixo até o caixa permitir guardar. */
  totalReserva: number;
  /** Custo completo da folha (paga + reserva). */
  totalFolhaComEncargos: number;
  totalManuais: number;
  /** Folha paga + custos manuais, com pró-labore. */
  totalGeral: number;
  /** Folha paga + custos manuais, sem pró-labore dos sócios (útil enquanto não é pago). */
  totalSemProlabore: number;
  quantidadeManuaisAtivos: number;
  porCategoria: { categoria: string; total: number }[];
}

/** Soma a folha automática (só o que é pago) e os custos manuais ativos. Custos inativos não entram. */
export function resumirCustosFixos(manuais: CustoFixo[], folha: LinhaFolhaFixa[]): ResumoCustosFixos {
  const soma = (g: GrupoFolhaFixa) => r2(folha.filter((l) => l.grupo === g).reduce((a, l) => a + l.pagoMensal, 0));
  const folhaClt = soma('clt');
  const folhaOutrosContratos = soma('outros_contratos');
  const prolabore = soma('prolabore');
  const totalFolha = r2(folhaClt + folhaOutrosContratos + prolabore);
  const totalFgts = r2(folha.reduce((a, l) => a + l.fgts, 0));
  const totalReserva = r2(folha.reduce((a, l) => a + l.reserva, 0));

  const ativos = manuais.filter((m) => m.ativo);
  const totalManuais = r2(ativos.reduce((a, m) => a + m.valor, 0));

  const mapa = new Map<string, number>();
  ativos.forEach((m) => mapa.set(m.categoria, r2((mapa.get(m.categoria) || 0) + m.valor)));
  const porCategoria = [...mapa.entries()]
    .map(([categoria, total]) => ({ categoria, total }))
    .sort((a, b) => b.total - a.total);

  return {
    folhaClt,
    folhaOutrosContratos,
    prolabore,
    totalFolha,
    totalFgts,
    totalReserva,
    totalFolhaComEncargos: r2(totalFolha + totalReserva),
    totalManuais,
    totalGeral: r2(totalFolha + totalManuais),
    totalSemProlabore: r2(totalFolha - prolabore + totalManuais),
    quantidadeManuaisAtivos: ativos.length,
    porCategoria,
  };
}

/** Custos manuais ordenados pelo dia do vencimento (e pela descrição em caso de empate). */
export function ordenarPorVencimento(custos: CustoFixo[]): CustoFixo[] {
  return [...custos].sort((a, b) => a.dia_vencimento - b.dia_vencimento || a.descricao.localeCompare(b.descricao, 'pt-BR'));
}
