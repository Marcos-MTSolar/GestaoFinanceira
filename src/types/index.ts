import type { FeriadoCalendario } from '../utils/folha/diasUteis';
import type { ItemManualBalanco } from '../utils/balanco';

export type TipoLancamento = 'receita' | 'despesa';

export type StatusLancamento = 'pendente' | 'pago' | 'cancelado';

export type FormaPagamento = 
  | 'PIX' 
  | 'boleto' 
  | 'transferencia' 
  | 'cartao' 
  | 'dinheiro' 
  | 'cheque';

export type TipoConta = 'corrente' | 'poupanca' | 'caixa_fisico' | 'cartao';

export type TipoContato = 'cliente' | 'fornecedor' | 'ambos';

export type StatusProjeto = 'orcamento' | 'em_andamento' | 'concluido';

export type PapelUsuario = 'administrador' | 'visualizador';

export interface ContaBancaria {
  id: string;
  nome: string;
  banco: string;
  banco_codigo?: string;
  agencia?: string;
  numero_conta?: string;
  tipo: TipoConta;
  saldo_inicial: number;
  data_saldo_inicial: string; // YYYY-MM-DD
  limite_cheque_especial: number;
  taxa_juros_cheque_especial_mensal: number;
  cor: string;
  ativa: boolean;
  criado_em?: string;
  saldo_referencia?: {
    valor: number; // saldo real em conta, já sem conversão
    data: string;  // YYYY-MM-DD
    origem: 'ofx_ledgerbal' | 'extrato_pdf' | 'usuario';
    lote_id?: string;
  };
}

export interface Categoria {
  id: string;
  nome: string;
  tipo: TipoLancamento;
  cor: string;
  padrao?: boolean;
  criado_em?: string;
}

export interface Contato {
  id: string;
  nome: string;
  tipo: TipoContato;
  cpf_cnpj: string;
  telefone: string;
  email: string;
  cidade: string;
}

/** Nota fiscal emitida para um projeto/serviço (Parte 29). Pode ser só o valor informado, sem integração com a prefeitura/SEFAZ. */
export interface NotaFiscalProjeto {
  id: string;
  numero: string;
  data_emissao: string; // YYYY-MM-DD
  valor: number;
  tipo: 'servico' | 'produto' | 'mista';
  observacao?: string;
  cancelada?: boolean;
}

/** Como o projeto é vendido: define quanto da venda é receita da MT Solar e qual nota fiscal deve existir (Parte 38). */
export type ModalidadeProjeto = 'venda_direta' | 'financiado' | 'financiado_nf_completa';
/** Quem executa a instalação. */
export type ExecucaoProjeto = 'propria' | 'terceirizada' | 'mista';
export type CategoriaCustoProjeto =
  | 'kit'
  | 'material_eletrico'
  | 'mao_obra_propria'
  | 'mao_obra_terceirizada'
  | 'deslocamento'
  | 'projeto_art'
  | 'comissao'
  | 'outros';

export interface CustoPrevistoProjeto {
  id: string;
  categoria: CategoriaCustoProjeto;
  descricao?: string;
  valor: number;
  /** Quem executa, quando for mão de obra terceirizada. */
  terceiro_nome?: string;
}

export interface Projeto {
  id: string;
  nome: string; // Ex: "Instalação 5 kWp – Cliente X"
  cliente: string;
  valor_contratado: number;
  potencia_kwp?: number;
  status: StatusProjeto;
  data_inicio: string;
  data_previsao_fim: string;
  notas_fiscais?: NotaFiscalProjeto[];
  /** Venda direta, financiado (só o serviço é nosso) ou financiado com NF completa (Parte 38). */
  modalidade?: ModalidadeProjeto;
  /** Valor do kit (equipamentos). Em projeto financiado a distribuidora cobra o kit direto do cliente. */
  valor_kit?: number;
  /** Valor do serviço (projeto, instalação, homologação) que a MT Solar recebe. */
  valor_servico?: number;
  execucao?: ExecucaoProjeto;
  /** Custos previstos por categoria, para comparar com o que foi lançado. */
  custos_previstos?: CustoPrevistoProjeto[];
}

export interface OrigemImportacao {
  lote_id: string;
  banco_codigo: string;
  conta_id: string;
  fitid?: string;
  assinatura_fraca: string;
  formato: 'ofx' | 'xlsx' | 'pdf';
  nome_arquivo?: string;
  data_importacao?: string;
  documento?: string;
  detalhes?: string;
  contraparte?: string;
  descricao_original?: string;
}

/**
 * Regra de importação cadastrada pelo usuário no Firestore (coleção: regras_importacao).
 * Permite que o sistema aprenda padrões recorrentes e evite reclassificações manuais repetitivas.
 * Apenas administradores podem criar/editar/excluir regras.
 */
