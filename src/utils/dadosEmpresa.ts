import type { CnaeEmpresa, ConfiguracoesEmpresa, DadosCadastraisEmpresa, RegimeTributario } from '../types';

/** Funções puras sobre os dados da empresa (CNPJ, CNAE, cabeçalho de recibos e dados cadastrais). Parte 34. */

export function somenteDigitos(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '');
}

/** Confere os dois dígitos verificadores do CNPJ. */
export function cnpjValido(v: string | null | undefined): boolean {
  const d = somenteDigitos(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digito = (base: string): number => {
    let peso = base.length - 7;
    let soma = 0;
    for (const c of base) {
      soma += Number(c) * peso--;
      if (peso < 2) peso = 9;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = digito(d.slice(0, 12));
  const d2 = digito(d.slice(0, 12) + d1);
  return d[12] === String(d1) && d[13] === String(d2);
}

/** 51713487000190 -> 51.713.487/0001-90. Valores incompletos voltam como vieram. */
export function formatarCnpj(v: string | null | undefined): string {
  const d = somenteDigitos(v);
  if (d.length !== 14) return (v ?? '').trim();
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** 4742300 -> 47.42-3-00. Códigos que não têm 7 dígitos voltam como vieram. */
export function formatarCnae(v: string | null | undefined): string {
  const d = somenteDigitos(v);
  if (d.length !== 7) return (v ?? '').trim();
  return `${d.slice(0, 2)}.${d.slice(2, 4)}-${d.slice(4, 5)}-${d.slice(5)}`;
}

export interface CabecalhoEmpresa {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  cidadeUf: string;
  /** "CNPJ: 51.713.487/0001-90 • JABOATÃO DOS GUARARAPES - PE" (recibos e folha impressa). */
  linhaCnpjCidade: string;
}

/** Texto da empresa para menu, recibos e impressões, sempre lido das Configurações. */
export function cabecalhoEmpresa(cfg: Pick<ConfiguracoesEmpresa, 'razao_social' | 'nome_fantasia' | 'cnpj' | 'cidade_uf'>): CabecalhoEmpresa {
  const cnpj = formatarCnpj(cfg.cnpj);
  const cidadeUf = (cfg.cidade_uf ?? '').trim();
  return {
    razaoSocial: (cfg.razao_social ?? '').trim().toUpperCase(),
    nomeFantasia: (cfg.nome_fantasia ?? '').trim(),
    cnpj,
    cidadeUf,
    linhaCnpjCidade: cidadeUf ? `CNPJ: ${cnpj} • ${cidadeUf}` : `CNPJ: ${cnpj}`,
  };
}

export const ROTULO_REGIME: Record<RegimeTributario, string> = {
  simples_nacional: 'Simples Nacional',
  lucro_presumido: 'Lucro Presumido',
  lucro_real: 'Lucro Real',
  nao_informado: 'Não informado',
};

const cnae = (codigo: string, descricao: string): CnaeEmpresa => ({ codigo, descricao });

/** Versão da carga dos documentos. Sobe quando entram dados novos do Cartão CNPJ ou do contrato social. */
export const VERSAO_DOCUMENTOS = 2;

/** Dados do Cartão CNPJ (emitido em 10/11/2026) e do contrato social consolidado (registrado na JUCEPE em 10/07/2025). */
export function dadosCadastraisPadrao(): DadosCadastraisEmpresa {
  return {
    natureza_juridica: 'Sociedade Empresária Limitada (206-2)',
    porte: 'ME',
    data_abertura: '2023-08-07',
    situacao_cadastral: 'Ativa',
    nire: '26203118288',
    cep: '54410310',
    nome_empresarial_anterior: 'M A S DO NASCIMENTO LTDA',
    ultima_alteracao_contratual: '2025-07-10',
    origem: 'documentos',
    versao_documentos: VERSAO_DOCUMENTOS,
    capital_social: 100000,
    regime_tributario: 'simples_nacional',
    cnae_principal: cnae('4742300', 'Comércio varejista de material elétrico'),
    cnaes_secundarios: [
      cnae('3321000', 'Instalação de máquinas e equipamentos industriais'),
      cnae('3329599', 'Instalação de outros equipamentos não especificados anteriormente'),
      cnae('4221902', 'Construção de estações e redes de distribuição de energia elétrica'),
      cnae('4221903', 'Manutenção de redes de distribuição de energia elétrica'),
      cnae('4321500', 'Instalação e manutenção elétrica'),
      cnae('4669999', 'Comércio atacadista de outras máquinas e equipamentos não especificados anteriormente; partes e peças'),
      cnae('7112000', 'Serviços de engenharia'),
      cnae('7319002', 'Promoção de vendas'),
      cnae('7739099', 'Aluguel de outras máquinas e equipamentos comerciais e industriais não especificados anteriormente, sem operador'),
      cnae('9521500', 'Reparação e manutenção de equipamentos eletroeletrônicos de uso pessoal e doméstico'),
    ],
    socios: [
      { nome: 'Marcos Aurelio Silva do Nascimento', participacao_percentual: 50, administrador: true, quotas: 50000 },
      { nome: 'Tiago Henrique Pereira dos Santos', participacao_percentual: 50, administrador: false, quotas: 50000, data_ingresso: '2025-07-10' },
    ],
    observacoes:
      'Alteração contratual registrada na JUCEPE em 10/07/2025 (NIRE 26203118288): trocou o nome de M A S DO NASCIMENTO LTDA para o atual, mudou a sede e admitiu o sócio Tiago, que recebeu 50.000 quotas de Marcos (quotas de R$ 1,00). ' +
      'Administração isolada do sócio Marcos; ele não pode onerar nem vender imóveis da empresa sem autorização do outro sócio. ' +
      'Pró-labore (cláusula décima): retirada mensal do administrador, em valor definido de comum acordo entre os sócios. O contrato cita pró-labore só para o administrador; confirmar com o contador a situação do Tiago. ' +
      'Lucros (cláusula décima primeira): podem ser distribuídos em qualquer período do ano, inclusive antes de apurar o resultado, e podem não seguir a participação de cada sócio se os sócios aprovarem. O exercício termina em 31/12 e as contas são deliberadas em até quatro meses. ' +
      'Cartão CNPJ emitido em 10/11/2026: situação ativa, porte ME, alvarás e licenças dispensados para as atividades. ' +
      'Regime: o contrato só declara o enquadramento como ME (LC 123); o app assume Simples Nacional porque a empresa paga DAS. Confirmar a opção na Consulta Optantes do Simples. ' +
      'A inscrição estadual consultada em 10/08/2023 estava no nome antigo (fantasia PRO ELETRICA), com regime NORMAL e CNAE 47.52-1-00: conferir e atualizar na SEFAZ-PE.',
  };
}

/** Lista o que está errado nos dados cadastrais (vazia quando está tudo certo). */
export function validarDadosCadastrais(d: DadosCadastraisEmpresa): string[] {
  const erros: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data_abertura) || Number.isNaN(new Date(d.data_abertura + 'T00:00:00').getTime())) {
    erros.push('Data de abertura inválida.');
  }
  if (!(d.capital_social >= 0)) erros.push('Capital social não pode ser negativo.');
  if (d.nire && somenteDigitos(d.nire).length !== 11) erros.push('O NIRE tem 11 dígitos.');
  if (d.cep && somenteDigitos(d.cep).length !== 8) erros.push('O CEP tem 8 dígitos.');
  if (somenteDigitos(d.cnae_principal.codigo).length !== 7) erros.push('O CNAE principal precisa ter 7 dígitos (ex.: 47.42-3-00).');
  const secInvalido = d.cnaes_secundarios.find((c) => somenteDigitos(c.codigo).length !== 7);
  if (secInvalido) erros.push(`CNAE secundário inválido: ${secInvalido.codigo || '(vazio)'}.`);
  const codigos = [d.cnae_principal, ...d.cnaes_secundarios].map((c) => somenteDigitos(c.codigo));
  if (new Set(codigos).size !== codigos.length) erros.push('Há CNAE repetido.');
  if (d.socios.some((s) => !s.nome.trim())) erros.push('Todo sócio precisa ter nome.');
  if (d.socios.length > 0) {
    const soma = Math.round(d.socios.reduce((a, s) => a + (Number(s.participacao_percentual) || 0), 0) * 100) / 100;
    if (Math.abs(soma - 100) > 0.01) erros.push(`A participação dos sócios soma ${soma}%, e deveria somar 100%.`);
    if (!d.socios.some((s) => s.administrador)) erros.push('Marque ao menos um sócio como administrador.');
    if (d.socios.every((s) => s.quotas != null)) {
      const totalQuotas = d.socios.reduce((a, s) => a + (Number(s.quotas) || 0), 0);
      if (totalQuotas !== d.capital_social) erros.push(`As quotas somam ${totalQuotas}, mas o capital social é ${d.capital_social} (quotas de R$ 1,00).`);
    }
  }
  return erros;
}

/** Todos os CNAEs (principal primeiro) com o código já formatado. */
export function listarCnaes(d: DadosCadastraisEmpresa): { codigo: string; descricao: string; principal: boolean }[] {
  return [
    { codigo: formatarCnae(d.cnae_principal.codigo), descricao: d.cnae_principal.descricao, principal: true },
    ...d.cnaes_secundarios.map((c) => ({ codigo: formatarCnae(c.codigo), descricao: c.descricao, principal: false })),
  ];
}
