import React, { useState, useEffect, useMemo, useRef } from 'react';
import { dbService, subscribe } from '../services/storage';
import { cabecalhoEmpresa } from '../utils/dadosEmpresa';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { formatarMoeda, formatarDataBR, formatarCpfCnpj, formatarTelefone, obterHojeISO } from '../utils/formatters';
import { exportarFolhaCSV } from '../utils/csvExporter';
import { dividirQuinzenas, dataDoDiaNaCompetencia, ConfigQuinzenal, CONFIG_QUINZENAL_PADRAO } from '../utils/quinzena';
import { calcularDescontosRecorrentes } from '../utils/descontos';
import { calcularBeneficiosPorDia } from '../utils/folha/diasUteis';
import { BancoHorasPanel } from '../components/BancoHorasPanel';
import type { TipoDescontoRecorrente } from '../types';
import {
  Funcionario,
  LancamentoFolha,
  TipoLancamentoFolha,
  StatusFuncionario,
  TipoContratoFuncionario,
  SetorFuncionario,
  FormaRemuneracao,
  BeneficioFuncionario,
  OcorrenciaFuncionario,
  ContaBancaria,
  Lancamento,
  DescontoRecorrente,
} from '../types';
import { Modal } from '../components/Modal';
import { ModalPagarReceber } from '../components/ModalPagarReceber';
import { Logo } from '../components/Logo';
import { PrintPortal } from '../components/PrintPortal';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Users,
  UserCheck,
  UserPlus,
  DollarSign,
  CreditCard,
  Calendar,
  Building2,
  Briefcase,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Search,
  Filter,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Check,
  Printer,
  Download,
  ChevronRight,
  Eye,
  TrendingUp,
  TrendingDown,
  Layers,
  Award,
  FileText,
  X,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  Phone,
  Mail,
  MapPin,
  HeartHandshake,
  Percent,
  CheckSquare,
  Square,
  BadgeAlert,
  Wallet,
  Receipt,
  History
} from 'lucide-react';

const SETORES: SetorFuncionario[] = [
  'Instalação',
  'Comercial',
  'Administrativo',
  'Projetos',
  'Engenharia',
  'Operações',
  'Diretoria',
  'Outro',
];

const TIPOS_CONTRATO: { id: TipoContratoFuncionario; label: string }[] = [
  { id: 'CLT', label: 'CLT (Efetivo)' },
  { id: 'PJ', label: 'PJ / Autônomo' },
  { id: 'temporario', label: 'Temporário' },
  { id: 'estagiario', label: 'Estagiário' },
  { id: 'diarista', label: 'Diarista' },
  { id: 'prolabore', label: 'Pró-labore (Sócio/CEO)' },
];

const formatarTipoContratoLabel = (tipo: string): string => {
  if (tipo === 'prolabore') return 'Pró-labore';
  return tipo;
};

const TIPOS_LANCAMENTO_FOLHA: { id: TipoLancamentoFolha; label: string; tipoOperacao: 'provento' | 'desconto' }[] = [
  { id: 'salario', label: 'Salário Base', tipoOperacao: 'provento' },
  { id: 'adiantamento', label: 'Adiantamento (Vale)', tipoOperacao: 'desconto' },
  { id: 'vale', label: 'Vale Transporte / Refeição', tipoOperacao: 'provento' },
  { id: 'comissao', label: 'Comissão de Vendas', tipoOperacao: 'provento' },
  { id: 'hora_extra', label: 'Horas Extras', tipoOperacao: 'provento' },
  { id: 'bonus', label: 'Bônus / Premiação', tipoOperacao: 'provento' },
  { id: 'desconto', label: 'Desconto Diversos', tipoOperacao: 'desconto' },
  { id: 'ferias', label: 'Férias (+1/3)', tipoOperacao: 'provento' },
  { id: 'decimo_terceiro', label: '13º Salário', tipoOperacao: 'provento' },
  { id: 'rescisao', label: 'Rescisão Contratual', tipoOperacao: 'provento' },
  { id: 'reembolso', label: 'Reembolso de Despesas', tipoOperacao: 'provento' },
  { id: 'outro', label: 'Outros Proventos', tipoOperacao: 'provento' },
];