export interface RegraImportacao {
  id: string;
  /** Código Febraban do banco ('033' = Santander) ou '*' para qualquer banco */
  banco_codigo: string;
  /** ID da conta no sistema ou '*' para qualquer conta */
  conta_id: string;
  /** Campo da transação a casar: descrição, contraparte, favorecido, mensagem ou documento */
  campo: 'descricao' | 'contraparte' | 'favorecido' | 'mensagem' | 'documento';
  /** Operador de comparação */
  operador: 'contem' | 'igual' | 'comeca_com';
  /** Valor a casar (comparado após normalização: maiúsculo, sem acento) */
  valor: string;
  /** ID da categoria a sugerir automaticamente */
  categoria_id: string;
  /** Projeto a vincular automaticamente (opcional) */
  projeto_id?: string;
  /** Contato a vincular automaticamente (opcional) */
  contato_id?: string;
  /** Tipo de lançamento sugerido */
  tipoLancamento?: 'receita' | 'despesa' | 'transferencia';
  /** Se false, a regra está desabilitada sem precisar ser deletada */
  ativa: boolean;
  criadoEm: string;
  /** Contador de vezes que esta regra gerou uma sugestão aceita pelo usuário */
  usos: number;
}

/**
 * Modelo de recorrência mensal automática (Parte 23B).
 * Em vez de gerar 12 lançamentos de uma vez, o sistema mantém este modelo
 * e gera 1 lançamento por mês automaticamente.
 */
export interface RecorrenciaLancamento {
  id: string;
  tipo: 'despesa' | 'receita';
  /** Descrição limpa, sem sufixo como "[MENSAL 1/12]" */
  descricao: string;
  valor: number;
  /** Frequência da recorrência */
  frequencia: 'semanal' | 'mensal' | 'anual';
  /** Data de início no formato YYYY-MM-DD; define o dia do vencimento */
  data_inicio: string;
  conta_id: string;
  categoria_id: string;
  contato_id?: string;
  projeto_id?: string;
  forma_pagamento: FormaPagamento;
  observacoes?: string;
  ativa: boolean;
  /** Data de encerramento no formato YYYY-MM-DD (opcional) */
  data_encerramento?: string;
  /**
   * Última competência (YYYY-MM) para a qual lançamentos foram gerados.
   * A próxima geração começa no mês seguinte a este.
   */
  ultima_competencia_gerada: string;
  criado_em: string;
}

export type StatusAgendamento = 'ativo' | 'confirmado' | 'nao_localizado' | 'cancelado';

export interface AgendamentoLancamento {
  data: string; // YYYY-MM-DD
  conta_id: string;
  criado_em: string;
  status: StatusAgendamento;
  ultima_verificacao?: string;
  motivo_nao_localizado?: string;
}

/** Maquineta (cartão) cadastrada em Configurações: cada uma cai numa conta bancária (Parte 30). */
export interface Maquineta {
  id: string;
  nome: string; // Ex.: "Mercado Pago Point", "PagSeguro Moderninha"
  operadora?: string;
  conta_id: string; // conta onde o valor líquido é creditado
  taxa_percentual?: number; // taxa média cobrada sobre o bruto
  ativa: boolean;
}

/** Dados do faturamento de maquineta guardados no lançamento de receita. */
export interface DadosMaquinetaLancamento {
  maquineta_id: string;
  valor_bruto: number;
  taxa_percentual: number;
  taxa_valor: number;
  data_venda: string; // YYYY-MM-DD
}

export interface Lancamento {
  id: string;
  tipo: TipoLancamento;
  descricao: string;
  valor: number;
  valor_original?: number;
  juros_multa?: number;
  desconto?: number;
  data_vencimento: string; // YYYY-MM-DD
  data_pagamento: string | null; // YYYY-MM-DD
  status: StatusLancamento;
  conta_id: string;
  categoria_id: string;
  contato_id?: string;
  projeto_id?: string;
  forma_pagamento: FormaPagamento;
  recorrencia: 'nenhuma' | 'semanal' | 'mensal' | 'anual' | 'parcelado';
  parcela_atual?: number;
  total_parcelas?: number;
  grupo_parcelas_id?: string;
  grupo_recorrencia_id?: string;
  transferencia_vinculada_id?: string;
  conta_destino_id?: string;
  observacoes?: string;
  origem: 'manual' | 'folha' | 'transferencia' | 'ajuste' | 'extrato' | 'importacao';
  funcionario_id?: string;
  folha_id?: string;
  /** Natureza da receita: venda de mercadoria ou serviço (Parte 35). Obrigatória no faturamento de maquineta. */
  natureza_receita?: NaturezaReceita;
  /** Retirada de sócio (pró-labore, lucros, adiantamento ou reembolso) (Parte 36). */
  retirada_socio?: RetiradaSocio;
  /** O usuário conferiu um pagamento a sócio e disse que NÃO é retirada; some da lista de sugestões (Parte 41). */
  retirada_descartada?: boolean;
  /** Compra, custo ou venda de um veículo ou equipamento (Parte 37). */
  ativo_ref?: AtivoRef;
  /** Guarda a categoria que o lançamento tinha antes da revisão em lote, para poder desfazer (Parte 39). */
  revisao_categoria?: RevisaoCategoria;
  origem_importacao?: OrigemImportacao;
  /** Competência (YYYY-MM) à qual este lançamento pertence (Parte 23B) */
  competencia?: string;
  /** Metadados de agendamento bancário prévio (Parte 24E) */
  agendamento?: AgendamentoLancamento;
  /** Faturamento de maquineta (Parte 30): valor = líquido; bruto e taxa ficam aqui */
  maquineta?: DadosMaquinetaLancamento;
  criado_em: string;
}

/**
 * Registro de lote de importação de extrato bancário na coleção 'importacoes'.
 * Garante rastreabilidade, conciliação e capacidade de desfazer importações de forma reversível.
 */
export interface RegistroImportacao {
  id: string; // lote_id (ex: "lote-1729350000000-abcde")
  data: string; // data da execução (YYYY-MM-DD)
  usuario: string; // email do usuário que executou a importação
  banco_codigo: string;
  conta_id: string;
  nome_arquivo: string;
  formato: 'ofx' | 'xlsx' | 'pdf';
  periodo: { inicio: string; fim: string };
  totais: {
    lancadas: number;
    ignoradas: number;
    duplicadas: number;
    enriquecidas: number;
    vinculadas: number;
    total_creditos: number;
    total_debitos: number;
  };
  saldo_banco?: { valor: number; data: string; origem?: 'ofx_ledgerbal' | 'extrato_pdf' | 'usuario' };
  saldo_sistema_antes?: number;
  saldo_sistema_depois?: number;
  status: 'concluida' | 'desfeita' | 'parcial';
  criado_em: string;
  atualizado_em?: string;
  snapshot_enriquecidos?: Array<{
    lancamentoId: string;
    descricaoAnterior: string;
    origemImportacaoAnterior?: OrigemImportacao;
    observacoesAnterior?: string;
    statusAnterior?: StatusLancamento;
    dataPagamentoAnterior?: string | null;
    contaIdAnterior?: string;
    agendamentoAnterior?: AgendamentoLancamento;
    /** Parte 42: valores antes de ligar o pagamento do app ao lançamento do extrato (para o desfazer devolver tudo). */
    valorAnterior?: number;
    valorOriginalAnterior?: number | null;
    jurosMultaAnterior?: number | null;
    descontoAnterior?: number | null;
  }>;
  /** Armazena os valores anteriores caso o saldo inicial da conta tenha sido ajustado neste lote (para restauração em desfazer) */
  saldoInicialAnteriorConta?: number;
  dataSaldoInicialAnteriorConta?: string;
  saldoInicialAjustadoNesteLote?: boolean;
}

export interface ParamsImportacaoLote {
  loteId: string;
  usuario: string;
  contaId: string;
  bancoCodigo: string;
  bancoNome?: string;
  formato: 'ofx' | 'xlsx' | 'pdf';
  nomeArquivo: string;
  periodo: { inicio: string; fim: string };
  /** Conta de aplicação explicitamente escolhida pelo usuário para transferências Contamax */
  contaDestinoId?: string;
  /** Se o assistente ou usuário confirmou o ajuste do saldo inicial para conciliação */
  saldoInicialAjustado?: {
    novoSaldoInicial: number;
    novaDataSaldoInicial: string;
    saldoInicialAnterior: number;
    dataSaldoInicialAnterior: string;
  };
  itens: Array<{
    id: string;
    contaId?: string;
    transacao: {
      idTemporario: string;
      fitid?: string;
      data: string;
      valor: number;
      tipo: 'credito' | 'debito';
      descricaoOriginal: string;
      descricaoNormalizada: string;
      contraparte?: string;
      documento?: string;
      detalhes?: string;
      ordemNoDia: number;
      tipoOperacaoBanco?: string;
      contraparteNome?: string;
      contraparteDocumento?: string;
      documentoMascarado?: boolean;
      mensagemUsuario?: string;
      favorecido?: string;
      ehPropriaEmpresa?: boolean;
    };
    acao: 'incluir' | 'ignorar' | 'vincular';
    decisaoManual?: 'vincular' | 'novo' | 'ignorar';
    statusDeduplicacao?: string;
    tipoLancamento: 'receita' | 'despesa' | 'transferencia' | 'ajuste';
    categoriaId: string;
    projetoId?: string;
    contatoId?: string;
    natureza?: string;
    lancamentoExistenteId?: string;
    lembrarRegra?: boolean;
  }>;
  regrasACriar?: Array<Omit<RegraImportacao, 'id'>>;
  saldoBanco?: { valor: number; data: string };
  ajustarDataSaldoInicial?: boolean;
  novaDataSaldoInicial?: string;
  /** Saldo informado pelo banco ou digitado pelo usuário (Parte 18C - Regra Única) */
  saldoInformado?: {
    valor: number;
    data: string;
    isDisponivel?: boolean;
    origem?: 'ledgerbal' | 'digitado' | 'ofx_ledgerbal' | 'extrato_pdf' | 'usuario';
  };
}