export const Funcionarios: React.FC = () => {
  const { isAdmin } = useAuth();
  const { formatarValor } = usePrivacy();

  // Estados principais
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [lancamentosFolha, setLancamentosFolha] = useState<LancamentoFolha[]>([]);
  const [contas, setContas] = useState<ContaBancaria[]>([]);

  // Abas superiores da página: 'colaboradores' | 'folha_mes'
  const [abaPrincipal, setAbaPrincipal] = useState<'colaboradores' | 'folha_mes' | 'banco_horas'>('colaboradores');

  // Filtros da lista
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroSetor, setFiltroSetor] = useState<string>('todos');
  const [filtroContrato, setFiltroContrato] = useState<string>('todos');

  // Competência ativa para Folha do Mês (MM/AAAA)
  const hoje = new Date();
  const mesAtualStr = String(hoje.getMonth() + 1).padStart(2, '0');
  const anoAtualStr = String(hoje.getFullYear());
  const [competenciaAtiva, setCompetenciaAtiva] = useState<string>(`${mesAtualStr}/${anoAtualStr}`);

  // Modais
  const [modalCadastroAberto, setModalCadastroAberto] = useState(false);
  const [funcionarioEditando, setFuncionarioEditando] = useState<Funcionario | null>(null);

  // Ficha do Funcionário
  const [funcionarioSelecionado, setFuncionarioSelecionado] = useState<Funcionario | null>(null);
  const [abaFicha, setAbaFicha] = useState<'financeiro' | 'resumo_anual' | 'dados' | 'ocorrencias'>('financeiro');

  // Modal Novo Lançamento na Folha do Funcionário
  const [modalNovoLancFolhaAberto, setModalNovoLancFolhaAberto] = useState(false);
  const [modalPagarFolhaAberto, setModalPagarFolhaAberto] = useState(false);
  const [lancamentoParaPagar, setLancamentoParaPagar] = useState<Lancamento[]>([]);

  // Modal Pagar Todos em Lote (Folha do Mês)
  const [modalPagarTodosAberto, setModalPagarTodosAberto] = useState(false);
  const [selecionadosLoteFolha, setSelecionadosLoteFolha] = useState<string[]>([]);
  const [modoLote, setModoLote] = useState<'proxima' | 'todas' | 'q1' | 'q2'>('proxima');

  // Modal de Impressão da Folha
  const [modalImpressaoAberto, setModalImpressaoAberto] = useState(false);
  const [impressaoModo, setImpressaoModo] = useState<'geral' | 'recibos'>('geral');
  const [impressaoFuncionarioId, setImpressaoFuncionarioId] = useState<string>('todos');
  const [modalHistoricoAberto, setModalHistoricoAberto] = useState(false);

  // Cópia de PIX Feedback
  const [copiouPixId, setCopiouPixId] = useState<string | null>(null);

  // F9: Pagamentos de folha sem despesa no caixa
  const [folhasPagasSemDespesaCount, setFolhasPagasSemDespesaCount] = useState<number>(0);
  // A8: parcelas reconciliadas (volta para pendente)
  const [folhasReconciliadasCount, setFolhasReconciliadasCount] = useState<number>(0);
  const reconciliouRef = useRef(false);

  const carregarDados = () => {
    setFuncionarios(dbService.getFuncionarios());
    setLancamentosFolha(dbService.getLancamentosFolha());
    setContas(dbService.getContas().filter(c => c.ativa));
  };

  useEffect(() => {
    carregarDados();
    const unsubF = subscribe('funcionarios', carregarDados);
    const unsubLF = subscribe('folha', carregarDados);
    const unsubC = subscribe('contas', carregarDados);
    const unsubL = subscribe('lancamentos', carregarDados);

    return () => {
      unsubF();
      unsubLF();
      unsubC();
      unsubL();
    };
  }, []);

  // F9: Tenta vincular folhas pendentes e conta folhas pagas sem despesa (somente isAdmin)
  useEffect(() => {
    if (!isAdmin) return;

    const executarVinculacaoEContagem = () => {
      if (dbService.isCarregado()) {
        // A8 e A2: reconciliar apenas na primeira execução para evitar incoerência por atualizações parciais
        if (!reconciliouRef.current) {
          reconciliouRef.current = true;
          const reconciliadas = dbService.reconciliarPagamentosDeFolha();
          if (reconciliadas > 0) {
            setFolhasReconciliadasCount((prev) => prev + reconciliadas);
          }
        }
        dbService.vincularFolhasPendentesSemDespesa();
        setFolhasPagasSemDespesaCount(dbService.contarFolhasPagasSemDespesa());
      }
    };

    executarVinculacaoEContagem();

    const unsubLF = subscribe('folha', executarVinculacaoEContagem);
    const unsubL = subscribe('lancamentos', executarVinculacaoEContagem);

    return () => {
      unsubLF();
      unsubL();
    };
  }, [isAdmin]);

  // Mantém funcionarioSelecionado atualizado quando a lista muda
  useEffect(() => {
    if (funcionarioSelecionado) {
      const atual = funcionarios.find(f => f.id === funcionarioSelecionado.id);
      if (atual) setFuncionarioSelecionado(atual);
    }
  }, [funcionarios]);

  // CÁLCULOS DO TOPO
  const metricasTopo = useMemo(() => {
    const ativos = funcionarios.filter(f => f.status === 'ativo');
    let totalSalarioBaseAtivos = 0;
    let custoTotalEncargos = 0;

    ativos.forEach(f => {
      const c = dbService.calcularCustoTotalFuncionario(f);
      totalSalarioBaseAtivos += f.salario_base;
      custoTotalEncargos += c.custoTotalMensal;
    });

    // Lançamentos da competência ativa (ignora tipo === 'desconto')
    const eventosComp = lancamentosFolha.filter(
      l => l.competencia === competenciaAtiva && l.tipo !== 'desconto'
    );
    const totalPagoMes = eventosComp
      .filter(l => l.status === 'pago')
      .reduce((acc, l) => acc + l.valor, 0);
    const totalPendenteMes = eventosComp
      .filter(l => l.status === 'pendente')
      .reduce((acc, l) => acc + l.valor, 0);

    return {
      totalAtivos: ativos.length,
      totalFolhaBase: totalSalarioBaseAtivos,
      custoTotalEncargos,
      totalPagoMes: Math.max(0, totalPagoMes),
      totalPendenteMes: Math.max(0, totalPendenteMes),
    };
  }, [funcionarios, lancamentosFolha, competenciaAtiva]);

  // FILTRAGEM DE FUNCIONÁRIOS
  const funcionariosFiltrados = useMemo(() => {
    return funcionarios.filter(f => {
      if (filtroStatus !== 'todos' && f.status !== filtroStatus) return false;
      if (filtroSetor !== 'todos' && f.setor !== filtroSetor) return false;
      if (filtroContrato !== 'todos' && f.tipo_contrato !== filtroContrato) return false;
      if (busca) {
        const q = busca.toLowerCase();
        const nomeOk = f.nome.toLowerCase().includes(q);
        const cargoOk = f.cargo.toLowerCase().includes(q);
        const cpfOk = f.cpf.replace(/\D/g, '').includes(q.replace(/\D/g, ''));
        const emailOk = f.email.toLowerCase().includes(q);
        if (!nomeOk && !cargoOk && !cpfOk && !emailOk) return false;
      }
      return true;
    });
  }, [funcionarios, filtroStatus, filtroSetor, filtroContrato, busca]);

  // E1: Auxiliar — parcelas de salário do funcionário na competência ativa (exceto canceladas, ordenadas por data_prevista)
  const parcelasSalario = (funcionarioId: string): LancamentoFolha[] =>
    lancamentosFolha
      .filter(
        l =>
          l.funcionario_id === funcionarioId &&
          l.competencia === competenciaAtiva &&
          l.tipo === 'salario' &&
          l.status !== 'cancelado'
      )
      .sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));

  const parcelasSalarioAtuais = (funcionarioId: string): LancamentoFolha[] =>
    dbService
      .getLancamentosFolha()
      .filter(
        l =>
          l.funcionario_id === funcionarioId &&
          l.competencia === competenciaAtiva &&
          l.tipo === 'salario' &&
          l.status !== 'cancelado'
      )
      .sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));

  // E2: Status de pagamento do mês usando parcelasSalario
  const getStatusPagamentoMes = (funcionarioId: string) => {
    const parcelas = parcelasSalario(funcionarioId);
    if (parcelas.length === 0)
      return { status: 'sem_lancamento', label: 'A gerar', cor: 'bg-slate-100 text-slate-600' };
    const totalParcelas = parcelas.length;
    const pagas = parcelas.filter(p => p.status === 'pago').length;
    if (pagas === totalParcelas)
      return { status: 'pago', label: 'Pago', cor: 'bg-emerald-100 text-emerald-800' };
    if (pagas > 0)
      return {
        status: 'parcial',
        label: `Parcial (${pagas}/${totalParcelas})`,
        cor: 'bg-blue-100 text-blue-800',
      };
    return { status: 'pendente', label: 'Pendente', cor: 'bg-amber-100 text-amber-800' };
  };

  // CÁLCULO DE TEMPO DE EMPRESA
  const calcularTempoEmpresa = (dataAdmissao: string, dataDesligamento?: string | null) => {
    if (!dataAdmissao) return '-';
    const inicio = new Date(dataAdmissao + 'T12:00:00');
    const fim = dataDesligamento ? new Date(dataDesligamento + 'T12:00:00') : new Date();
    
    let anos = fim.getFullYear() - inicio.getFullYear();
    let meses = fim.getMonth() - inicio.getMonth();
    if (meses < 0) {
      anos--;
      meses += 12;
    }
    if (anos === 0 && meses === 0) return 'Menos de 1 mês';
    if (anos === 0) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
    if (meses === 0) return `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
    return `${anos} ${anos === 1 ? 'ano' : 'anos'} e ${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  };

  // COPIAR CHAVE PIX
  const handleCopiarPix = (chave: string, id: string) => {
    navigator.clipboard.writeText(chave);
    setCopiouPixId(id);
    setTimeout(() => setCopiouPixId(null), 2500);
  };

  // ABRIR CADASTRO NOVO
  const handleNovoFuncionario = () => {
    setFuncionarioEditando(null);
    setModalCadastroAberto(true);
  };

  // ABRIR EDIÇÃO
  const handleEditarFuncionario = (f: Funcionario, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFuncionarioEditando(f);
    setModalCadastroAberto(true);
  };

  // EXCLUIR FUNCIONÁRIO
  const handleExcluirFuncionario = (f: Funcionario, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!confirm(`Deseja realmente excluir o cadastro de ${f.nome}?`)) return;
    const res = dbService.deleteFuncionario(f.id);
    if (!res.sucesso) {
      alert(res.mensagem || 'Não foi possível excluir.');
    } else {
      if (funcionarioSelecionado?.id === f.id) setFuncionarioSelecionado(null);
    }
  };

  // E4: Pagamento individual rápido — mensal e quinzenal unificados via gerarFolhaDoFuncionario
  const handlePagarSalarioRapido = (f: Funcionario, e?: React.MouseEvent, periodo?: 'q1' | 'q2') => {
    if (e) e.stopPropagation();

    let parcelas = parcelasSalarioAtuais(f.id);

    if (parcelas.length === 0) {
      const res = dbService.gerarFolhaDoFuncionario(
        f,
        competenciaAtiva,
        obterHojeISO(),
        contas[0]?.id || 'conta-1'
      );
      if (res.avisos.length > 0) {
        alert(res.avisos.join('\n'));
      }
      parcelas = parcelasSalarioAtuais(f.id);
      if (parcelas.length === 0) {
        alert('Não foi possível gerar a folha deste colaborador.');
        return;
      }
    }

    const parcela = periodo
      ? parcelas.find(p => p.periodo === periodo && p.status === 'pendente')
      : parcelas.find(p => p.status === 'pendente');

    if (!parcela) {
      alert('Todas as parcelas deste colaborador já estão pagas.');
      return;
    }

    const despesas = dbService.prepararDespesasDaFolha([parcela.id]);
    if (despesas.length === 0) {
      alert('Não foi possível preparar a despesa deste pagamento.');
      return;
    }

    setLancamentoParaPagar(despesas);
    setModalPagarFolhaAberto(true);
  };

  // E5: Gerar Folha do Mês — exibe avisos se existirem
  const handleGerarFolhaMes = () => {
    if (!confirm(`Deseja gerar os lançamentos de salário para todos os colaboradores ativos na competência ${competenciaAtiva}?`)) return;
    const res = dbService.gerarFolhaDoMes(competenciaAtiva, obterHojeISO(), contas[0]?.id || 'conta-1');
    alert(`Folha gerada com sucesso! ${res.gerados} lançamentos criados totalizando ${formatarMoeda(res.totalValor)}.`);
    const avisos: string[] = (res as any).avisos ?? [];
    if (avisos.length > 0) {
      alert(`Avisos da folha gerada:\n\n${avisos.join('\n')}`);
    }
  };

  // PAGAR TODOS EM LOTE
  const handleAbrirPagarTodos = () => {
    // 1. Liste os colaboradores ATIVOS sem nenhuma parcela de salário na competência (use dbService.getLancamentosFolha())
    const todosAtivos = funcionarios.filter(f => f.status === 'ativo');
    const lancsAtuais1 = dbService.getLancamentosFolha();
    const semFolha = todosAtivos.filter(f =>
      !lancsAtuais1.some(
        l => l.funcionario_id === f.id && l.competencia === competenciaAtiva && l.tipo === 'salario' && l.status !== 'cancelado'
      )
    );

    if (semFolha.length > 0) {
      const nomes = semFolha.map(f => f.nome).join(', ');
      const querGerar = confirm(
        `${semFolha.length} colaborador(es) ainda não têm folha gerada: ${nomes}. Gerar agora?`
      );
      if (querGerar) {
        const res = dbService.gerarFolhaDoMes(
          competenciaAtiva,
          obterHojeISO(),
          contas[0]?.id || 'conta-1'
        );
        if (res.avisos && res.avisos.length > 0) {
          alert(`Avisos da folha gerada:\n\n${res.avisos.join('\n')}`);
        }
      }
    }

    // 2. Releia dbService.getLancamentosFolha(). Pendentes = competência ativa, status 'pendente', tipo !== 'desconto'
    const lancsAtuais2 = dbService.getLancamentosFolha();
    const todasPendentes = lancsAtuais2.filter(
      l => l.competencia === competenciaAtiva && l.status === 'pendente' && l.tipo !== 'desconto'
    );

    // 3. Filtre pelo modo: 'proxima' → UMA por colaborador (menor data_prevista); 'todas' → todas; 'q1' → periodo === 'q1'; 'q2' → periodo === 'q2'
    let selecionadas: LancamentoFolha[] = [];
    if (modoLote === 'proxima') {
      const porFuncionario = new Map<string, LancamentoFolha>();
      const ordenadas = [...todasPendentes].sort((a, b) =>
        a.data_prevista > b.data_prevista ? 1 : a.data_prevista < b.data_prevista ? -1 : 0
      );
      for (const p of ordenadas) {
        if (!porFuncionario.has(p.funcionario_id)) {
          porFuncionario.set(p.funcionario_id, p);
        }
      }
      selecionadas = Array.from(porFuncionario.values());
    } else if (modoLote === 'todas') {
      selecionadas = todasPendentes;
    } else if (modoLote === 'q1') {
      selecionadas = todasPendentes.filter(p => p.periodo === 'q1');
    } else if (modoLote === 'q2') {
      selecionadas = todasPendentes.filter(p => p.periodo === 'q2');
    }

    // 4. Se vazio: se não existir nenhuma pendente → alert('Todas as folhas desta competência já foram pagas.'); senão alert('Nenhum lançamento pendente para a opção escolhida.'). Return.
    if (selecionadas.length === 0) {
      if (todasPendentes.length === 0) {
        alert('Todas as folhas desta competência já foram pagas.');
      } else {
        alert('Nenhum lançamento pendente para a opção escolhida.');
      }
      return;
    }

    // 5. dbService.prepararDespesasDaFolha(ids) → setLancamentoParaPagar → abre o modal de lote (fluxo atual)
    const despesas = dbService.prepararDespesasDaFolha(selecionadas.map(p => p.id));
    if (despesas.length === 0) {
      alert(`Não foi possível preparar as despesas para quitação na competência ${competenciaAtiva}.`);
      return;
    }

    setLancamentoParaPagar(despesas);
    setModalPagarTodosAberto(true);
  };

  // E5: Exportar Folha CSV — usa parcelasSalario para líquido e status
  const handleExportarFolhaCSV = () => {
    const ativos = funcionarios.filter(f => f.status === 'ativo');
    const dadosExportar = ativos.map(f => {
      const calcFolha = dbService.calcularFolhaFuncionario(f, competenciaAtiva);
      const custos = dbService.calcularCustoTotalFuncionario(f);
      const parcelas = parcelasSalario(f.id);

      // Líquido: soma das parcelas; se não houver parcelas usa previsão
      const liquido =
        parcelas.length > 0
          ? parcelas.reduce((acc, p) => acc + p.valor, 0)
          : calcFolha.liquido;

      // Status conforme E2
      let statusCSV = 'A gerar';
      if (parcelas.length > 0) {
        const pagas = parcelas.filter(p => p.status === 'pago').length;
        if (pagas === parcelas.length) statusCSV = 'Pago';
        else if (pagas > 0) statusCSV = `Parcial (${pagas}/${parcelas.length})`;
        else statusCSV = 'Pendente';
      }

      const detalheDescontosStr = calcFolha.descontos.length > 0
        ? calcFolha.descontos.map(d => `${d.descricao} R$ ${d.valor}`).join('; ')
        : '-';

      return {
        funcionarioNome: f.nome,
        cargo: f.cargo,
        setor: f.setor,
        cpf: f.cpf,
        tipoContrato: f.tipo_contrato,
        salarioBase: calcFolha.salarioBase,
        adicionais: calcFolha.adicionais,
        beneficios: custos.totalBeneficios,
        adiantamentosDescontados: calcFolha.adiantamentosAbatidos,
        totalDescontos: calcFolha.totalDescontos,
        detalheDescontos: detalheDescontosStr,
        liquido,
        status: statusCSV,
        chavePix: f.chave_pix || '-',
      };
    });

    exportarFolhaCSV(dadosExportar, competenciaAtiva);
  };

  return (
    <div className="space-y-6 pb-20">

      {/* CABEÇALHO DO MÓDULO */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-[#003064] text-[#FCBC00]">
              <Users className="w-4 h-4" />
            </span>
            <span className="text-[11px] font-bold text-[#1A4A85] uppercase tracking-wider">
              Gestão de Pessoas & Folha de Pagamento
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#003064] mt-1">
            Funcionários, Técnicos & Equipes MT Solar
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cadastro completo de colaboradores, controle de remuneração, encargos sociais e conciliação direta com o caixa.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setModalHistoricoAberto(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl font-semibold text-xs border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all cursor-pointer"
            title="Histórico de alterações e auditoria da folha e colaboradores"
          >
            <History className="w-4 h-4 text-slate-600" />
            <span>Histórico</span>
          </button>

          {isAdmin && (
            <button
              onClick={handleNovoFuncionario}
              className="flex items-center gap-2 bg-[#003064] hover:bg-[#00204A] text-white px-4 py-2.5 rounded-xl font-semibold text-xs shadow-xs border-b-2 border-[#FCBC00] transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#FCBC00]" />
              <span>+ Novo Funcionário</span>
            </button>
          )}

          <button
            onClick={() => setAbaPrincipal(abaPrincipal === 'colaboradores' ? 'folha_mes' : 'colaboradores')}
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl font-semibold text-xs border transition-all cursor-pointer ${
              abaPrincipal === 'folha_mes'
                ? 'bg-[#FCBC00] text-[#003064] border-[#FCBC00] shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-[#003064] border-slate-200'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>{abaPrincipal === 'folha_mes' ? 'Ver Colaboradores' : 'Folha do Mês'}</span>
          </button>
        </div>
      </div>

      {/* FAIXA AMARELA DE AVISO (F9) */}
      {isAdmin && folhasPagasSemDespesaCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-2xl text-xs flex items-center gap-2 shadow-2xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>{folhasPagasSemDespesaCount}</strong> {folhasPagasSemDespesaCount === 1 ? 'pagamento de folha antigo foi marcado' : 'pagamentos de folha antigos foram marcados'} como pagos sem lançamento no caixa. Eles NÃO afetam o saldo. Confira manualmente se necessário.
          </span>
        </div>
      )}

      {/* A8: faixa de reconciliação (parcelas que voltaram para pendente) */}
      {isAdmin && folhasReconciliadasCount > 0 && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-2xl text-xs flex items-center gap-2 shadow-2xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="flex-1">
            <strong>{folhasReconciliadasCount}</strong> parcela(s) de folha estavam marcadas como pagas, mas o pagamento não existe mais no caixa. Voltaram para Pendente.
          </span>
          <button
            type="button"
            onClick={() => setFolhasReconciliadasCount(0)}
            className="ml-2 px-3 py-1 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* MÉTRICAS NO TOPO */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        
        {/* 1. Ativos */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Colaboradores</span>
            <UserCheck className="w-4 h-4 text-[#003064]" />
          </div>
          <p className="font-num text-2xl font-bold text-[#003064] mt-0.5">
            {metricasTopo.totalAtivos}
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">Ativos na empresa</span>
        </div>

        {/* 2. Total da Folha do Mês */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Salários Base</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-num text-xl sm:text-2xl font-bold text-slate-800 mt-0.5">
            {formatarValor(metricasTopo.totalFolhaBase)}
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">Competência {competenciaAtiva}</span>
        </div>

        {/* 3. Custo Total com Encargos */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Custo c/ Encargos</span>
            <ShieldCheck className="w-4 h-4 text-purple-600" />
          </div>
          <p className="font-num text-xl sm:text-2xl font-black text-[#003064] mt-0.5">
            {formatarValor(metricasTopo.custoTotalEncargos)}
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">INSS, FGTS, Férias, 13º</span>
        </div>

        {/* 4. Já Pago no Mês */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Já Liquidado</span>
            <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
          </div>
          <p className="font-num text-xl sm:text-2xl font-bold text-[#16A34A] mt-0.5">
            {formatarValor(metricasTopo.totalPagoMes)}
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">Pago no mês</span>
        </div>

        {/* 5. Pendente no Mês */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Pendente</span>
            <Clock className="w-4 h-4 text-[#DC2626]" />
          </div>
          <p className="font-num text-xl sm:text-2xl font-bold text-[#DC2626] mt-0.5">
            {formatarValor(metricasTopo.totalPendenteMes)}
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">Em aberto na folha</span>
        </div>

      </div>

      {/* NAVEGAÇÃO ENTRE ABAS */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setAbaPrincipal('colaboradores')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            abaPrincipal === 'colaboradores'
              ? 'bg-[#003064] text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Equipe & Colaboradores ({funcionarios.length})</span>
        </button>

        <button
          onClick={() => setAbaPrincipal('folha_mes')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            abaPrincipal === 'folha_mes'
              ? 'bg-[#003064] text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Folha de Pagamento ({competenciaAtiva})</span>
        </button>

        <button
          onClick={() => setAbaPrincipal('banco_horas')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            abaPrincipal === 'banco_horas'
              ? 'bg-[#003064] text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>Horas e Banco de Horas</span>
        </button>
      </div>

      {abaPrincipal === 'banco_horas' && <BancoHorasPanel />}

      {/* ABA 1: LISTA DE COLABORADORES */}
      {abaPrincipal === 'colaboradores' && (
        <div className="space-y-4">
          
          {/* BARRA DE FILTROS & BUSCA */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            
            {/* Campo de Busca */}
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, cargo, CPF ou e-mail..."
                className="w-full pl-9 pr-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#003064] bg-[#F5F7FA]"
              />
            </div>

            {/* Filtros em Dropdowns */}
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className="text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white font-medium text-slate-700"
              >
                <option value="todos">Status: Todos</option>
                <option value="ativo">Ativo</option>
                <option value="ferias">Férias</option>
                <option value="afastado">Afastado</option>
                <option value="desligado">Desligado</option>
              </select>

              <select
                value={filtroSetor}
                onChange={(e) => setFiltroSetor(e.target.value)}
                className="text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white font-medium text-slate-700"
              >
                <option value="todos">Setor: Todos</option>
                {SETORES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <select
                value={filtroContrato}
                onChange={(e) => setFiltroContrato(e.target.value)}
                className="text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white font-medium text-slate-700"
              >
                <option value="todos">Contrato: Todos</option>
                {TIPOS_CONTRATO.map(c => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* LISTA / TABELA DE FUNCIONÁRIOS */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            
            {/* Versão Desktop: Tabela Completa */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/90 text-slate-600 font-bold border-b border-slate-200">
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4">Cargo & Setor</th>
                    <th className="py-3 px-4">Contrato & Status</th>
                    <th className="py-3 px-4 text-right">Salário Base</th>
                    <th className="py-3 px-4 text-right">Custo Mensal Total</th>
                    <th className="py-3 px-4 text-center">Mês {competenciaAtiva}</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {funcionariosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        Nenhum colaborador encontrado com os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    funcionariosFiltrados.map((f) => {
                      const calc = dbService.calcularCustoTotalFuncionario(f);
                      const statusPgto = getStatusPagamentoMes(f.id);
                      const iniciais = f.nome.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();

                      return (
                        <tr
                          key={f.id}
                          onClick={() => setFuncionarioSelecionado(f)}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                        >
                          {/* Colaborador */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-[#003064] text-[#FCBC00] font-black flex items-center justify-center shrink-0 shadow-2xs font-serif">
                                {iniciais}
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 text-xs truncate group-hover:text-[#003064]">
                                  {f.nome}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  CPF: {formatarCpfCnpj(f.cpf)}
                                </p>
                              </div>
                            </div>
                          </td>

                          {/* Cargo & Setor */}
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-800">{f.cargo}</p>
                            <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.2 rounded-full bg-slate-100 text-[#003064] border border-slate-200">
                              {f.setor}
                            </span>
                          </td>

                          {/* Contrato & Status */}
                          <td className="py-3.5 px-4">
                            <p className={`text-slate-600 font-medium text-[11px] ${f.tipo_contrato === 'prolabore' ? '' : 'uppercase'}`}>
                              {formatarTipoContratoLabel(f.tipo_contrato)}
                            </p>
                            <span className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.2 rounded-full capitalize ${
                              f.status === 'ativo' ? 'bg-emerald-100 text-emerald-800' :
                              f.status === 'ferias' ? 'bg-blue-100 text-blue-800' :
                              f.status === 'afastado' ? 'bg-amber-100 text-amber-800' :
                              'bg-slate-200 text-slate-600'
                            }`}>
                              {f.status}
                            </span>
                          </td>

                          {/* Salário Base */}
                          <td className="py-3.5 px-4 text-right">
                            <span className="font-num font-bold text-slate-800 text-xs">
                              {formatarValor(f.salario_base)}
                            </span>
                            {f.adicional_tipo !== 'nenhum' && (
                              <span className="text-[10px] text-emerald-700 block font-medium">
                                +30% periculosidade
                              </span>
                            )}
                          </td>

                          {/* Custo Mensal Total */}
                          <td className="py-3.5 px-4 text-right">
                            <span className="font-num font-black text-[#003064] text-xs">
                              {formatarValor(calc.custoTotalMensal)}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              benef. + encargos
                            </span>
                          </td>

                          {/* Pagamento do Mês */}
                          <td className="py-3.5 px-4 text-center">
                            <span className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full ${statusPgto.cor}`}>
                              {statusPgto.label}
                            </span>
                          </td>

                          {/* Ações */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                              {statusPgto.status !== 'pago' && f.status === 'ativo' && (
                                <button
                                  type="button"
                                  onClick={(e) => handlePagarSalarioRapido(f, e)}
                                  className="px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-2xs transition-colors cursor-pointer"
                                  title="Lançar pagamento ou quitar"
                                >
                                  Pagar
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setFuncionarioSelecionado(f)}
                                className="p-1.5 text-slate-500 hover:text-[#003064] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                title="Ver Ficha Completa"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={(e) => handleEditarFuncionario(f, e)}
                                  className="p-1.5 text-slate-500 hover:text-[#003064] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                  title="Editar"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Versão Mobile: Cards Responsivos */}
            <div className="block md:hidden divide-y divide-slate-100">
              {funcionariosFiltrados.length === 0 ? (
                <div className="p-6 text-center text-slate-400 text-xs">
                  Nenhum colaborador encontrado.
                </div>
              ) : (
                funcionariosFiltrados.map((f) => {
                  const calc = dbService.calcularCustoTotalFuncionario(f);
                  const statusPgto = getStatusPagamentoMes(f.id);
                  const iniciais = f.nome.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();

                  return (
                    <div
                      key={f.id}
                      onClick={() => setFuncionarioSelecionado(f)}
                      className="p-4 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#003064] text-[#FCBC00] font-black flex items-center justify-center shrink-0 shadow-2xs font-serif text-sm">
                            {iniciais}
                          </div>
                          <div>
                            <h4 className="font-bold text-slate-900 text-sm">{f.nome}</h4>
                            <p className="text-xs text-slate-500">{f.cargo} • {f.setor}</p>
                          </div>
                        </div>

                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${
                          f.status === 'ativo' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {f.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                        <div>
                          <span className="text-[10px] text-slate-400 block font-semibold">Salário Base</span>
                          <strong className="font-num text-slate-800">{formatarValor(f.salario_base)}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-semibold">Custo Total Empresa</span>
                          <strong className="font-num text-[#003064]">{formatarValor(calc.custoTotalMensal)}</strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 text-xs">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${statusPgto.cor}`}>
                          Mês: {statusPgto.label}
                        </span>

                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          {statusPgto.status !== 'pago' && f.status === 'ativo' && (
                            <button
                              type="button"
                              onClick={(e) => handlePagarSalarioRapido(f, e)}
                              className="px-3 py-1 text-xs font-bold bg-emerald-600 text-white rounded-lg shadow-2xs"
                            >
                              Pagar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setFuncionarioSelecionado(f)}
                            className="px-3 py-1 text-xs font-bold bg-slate-100 text-[#003064] rounded-lg"
                          >
                            Ficha
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

          </div>
        </div>
      )}

      {/* ABA 2: FOLHA DO MÊS */}
      {abaPrincipal === 'folha_mes' && (
        <div className="space-y-4">
          
          {/* Controles da Folha do Mês */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-[#003064] text-[#FCBC00] rounded-xl font-bold">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-serif font-bold text-base text-[#003064]">
                  Fechamento da Folha de Pagamento
                </h3>
                <p className="text-xs text-slate-500">
                  Competência: <strong>{competenciaAtiva}</strong> • Cálculo consolidado com comissões, adicionais e descontos
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                value={competenciaAtiva}
                onChange={(e) => setCompetenciaAtiva(e.target.value)}
                placeholder="MM/AAAA"
                className="w-24 px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-[#F5F7FA] text-center"
                title="Competência da folha (MM/AAAA)"
              />

              {isAdmin && (
                <>
                  <button
                    onClick={handleGerarFolhaMes}
                    className="flex items-center gap-1.5 bg-[#003064] hover:bg-[#00204A] text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-2xs cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FCBC00]" />
                    <span>Gerar Folha do Mês</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={modoLote}
                      onChange={(e) => setModoLote(e.target.value as 'proxima' | 'todas' | 'q1' | 'q2')}
                      className="bg-white text-slate-700 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold focus:ring-2 focus:ring-[#003064] cursor-pointer"
                    >
                      <option value="proxima">Próxima parcela de cada colaborador</option>
                      <option value="todas">Todas as pendentes</option>
                      <option value="q1">Só 1ª quinzena</option>
                      <option value="q2">Só 2ª quinzena</option>
                    </select>

                    <button
                      onClick={handleAbrirPagarTodos}
                      className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-2xs cursor-pointer border-b border-emerald-800 whitespace-nowrap"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Pagar Todos em Lote</span>
                    </button>
                  </div>
                </>
              )}

              <button
                onClick={handleExportarFolhaCSV}
                className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer border border-slate-200"
                title="Exportar planilha CSV da folha"
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span>CSV</span>
              </button>

              <button
                onClick={() => {
                  setImpressaoModo('geral');
                  setImpressaoFuncionarioId('todos');
                  setModalImpressaoAberto(true);
                }}
                className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer border border-slate-200"
                title="Versão para impressão / recibos"
              >
                <Printer className="w-3.5 h-3.5 text-[#003064]" />
                <span>Imprimir</span>
              </button>
            </div>
          </div>

          {/* Tabela de Fechamento da Folha */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/90 text-slate-600 font-bold border-b border-slate-200">
                    <th className="py-3 px-4">Colaborador / Cargo</th>
                    <th className="py-3 px-4 text-right">Salário Base</th>
                    <th className="py-3 px-4 text-right">Adicionais / Comissões</th>
                    <th className="py-3 px-4 text-right">Descontos</th>
                    <th className="py-3 px-4 text-right">Adiantamentos (Abatidos)</th>
                    <th className="py-3 px-4 text-right">Líquido a Pagar</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {funcionarios.filter(f => f.status === 'ativo').map((f) => {
                    const calcFolha = dbService.calcularFolhaFuncionario(f, competenciaAtiva);
                    const parcelas = parcelasSalario(f.id);
                    const adicionaisTotais = calcFolha.adicionais + calcFolha.proventosAvulsos;
                    const isQuinzenal = f.forma_remuneracao === 'quinzenal';

                    // Líquido exibido: soma das parcelas (se existirem) ou previsão
                    let valorLiquido: number;
                    // D1: Previsão quinzenal via calcularParcelasQuinzena (inclui descontos e adiantamentos)
                    const prevQuinzena = isQuinzenal
                      ? dbService.calcularParcelasQuinzena(f, competenciaAtiva)
                      : null;

                    if (parcelas.length > 0) {
                      valorLiquido = parcelas.reduce((acc, p) => acc + p.valor, 0);
                    } else if (isQuinzenal) {
                      valorLiquido = prevQuinzena?.quinzenal
                        ? +prevQuinzena.parcelas.reduce((a, p) => a + p.valor, 0).toFixed(2)
                        : calcFolha.liquido;
                    } else {
                      valorLiquido = calcFolha.liquido;
                    }

                    // D3: Detectar valor gerado desatualizado (parcelas pendentes vs. previsão atual)
                    const parcelasPendentes = parcelas.filter((p) => p.status === 'pendente');
                    const temParcelasPendentes = parcelasPendentes.length > 0;
                    let valorDesatualizado = false;
                    if (parcelas.length > 0 && temParcelasPendentes) {
                      const previsto = isQuinzenal && prevQuinzena?.quinzenal
                        ? +prevQuinzena.parcelas.reduce((a, p) => a + p.valor, 0).toFixed(2)
                        : calcFolha.liquido;
                      const somaParcelas = +parcelas.reduce((acc, p) => acc + p.valor, 0).toFixed(2);
                      valorDesatualizado = Math.abs(somaParcelas - previsto) > 0.01;
                    }

                    // Status geral via getStatusPagamentoMes
                    const statusInfo = getStatusPagamentoMes(f.id);
                    const todasPagas = statusInfo.status === 'pago';

                    return (
                      <tr key={f.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-900">{f.nome}</p>
                          <p className="text-[11px] text-slate-500">{f.cargo} • {f.setor}</p>
                          <div className="flex items-center gap-1 mt-0.5">
                            {isQuinzenal ? (
                              <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-full">Quinzenal</span>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-full">Mensal</span>
                            )}
                            {f.tipo_contrato === 'prolabore' && (
                              <span className="text-[10px] font-bold text-violet-800 bg-violet-100 px-1.5 py-0.5 rounded-full">Pró-labore</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-num text-slate-700">
                          {formatarValor(calcFolha.salarioBase)}
                        </td>

                        <td className="py-3.5 px-4 text-right font-num text-emerald-700">
                          {adicionaisTotais > 0 ? `+ ${formatarValor(adicionaisTotais)}` : '-'}
                        </td>

                        <td className="py-3.5 px-4 text-right font-num text-amber-700 relative group">
                          {calcFolha.totalDescontos > 0 ? (
                            <span className="cursor-help underline decoration-dotted font-semibold">
                              - {formatarValor(calcFolha.totalDescontos)}
                            </span>
                          ) : (
                            '-'
                          )}
                          {calcFolha.descontos.length > 0 && (
                            <div className="hidden group-hover:block absolute right-2 top-full z-30 w-52 p-2.5 bg-slate-900 text-white text-[11px] rounded-xl shadow-xl border border-slate-700 text-left font-sans">
                              <p className="font-bold border-b border-slate-700 pb-1 mb-1.5 text-amber-400">Detalhamento dos Descontos</p>
                              {calcFolha.descontos.map((d, i) => (
                                <div key={i} className="flex justify-between gap-2 py-0.5">
                                  <span className="truncate text-slate-300">{d.descricao}:</span>
                                  <span className="font-num font-bold text-amber-300">{formatarValor(d.valor)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-num text-red-600">
                          {calcFolha.adiantamentosAbatidos > 0 ? `- ${formatarValor(calcFolha.adiantamentosAbatidos)}` : '-'}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <strong className="font-num font-black text-sm text-[#003064]">
                            {formatarValor(valorLiquido)}
                          </strong>
                          {/* D2: Previsão por quinzena quando sem parcelas geradas */}
                          {isQuinzenal && parcelas.length === 0 && prevQuinzena?.quinzenal && (
                            <p className="text-[10px] text-slate-500 mt-0.5 font-sans">
                              Prev.: 1ª {formatarValor(prevQuinzena.parcelas[0].valor)} • 2ª {formatarValor(prevQuinzena.parcelas[1].valor)}
                            </p>
                          )}
                          {/* Parte 27: VT a enviar junto com a 2ª quinzena (informativo) */}
                          {(f.vt_valor_passagem || 0) > 0 && (() => {
                            const [mm, aa] = competenciaAtiva.split('/').map(Number);
                            const b = calcularBeneficiosPorDia({
                              vtValorPassagem: f.vt_valor_passagem,
                              vtPassagensPorDia: f.vt_passagens_por_dia,
                              salarioBase: f.salario_base,
                              ano: aa,
                              mes: mm,
                              feriadosExtras: dbService.getConfiguracoes().feriados_extras,
                            });
                            return (
                              <p className="text-[10px] text-slate-500 mt-0.5 font-sans" title={`${b.diasTrabalhados} dias de trabalho no mês; desconto do funcionário (6%): ${formatarMoeda(b.vt.descontoEmpregado)}`}>
                                VT c/ 2ª quinzena: {formatarValor(b.vt.custoTotal)} ({b.vt.quantidade} vales)
                              </p>
                            );
                          })()}
                          {/* D3: Selo âmbar de valor gerado desatualizado */}
                          {valorDesatualizado && (
                            <span
                              className="inline-block mt-1 text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded-full cursor-help"
                              title="Os descontos ou o cadastro mudaram depois da geração. Exclua as parcelas pendentes e gere novamente."
                            >
                              ⚠ Valor gerado desatualizado
                            </span>
                          )}
                        </td>

                        {/* Coluna Status */}
                        <td className="py-3.5 px-4 text-center">
                          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${statusInfo.cor}`}>
                            {statusInfo.label}
                          </span>
                        </td>

                        {/* Coluna Ação — duas linhas para quinzenal com parcelas */}
                        <td className="py-3.5 px-4 text-right">
                          {isQuinzenal && parcelas.length > 0 ? (
                            <div className="space-y-1">
                              {parcelas.map((p, idx) => {
                                const label = p.periodo === 'q1' ? '1ª Quinzena' : p.periodo === 'q2' ? '2ª Quinzena' : `Parcela ${idx + 1}`;
                                const dtArr = p.data_prevista.split('-');
                                const dtFmt = `${dtArr[2]}/${dtArr[1]}`;
                                const isParcPaga = p.status === 'pago';
                                return (
                                  <div key={p.id} className="flex items-center justify-end gap-1.5 text-[11px]">
                                    <span className="text-slate-500 whitespace-nowrap">
                                      {label} {dtFmt} — {formatarValor(p.valor)}
                                    </span>
                                    {isParcPaga ? (
                                      <span className="text-emerald-700 font-semibold flex items-center gap-0.5">
                                        <CheckCircle2 className="w-3 h-3" /> Quitado
                                        {p.lancamento_id && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (confirm('Estornar este pagamento? O valor volta ao saldo da conta e a parcela volta para Pendente.')) {
                                                dbService.estornarLancamento(p.lancamento_id!);
                                              }
                                            }}
                                            className="ml-1 px-2 py-0.5 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer"
                                          >
                                            Estornar
                                          </button>
                                        )}
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handlePagarSalarioRapido(f, undefined, p.periodo as 'q1' | 'q2')}
                                        className="px-2 py-0.5 font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-2xs transition-colors cursor-pointer"
                                      >
                                        Pagar
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : !todasPagas ? (
                            <button
                              type="button"
                              onClick={() => handlePagarSalarioRapido(f)}
                              className="px-3 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-2xs transition-colors cursor-pointer"
                            >
                              Pagar
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-emerald-700 flex items-center justify-end gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Quitado</span>
                              {/* A7: botão Estornar para colaborador mensal totalmente pago */}
                              {parcelas.length > 0 && parcelas[0]?.lancamento_id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (confirm('Estornar este pagamento? O valor volta ao saldo da conta e a parcela volta para Pendente.')) {
                                      dbService.estornarLancamento(parcelas[0].lancamento_id!);
                                    }
                                  }}
                                  className="ml-1 px-2 py-0.5 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer"
                                >
                                  Estornar
                                </button>
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>

              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 5. FICHA DETALHADA DO FUNCIONÁRIO (MODAL / PAINEL COMPLETO) */}
      {/* ========================================================= */}
      {funcionarioSelecionado && (
        <Modal
          isOpen={!!funcionarioSelecionado}
          onClose={() => setFuncionarioSelecionado(null)}
          title={`Ficha Funcional: ${funcionarioSelecionado.nome}`}
          subtitle={`${funcionarioSelecionado.cargo} • ${funcionarioSelecionado.setor}`}
          maxWidth="2xl"
        >
          <div className="space-y-5">
            
            {/* CABEÇALHO DA FICHA */}
            <div className="bg-linear-to-r from-[#003064] to-[#00204A] text-white p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-[#FCBC00] text-[#003064] font-serif font-black text-xl flex items-center justify-center shrink-0 shadow-md">
                  {funcionarioSelecionado.nome.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif font-bold text-lg text-white">
                      {funcionarioSelecionado.nome}
                    </h3>
                    <span className={`text-[10px] font-bold bg-white/20 text-[#FCBC00] px-2 py-0.5 rounded-full ${funcionarioSelecionado.tipo_contrato === 'prolabore' ? '' : 'uppercase'}`}>
                      {formatarTipoContratoLabel(funcionarioSelecionado.tipo_contrato)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {funcionarioSelecionado.cargo} • {funcionarioSelecionado.setor}
                  </p>
                  <p className="text-[11px] text-[#FCBC00] mt-0.5 flex items-center gap-1 font-medium">
                    <Clock className="w-3 h-3" />
                    <span>Tempo de MT Solar: {calcularTempoEmpresa(funcionarioSelecionado.data_admissao, funcionarioSelecionado.data_desligamento)}</span>
                  </p>
                </div>
              </div>

              {/* Botão Copiar PIX & Ações Rápidas */}
              <div className="flex flex-col sm:items-end gap-2 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-700">
                {funcionarioSelecionado.chave_pix && (
                  <button
                    type="button"
                    onClick={() => handleCopiarPix(funcionarioSelecionado.chave_pix, 'ficha')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/20 transition-all cursor-pointer"
                    title="Copiar Chave PIX do colaborador"
                  >
                    {copiouPixId === 'ficha' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">PIX Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#FCBC00]" />
                        <span>PIX: {funcionarioSelecionado.chave_pix}</span>
                      </>
                    )}
                  </button>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImpressaoModo('recibos');
                      setImpressaoFuncionarioId(funcionarioSelecionado.id);
                      setModalImpressaoAberto(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/20 transition-all cursor-pointer"
                    title="Imprimir recibo deste colaborador"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#FCBC00]" />
                    <span>Imprimir Recibo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePagarSalarioRapido(funcionarioSelecionado)}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white shadow-xs cursor-pointer border-b-2 border-emerald-800"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Lançar Pagamento</span>
                  </button>
                </div>
              </div>
            </div>

            {/* CARTÕES DE RESUMO DO FUNCIONÁRIO */}
            {(() => {
              const calc = dbService.calcularCustoTotalFuncionario(funcionarioSelecionado);
              const ficha = dbService.obterFichaFinanceira(funcionarioSelecionado.id);
              
              // Período aquisitivo de férias
              const adm = new Date(funcionarioSelecionado.data_admissao + 'T12:00:00');
              const proxVenctoFerias = new Date(adm);
              proxVenctoFerias.setFullYear(hoje.getFullYear() + (hoje >= adm ? 1 : 0));

              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                  
                  {/* Salário Base */}
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Salário Base</span>
                    <strong className="font-num text-sm text-slate-800 mt-0.5 block">
                      {formatarValor(funcionarioSelecionado.salario_base)}
                    </strong>
                  </div>

                  {/* Custo Total Empresa */}
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Custo p/ Empresa</span>
                    <strong className="font-num text-sm text-[#003064] mt-0.5 block">
                      {formatarValor(calc.custoTotalMensal)}
                    </strong>
                  </div>

                  {/* Total Pago no Mês */}
                  <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-200">
                    <span className="text-[10px] uppercase font-bold text-emerald-800 block">Pago no Mês</span>
                    <strong className="font-num text-sm text-emerald-700 mt-0.5 block">
                      {formatarValor(ficha.totalPagoMes)}
                    </strong>
                  </div>

                  {/* Total Pago no Ano */}
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Pago no Ano</span>
                    <strong className="font-num text-sm text-slate-800 mt-0.5 block">
                      {formatarValor(ficha.totalPagoAno)}
                    </strong>
                  </div>

                  {/* Adiantamentos em Aberto (Saldo a Descontar) */}
                  <div className={`p-2.5 rounded-xl border ${
                    ficha.saldoAdiantamentosAberto > 0 ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <span className="text-[10px] uppercase font-bold text-amber-900 block">Adiant. Aberto</span>
                    <strong className="font-num text-sm text-amber-800 mt-0.5 block">
                      {formatarValor(ficha.saldoAdiantamentosAberto)}
                    </strong>
                  </div>

                  {/* Férias */}
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Próx. Férias</span>
                    <strong className="text-[11px] text-slate-800 font-semibold mt-0.5 block truncate">
                      {formatarDataBR(proxVenctoFerias.toISOString().split('T')[0])}
                    </strong>
                  </div>

                  {/* 13º Acumulado Estimado */}
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">13º Acumulado</span>
                    <strong className="font-num text-sm text-purple-700 mt-0.5 block">
                      {formatarValor((funcionarioSelecionado.salario_base / 12) * Math.min(12, hoje.getMonth() + 1))}
                    </strong>
                  </div>

                </div>
              );
            })()}

            {/* ABAS INTERNAS DA FICHA */}
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs">
              <button
                type="button"
                onClick={() => setAbaFicha('financeiro')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  abaFicha === 'financeiro' ? 'bg-[#003064] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Financeiro & Lançamentos
              </button>

              <button
                type="button"
                onClick={() => setAbaFicha('resumo_anual')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  abaFicha === 'resumo_anual' ? 'bg-[#003064] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Resumo Anual (Jan–Dez)
              </button>

              <button
                type="button"
                onClick={() => setAbaFicha('dados')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  abaFicha === 'dados' ? 'bg-[#003064] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Dados Cadastrais
              </button>

              <button
                type="button"
                onClick={() => setAbaFicha('ocorrencias')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  abaFicha === 'ocorrencias' ? 'bg-[#003064] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Ocorrências ({funcionarioSelecionado.ocorrencias?.length || 0})
              </button>
            </div>

            {/* ABA FICHA 1: FINANCEIRO & HISTÓRICO */}
            {abaFicha === 'financeiro' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-serif font-bold text-sm text-[#003064]">
                    Histórico de Lançamentos de Folha
                  </h4>
                  <button
                    type="button"
                    onClick={() => setModalNovoLancFolhaAberto(true)}
                    className="flex items-center gap-1.5 bg-[#003064] hover:bg-[#00204A] text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#FCBC00]" />
                    <span>Lançar Provento / Desconto</span>
                  </button>
                </div>

                {/* D2: Descontos recorrentes ativos do colaborador */}
                {(() => {
                  const recsAtivos = (funcionarioSelecionado.descontos_recorrentes || []).filter((d) => d.ativo);
                  if (recsAtivos.length === 0) return null;

                  const sBase = funcionarioSelecionado.salario_base || 0;
                  const adic =
                    funcionarioSelecionado.adicional_tipo === 'periculosidade' || funcionarioSelecionado.adicional_tipo === 'insalubridade'
                      ? +(sBase * ((funcionarioSelecionado.adicional_percentual || 0) / 100)).toFixed(2)
                      : +(funcionarioSelecionado.adicional_valor_fixo || 0).toFixed(2);
                  const bruto = +(sBase + adic).toFixed(2);

                  const detalhamento = calcularDescontosRecorrentes(recsAtivos, { salarioBase: sBase, bruto });
                  const totalEst = detalhamento.reduce((sum, d) => sum + d.valor, 0);

                  return (
                    <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <h5 className="font-bold text-amber-950 text-xs flex items-center gap-1.5">
                          <span>Descontos Recorrentes Ativos</span>
                        </h5>
                        <span className="text-[11px] font-bold text-amber-900">
                          Total Estimado: {formatarMoeda(totalEst)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {detalhamento.map((d, i) => (
                          <div key={i} className="flex justify-between items-center bg-white p-2 rounded-lg border border-amber-200/80">
                            <span className="font-medium text-slate-700">{d.descricao}</span>
                            <span className="font-num font-bold text-rose-700">{formatarMoeda(d.valor)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Tabela de Lançamentos do Colaborador */}
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 sticky top-0">
                        <th className="py-2.5 px-3">Tipo / Descrição</th>
                        <th className="py-2.5 px-3">Comp.</th>
                        <th className="py-2.5 px-3">Data</th>
                        <th className="py-2.5 px-3 text-right">Valor</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lancamentosFolha.filter(l => l.funcionario_id === funcionarioSelecionado.id).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400">
                            Nenhum lançamento registrado para este colaborador.
                          </td>
                        </tr>
                      ) : (
                        lancamentosFolha
                          .filter(l => l.funcionario_id === funcionarioSelecionado.id)
                          .map((l) => (
                            <tr key={l.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-slate-800">{l.descricao}</p>
                                <span className="text-[10px] text-slate-400 capitalize">{l.tipo.replace('_', ' ')}</span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 font-medium">{l.competencia}</td>
                              <td className="py-2.5 px-3 text-slate-600">{formatarDataBR(l.data_pagamento || l.data_prevista)}</td>
                              <td className={`py-2.5 px-3 text-right font-num font-bold ${
                                l.tipo_operacao === 'desconto' ? 'text-red-600' : 'text-emerald-700'
                              }`}>
                                {l.tipo_operacao === 'desconto' ? '-' : '+'} {formatarValor(l.valor)}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className={`inline-block text-[10px] font-bold px-2 py-0.2 rounded-full ${
                                  l.status === 'pago' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                  {l.status === 'pago' ? 'pago' : l.tipo === 'desconto' ? 'Aplicado' : l.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {l.tipo === 'desconto' ? (
                                  <div className="flex items-center justify-end gap-2">
                                    <span className="text-[11px] text-slate-500">Abatido no líquido</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (confirm('Deseja excluir este lançamento de folha?')) {
                                          dbService.excluirLancamentoFolha(l.id);
                                        }
                                      }}
                                      className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                      title="Excluir lançamento"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : l.status === 'pendente' ? (
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const despesas = dbService.prepararDespesasDaFolha([l.id]);
                                        if (despesas.length === 0) {
                                          alert('Não foi possível preparar a despesa deste pagamento.');
                                          return;
                                        }
                                        setLancamentoParaPagar(despesas);
                                        setModalPagarFolhaAberto(true);
                                      }}
                                      className="px-2 py-0.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md cursor-pointer"
                                    >
                                      Pagar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (confirm('Deseja excluir este lançamento de folha?')) {
                                          dbService.excluirLancamentoFolha(l.id);
                                        }
                                      }}
                                      className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                      title="Excluir lançamento"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-end gap-1">
                                    {l.lancamento_id && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (confirm('Deseja estornar este lançamento de folha? O valor será estornado no caixa.')) {
                                            dbService.estornarLancamento(l.lancamento_id!);
                                          }
                                        }}
                                        className="px-2 py-0.5 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer"
                                      >
                                        Estornar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (confirm(`Este pagamento já foi quitado. Excluir vai devolver R$ ${l.valor.toFixed(2)} ao saldo da conta. Continuar?`)) {
                                          dbService.excluirLancamentoFolha(l.id);
                                        }
                                      }}
                                      className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                      title="Excluir lançamento"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ABA FICHA 2: RESUMO ANUAL MÊS A MÊS */}
            {abaFicha === 'resumo_anual' && (
              <div className="space-y-4">
                <h4 className="font-serif font-bold text-sm text-[#003064]">
                  Evolução Mensal da Remuneração ({anoAtualStr})
                </h4>

                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3">Mês</th>
                        <th className="py-2.5 px-3 text-right">Salário</th>
                        <th className="py-2.5 px-3 text-right">Comissões/Extras</th>
                        <th className="py-2.5 px-3 text-right">Adiantamentos</th>
                        <th className="py-2.5 px-3 text-right">Benefícios</th>
                        <th className="py-2.5 px-3 text-right">Total Pago</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {[
                        '01', '02', '03', '04', '05', '06',
                        '07', '08', '09', '10', '11', '12'
                      ].map((m, idx) => {
                        const nomesMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
                        const comp = `${m}/${anoAtualStr}`;
                        const eventosMes = lancamentosFolha.filter(
                          l => l.funcionario_id === funcionarioSelecionado.id && l.competencia === comp && l.status === 'pago'
                        );

                        const salario = eventosMes.filter(l => l.tipo === 'salario').reduce((acc, l) => acc + l.valor, 0);
                        const comissoes = eventosMes.filter(l => l.tipo === 'comissao' || l.tipo === 'hora_extra' || l.tipo === 'bonus').reduce((acc, l) => acc + l.valor, 0);
                        const adiant = eventosMes.filter(l => l.tipo === 'adiantamento').reduce((acc, l) => acc + l.valor, 0);
                        const benef = eventosMes.filter(l => l.tipo === 'vale').reduce((acc, l) => acc + l.valor, 0);
                        const totalPago = eventosMes.reduce((acc, l) => acc + l.valor, 0);

                        return (
                          <tr key={m} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}>
                            <td className="py-2 px-3 font-semibold text-slate-800">
                              {nomesMeses[idx]}/{anoAtualStr.slice(2)}
                            </td>
                            <td className="py-2 px-3 text-right font-num text-slate-700">{formatarValor(salario)}</td>
                            <td className="py-2 px-3 text-right font-num text-emerald-700">{formatarValor(comissoes)}</td>
                            <td className="py-2 px-3 text-right font-num text-amber-800">{formatarValor(adiant)}</td>
                            <td className="py-2 px-3 text-right font-num text-slate-600">{formatarValor(benef)}</td>
                            <td className="py-2 px-3 text-right font-num font-bold text-[#003064]">{formatarValor(totalPago)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ABA FICHA 3: DADOS CADASTRAIS COMPLETOS */}
            {abaFicha === 'dados' && (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h4 className="font-serif font-bold text-sm text-[#003064]">
                    Ficha Cadastral e Dados Contratuais
                  </h4>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleEditarFuncionario(funcionarioSelecionado)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#003064] font-bold"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Editar Cadastro</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Dados Pessoais */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <h5 className="font-bold text-[#003064] uppercase text-[11px] flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-[#1A4A85]" />
                      Dados Pessoais
                    </h5>
                    <p><strong>CPF:</strong> {formatarCpfCnpj(funcionarioSelecionado.cpf)}</p>
                    <p><strong>RG:</strong> {funcionarioSelecionado.rg || '-'}</p>
                    <p><strong>Data de Nascimento:</strong> {formatarDataBR(funcionarioSelecionado.data_nascimento)}</p>
                    <p><strong>Telefone:</strong> {formatarTelefone(funcionarioSelecionado.telefone)}</p>
                    <p><strong>E-mail:</strong> {funcionarioSelecionado.email || '-'}</p>
                    <p><strong>Endereço:</strong> {funcionarioSelecionado.endereco || '-'}</p>
                    <p><strong>Contato Emergência:</strong> {funcionarioSelecionado.contato_emergencia_nome} ({formatarTelefone(funcionarioSelecionado.contato_emergencia_telefone)})</p>
                  </div>

                  {/* Contrato & Bancário */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <h5 className="font-bold text-[#003064] uppercase text-[11px] flex items-center gap-1.5">
                      <Briefcase className="w-4 h-4 text-[#1A4A85]" />
                      Contrato & Dados Bancários
                    </h5>
                    <p><strong>Cargo:</strong> {funcionarioSelecionado.cargo}</p>
                    <p><strong>Setor:</strong> {funcionarioSelecionado.setor}</p>
                    <p><strong>Tipo de Contrato:</strong> {formatarTipoContratoLabel(funcionarioSelecionado.tipo_contrato)}</p>
                    <p><strong>Data de Admissão:</strong> {formatarDataBR(funcionarioSelecionado.data_admissao)}</p>
                    <p><strong>Carga Horária:</strong> {funcionarioSelecionado.carga_horaria}</p>
                    <p><strong>CTPS / PIS:</strong> {funcionarioSelecionado.ctps_pis || '-'}</p>
                    <div className="pt-2 border-t border-slate-200">
                      <p><strong>Banco:</strong> {funcionarioSelecionado.banco} • Agência: {funcionarioSelecionado.agencia} • Conta: {funcionarioSelecionado.conta}</p>
                      <p><strong>Chave PIX:</strong> {funcionarioSelecionado.chave_pix} ({funcionarioSelecionado.tipo_chave_pix})</p>
                    </div>
                  </div>

                </div>
              </div>
            )}

            {/* ABA FICHA 4: OCORRÊNCIAS */}
            {abaFicha === 'ocorrencias' && (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <h4 className="font-serif font-bold text-sm text-[#003064]">
                    Histórico de Ocorrências e Registros de RH
                  </h4>
                </div>

                {/* Formulário Rápido de Nova Ocorrência */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.target as any;
                    const tipo = form.tipoOcorrencia.value;
                    const data = form.dataOcorrencia.value;
                    const descricao = form.descricaoOcorrencia.value;
                    if (!descricao) return;

                    dbService.adicionarOcorrencia(funcionarioSelecionado.id, {
                      id: 'oc-' + Date.now(),
                      tipo,
                      data,
                      descricao,
                      registrado_em: new Date().toISOString(),
                    });
                    form.reset();
                  }}
                  className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3"
                >
                  <span className="font-bold text-slate-700 block text-xs">+ Adicionar Nova Ocorrência</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] text-slate-500 font-semibold block mb-0.5">Tipo</label>
                      <select name="tipoOcorrencia" className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                        <option value="falta">Falta / Ausência</option>
                        <option value="atestado">Atestado Médico</option>
                        <option value="advertencia">Advertência</option>
                        <option value="elogio">Elogio / Mérito</option>
                        <option value="outro">Outro Registro</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500 font-semibold block mb-0.5">Data</label>
                      <input type="date" name="dataOcorrencia" defaultValue={obterHojeISO()} className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" required />
                    </div>
                    <div className="sm:col-span-1 flex items-end">
                      <button type="submit" className="w-full bg-[#003064] text-white py-1.5 rounded-lg font-bold text-xs">
                        Registrar
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 font-semibold block mb-0.5">Descrição dos Fatos</label>
                    <input type="text" name="descricaoOcorrencia" placeholder="Ex: Apresentou atestado médico de 2 dias por gripe." className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" required />
                  </div>
                </form>

                {/* Lista de Ocorrências Registradas */}
                <div className="space-y-2">
                  {!funcionarioSelecionado.ocorrencias || funcionarioSelecionado.ocorrencias.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Nenhuma ocorrência registrada para este funcionário.</p>
                  ) : (
                    funcionarioSelecionado.ocorrencias.map(oc => (
                      <div key={oc.id} className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-bold uppercase px-2 py-0.2 rounded-full ${
                              oc.tipo === 'elogio' ? 'bg-emerald-100 text-emerald-800' :
                              oc.tipo === 'advertencia' ? 'bg-red-100 text-red-800' :
                              oc.tipo === 'atestado' ? 'bg-blue-100 text-blue-800' :
                              'bg-amber-100 text-amber-800'
                            }`}>
                              {oc.tipo}
                            </span>
                            <span className="text-[11px] text-slate-400">{formatarDataBR(oc.data)}</span>
                          </div>
                          <p className="text-xs text-slate-800 mt-1">{oc.descricao}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

          </div>
        </Modal>
      )}

      {/* ========================================================= */}
      {/* 6. MODAL DE CADASTRO / EDIÇÃO COMPLETO (7 SEÇÕES / ABAS)  */}
      {/* ========================================================= */}
      <FormularioCadastroFuncionarioModal
        isOpen={modalCadastroAberto}
        onClose={() => setModalCadastroAberto(false)}
        funcionarioParaEditar={funcionarioEditando}
        onSucesso={() => {
          carregarDados();
          setModalCadastroAberto(false);
        }}
      />

      {/* ========================================================= */}
      {/* 7. MODAL DE NOVO LANÇAMENTO FINANCEIRO DE FOLHA           */}
      {/* ========================================================= */}
      {funcionarioSelecionado && (
        <ModalNovoLancamentoFolhaModal
          isOpen={modalNovoLancFolhaAberto}
          onClose={() => setModalNovoLancFolhaAberto(false)}
          funcionario={funcionarioSelecionado}
          contas={contas}
          competenciaDefault={competenciaAtiva}
          onSucesso={() => {
            carregarDados();
            setModalNovoLancFolhaAberto(false);
          }}
        />
      )}

      {/* ========================================================= */}
      {/* 8. MODAL DE PAGAMENTO / SIMULAÇÃO DE CHEQUE ESPECIAL      */}
      {/* ========================================================= */}
      <ModalPagarReceber
        isOpen={modalPagarFolhaAberto || modalPagarTodosAberto}
        onClose={() => {
          setModalPagarFolhaAberto(false);
          setModalPagarTodosAberto(false);
        }}
        lancamentosAlvo={lancamentoParaPagar}
        tipoOperacao="pagar"
        onSucesso={() => {
          carregarDados();
          setModalPagarFolhaAberto(false);
          setModalPagarTodosAberto(false);
        }}
      />

      {/* ========================================================= */}
      {/* 9. MODAL DE IMPRESSÃO DA FOLHA COM LOGO MT SOLAR          */}
      {/* ========================================================= */}
      <ModalImpressaoFolha
        isOpen={modalImpressaoAberto}
        onClose={() => setModalImpressaoAberto(false)}
        competencia={competenciaAtiva}
        funcionarios={funcionarios.filter(f => f.status === 'ativo')}
        lancamentosFolha={lancamentosFolha}
        initialModo={impressaoModo}
        initialFuncionarioId={impressaoFuncionarioId}
      />

      {/* ========================================================= */}
      {/* 10. MODAL DE HISTÓRICO DE AUDITORIA DE COLABORADORES      */}
      {/* ========================================================= */}
      <Modal
        isOpen={modalHistoricoAberto}
        onClose={() => setModalHistoricoAberto(false)}
        title="Histórico de Alterações – Colaboradores & Folha"
        subtitle="Registro de quem cadastrou, editou ou gerou eventos de colaboradores"
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            {dbService.getHistoricoAlteracoes().filter(h => h.modulo === 'funcionarios' || h.modulo === 'folha').length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                Nenhum registro de alteração em funcionários ou folha até o momento.
              </p>
            ) : (
              dbService.getHistoricoAlteracoes().filter(h => h.modulo === 'funcionarios' || h.modulo === 'folha').map(h => (
                <div key={h.id} className="p-3 text-xs flex items-start justify-between gap-3 hover:bg-slate-50/70">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        h.acao === 'criacao' ? 'bg-emerald-100 text-emerald-800' :
                        h.acao === 'edicao' ? 'bg-blue-100 text-blue-800' :
                        h.acao === 'exclusao' ? 'bg-red-100 text-red-800' :
                        'bg-purple-100 text-purple-800'
                      }`}>
                        {h.acao}
                      </span>
                      <span className="font-semibold text-slate-800">{h.descricao}</span>
                    </div>
                    {h.detalhes && (
                      <p className="text-[11px] text-slate-500 font-mono">{h.detalhes}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold text-slate-700 text-[11px]">{h.usuario_nome}</p>
                    <p className="text-[10px] text-slate-400 font-mono">
                      {new Date(h.data_hora).toLocaleString('pt-BR')}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex justify-end pt-2">
            <button
              onClick={() => setModalHistoricoAberto(false)}
              className="px-4 py-2 text-xs font-semibold bg-[#003064] text-white rounded-xl cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
};

// ============================================================================
// SUBCOMPONENTE: MODAL DE CADASTRO DE FUNCIONÁRIO COM AS 7 SEÇÕES SOLICITADAS
// ============================================================================
interface FormularioCadastroProps {
  isOpen: boolean;
  onClose: () => void;
  funcionarioParaEditar: Funcionario | null;
  onSucesso: () => void;
}

const FormularioCadastroFuncionarioModal: React.FC<FormularioCadastroProps> = ({
  isOpen,
  onClose,
  funcionarioParaEditar,
  onSucesso,
}) => {
  const [secaoAtiva, setSecaoAtiva] = useState<number>(1);

  // 1. Dados Pessoais
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [rg, setRg] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [endereco, setEndereco] = useState('');
  const [emergenciaNome, setEmergenciaNome] = useState('');
  const [emergenciaTelefone, setEmergenciaTelefone] = useState('');

  // 2. Contrato
  const [cargo, setCargo] = useState('Instalador Fotovoltaico');
  const [setor, setSetor] = useState<SetorFuncionario>('Instalação');
  const [tipoContrato, setTipoContrato] = useState<TipoContratoFuncionario>('CLT');
  const [dataAdmissao, setDataAdmissao] = useState(obterHojeISO());
  const [dataDesligamento, setDataDesligamento] = useState('');
  const [status, setStatus] = useState<StatusFuncionario>('ativo');
  const [cargaHoraria, setCargaHoraria] = useState('44h semanais');
  const [ctpsPis, setCtpsPis] = useState('');

  // 3. Remuneração
  const [salarioBase, setSalarioBase] = useState('3200');
  const [formaRemuneracao, setFormaRemuneracao] = useState<FormaRemuneracao>('mensal');
  const [diaPagamento, setDiaPagamento] = useState(5);
  const [comissaoTipo, setComissaoTipo] = useState<'percentual' | 'fixo'>('fixo');
  const [comissaoValor, setComissaoValor] = useState('0');
  const [adicionalTipo, setAdicionalTipo] = useState<'nenhum' | 'periculosidade' | 'insalubridade' | 'outro'>('periculosidade');
  const [adicionalPercentual, setAdicionalPercentual] = useState('30');
  const [adicionalValorFixo, setAdicionalValorFixo] = useState('0');

  // D1: Configuração Pagamento Quinzenal
  const [pagDia1, setPagDia1] = useState<number>(15);
  const [pagDia2, setPagDia2] = useState<number>(30);
  const [pagModo, setPagModo] = useState<'percentual' | 'fixo'>('percentual');
  const [pagValor1, setPagValor1] = useState<string>('50');
  const [pagValor2, setPagValor2] = useState<string>('');
  const [pagValor2Auto, setPagValor2Auto] = useState<boolean>(true);

  // 4. Benefícios
  const [beneficios, setBeneficios] = useState<BeneficioFuncionario[]>([]);
  // Parte 27: VT e alimentação calculados por dia trabalhado (seg-sex menos feriados)
  const [vtValorPassagem, setVtValorPassagem] = useState('');
  const [vtPassagensPorDia, setVtPassagensPorDia] = useState('2');
  const [alimentacaoValorDia, setAlimentacaoValorDia] = useState('');
  const [novoBenefNome, setNovoBenefNome] = useState('');
  const [novoBenefValor, setNovoBenefValor] = useState('');

  // C1: Descontos Recorrentes em Folha
  const [descontosRec, setDescontosRec] = useState<DescontoRecorrente[]>([]);

  // 5. Encargos & Provisões (com padrões)
  const [inssPatronal, setInssPatronal] = useState('20.0');
  const [fgts, setFgts] = useState('8.0');
  const [provisaoFerias, setProvisaoFerias] = useState('11.11');
  const [provisao13, setProvisao13] = useState('8.33');
  const [outrosEncargos, setOutrosEncargos] = useState('0');

  // 6. Dados Bancários
  const [banco, setBanco] = useState('Sicoob');
  const [agencia, setAgencia] = useState('3008');
  const [conta, setConta] = useState('');
  const [tipoChavePix, setTipoChavePix] = useState<'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'>('cpf');
  const [chavePix, setChavePix] = useState('');

  // 7. Observações
  const [observacoes, setObservacoes] = useState('');

  useEffect(() => {
    if (funcionarioParaEditar) {
      setNome(funcionarioParaEditar.nome);
      setCpf(funcionarioParaEditar.cpf);
      setRg(funcionarioParaEditar.rg || '');
      setDataNascimento(funcionarioParaEditar.data_nascimento);
      setTelefone(funcionarioParaEditar.telefone);
      setEmail(funcionarioParaEditar.email);
      setEndereco(funcionarioParaEditar.endereco);
      setEmergenciaNome(funcionarioParaEditar.contato_emergencia_nome);
      setEmergenciaTelefone(funcionarioParaEditar.contato_emergencia_telefone);

      setCargo(funcionarioParaEditar.cargo);
      setSetor(funcionarioParaEditar.setor);
      setTipoContrato(funcionarioParaEditar.tipo_contrato);
      setDataAdmissao(funcionarioParaEditar.data_admissao);
      setDataDesligamento(funcionarioParaEditar.data_desligamento || '');
      setStatus(funcionarioParaEditar.status);
      setCargaHoraria(funcionarioParaEditar.carga_horaria);
      setCtpsPis(funcionarioParaEditar.ctps_pis || '');

      setSalarioBase(String(funcionarioParaEditar.salario_base));
      setFormaRemuneracao(funcionarioParaEditar.forma_remuneracao);
      setDiaPagamento(funcionarioParaEditar.dia_pagamento);
      setComissaoTipo(funcionarioParaEditar.comissao_tipo);
      setComissaoValor(String(funcionarioParaEditar.comissao_valor));
      setAdicionalTipo(funcionarioParaEditar.adicional_tipo);
      setAdicionalPercentual(String(funcionarioParaEditar.adicional_percentual));
      setAdicionalValorFixo(String(funcionarioParaEditar.adicional_valor_fixo));

      if (funcionarioParaEditar.pagamento_quinzenal) {
        const pq = funcionarioParaEditar.pagamento_quinzenal;
        setPagDia1(pq.dia_1);
        setPagDia2(pq.dia_2);
        setPagModo(pq.modo);
        setPagValor1(String(pq.valor_1));
        setPagValor2(pq.valor_2 !== null ? String(pq.valor_2) : '');
        setPagValor2Auto(pq.valor_2 === null);
      } else {
        setPagDia1(15);
        setPagDia2(30);
        setPagModo('percentual');
        setPagValor1('50');
        setPagValor2('');
        setPagValor2Auto(true);
      }

      setBeneficios(funcionarioParaEditar.beneficios || []);
      setVtValorPassagem(funcionarioParaEditar.vt_valor_passagem ? String(funcionarioParaEditar.vt_valor_passagem) : '');
      setVtPassagensPorDia(String(funcionarioParaEditar.vt_passagens_por_dia ?? 2));
      setAlimentacaoValorDia(funcionarioParaEditar.alimentacao_valor_dia ? String(funcionarioParaEditar.alimentacao_valor_dia) : '');
      setInssPatronal(String(funcionarioParaEditar.inss_patronal_percentual));
      setFgts(String(funcionarioParaEditar.fgts_percentual));
      setProvisaoFerias(String(funcionarioParaEditar.provisao_ferias_percentual));
      setProvisao13(String(funcionarioParaEditar.provisao_13_percentual));
      setOutrosEncargos(String(funcionarioParaEditar.outros_encargos_percentual));

      setBanco(funcionarioParaEditar.banco);
      setAgencia(funcionarioParaEditar.agencia);
      setConta(funcionarioParaEditar.conta);
      setTipoChavePix(funcionarioParaEditar.tipo_chave_pix);
      setChavePix(funcionarioParaEditar.chave_pix);
      setObservacoes(funcionarioParaEditar.observacoes || '');
      setDescontosRec(funcionarioParaEditar.descontos_recorrentes || []);
    } else {
      // Valores padrão para novo cadastro
      setNome('');
      setCpf('');
      setRg('');
      setDataNascimento('');
      setTelefone('');
      setEmail('');
      setEndereco('');
      setEmergenciaNome('');
      setEmergenciaTelefone('');

      setCargo('Instalador Fotovoltaico');
      setSetor('Instalação');
      setTipoContrato('CLT');
      setDataAdmissao(obterHojeISO());
      setDataDesligamento('');
      setStatus('ativo');
      setCargaHoraria('44h semanais');
      setCtpsPis('');

      setSalarioBase('3200');
      setFormaRemuneracao('mensal');
      setDiaPagamento(5);
      setComissaoTipo('fixo');
      setComissaoValor('0');
      setAdicionalTipo('periculosidade');
      setAdicionalPercentual('30');
      setAdicionalValorFixo('0');

      setBeneficios([]);
      setVtValorPassagem('4.5');
      setVtPassagensPorDia('2');
      setAlimentacaoValorDia('20');

      setInssPatronal('0');
      setFgts('8.0');
      setProvisaoFerias('11.11');
      setProvisao13('8.33');
      setOutrosEncargos('0');

      setBanco('Sicoob');
      setAgencia('3008');
      setConta('');
      setTipoChavePix('cpf');
      setChavePix('');
      setObservacoes('');
      setDescontosRec([]);
    }
    setSecaoAtiva(1);
  }, [funcionarioParaEditar, isOpen]);

  // CÁLCULO DINÂMICO EM TEMPO REAL DO CUSTO TOTAL
  const calculoCustoEmpresa = useMemo(() => {
    const sBase = Number(salarioBase) || 0;
    const adic = adicionalTipo === 'periculosidade' || adicionalTipo === 'insalubridade'
      ? sBase * ((Number(adicionalPercentual) || 0) / 100)
      : Number(adicionalValorFixo) || 0;
    const bruta = sBase + adic;
    const hojeRef = new Date();
    const porDia = calcularBeneficiosPorDia({
      vtValorPassagem: Number(vtValorPassagem) || 0,
      vtPassagensPorDia: Number(vtPassagensPorDia) || 0,
      alimentacaoValorDia: Number(alimentacaoValorDia) || 0,
      salarioBase: sBase,
      ano: hojeRef.getFullYear(),
      mes: hojeRef.getMonth() + 1,
      feriadosExtras: dbService.getConfiguracoes().feriados_extras,
    });
    const totalBen = beneficios.reduce((acc, b) => acc + (b.valor || 0), 0) + porDia.custoTotal;

    const isCLT = tipoContrato === 'CLT';
    const isProlabore = tipoContrato === 'prolabore';
    const inss = (isCLT || isProlabore) ? bruta * ((Number(inssPatronal) || 0) / 100) : 0;
    const fgtsVal = isCLT ? bruta * ((Number(fgts) || 0) / 100) : 0;
    const feriasVal = isCLT ? bruta * ((Number(provisaoFerias) || 0) / 100) : 0;
    const decimoVal = isCLT ? bruta * ((Number(provisao13) || 0) / 100) : 0;
    const outrosVal = isCLT ? bruta * ((Number(outrosEncargos) || 0) / 100) : 0;

    const totalEncargos = inss + fgtsVal + feriasVal + decimoVal + outrosVal;
    const custoFinal = bruta + totalBen + totalEncargos;

    return {
      salarioBase: sBase,
      adicional: adic,
      remuneracaoBruta: bruta,
      beneficios: totalBen,
      encargosProvisoes: totalEncargos,
      custoTotalMensal: custoFinal,
    };
  }, [salarioBase, adicionalTipo, adicionalPercentual, adicionalValorFixo, beneficios, tipoContrato, inssPatronal, fgts, provisaoFerias, provisao13, outrosEncargos, vtValorPassagem, vtPassagensPorDia, alimentacaoValorDia]);

  // D4: Validação da configuração quinzenal ao salvar
  const validarQuinzenal = (): string | null => {
    if (formaRemuneracao !== 'quinzenal') return null;

    const d1 = Number(pagDia1);
    const d2 = Number(pagDia2);
    if (!Number.isInteger(d1) || d1 < 1 || d1 > 31 || !Number.isInteger(d2) || d2 < 1 || d2 > 31) {
      return 'Os dias das quinzenas devem ser números inteiros entre 1 e 31.';
    }
    if (d1 >= d2) {
      return 'O dia da 1ª quinzena deve ser menor que o dia da 2ª quinzena (dia_1 < dia_2).';
    }

    const v1 = Number(pagValor1);
    if (isNaN(v1)) {
      return 'Informe um valor válido para a 1ª quinzena.';
    }

    if (pagModo === 'percentual') {
      if (v1 < 0 || v1 > 100) {
        return 'No modo percentual, o valor da 1ª quinzena deve ser entre 0% e 100%.';
      }
      if (!pagValor2Auto) {
        const v2 = Number(pagValor2);
        if (isNaN(v2) || v2 < 0 || v2 > 100) {
          return 'No modo percentual, o valor da 2ª quinzena deve ser entre 0% e 100%.';
        }
      }
    } else {
      if (v1 < 0) {
        return 'No modo fixo, o valor da 1ª quinzena deve ser maior ou igual a 0.';
      }
      if (!pagValor2Auto) {
        const v2 = Number(pagValor2);
        if (isNaN(v2) || v2 < 0) {
          return 'No modo fixo, o valor da 2ª quinzena deve ser maior ou igual a 0.';
        }
      }
    }

    return null;
  };

  // C4: Validação dos descontos recorrentes
  const validarDescontosRecorrentes = (): string | null => {
    for (const d of descontosRec) {
      if (!d.nome.trim()) {
        return 'Todos os descontos recorrentes devem ter um nome preenchido.';
      }
      if (d.tipo !== 'inss_clt' && d.tipo !== 'inss_prolabore' && (isNaN(d.valor) || d.valor <= 0)) {
        return `O desconto "${d.nome}" deve possuir um valor maior que zero.`;
      }
      if (d.tipo === 'percentual' && d.valor > 100) {
        return `O desconto "${d.nome}" possui percentual acima de 100%.`;
      }
    }
    return null;
  };

  const handleSalvar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      alert('Informe o nome do funcionário.');
      return;
    }

    const erroQuinzena = validarQuinzenal();
    if (erroQuinzena) {
      alert(erroQuinzena);
      return;
    }

    const erroDescontos = validarDescontosRecorrentes();
    if (erroDescontos) {
      alert(erroDescontos);
      return;
    }

    const funcionario: Funcionario = {
      id: funcionarioParaEditar ? funcionarioParaEditar.id : ('func-' + Date.now()),
      nome: nome.trim(),
      cpf: cpf.trim(),
      rg: rg.trim(),
      data_nascimento: dataNascimento,
      telefone: telefone.trim(),
      email: email.trim(),
      endereco: endereco.trim(),
      contato_emergencia_nome: emergenciaNome.trim(),
      contato_emergencia_telefone: emergenciaTelefone.trim(),

      cargo: cargo.trim(),
      setor,
      tipo_contrato: tipoContrato,
      data_admissao: dataAdmissao,
      data_desligamento: dataDesligamento ? dataDesligamento : null,
      status,
      carga_horaria: cargaHoraria.trim(),
      ctps_pis: ctpsPis.trim(),

      salario_base: Number(salarioBase) || 0,
      forma_remuneracao: formaRemuneracao,
      dia_pagamento: Number(diaPagamento) || 5,
      comissao_tipo: comissaoTipo,
      comissao_valor: Number(comissaoValor) || 0,
      adicional_tipo: adicionalTipo,
      adicional_percentual: Number(adicionalPercentual) || 0,
      adicional_valor_fixo: Number(adicionalValorFixo) || 0,

      ...(formaRemuneracao === 'quinzenal'
        ? {
            pagamento_quinzenal: {
              dia_1: Number(pagDia1) || 15,
              dia_2: Number(pagDia2) || 30,
              modo: pagModo,
              valor_1: Number(pagValor1) || 0,
              valor_2: pagValor2Auto ? null : Number(pagValor2) || 0,
            },
          }
        : {}),

      beneficios,
      vt_valor_passagem: Number(vtValorPassagem) || 0,
      vt_passagens_por_dia: Number(vtPassagensPorDia) || 0,
      alimentacao_valor_dia: Number(alimentacaoValorDia) || 0,
      inss_patronal_percentual: Number(inssPatronal) || 0,
      fgts_percentual: Number(fgts) || 0,
      provisao_ferias_percentual: Number(provisaoFerias) || 0,
      provisao_13_percentual: Number(provisao13) || 0,
      outros_encargos_percentual: Number(outrosEncargos) || 0,

      banco: banco.trim(),
      agencia: agencia.trim(),
      conta: conta.trim(),
      tipo_chave_pix: tipoChavePix,
      chave_pix: chavePix.trim(),

      observacoes: observacoes.trim(),
      ocorrencias: funcionarioParaEditar?.ocorrencias || [],
      ...(funcionarioParaEditar?.registros_ponto ? { registros_ponto: funcionarioParaEditar.registros_ponto } : {}),
      ...((descontosRec.length > 0 || (funcionarioParaEditar && funcionarioParaEditar.descontos_recorrentes && funcionarioParaEditar.descontos_recorrentes.length > 0))
        ? { descontos_recorrentes: descontosRec }
        : {}),
      criado_em: funcionarioParaEditar?.criado_em || new Date().toISOString(),
    };

    dbService.saveFuncionario(funcionario);
    onSucesso();
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={funcionarioParaEditar ? `Editar Colaborador: ${funcionarioParaEditar.nome}` : 'Cadastrar Novo Colaborador MT Solar'}
      subtitle="Preencha os dados em 7 etapas para cálculo automático da folha e encargos"
      maxWidth="2xl"
    >
      <form onSubmit={handleSalvar} className="space-y-4">
        
        {/* NAVEGAÇÃO ENTRE AS 7 SEÇÕES */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200 text-xs">
          {[
            { num: 1, label: '1. Pessoais' },
            { num: 2, label: '2. Contrato' },
            { num: 3, label: '3. Remuneração' },
            { num: 4, label: '4. Benefícios' },
            { num: 5, label: '5. Encargos' },
            { num: 6, label: '6. Bancários' },
            { num: 7, label: '7. Observações' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setSecaoAtiva(s.num)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer ${
                secaoAtiva === s.num
                  ? 'bg-[#003064] text-white shadow-2xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* SEÇÃO 1: DADOS PESSOAIS */}
        {secaoAtiva === 1 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-slate-700 font-semibold mb-1">Nome Completo *</label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Carlos Eduardo Souza"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">CPF *</label>
                <input
                  type="text"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">RG</label>
                <input
                  type="text"
                  value={rg}
                  onChange={(e) => setRg(e.target.value)}
                  placeholder="00.000.000-0 SSP/MT"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Data de Nascimento</label>
                <input
                  type="date"
                  value={dataNascimento}
                  onChange={(e) => setDataNascimento(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Telefone / WhatsApp *</label>
                <input
                  type="text"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(81) 99999-0000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-700 font-semibold mb-1">E-mail</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@exemplo.com.br"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-700 font-semibold mb-1">Endereço Residencial</label>
                <input
                  type="text"
                  value={endereco}
                  onChange={(e) => setEndereco(e.target.value)}
                  placeholder="Rua, número, bairro e cidade"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Contato de Emergência (Nome)</label>
                <input
                  type="text"
                  value={emergenciaNome}
                  onChange={(e) => setEmergenciaNome(e.target.value)}
                  placeholder="Ex: Maria (Esposa)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Telefone de Emergência</label>
                <input
                  type="text"
                  value={emergenciaTelefone}
                  onChange={(e) => setEmergenciaTelefone(e.target.value)}
                  placeholder="(81) 98888-0000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO 2: CONTRATO */}
        {secaoAtiva === 2 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Cargo *</label>
                <input
                  type="text"
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  placeholder="Ex: Instalador Fotovoltaico Líder"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Setor / Departamento *</label>
                <select
                  value={setor}
                  onChange={(e) => setSetor(e.target.value as SetorFuncionario)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {SETORES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Tipo de Contrato *</label>
                <select
                  value={tipoContrato}
                  onChange={(e) => {
                    const novoTipo = e.target.value as TipoContratoFuncionario;
                    setTipoContrato(novoTipo);
                    if (novoTipo === 'prolabore') {
                      setFormaRemuneracao('mensal');
                      if (!funcionarioParaEditar) {
                        setInssPatronal('0');
                      }
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {TIPOS_CONTRATO.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Status Funcional *</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StatusFuncionario)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-bold"
                >
                  <option value="ativo">Ativo</option>
                  <option value="ferias">Férias</option>
                  <option value="afastado">Afastado (INSS/Licença)</option>
                  <option value="desligado">Desligado</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Data de Admissão *</label>
                <input
                  type="date"
                  value={dataAdmissao}
                  onChange={(e) => setDataAdmissao(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Data de Desligamento (se houver)</label>
                <input
                  type="date"
                  value={dataDesligamento}
                  onChange={(e) => setDataDesligamento(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Carga Horária</label>
                <input
                  type="text"
                  value={cargaHoraria}
                  onChange={(e) => setCargaHoraria(e.target.value)}
                  placeholder="Ex: 44h semanais (Seg a Sex)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">CTPS / PIS / Registro</label>
                <input
                  type="text"
                  value={ctpsPis}
                  onChange={(e) => setCtpsPis(e.target.value)}
                  placeholder="Número CTPS e PIS"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO 3: REMUNERAÇÃO */}
        {secaoAtiva === 3 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Salário Base (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={salarioBase}
                  onChange={(e) => setSalarioBase(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-num font-bold text-slate-900"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Forma de Remuneração</label>
                <select
                  value={formaRemuneracao}
                  onChange={(e) => setFormaRemuneracao(e.target.value as FormaRemuneracao)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="mensal">Mensal</option>
                  <option value="quinzenal">Quinzenal</option>
                  <option value="diaria">Diária</option>
                  <option value="hora">Por Hora</option>
                </select>
              </div>

              {formaRemuneracao === 'quinzenal' ? (
                <div className="sm:col-span-3 p-3.5 bg-blue-50/60 rounded-xl border border-blue-200 space-y-3">
                  <h4 className="font-bold text-[#003064] text-xs">Configuração do Pagamento Quinzenal</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Dia da 1ª quinzena</label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={pagDia1}
                        onChange={(e) => setPagDia1(Number(e.target.value))}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-xl bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Dia da 2ª quinzena</label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={pagDia2}
                        onChange={(e) => setPagDia2(Number(e.target.value))}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-xl bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Valores em</label>
                      <select
                        value={pagModo}
                        onChange={(e) => setPagModo(e.target.value as 'percentual' | 'fixo')}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-xl bg-white font-medium"
                      >
                        <option value="percentual">% do bruto</option>
                        <option value="fixo">R$ fixo</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Valor da 1ª parcela</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={pagValor1}
                        onChange={(e) => setPagValor1(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-xl bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Valor da 2ª parcela</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={pagValor2}
                        disabled={pagValor2Auto}
                        onChange={(e) => setPagValor2(e.target.value)}
                        className={`w-full px-3 py-1.5 border border-slate-300 rounded-xl ${
                          pagValor2Auto ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-white'
                        }`}
                      />
                    </div>

                    <div className="flex items-center pt-5">
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                        <input
                          type="checkbox"
                          checked={pagValor2Auto}
                          onChange={(e) => setPagValor2Auto(e.target.checked)}
                          className="rounded text-[#003064] focus:ring-0"
                        />
                        <span>2ª parcela = restante automático</span>
                      </label>
                    </div>
                  </div>

                  {/* D5: PRÉVIA AO VIVO DAS QUINZENAS */}
                  {(() => {
                    const sb = Number(salarioBase) || 0;
                    let ad = 0;
                    if (adicionalTipo && adicionalTipo !== 'nenhum') {
                      const p = Number(adicionalPercentual) || 0;
                      const f = Number(adicionalValorFixo) || 0;
                      if (p > 0) ad = +((sb * p) / 100).toFixed(2);
                      else if (f > 0) ad = f;
                    }
                    const brutoCalculado = +(sb + ad).toFixed(2);

                    const cfgForm: ConfigQuinzenal = {
                      dia_1: Number(pagDia1) || 15,
                      dia_2: Number(pagDia2) || 30,
                      modo: pagModo,
                      valor_1: Number(pagValor1) || 0,
                      valor_2: pagValor2Auto ? null : Number(pagValor2) || 0,
                    };

                    const divRes = dividirQuinzenas({
                      bruto: brutoCalculado,
                      totalDescontos: 0,
                      adiantamentosMax: 0,
                      config: cfgForm,
                    });

                    const now = new Date();
                    const mmStr = String(now.getMonth() + 1).padStart(2, '0');
                    const comp = `${mmStr}/${now.getFullYear()}`;
                    const iso1 = dataDoDiaNaCompetencia(comp, cfgForm.dia_1);
                    const iso2 = dataDoDiaNaCompetencia(comp, cfgForm.dia_2);
                    const dt1 = `${iso1.split('-')[2]}/${iso1.split('-')[1]}`;
                    const dt2 = `${iso2.split('-')[2]}/${iso2.split('-')[1]}`;

                    return (
                      <div className="space-y-1.5 border-t border-blue-200/80 pt-2.5">
                        <p className="font-semibold text-blue-950 text-[11px]">
                          1ª: R$ {divRes.q1.toFixed(2)} em {dt1} • 2ª: R$ {divRes.q2.toFixed(2)} em {dt2} • Total R$ {brutoCalculado.toFixed(2)} (antes de descontos e adiantamentos)
                        </p>
                        {divRes.avisos.map((aviso, idx) => (
                          <div key={idx} className="bg-amber-100 border border-amber-300 text-amber-900 p-2 rounded-lg text-[11px]">
                            ⚠️ {aviso}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Dia do Pagamento (Mês)</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={diaPagamento}
                    onChange={(e) => setDiaPagamento(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              )}
            </div>

            {/* Comissões & Adicionais */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Comissão</label>
                  <div className="flex gap-2">
                    <select
                      value={comissaoTipo}
                      onChange={(e) => setComissaoTipo(e.target.value as any)}
                      className="text-xs px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="percentual">% sobre vendas</option>
                      <option value="fixo">R$ Fixo por usina</option>
                    </select>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={comissaoValor}
                      onChange={(e) => setComissaoValor(e.target.value)}
                      placeholder="Valor"
                      className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Adicional (Periculosidade/Insalubridade)</label>
                  <div className="flex gap-2">
                    <select
                      value={adicionalTipo}
                      onChange={(e) => setAdicionalTipo(e.target.value as any)}
                      className="text-xs px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="periculosidade">Periculosidade (30%)</option>
                      <option value="insalubridade">Insalubridade</option>
                      <option value="outro">Outro fixo</option>
                      <option value="nenhum">Nenhum</option>
                    </select>
                    {adicionalTipo === 'periculosidade' || adicionalTipo === 'insalubridade' ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="1"
                          value={adicionalPercentual}
                          onChange={(e) => setAdicionalPercentual(e.target.value)}
                          className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-center"
                        />
                        <span className="text-slate-500 font-bold">%</span>
                      </div>
                    ) : adicionalTipo === 'outro' ? (
                      <input
                        type="number"
                        step="0.01"
                        value={adicionalValorFixo}
                        onChange={(e) => setAdicionalValorFixo(e.target.value)}
                        placeholder="R$ Fixo"
                        className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            {/* C2 & C3 & C5: DESCONTOS RECORRENTES */}
            <div className="p-3 bg-[#003064]/5 rounded-xl border border-[#003064]/20 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div>
                  <h4 className="font-bold text-[#003064] text-xs">Descontos Recorrentes em Folha</h4>
                  <p className="text-[11px] text-slate-500">Configuração de descontos aplicados automaticamente no cálculo mensal</p>
                </div>
                <div className="flex flex-col gap-1.5 sm:items-end">
                  <div className="flex flex-wrap gap-1.5">
                    {tipoContrato === 'prolabore' && (
                      <button
                        type="button"
                        onClick={() => {
                          const newId = `desc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                          setDescontosRec(prev => [...prev, { id: newId, nome: 'INSS do sócio', tipo: 'inss_prolabore', valor: 11, base: 'bruto', ativo: true }]);
                        }}
                        className="px-2 py-1 text-[10px] font-semibold bg-white text-[#003064] border border-[#003064]/30 rounded-lg hover:bg-blue-50 transition-colors"
                      >
                        + INSS do sócio 11% (limitado ao teto)
                      </button>
                    )}
                    {tipoContrato !== 'prolabore' && (
                      <button
                        type="button"
                        onClick={() => {
                          const newId = `desc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                          setDescontosRec(prev => [...prev, { id: newId, nome: 'INSS', tipo: 'inss_clt', valor: 0, base: 'bruto', ativo: true }]);
                        }}
                        className="px-2 py-1 text-[10px] font-semibold bg-white text-[#003064] border border-[#003064]/30 rounded-lg hover:bg-blue-50 transition-colors"
                      >
                        + INSS CLT (tabela progressiva 2026)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `desc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                        setDescontosRec(prev => [...prev, { id: newId, nome: 'Vale-transporte', tipo: 'percentual', valor: 6, base: 'salario_base', ativo: true }]);
                      }}
                      className="px-2 py-1 text-[10px] font-semibold bg-white text-[#003064] border border-[#003064]/30 rounded-lg hover:bg-blue-50 transition-colors"
                    >
                      + VT 6% (base)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `desc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                        setDescontosRec(prev => [...prev, { id: newId, nome: 'Plano de saúde', tipo: 'fixo', valor: 0, base: 'salario_base', ativo: true }]);
                      }}
                      className="px-2 py-1 text-[10px] font-semibold bg-white text-[#003064] border border-[#003064]/30 rounded-lg hover:bg-blue-50 transition-colors"
                    >
                      + Plano saúde (R$)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `desc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                        setDescontosRec(prev => [...prev, { id: newId, nome: 'Pensão alimentícia', tipo: 'fixo', valor: 0, base: 'salario_base', ativo: true }]);
                      }}
                      className="px-2 py-1 text-[10px] font-semibold bg-white text-[#003064] border border-[#003064]/30 rounded-lg hover:bg-blue-50 transition-colors"
                    >
                      + Pensão (R$)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `desc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                        setDescontosRec(prev => [...prev, { id: newId, nome: 'Outro desconto', tipo: 'fixo', valor: 0, base: 'salario_base', ativo: true }]);
                      }}
                      className="px-2 py-1 text-[10px] font-semibold bg-white text-[#003064] border border-[#003064]/30 rounded-lg hover:bg-blue-50 transition-colors"
                    >
                      + Outro
                    </button>
                  </div>
                  {tipoContrato === 'prolabore' && (
                    <p className="text-[10px] text-slate-500 italic">
                      Retenção do sócio. O sistema não aplica o teto previdenciário nem calcula IRRF; confirme com o contador.
                    </p>
                  )}
                </div>
              </div>

              {descontosRec.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic py-1">Nenhum desconto recorrente cadastrado.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {descontosRec.map((d, index) => (
                    <div key={d.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 text-xs">
                      <input
                        type="text"
                        value={d.nome}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDescontosRec(prev => prev.map((item, i) => i === index ? { ...item, nome: val } : item));
                        }}
                        placeholder="Nome do desconto"
                        className="flex-1 min-w-[120px] px-2 py-1 border border-slate-300 rounded-lg"
                      />
                      <select
                        value={d.tipo}
                        onChange={(e) => {
                          const val = e.target.value as TipoDescontoRecorrente;
                          setDescontosRec(prev => prev.map((item, i) => i === index ? { ...item, tipo: val } : item));
                        }}
                        className="px-2 py-1 border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        <option value="percentual">%</option>
                        <option value="fixo">R$ fixo</option>
                        <option value="inss_clt">INSS CLT (tabela)</option>
                        <option value="inss_prolabore">INSS sócio 11% (teto)</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={d.tipo === 'inss_clt' || d.tipo === 'inss_prolabore'}
                        value={d.valor}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          setDescontosRec(prev => prev.map((item, i) => i === index ? { ...item, valor: val } : item));
                        }}
                        placeholder="Valor"
                        className="w-20 px-2 py-1 border border-slate-300 rounded-lg text-right"
                      />
                      <select
                        value={d.base}
                        disabled={d.tipo === 'inss_clt' || d.tipo === 'inss_prolabore'}
                        onChange={(e) => {
                          const val = e.target.value as 'salario_base' | 'bruto';
                          setDescontosRec(prev => prev.map((item, i) => i === index ? { ...item, base: val } : item));
                        }}
                        className="px-2 py-1 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="salario_base">Salário base</option>
                        <option value="bruto">Bruto</option>
                      </select>
                      <label className="flex items-center gap-1 cursor-pointer font-medium text-slate-700 px-1">
                        <input
                          type="checkbox"
                          checked={d.ativo}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setDescontosRec(prev => prev.map((item, i) => i === index ? { ...item, ativo: val } : item));
                          }}
                          className="rounded text-[#003064]"
                        />
                        <span>Ativo</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setDescontosRec(prev => prev.filter((_, i) => i !== index))}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors font-bold"
                        title="Remover desconto"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* C5: PRÉVIA DE DESCONTOS E LÍQUIDO ESTIMADO */}
              {(() => {
                const sBase = Number(salarioBase) || 0;
                let ad = 0;
                if (adicionalTipo && adicionalTipo !== 'nenhum') {
                  const p = Number(adicionalPercentual) || 0;
                  const f = Number(adicionalValorFixo) || 0;
                  if (p > 0) ad = +((sBase * p) / 100).toFixed(2);
                  else if (f > 0) ad = f;
                }
                const brutoForm = +(sBase + ad).toFixed(2);
                const recsCalculados = calcularDescontosRecorrentes(descontosRec, { salarioBase: sBase, bruto: brutoForm });
                const totalDescontosEst = +recsCalculados.reduce((acc, curr) => acc + curr.valor, 0).toFixed(2);
                const liquidoEst = +Math.max(0, brutoForm - totalDescontosEst).toFixed(2);

                return (
                  <div className="border-t border-slate-200 pt-2 text-[11px] font-semibold text-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Descontos mensais estimados: <strong className="text-rose-700">R$ {totalDescontosEst.toFixed(2)}</strong> • Líquido estimado: <strong className="text-emerald-700">R$ {liquidoEst.toFixed(2)}</strong> (antes de adiantamentos)
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* SEÇÃO 4: BENEFÍCIOS */}
        {secaoAtiva === 4 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Benefícios Mensais Concedidos</span>
              <span className="text-slate-400">Total: {formatarMoeda(calculoCustoEmpresa.beneficios)}</span>
            </div>

            {/* Parte 27: benefícios por dia trabalhado */}
            <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl space-y-2">
              <p className="font-semibold text-[#003064]">Vale-transporte e alimentação por dia trabalhado</p>
              <p className="text-[10px] text-slate-500">
                Calculados com os dias de segunda a sexta do mês, descontando feriados nacionais e os cadastrados em Configurações.
                Deixe em branco/zero para não usar. O VT é pago junto com a 2ª quinzena e o desconto do empregado é de 6% do salário base.
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Passagem (R$)</label>
                  <input type="number" step="0.01" min="0" value={vtValorPassagem} onChange={(e) => setVtValorPassagem(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Passagens/dia</label>
                  <input type="number" step="1" min="0" value={vtPassagensPorDia} onChange={(e) => setVtPassagensPorDia(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Alimentação/dia (R$)</label>
                  <input type="number" step="0.01" min="0" value={alimentacaoValorDia} onChange={(e) => setAlimentacaoValorDia(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold" />
                </div>
              </div>
            </div>

            {/* Adicionar Benefício */}
            <div className="flex gap-2">
              <input
                type="text"
                value={novoBenefNome}
                onChange={(e) => setNovoBenefNome(e.target.value)}
                placeholder="Nome (ex: Plano Odontológico, Seguro de Vida)"
                className="flex-1 px-3 py-1.5 border border-slate-300 rounded-xl"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                value={novoBenefValor}
                onChange={(e) => setNovoBenefValor(e.target.value)}
                placeholder="R$ 0,00"
                className="w-28 px-3 py-1.5 border border-slate-300 rounded-xl"
              />
              <button
                type="button"
                onClick={() => {
                  if (!novoBenefNome || !novoBenefValor) return;
                  setBeneficios([
                    ...beneficios,
                    { id: 'b-' + Date.now(), nome: novoBenefNome, valor: Number(novoBenefValor) || 0 }
                  ]);
                  setNovoBenefNome('');
                  setNovoBenefValor('');
                }}
                className="bg-[#003064] text-white px-3 py-1.5 rounded-xl font-bold"
              >
                + Adicionar
              </button>
            </div>

            {/* Lista de Benefícios */}
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {beneficios.map((b, idx) => (
                <div key={b.id || idx} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="font-medium text-slate-800">{b.nome}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-num font-bold text-slate-700">{formatarMoeda(b.valor)}</span>
                    <button
                      type="button"
                      onClick={() => setBeneficios(beneficios.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SEÇÃO 5: ENCARGOS & PROVISÕES (COM CUSTO TOTAL CALCULADO EM TEMPO REAL) */}
        {secaoAtiva === 5 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            {tipoContrato === 'prolabore' ? (
              <div className="max-w-xs">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  INSS patronal sobre o pró-labore (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={inssPatronal}
                  onChange={(e) => setInssPatronal(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Use 0 se a empresa é do Simples Nacional. Confirme com o contador.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1" title="No Simples Nacional (Anexos I, III e V) a contribuição patronal já está no DAS: use 0. Só o Anexo IV paga 20% à parte. Confirme com o contador.">INSS Patronal (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={inssPatronal}
                    onChange={(e) => setInssPatronal(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">FGTS (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={fgts}
                    onChange={(e) => setFgts(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prov. Férias (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={provisaoFerias}
                    onChange={(e) => setProvisaoFerias(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prov. 13º (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={provisao13}
                    onChange={(e) => setProvisao13(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Outros (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={outrosEncargos}
                    onChange={(e) => setOutrosEncargos(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-bold"
                  />
                </div>
              </div>
            )}

            {/* CARD DESTACADO: CUSTO TOTAL MENSAL PARA A EMPRESA */}
            <div className="p-4 rounded-xl bg-linear-to-r from-[#003064] to-[#00204A] text-white shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-[#FCBC00] font-bold">
                  Custo Total Mensal para a MT Solar
                </span>
                <span className="font-num font-black text-xl text-white">
                  {formatarMoeda(calculoCustoEmpresa.custoTotalMensal)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-700 text-[11px] text-slate-300">
                <div>Salário Base: <strong className="text-white">{formatarMoeda(calculoCustoEmpresa.salarioBase)}</strong></div>
                <div>Adicionais: <strong className="text-white">{formatarMoeda(calculoCustoEmpresa.adicional)}</strong></div>
                <div>Benefícios: <strong className="text-white">{formatarMoeda(calculoCustoEmpresa.beneficios)}</strong></div>
                <div>Encargos/Prov: <strong className="text-white">{formatarMoeda(calculoCustoEmpresa.encargosProvisoes)}</strong></div>
              </div>

              {/* AVISO MANDATÓRIO */}
              <p className="text-[10px] text-amber-300 italic pt-1">
                * Aviso: Valores estimados para provisão financeira gerencial; confirme alíquotas com o contador.
              </p>
            </div>
          </div>
        )}

        {/* SEÇÃO 6: DADOS BANCÁRIOS */}
        {secaoAtiva === 6 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Banco</label>
                <input
                  type="text"
                  value={banco}
                  onChange={(e) => setBanco(e.target.value)}
                  placeholder="Ex: Sicoob, Banco do Brasil, Bradesco"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Agência</label>
                <input
                  type="text"
                  value={agencia}
                  onChange={(e) => setAgencia(e.target.value)}
                  placeholder="0000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Conta Bancária</label>
                <input
                  type="text"
                  value={conta}
                  onChange={(e) => setConta(e.target.value)}
                  placeholder="00000-0"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Tipo da Chave PIX</label>
                <select
                  value={tipoChavePix}
                  onChange={(e) => setTipoChavePix(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="cpf">CPF</option>
                  <option value="cnpj">CNPJ</option>
                  <option value="email">E-mail</option>
                  <option value="telefone">Celular</option>
                  <option value="aleatoria">Chave Aleatória</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-700 font-semibold mb-1">Chave PIX *</label>
                <input
                  type="text"
                  value={chavePix}
                  onChange={(e) => setChavePix(e.target.value)}
                  placeholder="Informe a chave PIX para pagamentos"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO 7: OBSERVAÇÕES */}
        {secaoAtiva === 7 && (
          <div className="space-y-3 animate-in fade-in text-xs">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Observações Internas</label>
              <textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                rows={4}
                placeholder="Anotações sobre certificações NR, equipamentos EPI entregues, restrições médicas, etc."
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
          </div>
        )}

        {/* BOTÕES DE NAVEGAÇÃO & AÇÕES DO FORMULÁRIO */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <div>
            {secaoAtiva > 1 && (
              <button
                type="button"
                onClick={() => setSecaoAtiva(secaoAtiva - 1)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Voltar
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {secaoAtiva < 7 ? (
              <button
                type="button"
                onClick={() => setSecaoAtiva(secaoAtiva + 1)}
                className="px-4 py-2 text-xs font-semibold bg-[#003064] text-white rounded-xl shadow-2xs"
              >
                Avançar ({secaoAtiva + 1}/7)
              </button>
            ) : (
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold bg-[#003064] hover:bg-[#00204A] text-white rounded-xl shadow-xs border-b-2 border-[#FCBC00] cursor-pointer"
              >
                Salvar Funcionário
              </button>
            )}
          </div>
        </div>

      </form>
    </Modal>
  );
};

// ============================================================================
// SUBCOMPONENTE: MODAL PARA LANÇAR NOVO EVENTO FINANCEIRO NA FOLHA DO COLABORADOR
// ============================================================================
interface NovoLancFolhaProps {
  isOpen: boolean;
  onClose: () => void;
  funcionario: Funcionario;
  contas: ContaBancaria[];
  competenciaDefault: string;
  onSucesso: () => void;
}

const ModalNovoLancamentoFolhaModal: React.FC<NovoLancFolhaProps> = ({
  isOpen,
  onClose,
  funcionario,
  contas,
  competenciaDefault,
  onSucesso,
}) => {
  const [tipo, setTipo] = useState<TipoLancamentoFolha>('salario');
  const [descricao, setDescricao] = useState(`Salário Mensal ${funcionario.cargo}`);
  const [valor, setValor] = useState(String(funcionario.salario_base));
  const [competencia, setCompetencia] = useState(competenciaDefault);
  const [dataPrevista, setDataPrevista] = useState(obterHojeISO());
  const [contaId, setContaId] = useState(contas[0]?.id || 'conta-1');

  const ficha = dbService.obterFichaFinanceira(funcionario.id);
  const adiantamentosDisponiveis = ficha.adiantamentosEmAberto || [];

  const [adiantamentosSelecionados, setAdiantamentosSelecionados] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      setAdiantamentosSelecionados(adiantamentosDisponiveis.map(a => a.id));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const calcFolha = dbService.calcularFolhaFuncionario(
    funcionario,
    competencia,
    undefined,
    adiantamentosSelecionados
  );

  const toggleAdiantamento = (id: string) => {
    setAdiantamentosSelecionados(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSalvar = (e: React.FormEvent) => {
    e.preventDefault();
    const configTipo = TIPOS_LANCAMENTO_FOLHA.find(t => t.id === tipo);

    let valorFinal = Number(valor) || 0;
    if (tipo === 'salario') {
      valorFinal = calcFolha.liquido;
    }

    const sal = dbService.criarLancamentoFolha({
      id: 'folha-' + Date.now(),
      funcionario_id: funcionario.id,
      tipo,
      descricao: descricao.trim(),
      competencia,
      valor: valorFinal,
      tipo_operacao: configTipo?.tipoOperacao || 'provento',
      data_prevista: dataPrevista,
      data_pagamento: null,
      status: 'pendente',
      conta_id: contaId,
      observacoes: calcFolha.adiantamentosAbatidos > 0 ? `Abatimento de R$ ${calcFolha.adiantamentosAbatidos.toFixed(2)} em adiantamentos.` : undefined,
      criado_em: new Date().toISOString(),
    });

    if (tipo === 'salario' && calcFolha.adiantamentosAbatidos > 0) {
      dbService.vincularAdiantamentos(
        sal.id,
        funcionario.id,
        competencia,
        calcFolha.adiantamentosAbatidos,
        adiantamentosSelecionados
      );
    }

    onSucesso();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Lançar Pagamento / Provento: ${funcionario.nome}`}
      subtitle={`Competência: ${competencia} • Integração direta com Contas a Pagar MT Solar`}
      maxWidth="md"
    >
      <form onSubmit={handleSalvar} className="space-y-3.5 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Tipo de Evento da Folha</label>
          <select
            value={tipo}
            onChange={(e) => {
              const novo = e.target.value as TipoLancamentoFolha;
              setTipo(novo);
              const cfg = TIPOS_LANCAMENTO_FOLHA.find(t => t.id === novo);
              setDescricao(`${cfg?.label || novo} – ${funcionario.cargo}`);
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-medium"
          >
            {TIPOS_LANCAMENTO_FOLHA.map(t => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Descrição</label>
          <input
            type="text"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Valor Bruto (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-num font-bold"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Competência (MM/AAAA)</label>
            <input
              type="text"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-center"
              required
            />
          </div>
        </div>

        {/* D4: Prévia ao escolher Desconto Diversos */}
        {tipo === 'desconto' && (
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 space-y-2">
            <h5 className="font-bold text-xs border-b border-amber-200 pb-1 text-amber-950">
              Prévia do Impacto no Salário
            </h5>
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>Bruto estimado:</span>
                <strong className="font-num">{formatarMoeda(calcFolha.bruto)}</strong>
              </div>
              {calcFolha.descontos.length > 0 && (
                <div className="space-y-0.5 border-t border-amber-200/60 pt-1">
                  <span className="font-semibold text-amber-950">Descontos recorrentes aplicados:</span>
                  {calcFolha.descontos.map((d, idx) => (
                    <div key={idx} className="flex justify-between pl-2 text-slate-700">
                      <span>• {d.descricao}:</span>
                      <span className="font-num font-semibold text-rose-700">- {formatarMoeda(d.valor)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between border-t border-amber-200/60 pt-1">
                <span>Este desconto avulso:</span>
                <strong className="font-num text-rose-700">- {formatarMoeda(Number(valor) || 0)}</strong>
              </div>
              {(() => {
                const descAvulso = Number(valor) || 0;
                const liqEst = Math.max(0, +(calcFolha.bruto - calcFolha.totalDescontos - descAvulso).toFixed(2));
                return (
                  <div className="flex justify-between border-t border-amber-300 pt-1.5 font-bold text-xs text-[#003064]">
                    <span>Líquido estimado pós-desconto:</span>
                    <strong className="font-num text-sm font-black">{formatarMoeda(liqEst)}</strong>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* Opção de Seleção de Adiantamentos a Abater */}
        {tipo === 'salario' && adiantamentosDisponiveis.length > 0 && (
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 space-y-2">
            <p className="font-bold flex items-center justify-between text-xs">
              <span>Adiantamentos disponíveis para abatimento:</span>
              <span className="font-num text-amber-800">{formatarMoeda(calcFolha.adiantamentosAbatidos)} abatido(s)</span>
            </p>
            <div className="space-y-1 max-h-32 overflow-y-auto">
              {adiantamentosDisponiveis.map(ad => (
                <label key={ad.id} className="flex items-center justify-between gap-2 p-1.5 bg-white/80 rounded-lg border border-amber-200 cursor-pointer hover:bg-white transition-colors">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adiantamentosSelecionados.includes(ad.id)}
                      onChange={() => toggleAdiantamento(ad.id)}
                      className="rounded-sm"
                    />
                    <span className="text-[11px] text-slate-700">
                      {ad.descricao} ({formatarDataBR(ad.data_pagamento || ad.data_prevista)})
                    </span>
                  </div>
                  <strong className="font-num text-amber-900">{formatarMoeda(ad.valor)}</strong>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-amber-800 pt-1 border-t border-amber-200/60 flex justify-between">
              <span>Líquido estimado a pagar:</span>
              <strong className="font-num text-sm font-black text-[#003064]">{formatarMoeda(calcFolha.liquido)}</strong>
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Data Prevista / Vencimento</label>
            <input
              type="date"
              value={dataPrevista}
              onChange={(e) => setDataPrevista(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Conta Bancária de Débito</label>
            <select
              value={contaId}
              onChange={(e) => setContaId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
            >
              {contas.map(c => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600">Cancelar</button>
          <button type="submit" className="px-5 py-2 bg-[#003064] text-white rounded-xl font-bold">
            Confirmar Lançamento
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ============================================================================
// SUBCOMPONENTE: MODAL DE IMPRESSÃO / RECIBO DA FOLHA DE PAGAMENTO
// ============================================================================
interface ImpressaoProps {
  isOpen: boolean;
  onClose: () => void;
  competencia: string;
  funcionarios: Funcionario[];
  lancamentosFolha: LancamentoFolha[];
  initialModo?: 'geral' | 'recibos';
  initialFuncionarioId?: string;
}

function carregarImagem(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = src;
  });
}

// ============================================================================
// SUBCOMPONENTE: FOLHA GERAL DE IMPRESSÃO (PARTE 7B)
// ============================================================================
interface FolhaGeralProps {
  competencia: string;
  periodo: 'mes' | 'q1' | 'q2';
  funcionarios: Funcionario[];
  lancamentosFolha: LancamentoFolha[];
}

export const FolhaGeralImpressao: React.FC<FolhaGeralProps> = ({
  competencia,
  periodo,
  funcionarios,
  lancamentosFolha,
}) => {
  // B2: Filtrar colaboradores ATIVOS
  const ativos = funcionarios.filter((f) => f.status === 'ativo');

  // Filtrar conforme o período selecionado (em 'q1' ou 'q2' entram só os quinzenais)
  const colaboradoresAlvo = ativos.filter((f) => {
    if (periodo === 'q1' || periodo === 'q2') {
      return f.forma_remuneracao === 'quinzenal';
    }
    return true; // 'mes' entram todos
  });

  // Montar linhas com dados pré-calculados (PROIBIDO recalcular regras internas)
  const linhas = colaboradoresAlvo.map((f) => {
    const calcFolha = dbService.calcularFolhaFuncionario(f, competencia);
    const parcelasGeradas = lancamentosFolha
      .filter(
        (l) =>
          l.funcionario_id === f.id &&
          l.competencia === competencia &&
          l.tipo === 'salario' &&
          l.status !== 'cancelado'
      )
      .sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));

    const isQuinzenal = f.forma_remuneracao === 'quinzenal';
    const prevQuinzena = isQuinzenal
      ? dbService.calcularParcelasQuinzena(f, competencia)
      : null;

    const formatarDiaMes = (dt?: string) => {
      if (!dt) return '';
      const br = formatarDataBR(dt);
      return br.length >= 5 ? br.slice(0, 5) : br;
    };

    if (periodo === 'q1') {
      // B2: identifica por p.periodo === 'q1'; fallback por posição/data
      const p1Gerada =
        parcelasGeradas.find((p) => p.periodo === 'q1') ||
        parcelasGeradas.sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1))[0];
      const p1Prev = prevQuinzena?.quinzenal
        ? prevQuinzena.parcelas.find((p) => p.periodo === 'q1')
        : undefined;
      const valParcela = p1Gerada
        ? p1Gerada.valor
        : p1Prev
        ? p1Prev.valor
        : calcFolha.liquido;
      const dtParcela = p1Gerada
        ? p1Gerada.data_prevista
        : p1Prev
        ? p1Prev.data_prevista
        : '';

      return {
        id: f.id,
        nome: f.nome,
        cargo: f.tipo_contrato === 'prolabore' ? `${f.cargo} (pró-labore)` : f.cargo,
        salarioBase: f.salario_base,
        // B3: q1 — adicionais reais; descontos e adiantamentos = 0
        adicionais: calcFolha.adicionais,
        descontos: 0,
        adiantamentos: 0,
        liquido: valParcela,
        parcelasTexto: `1ª ${formatarDiaMes(dtParcela)} ${formatarMoeda(valParcela)}`,
      };
    }

    if (periodo === 'q2') {
      // B2: identifica por p.periodo === 'q2'; fallback por posição/data
      const parcelasOrdenadas = [...parcelasGeradas].sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));
      const p2Gerada =
        parcelasGeradas.find((p) => p.periodo === 'q2') ||
        (parcelasOrdenadas.length > 1 ? parcelasOrdenadas[1] : undefined);
      const p2Prev = prevQuinzena?.quinzenal
        ? prevQuinzena.parcelas.find((p) => p.periodo === 'q2')
        : undefined;
      const valParcela = p2Gerada
        ? p2Gerada.valor
        : p2Prev
        ? p2Prev.valor
        : calcFolha.liquido;
      const dtParcela = p2Gerada
        ? p2Gerada.data_prevista
        : p2Prev
        ? p2Prev.data_prevista
        : '';

      return {
        id: f.id,
        nome: f.nome,
        cargo: f.tipo_contrato === 'prolabore' ? `${f.cargo} (pró-labore)` : f.cargo,
        salarioBase: f.salario_base,
        // B3: q2 — adicionais reais (SEM proventosAvulsos); descontos e adiantamentos reais
        adicionais: calcFolha.adicionais,
        descontos: calcFolha.totalDescontos,
        adiantamentos: calcFolha.adiantamentosAbatidos,
        liquido: valParcela,
        parcelasTexto: `2ª ${formatarDiaMes(dtParcela)} ${formatarMoeda(valParcela)}`,
      };
    }

    // Período 'mes' (mensal completo)
    let liquidoTotal: number;
    let parcelasTexto = '';

    if (isQuinzenal) {
      // B2: identifica por p.periodo; fallback por data
      const parcelasOrd = [...parcelasGeradas].sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));
      const p1Gerada =
        parcelasGeradas.find((p) => p.periodo === 'q1') || parcelasOrd[0];
      const p2Gerada =
        parcelasGeradas.find((p) => p.periodo === 'q2') ||
        (parcelasOrd.length > 1 ? parcelasOrd[1] : undefined);

      const p1Prev = prevQuinzena?.quinzenal
        ? prevQuinzena.parcelas.find((p) => p.periodo === 'q1')
        : undefined;
      const p2Prev = prevQuinzena?.quinzenal
        ? prevQuinzena.parcelas.find((p) => p.periodo === 'q2')
        : undefined;

      const p1Val = p1Gerada ? p1Gerada.valor : (p1Prev ? p1Prev.valor : 0);
      const p1Dt = p1Gerada ? p1Gerada.data_prevista : (p1Prev ? p1Prev.data_prevista : '');
      const p2Val = p2Gerada ? p2Gerada.valor : (p2Prev ? p2Prev.valor : 0);
      const p2Dt = p2Gerada ? p2Gerada.data_prevista : (p2Prev ? p2Prev.data_prevista : '');

      if (parcelasGeradas.length > 0) {
        liquidoTotal = parcelasGeradas.reduce((acc, p) => acc + p.valor, 0);
      } else if (prevQuinzena?.quinzenal) {
        liquidoTotal = +prevQuinzena.parcelas.reduce((acc, p) => acc + p.valor, 0).toFixed(2);
      } else {
        liquidoTotal = calcFolha.liquido;
      }

      parcelasTexto = `1ª ${formatarDiaMes(p1Dt)} ${formatarMoeda(p1Val)} • 2ª ${formatarDiaMes(p2Dt)} ${formatarMoeda(p2Val)}`;
    } else {
      if (parcelasGeradas.length > 0) {
        liquidoTotal = parcelasGeradas[0].valor;
        parcelasTexto = `Mês ${formatarDiaMes(parcelasGeradas[0].data_prevista)} ${formatarMoeda(parcelasGeradas[0].valor)}`;
      } else {
        liquidoTotal = calcFolha.liquido;
        const dt = dataDoDiaNaCompetencia(competencia, f.dia_pagamento || 5);
        parcelasTexto = `Mês ${formatarDiaMes(dt)} ${formatarMoeda(calcFolha.liquido)}`;
      }
    }

    return {
      id: f.id,
      nome: f.nome,
      cargo: f.tipo_contrato === 'prolabore' ? `${f.cargo} (pró-labore)` : f.cargo,
      salarioBase: f.salario_base,
      // B3: 'mes' — adicionais reais (SEM proventosAvulsos, pagos à parte)
      adicionais: calcFolha.adicionais,
      descontos: calcFolha.totalDescontos,
      adiantamentos: calcFolha.adiantamentosAbatidos,
      liquido: liquidoTotal,
      parcelasTexto,
    };
  });

  // Totais gerais
  const totalBase = linhas.reduce((a, l) => a + l.salarioBase, 0);
  const totalAdicionais = linhas.reduce((a, l) => a + l.adicionais, 0);
  const totalDescontos = linhas.reduce((a, l) => a + l.descontos, 0);
  const totalAdiantamentos = linhas.reduce((a, l) => a + l.adiantamentos, 0);
  const totalLiquido = linhas.reduce((a, l) => a + l.liquido, 0);

  const sufixoPeriodo =
    periodo === 'q1'
      ? ' – 1ª QUINZENA'
      : periodo === 'q2'
      ? ' – 2ª QUINZENA'
      : '';

  return (
    <div className="bg-white p-6 text-slate-800 text-[10pt] space-y-4">
      {/* B3: nota de período em q1/q2 */}
      {(periodo === 'q1' || periodo === 'q2') && (
        <p className="text-[8.5pt] text-slate-500 italic">
          Salário base e adicionais referem-se ao mês; o líquido refere-se somente ao período impresso.
        </p>
      )}
      {/* Topo com Logotipo e Dados da Empresa */}
      <div className="flex items-center justify-between pb-3 border-b-2 border-[#003064]">
        <Logo size="md" withWhiteBadge={false} />
        <div className="text-right text-[9pt] text-slate-600 leading-tight">
          <strong className="block text-slate-900 font-bold text-[10pt]">
            {cabecalhoEmpresa(dbService.getConfiguracoes()).razaoSocial}
          </strong>
          <span>{cabecalhoEmpresa(dbService.getConfiguracoes()).linhaCnpjCidade}</span>
          <span className="block font-bold text-[#003064] text-[10.5pt] mt-0.5">
            FOLHA DE PAGAMENTO – COMPETÊNCIA {competencia}{sufixoPeriodo}
          </span>
        </div>
      </div>

      {/* Tabela de Colaboradores e Assinaturas (B3 & B4) */}
      <table className="w-full text-left border-collapse text-[10pt] border border-slate-300">
        <thead>
          <tr className="bg-slate-100 text-slate-800 font-bold text-[9pt]">
            <th className="py-1.5 px-2 border border-slate-300">Colaborador</th>
            <th className="py-1.5 px-2 border border-slate-300">Cargo</th>
            <th className="py-1.5 px-2 text-right border border-slate-300">Salário Base</th>
            <th className="py-1.5 px-2 text-right border border-slate-300">Adicionais</th>
            <th className="py-1.5 px-2 text-right border border-slate-300">Descontos</th>
            <th className="py-1.5 px-2 text-right border border-slate-300">Adiantamentos</th>
            <th className="py-1.5 px-2 text-right border border-slate-300">Líquido</th>
            <th className="py-1.5 px-2 border border-slate-300">Parcelas</th>
            <th className="py-1.5 px-2 text-center border border-slate-300">Assinatura</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id} className="break-inside-avoid">
              <td className="py-1.5 px-2 font-bold text-slate-900 border border-slate-300">
                {l.nome}
              </td>
              <td className="py-1.5 px-2 text-slate-600 border border-slate-300">
                {l.cargo}
              </td>
              <td className="py-1.5 px-2 text-right font-num border border-slate-300">
                {formatarMoeda(l.salarioBase)}
              </td>
              <td className="py-1.5 px-2 text-right font-num text-emerald-700 border border-slate-300">
                {formatarMoeda(l.adicionais)}
              </td>
              <td className="py-1.5 px-2 text-right font-num text-red-600 border border-slate-300">
                {formatarMoeda(l.descontos)}
              </td>
              <td className="py-1.5 px-2 text-right font-num text-amber-700 border border-slate-300">
                {formatarMoeda(l.adiantamentos)}
              </td>
              <td className="py-1.5 px-2 text-right font-num font-bold text-[#003064] border border-slate-300">
                {formatarMoeda(l.liquido)}
              </td>
              <td className="py-1.5 px-2 text-[8.5pt] text-slate-600 border border-slate-300 whitespace-nowrap">
                {l.parcelasTexto}
              </td>
              <td className="py-1.5 px-2 text-center text-slate-400 border border-slate-300 text-[8pt]">
                _______________________
              </td>
            </tr>
          ))}
          {linhas.length === 0 && (
            <tr>
              <td colSpan={9} className="py-4 text-center text-slate-500 border border-slate-300">
                Nenhum colaborador encontrado para este período.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-bold text-slate-900 break-inside-avoid">
            <td colSpan={2} className="py-2 px-2 border border-slate-300 text-right uppercase text-[9pt]">
              Totais Gerais:
            </td>
            <td className="py-2 px-2 text-right font-num border border-slate-300">
              {formatarMoeda(totalBase)}
            </td>
            <td className="py-2 px-2 text-right font-num text-emerald-700 border border-slate-300">
              {formatarMoeda(totalAdicionais)}
            </td>
            <td className="py-2 px-2 text-right font-num text-red-600 border border-slate-300">
              {formatarMoeda(totalDescontos)}
            </td>
            <td className="py-2 px-2 text-right font-num text-amber-700 border border-slate-300">
              {formatarMoeda(totalAdiantamentos)}
            </td>
            <td className="py-2 px-2 text-right font-num font-bold text-[#003064] border border-slate-300">
              {formatarMoeda(totalLiquido)}
            </td>
            <td colSpan={2} className="py-2 px-2 border border-slate-300 text-right text-[8.5pt] text-slate-500">
              {linhas.length} colaborador(es)
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Rodapé da Folha com Assinatura da Diretoria */}
      <div className="pt-4 flex justify-between items-end text-[9pt] text-slate-600 break-inside-avoid">
        <div>
          <p>Emitido em: {formatarDataBR(obterHojeISO())}</p>
          <p>Sistema MT Solar Gestão Financeira Empresarial</p>
        </div>
        <div className="text-center">
          <div className="w-56 border-b border-slate-400 mb-1" />
          <p className="font-bold text-slate-800">Diretoria Financeira MT Solar</p>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// SUBCOMPONENTE: RECIBO INDIVIDUAL DE PAGAMENTO (PARTE 7C)
// ============================================================================
interface ReciboIndividualProps {
  funcionario: Funcionario;
  competencia: string;
  periodo: 'mes' | 'q1' | 'q2';
  lancamentosFolha: LancamentoFolha[];
}

export const ReciboIndividual: React.FC<ReciboIndividualProps> = ({
  funcionario,
  competencia,
  periodo,
  lancamentosFolha,
}) => {
  // C4: Valores apenas dos cálculos existentes (PROIBIDO recalcular regras internas)
  const calcFolha = dbService.calcularFolhaFuncionario(funcionario, competencia);
  const parcelasGeradas = lancamentosFolha
    .filter(
      (l) =>
        l.funcionario_id === funcionario.id &&
        l.competencia === competencia &&
        l.tipo === 'salario' &&
        l.status !== 'cancelado'
    )
    .sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));

  const isQuinzenal = funcionario.forma_remuneracao === 'quinzenal';
  const isProlabore = funcionario.tipo_contrato === 'prolabore';
  const prevQuinzena = isQuinzenal
    ? dbService.calcularParcelasQuinzena(funcionario, competencia)
    : null;

  // Determinar proventos, descontos, composição e datas por período
  let tituloPeriodo = 'MÊS COMPLETO';
  let textoComposicao = '';
  let dataPrevista = '';
  let itensProventos: { descricao: string; referencia: string; valor: number }[] = [];
  let itensDescontos: { descricao: string; referencia: string; valor: number }[] = [];
  let valorLiquido = 0;

  if (periodo === 'q1') {
    tituloPeriodo = '1ª QUINZENA';
    // B1: usa cfg dinâmico em vez de '50%' fixo
    const cfg = funcionario.pagamento_quinzenal || CONFIG_QUINZENAL_PADRAO;
    textoComposicao = cfg.modo === 'percentual'
      ? `1ª quinzena: ${cfg.valor_1}% do bruto, sem descontos`
      : `1ª quinzena: valor fixo de ${formatarMoeda(cfg.valor_1)}, sem descontos`;

    // B2: identifica por p.periodo === 'q1'; fallback por data
    const p1Gerada =
      parcelasGeradas.find((p) => p.periodo === 'q1') ||
      [...parcelasGeradas].sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1))[0];
    const p1Prev = prevQuinzena?.quinzenal
      ? prevQuinzena.parcelas.find((p) => p.periodo === 'q1')
      : undefined;

    valorLiquido = p1Gerada
      ? p1Gerada.valor
      : p1Prev
      ? p1Prev.valor
      : calcFolha.liquido;
    dataPrevista = p1Gerada
      ? p1Gerada.data_prevista
      : p1Prev
      ? p1Prev.data_prevista
      : dataDoDiaNaCompetencia(competencia, funcionario.pagamento_quinzenal?.dia_1 || 15);

    itensProventos.push({
      descricao: cfg.modo === 'percentual'
        ? `Adiantamento Quinzenal (1ª Quinzena - ${cfg.valor_1}% do bruto)`
        : 'Adiantamento Quinzenal (1ª Quinzena - valor fixo)',
      referencia: cfg.modo === 'percentual' ? `${cfg.valor_1}%` : 'Fixo',
      valor: valorLiquido,
    });
    // Descontos são zero na 1ª quinzena
  } else if (periodo === 'q2') {
    tituloPeriodo = '2ª QUINZENA';
    // B1: usa cfg dinâmico
    const cfgQ2 = funcionario.pagamento_quinzenal || CONFIG_QUINZENAL_PADRAO;
    textoComposicao = cfgQ2.valor_2 === null
      ? '2ª quinzena: restante do bruto menos descontos e adiantamentos'
      : cfgQ2.modo === 'percentual'
        ? `2ª quinzena: ${cfgQ2.valor_2}% do bruto menos descontos e adiantamentos`
        : `2ª quinzena: valor fixo de ${formatarMoeda(cfgQ2.valor_2)} menos descontos e adiantamentos`;

    // B2: identifica por p.periodo === 'q2'; fallback por posição/data
    const parcelasOrdQ2 = [...parcelasGeradas].sort((a, b) => (a.data_prevista > b.data_prevista ? 1 : -1));
    const p2Gerada =
      parcelasGeradas.find((p) => p.periodo === 'q2') ||
      (parcelasOrdQ2.length > 1 ? parcelasOrdQ2[1] : undefined);
    const p2Prev = prevQuinzena?.quinzenal
      ? prevQuinzena.parcelas.find((p) => p.periodo === 'q2')
      : undefined;

    valorLiquido = p2Gerada
      ? p2Gerada.valor
      : p2Prev
      ? p2Prev.valor
      : calcFolha.liquido;
    dataPrevista = p2Gerada
      ? p2Gerada.data_prevista
      : p2Prev
      ? p2Prev.data_prevista
      : dataDoDiaNaCompetencia(competencia, funcionario.pagamento_quinzenal?.dia_2 || 30);

    // Na 2ª quinzena, discrimina proventos integrais
    itensProventos.push({
      descricao: isProlabore ? 'Pró-labore' : 'Salário Base Mensal',
      referencia: '30 dias',
      valor: funcionario.salario_base,
    });
    if (calcFolha.adicionais > 0) {
      itensProventos.push({
        descricao: `Adicional (${funcionario.adicional_tipo || 'Periculosidade'})`,
        referencia: funcionario.adicional_percentual ? `${funcionario.adicional_percentual}%` : 'Fixo',
        valor: calcFolha.adicionais,
      });
    }

    // B1: valor da parcela q1 — usa a gerada (por periodo) ou a prevista; REMOVE fallback bruto/2
    const q1GeradaParaDesconto =
      parcelasGeradas.find((p) => p.periodo === 'q1') ||
      [...parcelasGeradas].sort((a2, b2) => (a2.data_prevista > b2.data_prevista ? 1 : -1))[0];
    const valQ1 = q1GeradaParaDesconto
      ? q1GeradaParaDesconto.valor
      : prevQuinzena?.quinzenal
        ? prevQuinzena.parcelas.find((p) => p.periodo === 'q1')?.valor || 0
        : 0;
    itensDescontos.push({
      descricao: 'Adiantamento 1ª Quinzena (Já Creditado)',
      referencia: '1ª Q.',
      valor: valQ1,
    });

    // Descontos por nome (recorrentes e outros)
    for (const d of calcFolha.descontos) {
      itensDescontos.push({
        descricao: d.descricao,
        referencia: '-',
        valor: d.valor,
      });
    }

    // Adiantamentos salariais avulsos abatidos
    if (calcFolha.adiantamentosAbatidos > 0) {
      itensDescontos.push({
        descricao: 'Adiantamento Salarial / Vale (Abatimento)',
        referencia: '-',
        valor: calcFolha.adiantamentosAbatidos,
      });
    }
  } else {
    // Período 'mes' (mês completo)
    tituloPeriodo = 'MÊS COMPLETO';
    if (isQuinzenal) {
      textoComposicao = 'Remuneração quinzenal (1ª e 2ª parcelas consolidadas)';
      if (parcelasGeradas.length > 0) {
        valorLiquido = parcelasGeradas.reduce((a, b) => a + b.valor, 0);
        dataPrevista = parcelasGeradas[0].data_prevista;
      } else if (prevQuinzena?.quinzenal) {
        valorLiquido = +prevQuinzena.parcelas.reduce((a, b) => a + b.valor, 0).toFixed(2);
        dataPrevista = prevQuinzena.parcelas[0].data_prevista;
      } else {
        valorLiquido = calcFolha.liquido;
        dataPrevista = dataDoDiaNaCompetencia(competencia, funcionario.dia_pagamento || 5);
      }
    } else {
      valorLiquido = parcelasGeradas[0]?.valor ?? calcFolha.liquido;
      dataPrevista = parcelasGeradas[0]?.data_prevista ?? dataDoDiaNaCompetencia(competencia, funcionario.dia_pagamento || 5);
    }

    itensProventos.push({
      descricao: isProlabore ? 'Pró-labore' : 'Salário Base',
      referencia: '30 dias',
      valor: funcionario.salario_base,
    });
    if (calcFolha.adicionais > 0) {
      itensProventos.push({
        descricao: `Adicional (${funcionario.adicional_tipo || 'Periculosidade'})`,
        referencia: funcionario.adicional_percentual ? `${funcionario.adicional_percentual}%` : 'Fixo',
        valor: calcFolha.adicionais,
      });
    }

    // Descontos por nome
    for (const d of calcFolha.descontos) {
      itensDescontos.push({
        descricao: d.descricao,
        referencia: '-',
        valor: d.valor,
      });
    }

    // Adiantamentos abatidos
    if (calcFolha.adiantamentosAbatidos > 0) {
      itensDescontos.push({
        descricao: 'Adiantamento Salarial / Vale (Abatimento)',
        referencia: '-',
        valor: calcFolha.adiantamentosAbatidos,
      });
    }
  }

  const totalProventos = itensProventos.reduce((a, b) => a + b.valor, 0);
  const totalDescontos = itensDescontos.reduce((a, b) => a + b.valor, 0);

  return (
    <section className="print-recibo bg-white p-6 sm:p-8 text-slate-800 text-[10pt] flex flex-col justify-between min-h-[920px]">
      <div className="space-y-4">
        {/* Cabeçalho da Empresa */}
        <div className="flex items-center justify-between pb-3 border-b-2 border-[#003064]">
          <Logo size="md" withWhiteBadge={false} />
          <div className="text-right text-[9pt] text-slate-600 leading-tight">
            <strong className="block text-slate-900 font-bold text-[10pt]">
              {cabecalhoEmpresa(dbService.getConfiguracoes()).razaoSocial}
            </strong>
            <span>{cabecalhoEmpresa(dbService.getConfiguracoes()).linhaCnpjCidade}</span>
            <span className="block font-bold text-[#003064] text-[10.5pt] mt-0.5">
              {isProlabore
                ? `RECIBO DE PRÓ-LABORE — COMPETÊNCIA ${competencia} (${tituloPeriodo})`
                : `RECIBO DE PAGAMENTO — COMPETÊNCIA ${competencia} (${tituloPeriodo})`}
            </span>
          </div>
        </div>

        {/* Dados do Colaborador (C2) */}
        <div className="bg-slate-50 border border-slate-300 rounded-lg p-3 text-[9.5pt]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <span className="text-slate-500 font-medium">Colaborador:</span>
              <p className="font-bold text-slate-900 text-[10.5pt]">{funcionario.nome}</p>
            </div>
            <div>
              <span className="text-slate-500 font-medium">Cargo / Setor:</span>
              <p className="font-semibold text-slate-800">{funcionario.cargo} • {funcionario.setor}</p>
            </div>
            <div>
              <span className="text-slate-500 font-medium">CPF:</span>
              <p className="font-semibold text-slate-800 font-mono">{formatarCpfCnpj(funcionario.cpf)}</p>
            </div>
          </div>
          {textoComposicao && (
            <div className="mt-2 pt-2 border-t border-slate-200 text-[8.5pt] text-slate-600 italic">
              ℹ {textoComposicao}
            </div>
          )}
        </div>

        {/* Tabela de Proventos e Descontos */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Tabela de Proventos */}
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[9pt] uppercase flex justify-between">
              <span>Proventos</span>
              <span>Valor (R$)</span>
            </div>
            <table className="w-full text-left border-collapse text-[9.5pt]">
              <tbody className="divide-y divide-slate-200">
                {itensProventos.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 px-3">
                      <span className="font-medium text-slate-800">{item.descricao}</span>
                      {item.referencia !== '-' && (
                        <span className="text-[8pt] text-slate-500 ml-1">({item.referencia})</span>
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-right font-num text-emerald-700 font-semibold whitespace-nowrap">
                      {formatarMoeda(item.valor)}
                    </td>
                  </tr>
                ))}
                {itensProventos.length === 0 && (
                  <tr>
                    <td colSpan={2} className="py-2 px-3 text-slate-400 text-center italic">
                      Nenhum provento
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-300 font-bold text-slate-900">
                  <td className="py-1.5 px-3 text-[9pt]">Total Proventos:</td>
                  <td className="py-1.5 px-3 text-right font-num text-emerald-700 whitespace-nowrap">
                    {formatarMoeda(totalProventos)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Tabela de Descontos */}
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[9pt] uppercase flex justify-between">
              <span>Descontos</span>
              <span>Valor (R$)</span>
            </div>
            <table className="w-full text-left border-collapse text-[9.5pt]">
              <tbody className="divide-y divide-slate-200">
                {itensDescontos.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 px-3">
                      <span className="font-medium text-slate-800">{item.descricao}</span>
                      {item.referencia !== '-' && (
                        <span className="text-[8pt] text-slate-500 ml-1">({item.referencia})</span>
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-right font-num text-red-600 font-semibold whitespace-nowrap">
                      {formatarMoeda(item.valor)}
                    </td>
                  </tr>
                ))}
                {itensDescontos.length === 0 && (
                  <tr>
                    <td colSpan={2} className="py-2 px-3 text-slate-400 text-center italic">
                      Nenhum desconto
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-300 font-bold text-slate-900">
                  <td className="py-1.5 px-3 text-[9pt]">Total Descontos:</td>
                  <td className="py-1.5 px-3 text-right font-num text-red-600 whitespace-nowrap">
                    {formatarMoeda(totalDescontos)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* B2: Proventos avulsos pagos separadamente */}
        {calcFolha.proventosAvulsos > 0 && (
          <p className="text-[8.5pt] text-slate-500">
            Proventos avulsos desta competência (pagos separadamente): {formatarMoeda(calcFolha.proventosAvulsos)}
          </p>
        )}

        {/* Quadro de Destaque: Líquido e Data Prevista (C2) */}
        <div className="bg-[#003064]/5 border-2 border-[#003064]/20 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-[9pt] text-slate-500 font-semibold uppercase tracking-wider block">
              Valor Líquido a Receber
            </span>
            <span className="text-2xl font-black text-[#003064] font-num">
              {formatarMoeda(valorLiquido)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[8.5pt] text-slate-500 font-medium block">Data Prevista de Pagamento:</span>
            <span className="text-[11pt] font-bold text-slate-800">
              {dataPrevista ? formatarDataBR(dataPrevista) : 'A definir'}
            </span>
            {funcionario.banco && (
              <span className="block text-[8pt] text-slate-500 mt-0.5">
                Crédito em: {funcionario.banco} • Ag: {funcionario.agencia} • Cc: {funcionario.conta}
              </span>
            )}
          </div>
        </div>

        {/* Termo de Quitação */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[8.5pt] text-slate-600 leading-relaxed text-justify">
          Declaro ter recebido da empresa <strong>MT SOLAR SOLUÇÕES EM ENERGIA RENOVÁVEL LTDA</strong> a importância líquida
          acima discriminada de <strong>{formatarMoeda(valorLiquido)}</strong>, correspondente à quitação {isProlabore ? 'do meu pró-labore' : 'dos meus proventos'}
          da competência de <strong>{competencia} ({tituloPeriodo})</strong>, nada tendo a reclamar quanto aos valores expressos neste recibo.
        </div>
      </div>

      {/* Duas Linhas de Assinatura (C2) e Rodapé */}
      <div className="pt-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-[9pt]">
          <div>
            <div className="border-b border-slate-400 mb-2 w-4/5 mx-auto" />
            <p className="font-bold text-slate-900">{funcionario.nome}</p>
            <p className="text-slate-500 text-[8.5pt]">Assinatura do Colaborador • CPF: {formatarCpfCnpj(funcionario.cpf)}</p>
          </div>
          <div>
            <div className="border-b border-slate-400 mb-2 w-4/5 mx-auto" />
            <p className="font-bold text-slate-900">{cabecalhoEmpresa(dbService.getConfiguracoes()).razaoSocial}</p>
            <p className="text-slate-500 text-[8.5pt]">Empregador • CNPJ: {cabecalhoEmpresa(dbService.getConfiguracoes()).cnpj}</p>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-[8pt] text-slate-500">
          <span>Emitido em: {formatarDataBR(obterHojeISO())}</span>
          <span>Sistema MT Solar Gestão Financeira Empresarial • Recibo de Pagamento</span>
        </div>
      </div>
    </section>
  );
};

const ModalImpressaoFolha: React.FC<ImpressaoProps> = ({
  isOpen,
  onClose,
  competencia,
  funcionarios,
  lancamentosFolha,
  initialModo,
  initialFuncionarioId,
}) => {
  // B1 & C1: Estados no modal
  const [modoImpressao, setModoImpressao] = useState<'geral' | 'recibos'>(initialModo || 'geral');
  const [periodoImpressao, setPeriodoImpressao] = useState<'mes' | 'q1' | 'q2'>('mes');
  const [funcionarioFiltroId, setFuncionarioFiltroId] = useState<string>(initialFuncionarioId || 'todos');

  // Atualizar quando abrir o modal com props iniciais
  useEffect(() => {
    if (isOpen) {
      if (initialModo) setModoImpressao(initialModo);
      if (initialFuncionarioId) setFuncionarioFiltroId(initialFuncionarioId);
    }
  }, [isOpen, initialModo, initialFuncionarioId]);

  if (!isOpen) return null;

  // C1: Filtrar colaboradores elegíveis e para recibos
  const colaboradoresElegiveis = funcionarios.filter((f) => {
    if (f.status !== 'ativo') return false;
    if (periodoImpressao === 'q1' || periodoImpressao === 'q2') {
      return f.forma_remuneracao === 'quinzenal';
    }
    return true;
  });

  const colaboradoresParaRecibo =
    funcionarioFiltroId === 'todos'
      ? colaboradoresElegiveis
      : colaboradoresElegiveis.filter((f) => f.id === funcionarioFiltroId);

  const handleImprimir = async () => {
    try {
      await Promise.all([
        (document as any).fonts?.ready || Promise.resolve(),
        carregarImagem('/logo.png'),
      ]);
    } catch (e) {
      console.warn('Erro ao carregar recursos de impressão:', e);
    }
    window.print();
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Versão para Impressão da Folha MT Solar"
        subtitle={`Visualização pronta para impressão com comprovantes • Competência ${competencia}`}
        maxWidth="2xl"
      >
        <div className="space-y-6">
          {/* B1 & C1: Controles de Impressão na parte superior (apenas em tela) */}
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Modo:</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setModoImpressao('geral')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    modoImpressao === 'geral'
                      ? 'bg-[#003064] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Folha Geral
                </button>
                <button
                  type="button"
                  onClick={() => setModoImpressao('recibos')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    modoImpressao === 'recibos'
                      ? 'bg-[#003064] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recibos Individuais
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Período:</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setPeriodoImpressao('mes')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    periodoImpressao === 'mes'
                      ? 'bg-[#003064] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mês Completo
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodoImpressao('q1')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    periodoImpressao === 'q1'
                      ? 'bg-[#003064] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1ª Quinzena
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodoImpressao('q2')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    periodoImpressao === 'q2'
                      ? 'bg-[#003064] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2ª Quinzena
                </button>
              </div>
            </div>

            {/* C1: Seletor de Colaborador (apenas no modo recibos) */}
            {modoImpressao === 'recibos' && (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700">Colaborador:</span>
                <select
                  value={funcionarioFiltroId}
                  onChange={(e) => setFuncionarioFiltroId(e.target.value)}
                  className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#003064]"
                >
                  <option value="todos">Todos ({colaboradoresElegiveis.length})</option>
                  {colaboradoresElegiveis.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Pré-visualização em tela */}
          <div id="folha-impressao" className="border border-slate-300 rounded-xl overflow-x-auto shadow-xs max-h-[65vh] overflow-y-auto">
            {modoImpressao === 'geral' ? (
              <FolhaGeralImpressao
                competencia={competencia}
                periodo={periodoImpressao}
                funcionarios={funcionarios}
                lancamentosFolha={lancamentosFolha}
              />
            ) : (
              <div className="space-y-6 bg-slate-100 p-4">
                {colaboradoresParaRecibo.map((f) => (
                  <div key={f.id} className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
                    <ReciboIndividual
                      funcionario={f}
                      competencia={competencia}
                      periodo={periodoImpressao}
                      lancamentosFolha={lancamentosFolha}
                    />
                  </div>
                ))}
                {colaboradoresParaRecibo.length === 0 && (
                  <div className="p-8 text-center text-slate-500 bg-white rounded-xl">
                    Nenhum colaborador encontrado para o filtro e período selecionados.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Botão de Disparo da Impressão */}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600 text-xs font-semibold">
              Fechar
            </button>
            <button
              type="button"
              onClick={handleImprimir}
              className="flex items-center gap-2 px-5 py-2 bg-[#003064] text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>
                {modoImpressao === 'geral'
                  ? 'Imprimir Folha Geral'
                  : `Imprimir Recibo${colaboradoresParaRecibo.length > 1 ? 's' : ''} (${colaboradoresParaRecibo.length})`}
              </span>
            </button>
          </div>
        </div>
      </Modal>

      {/* C1 & B3: Conteúdo impresso via PrintPortal com isolamento por folha */}
      <PrintPortal>
        {modoImpressao === 'geral' ? (
          <div className="print-folha">
            <FolhaGeralImpressao
              competencia={competencia}
              periodo={periodoImpressao}
              funcionarios={funcionarios}
              lancamentosFolha={lancamentosFolha}
            />
          </div>
        ) : (
          colaboradoresParaRecibo.map((f) => (
            <ReciboIndividual
              key={f.id}
              funcionario={f}
              competencia={competencia}
              periodo={periodoImpressao}
              lancamentosFolha={lancamentosFolha}
            />
          ))
        )}
      </PrintPortal>
    </>
  );
};