export interface ResultadoImportacaoLote {
  sucesso: boolean;
  loteId: string;
  contaId?: string;
  totais: {
    lancadas: number;
    ignoradas: number;
    duplicadas: number;
    enriquecidas: number;
    vinculadas: number;
    total_creditos: number;
    total_debitos: number;
  };
  saldoAntes: number;
  saldoDepois: number;
  diferencaConciliacao?: number;
  mensagem?: string;
  /** Contas afetadas pela importação com saldo antes e depois — para exibição de transparência */
  contasAfetadas?: Array<{
    contaId: string;
    contaNome: string;
    saldoAntes: number;
    saldoDepois: number;
  }>;
  /** Lançamentos gravados e confirmados com sucesso no Firestore (Parte 16C) */
  confirmadosServidor?: number;
  /** Avisos ocorridos durante a gravação (ex: lançamentos não encontrados para enriquecimento) (Parte 16C) */
  avisos?: string[];
  /** Status final da persistência do lote (Parte 16C) */
  statusLote?: 'concluida' | 'parcial';
  /** Saldo inicial definido ou recalculado nesta importação (Parte 18C / 21B) */
  saldoInicialDefinido?: {
    novoSaldoInicial: number;
    novaDataSaldoInicial: string;
  };
  /** Sinaliza se a conta ainda não possui nenhum saldo de referência bancária conhecido (Parte 21B) */
  saldoInicialPendente?: boolean;
  /** Saldo de referência ativo na conta após a importação (Parte 21B) */
  saldoReferenciaConta?: {
    valor: number;
    data: string;
    origem: 'ofx_ledgerbal' | 'extrato_pdf' | 'usuario';
    lote_id?: string;
  };
  /** Erro de conferência caso o saldo do app não coincida com o saldo informado (Parte 18C) */
  erroConferenciaSaldo?: string;
}

export interface LancamentoAnomaloAuditoria {
  id: string;
  descricao: string;
  valor: number;
  tipo: string;
  contaId: string;
  contaNome: string;
  motivo: string;
  loteId?: string;
}

export interface ResultadoAuditoriaReparo {
  dryRun: boolean;
  totalAnomalias: number;
  lancamentosIndevidos: LancamentoAnomaloAuditoria[];
  saldosPorConta: Array<{
    contaId: string;
    contaNome: string;
    saldoAtual: number;
    saldoProjetado: number;
    diferenca: number;
  }>;
  mensagem: string;
}

export interface ResultadoAjusteSaldoInicialLedgerbal {
  sucesso: boolean;
  saldoInicialAnterior: number;
  saldoInicialNovo: number;
  dataSaldoInicialAnterior: string;
  dataSaldoInicialNova: string;
  saldoFinalAposAjuste: number;
  diferenca: number;
  mensagem: string;
}

export interface ResultadoDesfazerImportacao {
  sucesso: boolean;
  loteId: string;
  lancamentosRemovidos: number;
  lancamentosRestaurados: number;
  mensagem?: string;
}




export interface UsuarioAutorizado {
  id: string;
  nome: string;
  email: string;
  papel: PapelUsuario;
  data_adicionado: string;
  adicionado_por?: string;
  foto?: string;
}

export interface ConfiguracoesEmpresa {
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  inscricao_estadual?: string;
  telefone: string;
  email: string;
  endereco: string;
  cidade_uf: string;
  chave_pix: string;
  aliquota_imposto_padrao: number; // % Ex: 6.5
  encargos_fgts: number; // % Ex: 8.0
  encargos_inss: number; // % Ex: 20.0
  balanco_manual?: ItemManualBalanco[];
  /** Feriados municipais, estaduais e pontos facultativos cadastrados para RH/contabilidade (Parte 27). */
  feriados_extras?: FeriadoCalendario[];
  /** Maquinetas de cartão e a conta bancária de cada uma (Parte 30). */
  maquinetas?: Maquineta[];
  /** Custos fixos mensais cadastrados à mão (aluguéis, internet, contabilidade etc.) (Parte 33). */
  custos_fixos?: CustoFixo[];
  /** Dados do Cartão CNPJ, contrato social e inscrição estadual (Parte 34). */
  dados_cadastrais?: DadosCadastraisEmpresa;
  /** Margem líquida mínima desejada nos projetos, em % (Parte 38). */
  margem_minima_projetos?: number;
}

export interface CnaeEmpresa {
  /** Código com 7 dígitos, mostrado como 47.42-3-00. */
  codigo: string;
  descricao: string;
}

export interface SocioEmpresa {
  nome: string;
  /** Participação no capital, em %. */
  participacao_percentual: number;
  administrador: boolean;
  /** Quotas do capital social (valor nominal R$ 1,00 cada, conforme o contrato). */
  quotas?: number;
  /** Data do registro na Junta Comercial em que o sócio entrou (AAAA-MM-DD). */
  data_ingresso?: string;
}

/** Veículos e equipamentos da empresa (Parte 37). */
export type CategoriaAtivo = 'veiculo' | 'equipamento';
/** Uso próprio (imobilizado) ou compra para revenda (estoque). */
export type FinalidadeAtivo = 'uso' | 'revenda';
export type StatusAtivo = 'em_estoque' | 'em_uso' | 'vendido' | 'baixado';
export type TipoVencimentoAtivo = 'ipva' | 'seguro' | 'licenciamento' | 'revisao' | 'garantia' | 'outro';

export interface CustoAtivo {
  id: string;
  descricao: string;
  valor: number;
  data: string;
  lancamento_id?: string;
}

export interface VencimentoAtivo {
  id: string;
  tipo: TipoVencimentoAtivo;
  data: string;
  valor?: number;
  descricao?: string;
}

export interface Ativo {
  id: string;
  categoria: CategoriaAtivo;
  finalidade: FinalidadeAtivo;
  status: StatusAtivo;
  descricao: string;
  marca?: string;
  modelo?: string;
  /** Placa e RENAVAM (veículo) ou número de série (equipamento). */
  identificacao?: string;
  ano?: number;
  data_compra: string;
  valor_compra: number;
  fornecedor?: string;
  nf_compra?: string;
  financiado?: boolean;
  lancamento_compra_id?: string;
  custos: CustoAtivo[];
  /** Projeto em que o equipamento foi aplicado ou ao qual está reservado. */
  projeto_id?: string;
  data_venda?: string;
  valor_venda?: number;
  comprador?: string;
  nf_venda?: string;
  lancamento_venda_id?: string;
  vencimentos: VencimentoAtivo[];
  observacoes?: string;
  criado_em: string;
}

/** Registro de uma troca de categoria feita pela revisão de categorias genéricas (Parte 39). */
export interface RevisaoCategoria {
  categoria_anterior_id: string;
  revisado_em: string;
  /** De onde veio a sugestão aplicada (regra, contato, histórico, palavra-chave ou descrição repetida). */
  origem: string;
}

/** Liga um lançamento a um veículo ou equipamento (Parte 37). */
export interface AtivoRef {
  ativo_id: string;
  papel: 'compra' | 'custo' | 'venda';
  finalidade: FinalidadeAtivo;
}

/** Natureza da retirada de um sócio (Parte 36). */
export type NaturezaRetirada = 'prolabore' | 'lucros' | 'adiantamento_lucros' | 'reembolso';

/** Marca um lançamento de despesa como retirada de sócio. */
export interface RetiradaSocio {
  socio_nome: string;
  natureza: NaturezaRetirada;
  /** Ata ou combinado que aprovou a distribuição, quando ela não segue a participação dos sócios. */
  deliberacao?: string;
}

/** Natureza da receita para separar comércio (venda de mercadoria) de serviço (Parte 35). */
export type NaturezaReceita = 'venda' | 'servico';

export type RegimeTributario = 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | 'nao_informado';

/** Dados cadastrais da empresa vindos do Cartão CNPJ, do contrato social e da inscrição estadual (Parte 34). */
export interface DadosCadastraisEmpresa {
  natureza_juridica: string;
  /** Porte: ME, EPP ou demais. */
  porte: string;
  /** Data de abertura (AAAA-MM-DD). */
  data_abertura: string;
  situacao_cadastral?: string;
  capital_social: number;
  regime_tributario: RegimeTributario;
  inscricao_municipal?: string;
  cnae_principal: CnaeEmpresa;
  cnaes_secundarios: CnaeEmpresa[];
  socios: SocioEmpresa[];
  observacoes?: string;
  atualizado_em?: string;
  /** Registro na Junta Comercial (NIRE) e CEP da sede, do contrato social e do Cartão CNPJ (Parte 35). */
  nire?: string;
  cep?: string;
  nome_empresarial_anterior?: string;
  /** Data do registro da última alteração contratual (AAAA-MM-DD). */
  ultima_alteracao_contratual?: string;
  /** 'documentos' = veio do Cartão CNPJ/contrato social; 'usuario' = alguém editou na tela. */
  origem?: 'documentos' | 'usuario';
  /** Versão da carga dos documentos; sobe quando entram dados novos dos documentos. */
  versao_documentos?: number;
}

/** Custo que a empresa paga todo mês, cadastrado manualmente (Parte 33). A folha entra automática, fora desta lista. */
export interface CustoFixo {
  id: string;
  descricao: string;
  categoria: string;
  valor: number;
  /** Dia do mês do vencimento (1 a 31). Em meses curtos vale o último dia. */
  dia_vencimento: number;
  forma_pagamento?: FormaPagamento;
  conta_id?: string;
  favorecido?: string;
  observacao?: string;
  ativo: boolean;
}

export interface ResumoSaldoConta {
  conta: ContaBancaria;
  saldo_inicial: number;
  total_receitas_pagas: number;
  total_despesas_pagas: number;
  saldo_real: number; // saldo_inicial + receitas_pagas - despesas_pagas
  saldo_disponivel_total: number; // saldo_real + limite_cheque_especial
  limite_cheque_total: number;
  cheque_especial_utilizado: number; // máx(0, -saldo_real)
  cheque_especial_disponivel: number; // limite - utilizado
  usando_cheque_especial: boolean;
  percentual_cheque_usado: number; // % do limite utilizado
  alerta_critico_cheque: boolean; // utilizado > 80% do limite
  custo_juros_mensal_estimado: number; // valor utilizado * (taxa/100)
  custo_juros_diario_estimado: number; // custo mensal / 30
}

export type StatusFuncionario = 'ativo' | 'ferias' | 'afastado' | 'desligado';

export type TipoContratoFuncionario = 'CLT' | 'PJ' | 'temporario' | 'estagiario' | 'diarista' | 'prolabore';

export type SetorFuncionario =
  | 'Instalação'
  | 'Comercial'
  | 'Administrativo'
  | 'Projetos'
  | 'Operações'
  | 'Engenharia'
  | 'Diretoria'
  | 'Outro';

export type FormaRemuneracao = 'mensal' | 'quinzenal' | 'diaria' | 'hora';

export type TipoLancamentoFolha =
  | 'salario'
  | 'adiantamento'
  | 'vale'
  | 'comissao'
  | 'hora_extra'
  | 'bonus'
  | 'desconto'
  | 'ferias'
  | 'decimo_terceiro'
  | 'rescisao'
  | 'reembolso'
  | 'outro';

export interface BeneficioFuncionario {
  id: string;
  nome: string;
  valor: number;
}

export interface OcorrenciaFuncionario {
  id: string;
  data: string; // YYYY-MM-DD
  tipo: 'falta' | 'atestado' | 'advertencia' | 'elogio' | 'outro';
  descricao: string;
  registrado_em: string;
}

/** 'inss_clt' = tabela progressiva 2026 sobre o bruto; 'inss_prolabore' = 11% limitado ao teto (valor/base ignorados). */
export type TipoDescontoRecorrente = 'percentual' | 'fixo' | 'inss_clt' | 'inss_prolabore';
export interface DescontoRecorrente { id: string; nome: string; tipo: TipoDescontoRecorrente; valor: number; base: 'salario_base' | 'bruto'; ativo: boolean; }

/** Uma linha do espelho de ponto (Parte 32). Horários em HH:MM; '-' do relatório vira undefined. */
export interface DiaPonto {
  data: string; // YYYY-MM-DD
  semana: string; // Seg, Ter...
  entrada?: string;
  saida_almoco?: string;
  retorno_almoco?: string;
  saida?: string;
  total_horas?: number; // total do relatório, em horas decimais
  tipo_dia: string; // texto do relatório: Normal, H.Extra 50%, Feriado...
  observacoes: string;
}

export interface AjustePonto {
  numero: string;
  data: string; // YYYY-MM-DD
  batida: string;
  horario_original: string;
  horario_solicitado: string;
  situacao: string; // Aprovado, Reprovado, Pendente...
  texto: string;
}

/** Decisão do RH/contabilidade sobre as horas de um período (Parte 32). */
export interface DecisaoBancoHoras {
  base: 'relatorio' | 'calculado';
  saldo_anterior_min: number;
  saldo_periodo_min: number;
  /** minutos pagos como hora extra 50% / 100% (saem do banco) */
  pagar_he50_min: number;
  pagar_he100_min: number;
  valor_hora: number;
  valor_total: number;
  /** saldo depois da decisão: vira o saldo anterior do mês seguinte */
  saldo_final_min: number;
  lancamento_folha_id?: string;
  decidido_por: string;
  decidido_em: string;
  observacoes?: string;
}

export interface PeriodoPonto {
  id: string; // AAAA-MM
  competencia: string; // MM/AAAA
  inicio: string;
  fim: string;
  importado_em: string;
  importado_por?: string;
  nome_arquivo?: string;
  expediente: { entrada: string; almoco_inicio: string; almoco_fim: string; saida: string };
  dias: DiaPonto[];
  /** Resumo impresso no relatório, em minutos (positivo = crédito, negativo = débito). */
  resumo_relatorio: {
    he50_min: number;
    he100_min: number;
    faltas_min: number; // sempre <= 0
    dias_abonados: number;
    saldo_periodo_min: number;
    saldo_anterior_min: number;
    saldo_acumulado_min: number;
    total_trabalhado_min: number;
  };
  ajustes: AjustePonto[];
  decisao?: DecisaoBancoHoras;
}

export interface Funcionario {
  id: string;
  // 1. Dados Pessoais
  nome: string;
  cpf: string;
  rg: string;
  data_nascimento: string; // YYYY-MM-DD
  telefone: string;
  email: string;
  endereco: string;
  contato_emergencia_nome: string;
  contato_emergencia_telefone: string;
  foto?: string;

  // 2. Contrato
  cargo: string;
  setor: SetorFuncionario;
  tipo_contrato: TipoContratoFuncionario;
  data_admissao: string; // YYYY-MM-DD
  data_desligamento?: string | null;
  status: StatusFuncionario;
  carga_horaria: string; // Ex: "44h semanais"
  ctps_pis?: string;

  // 3. Remuneração
  salario_base: number;
  forma_remuneracao: FormaRemuneracao;
  dia_pagamento: number; // Dia do mês (ex: 5)
  comissao_tipo: 'percentual' | 'fixo';
  comissao_valor: number; // % ou R$
  adicional_tipo: 'nenhum' | 'periculosidade' | 'insalubridade' | 'outro';
  adicional_percentual: number; // Ex: 30% periculosidade
  adicional_valor_fixo: number;

  // 4. Benefícios Mensais
  beneficios: BeneficioFuncionario[];

  // 5. Encargos e Provisões
  inss_patronal_percentual: number; // Padrão 20%
  fgts_percentual: number; // Padrão 8%
  provisao_ferias_percentual: number; // Padrão 11.11% (1/12 + 1/3)
  provisao_13_percentual: number; // Padrão 8.33% (1/12)
  outros_encargos_percentual: number;

  // 6. Dados Bancários
  banco: string;
  agencia: string;
  conta: string;
  tipo_chave_pix: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';
  chave_pix: string;

  // 7. Observações e Ocorrências
  observacoes?: string;
  ocorrencias?: OcorrenciaFuncionario[];
  pagamento_quinzenal?: { dia_1: number; dia_2: number; modo: 'percentual' | 'fixo'; valor_1: number; valor_2: number | null };
  descontos_recorrentes?: DescontoRecorrente[];
  /** Espelhos de ponto importados, um por mês (Parte 32). */
  registros_ponto?: PeriodoPonto[];
  /** Benefícios por dia trabalhado (Parte 27): somados ao custo no lugar de VT/alimentação fixos. */
  vt_valor_passagem?: number;
  vt_passagens_por_dia?: number;
  alimentacao_valor_dia?: number;
  criado_em: string;
}

export interface LancamentoFolha {
  id: string;
  funcionario_id: string;
  lancamento_id?: string; // ID vinculado na tabela de lançamentos / contas a pagar
  tipo: TipoLancamentoFolha;
  descricao: string;
  competencia: string; // MM/AAAA, ex: "10/2026"
  valor: number;
  tipo_operacao: 'provento' | 'desconto'; // 'provento' soma no pagamento, 'desconto' subtrai
  data_prevista: string; // YYYY-MM-DD
  data_pagamento: string | null; // YYYY-MM-DD
  status: 'pendente' | 'pago' | 'cancelado';
  conta_id: string;
  descontado_em_folha?: boolean; // Para adiantamentos que já foram totalmente abatidos do salário
  adiantamento_vinculado_id?: string;
  abatimentos?: Array<{ folha_id: string; valor: number }>;
  periodo?: 'mensal' | 'q1' | 'q2';
  observacoes?: string;
  criado_em: string;
}

export interface ItemDescontoFolha {
  chave: string;
  descricao: string;
  valor: number;
}

export interface ResultadoCalculoFolha {
  salarioBase: number;
  adicionais: number;
  proventosAvulsos: number;
  bruto: number;
  descontos: ItemDescontoFolha[];
  totalDescontos: number;
  adiantamentosAbatidos: number;
  liquido: number;
  adiantamentosDetalhados?: LancamentoFolha[];
}

export interface RegistroAuditoria {
  id: string;
  data_hora: string; // ISO string
  usuario_nome: string;
  usuario_email: string;
  modulo: 'lancamentos' | 'funcionarios' | 'projetos' | 'contas' | 'contatos' | 'categorias' | 'folha' | 'sistema' | 'importacoes' | 'regras_importacao';
  acao: 'criacao' | 'edicao' | 'exclusao' | 'pagamento' | 'estorno' | 'importacao' | 'desfazer' | 'reset';
  descricao: string;
  detalhes?: string;
}

export interface AlertaItem {
  id: string;
  tipo: 'vencendo_hoje' | 'vencendo_amanha' | 'atrasada' | 'saldo_negativo' | 'projecao_negativa' | 'ferias_vencendo';
  titulo: string;
  descricao: string;
  severidade: 'critico' | 'aviso' | 'info';
  data?: string;
  linkPagina?: 'painel' | 'contas' | 'lancamentos' | 'pagar' | 'receber' | 'projetos' | 'funcionarios' | 'relatorios' | 'cadastros' | 'configuracoes';
  lido?: boolean;
}

export interface ImpactoContaReinicio {
  conta_id: string;
  conta_nome: string;
  saldo_antes: number;
  saldo_depois: number;
  transferencias_removidas: number;
  diferenca: number;
}

export interface DryRunReinicioConta {
  conta_id: string;
  conta_nome: string;
  saldo_antes: number;
  saldo_depois: number;
  saldo_inicial_atual: number;
  novo_saldo_inicial: number;
  nova_data_saldo_inicial?: string;
  zerar_saldo_inicial: boolean;
  total_lancamentos_removidos: number;
  total_transferencias_removidas: number;
  total_lotes_afetados: number;
  total_ajustes_removidos: number;
  contas_afetadas: ImpactoContaReinicio[];
  preservados: {
    manuais: number;
    folha: number;
    contas_pagar_receber: number;
    transferencias_manuais: number;
    total: number;
  };
}

export interface ResumoSaldoContaPosReinicio {
  conta_id: string;
  conta_nome: string;
  saldo_real: number;
  limite_credito: number;
  cheque_utilizado: number;
}

export interface ResultadoReinicioConta {
  sucesso: boolean;
  mensagem: string;
  removidos: number;
  lotes_desfeitos: number;
  backup_timestamp: string;
  saldos_finais: ResumoSaldoContaPosReinicio[];
}

// ─── PARTE 18A: Exclusão Completa e Segura de Conta Bancária ───────────────────
export interface ImpactoOutraContaExclusao {
  conta_id: string;
  conta_nome: string;
  saldo_antes: number;
  saldo_depois: number;
  diferenca: number;
  quantidade_transferencias: number;
  valores_transferencias: number[];
}

export interface DryRunExclusaoConta {
  conta: ContaBancaria;
  total_lancamentos_conta: number;
  discriminacao_lancamentos: {
    importados: number;
    manuais: number;
    pendentes_pagar_receber: number;
    folha: number;
    transferencias: number;
  };
  total_transferencias_outras_contas: number;
  outras_contas_afetadas: ImpactoOutraContaExclusao[];
  total_lotes_importacoes: number;
  total_regras_importacao: number;
  registros_folha_sem_conta: number;
  bloqueado_por_transferencias: boolean;
  motivo_bloqueio?: string;
}

export interface ParamsExclusaoConta {
  contaId: string;
  nomeConfirmacao: string;
  excluirContrapartidasTransferencias?: boolean;
  usuarioEmail?: string;
}

export interface ResultadoExclusaoConta {
  sucesso: boolean;
  conta_id: string;
  conta_nome: string;
  total_lancamentos_excluidos: number;
  total_contrapartidas_excluidas: number;
  total_lotes_excluidos: number;
  total_regras_excluidas: number;
  registros_folha_desvinculados: number;
  backup_json?: string;
  mensagem?: string;
  lancamentosRemovidosAntesDaFalha?: number;
}

// ─── PARTE 18B: Limpeza de Histórico Órfão de Contas Bancárias ────────────────
export interface TransferenciaOrfaInfo {
  lancamento_orfao_id: string;
  tipo_orfao: TipoLancamento;
  valor: number;
  data: string;
  descricao: string;
  conta_inexistente_id: string;
  conta_existente_id: string;
  conta_existente_nome: string;
  lancamento_existente_id: string;
  saldo_atual_conta_existente: number;
  efeito_no_saldo: string;
}

export interface GrupoOrfao {
  conta_id: string;
  total_lancamentos: number;
  data_mais_antiga: string;
  data_mais_recente: string;
  total_entradas: number;
  total_saidas: number;
  total_lotes_importacao: number;
  total_regras_importacao: number;
  transferencias_com_contas_existentes: TransferenciaOrfaInfo[];
}

export interface ContaExistenteImpactoOrfao {
  conta_id: string;
  conta_nome: string;
  saldo_atual: number;
  quantidade_transferencias: number;
}

export interface DryRunLimparOrfaos {
  total_lancamentos_orfaos: number;
  total_lotes_orfaos: number;
  total_regras_orfaos: number;
  total_transferencias_com_contas_existentes: number;
  grupos: GrupoOrfao[];
  contas_existentes_afetadas: ContaExistenteImpactoOrfao[];
  tem_orfaos_para_limpar: boolean;
}

export interface ParamsLimparOrfaos {
  textoConfirmacao: string; // Deve ser "LIMPAR"
  removerOrfaosComTransferencia?: boolean; // Opção explícita para órfãos contrapartida de conta existente
  usuarioEmail?: string;
}

export interface ResultadoLimparOrfaos {
  sucesso: boolean;
  total_lancamentos_excluidos: number;
  total_lancamentos_preservados: number;
  total_lotes_excluidos: number;
  total_regras_excluidas: number;
  total_contrapartidas_desvinculadas: number;
  backup_json?: string;
  mensagem: string;
}

// ============================================================
// TIPOS DA PARTE 24A: MESCLAGEM DE CATEGORIAS DUPLICADAS
// ============================================================

export interface GrupoMesclagemCategoria {
  chave: string;
  nomeNormalizado: string;
  tipo: TipoLancamento;
  canonica: Categoria;
  duplicadas: Categoria[];
  totalReferencias: number;
}

export interface DryRunMesclarCategorias {
  total_grupos_duplicados: number;
  total_categorias_duplicadas: number;
  total_referencias_afetadas: number;
  grupos: GrupoMesclagemCategoria[];
  tem_duplicadas_para_mesclar: boolean;
}

export interface ParamsMesclarCategorias {
  textoConfirmacao: string; // Deve ser "MESCLAR"
  usuarioEmail?: string;
}

export interface ResultadoMesclarCategorias {
  sucesso: boolean;
  total_categorias_mescladas: number;
  total_lancamentos_reapontados: number;
  total_recorrencias_reapontadas: number;
  total_regras_reapontadas: number;
  total_folhas_reapontadas: number;
  total_rascunhos_reapontados: number;
  backup_json?: string;
  mensagem: string;
}




