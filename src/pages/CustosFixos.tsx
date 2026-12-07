import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Plus, Pencil, Trash2, Users, Info } from 'lucide-react';
import { dbService, subscribe } from '../services/storage';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { Modal } from '../components/Modal';
import {
  CATEGORIAS_CUSTO_FIXO,
  montarLinhasFolhaFixa,
  ordenarPorVencimento,
  resumirCustosFixos,
  validarCustoFixo,
  diaNoMes,
  lerValorMonetario,
} from '../utils/custosFixos';
import type { CustoFixo, FormaPagamento } from '../types';

const FORMAS: { valor: FormaPagamento; rotulo: string }[] = [
  { valor: 'boleto', rotulo: 'Boleto' },
  { valor: 'PIX', rotulo: 'Pix' },
  { valor: 'transferencia', rotulo: 'Transferência' },
  { valor: 'cartao', rotulo: 'Cartão' },
  { valor: 'dinheiro', rotulo: 'Dinheiro' },
  { valor: 'cheque', rotulo: 'Cheque' },
];

const ROTULO_GRUPO = { clt: 'CLT', prolabore: 'Pró-labore (sócios)', outros_contratos: 'Outros contratos' } as const;

interface FormCusto {
  id?: string;
  descricao: string;
  categoria: string;
  valor: string;
  dia: string;
  forma: FormaPagamento | '';
  contaId: string;
  favorecido: string;
  observacao: string;
}

const FORM_VAZIO: FormCusto = { descricao: '', categoria: CATEGORIAS_CUSTO_FIXO[0], valor: '', dia: '', forma: '', contaId: '', favorecido: '', observacao: '' };

/** Custos fixos mensais: folha automática + itens cadastrados à mão (Parte 33). */
export const CustosFixos: React.FC = () => {
  const { isAdmin } = useAuth();
  const { formatarValor } = usePrivacy();

  const [versao, setVersao] = useState(0);
  const [modalAberto, setModalAberto] = useState(false);
  const [form, setForm] = useState<FormCusto>(FORM_VAZIO);
  const [erro, setErro] = useState('');
  const [removendoId, setRemovendoId] = useState<string | null>(null);

  // Atualiza a tela quando funcionários, contas ou configurações mudam.
  useEffect(() => {
    const atualizar = () => setVersao((v) => v + 1);
    const unsubs = [subscribe('funcionarios', atualizar), subscribe('contas', atualizar), subscribe('configuracoes', atualizar), subscribe('carregando', atualizar)];
    return () => unsubs.forEach((u) => u());
  }, []);

  // Administrador: grava a sugestão inicial uma única vez (não altera nada se a lista já foi gravada).
  useEffect(() => {
    if (!isAdmin) return;
    dbService.garantirCustosFixosPadrao();
  }, [isAdmin, versao]);

  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth() + 1;
  const nomeMes = hoje.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const contas = useMemo(() => dbService.getContas(), [versao]);
  const manuais = useMemo(() => ordenarPorVencimento(dbService.getCustosFixos()), [versao]);
  const linhasFolha = useMemo(
    () => montarLinhasFolhaFixa(dbService.getFuncionarios(), (f) => dbService.calcularCustoTotalFuncionario(f, { ano, mes })),
    [versao, ano, mes]
  );
  const resumo = useMemo(() => resumirCustosFixos(manuais, linhasFolha), [manuais, linhasFolha]);
  const temInssPatronal = linhasFolha.some((l) => l.inssPatronal > 0);
  const spanRotulo = temInssPatronal ? 6 : 5;

  const nomeConta = (id?: string) => (id ? contas.find((c) => c.id === id)?.nome || '(conta removida)' : '—');

  const abrirNovo = () => {
    setForm(FORM_VAZIO);
    setErro('');
    setModalAberto(true);
  };

  const abrirEdicao = (c: CustoFixo) => {
    setForm({
      id: c.id,
      descricao: c.descricao,
      categoria: c.categoria,
      valor: String(c.valor).replace('.', ','),
      dia: String(c.dia_vencimento),
      forma: c.forma_pagamento || '',
      contaId: c.conta_id || '',
      favorecido: c.favorecido || '',
      observacao: c.observacao || '',
    });
    setErro('');
    setModalAberto(true);
  };

  const salvar = () => {
    const candidato: CustoFixo = {
      id: form.id || 'cf-' + Date.now(),
      descricao: form.descricao.trim(),
      categoria: form.categoria,
      valor: lerValorMonetario(form.valor),
      dia_vencimento: Number(form.dia),
      forma_pagamento: form.forma || undefined,
      conta_id: form.contaId || undefined,
      favorecido: form.favorecido.trim() || undefined,
      observacao: form.observacao.trim() || undefined,
      ativo: form.id ? manuais.find((m) => m.id === form.id)?.ativo ?? true : true,
    };
    const msg = validarCustoFixo(candidato, manuais);
    if (msg) return setErro(msg);
    const lista = form.id ? manuais.map((m) => (m.id === form.id ? candidato : m)) : [...manuais, candidato];
    if (!dbService.saveCustosFixos(lista)) return setErro('Não foi possível gravar. Aguarde o carregamento e confirme que você é administrador.');
    setModalAberto(false);
  };

  const alternarAtivo = (id: string) => dbService.saveCustosFixos(manuais.map((m) => (m.id === id ? { ...m, ativo: !m.ativo } : m)));
  const remover = (id: string) => {
    dbService.saveCustosFixos(manuais.filter((m) => m.id !== id));
    setRemovendoId(null);
  };

  const cartoes = [
    { titulo: 'Total fixo por mês', valor: resumo.totalGeral, destaque: true, nota: 'O que realmente se paga: folha + outros custos, com pró-labore' },
    { titulo: 'Sem pró-labore', valor: resumo.totalSemProlabore, nota: 'O que sai do caixa enquanto os sócios não retiram' },
    { titulo: 'Folha paga (automática)', valor: resumo.totalFolha, nota: `${linhasFolha.length} pessoas: remuneração, benefícios e FGTS` },
    { titulo: 'Outros custos fixos', valor: resumo.totalManuais, nota: `${resumo.quantidadeManuaisAtivos} itens ativos` },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-bold text-[#003064] flex items-center gap-2">
          <CalendarClock className="w-6 h-6 text-[#FCBC00]" />
          Custos Fixos Mensais
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Tudo o que a empresa paga todos os meses. A folha entra sozinha a partir do cadastro dos funcionários; os demais custos você cadastra aqui.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {cartoes.map((c) => (
          <div key={c.titulo} className={`rounded-2xl border p-4 ${c.destaque ? 'bg-[#003064] text-white border-[#003064]' : 'bg-white border-slate-200/80'}`}>
            <p className={`text-[10px] font-bold uppercase tracking-wider ${c.destaque ? 'text-[#FCBC00]' : 'text-slate-500'}`}>{c.titulo}</p>
            <p className="font-num text-2xl font-extrabold mt-1">{formatarValor(c.valor)}</p>
            <p className={`text-[11px] mt-1 ${c.destaque ? 'text-blue-100' : 'text-slate-500'}`}>{c.nota}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
        <Info className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          <strong>Fora do custo fixo:</strong> reserva de 13º e férias de <span className="font-num font-bold">{formatarValor(resumo.totalReserva)}</span> (para guardar quando o caixa
          permitir). Com ela, a folha custa <span className="font-num font-bold">{formatarValor(resumo.totalFolhaComEncargos)}</span> por mês. O FGTS de{' '}
          <span className="font-num font-bold">{formatarValor(resumo.totalFgts)}</span> e o INSS recolhidos todo mês já estão dentro do fixo.
        </span>
      </div>

      {/* Folha automática */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="font-serif text-lg font-bold text-[#003064] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#FCBC00]" />
            Folha de pagamento <span className="text-xs font-sans font-semibold text-slate-400">• automática • {nomeMes}</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 flex items-start gap-1">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Valores vindos de Funcionários. O fixo soma salário, adicional, vale-transporte, alimentação, FGTS e o INSS patronal (se houver). A reserva de 13º e férias aparece
              em cinza e fica fora do fixo. Para mudar um valor, edite o cadastro do colaborador.
            </span>
          </p>
        </div>
        {linhasFolha.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhum funcionário ativo cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <th className="py-2 pr-3">Colaborador</th>
                  <th className="py-2 pr-3">Contrato</th>
                  <th className="py-2 pr-3 text-right">Remuneração</th>
                  <th className="py-2 pr-3 text-right">Benefícios</th>
                  <th className="py-2 pr-3 text-right">FGTS</th>
                  {temInssPatronal && <th className="py-2 pr-3 text-right">INSS patronal</th>}
                  <th className="py-2 pr-3 text-right">Pago por mês</th>
                  <th className="py-2 text-right text-slate-400">Reserva 13º/férias</th>
                </tr>
              </thead>
              <tbody>
                {linhasFolha.map((l) => (
                  <tr key={l.funcionario_id} className="border-b border-slate-50">
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-slate-800">{l.nome}</span>
                      <span className="block text-[10px] text-slate-400">{l.cargo}</span>
                    </td>
                    <td className="py-2 pr-3">{ROTULO_GRUPO[l.grupo]}</td>
                    <td className="py-2 pr-3 text-right font-num">{formatarValor(l.remuneracaoBruta)}</td>
                    <td className="py-2 pr-3 text-right font-num">{formatarValor(l.beneficios)}</td>
                    <td className="py-2 pr-3 text-right font-num">{formatarValor(l.fgts)}</td>
                    {temInssPatronal && <td className="py-2 pr-3 text-right font-num">{formatarValor(l.inssPatronal)}</td>}
                    <td className="py-2 pr-3 text-right font-num font-bold">{formatarValor(l.pagoMensal)}</td>
                    <td className="py-2 text-right font-num text-slate-400">{formatarValor(l.reserva)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-[11px]">
                  <td colSpan={spanRotulo} className="pt-3 pr-3 text-right text-slate-500">CLT</td>
                  <td className="pt-3 pr-3 text-right font-num font-semibold">{formatarValor(resumo.folhaClt)}</td>
                  <td />
                </tr>
                {resumo.folhaOutrosContratos > 0 && (
                  <tr className="text-[11px]">
                    <td colSpan={spanRotulo} className="pr-3 text-right text-slate-500">Outros contratos</td>
                    <td className="pr-3 text-right font-num font-semibold">{formatarValor(resumo.folhaOutrosContratos)}</td>
                    <td />
                  </tr>
                )}
                <tr className="text-[11px]">
                  <td colSpan={spanRotulo} className="pr-3 text-right text-slate-500">Pró-labore (sócios)</td>
                  <td className="pr-3 text-right font-num font-semibold">{formatarValor(resumo.prolabore)}</td>
                  <td />
                </tr>
                <tr className="text-xs">
                  <td colSpan={spanRotulo} className="pt-1 pr-3 text-right font-bold text-[#003064]">Total da folha</td>
                  <td className="pt-1 pr-3 text-right font-num font-extrabold text-[#003064]">{formatarValor(resumo.totalFolha)}</td>
                  <td className="pt-1 text-right font-num font-semibold text-slate-400">{formatarValor(resumo.totalReserva)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Custos manuais */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
        <div className="pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-bold text-[#003064]">Outros custos fixos</h3>
            <p className="text-xs text-slate-500 mt-0.5">Cadastrados à mão. Itens desativados não entram na soma.</p>
          </div>
          {isAdmin && (
            <button type="button" onClick={abrirNovo} className="flex items-center gap-1 bg-[#003064] text-white px-3 py-2 rounded-xl text-xs font-semibold">
              <Plus className="w-3.5 h-3.5 text-[#FCBC00]" /> Novo custo fixo
            </button>
          )}
        </div>

        {manuais.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhum custo fixo cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <th className="py-2 pr-3">Dia</th>
                  <th className="py-2 pr-3">Descrição</th>
                  <th className="py-2 pr-3">Categoria</th>
                  <th className="py-2 pr-3">Pagamento</th>
                  <th className="py-2 pr-3 text-right">Valor</th>
                  {isAdmin && <th className="py-2 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {manuais.map((c) => (
                  <tr key={c.id} className={`border-b border-slate-50 ${c.ativo ? '' : 'opacity-50'}`}>
                    <td className="py-2 pr-3 font-num font-semibold">{String(diaNoMes(c.dia_vencimento, ano, mes)).padStart(2, '0')}</td>
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-slate-800">{c.descricao}</span>
                      {c.favorecido && <span className="block text-[10px] text-slate-400">{c.favorecido}</span>}
                      {c.observacao && <span className="block text-[10px] text-slate-400">{c.observacao}</span>}
                    </td>
                    <td className="py-2 pr-3">{c.categoria}</td>
                    <td className="py-2 pr-3">
                      {FORMAS.find((f) => f.valor === c.forma_pagamento)?.rotulo || '—'}
                      <span className="block text-[10px] text-slate-400">{nomeConta(c.conta_id)}</span>
                    </td>
                    <td className="py-2 pr-3 text-right font-num font-bold">{formatarValor(c.valor)}</td>
                    {isAdmin && (
                      <td className="py-2 text-right whitespace-nowrap">
                        {removendoId === c.id ? (
                          <span className="inline-flex items-center gap-2 text-[11px]">
                            Remover?
                            <button type="button" className="text-red-600 font-bold" onClick={() => remover(c.id)}>Sim</button>
                            <button type="button" className="text-slate-500" onClick={() => setRemovendoId(null)}>Não</button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-3">
                            <button type="button" className="text-[10px] underline text-slate-500" onClick={() => alternarAtivo(c.id)}>
                              {c.ativo ? 'Desativar' : 'Ativar'}
                            </button>
                            <button type="button" title="Editar" className="text-slate-400 hover:text-[#003064]" onClick={() => abrirEdicao(c)}>
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" title="Remover" className="text-slate-400 hover:text-red-600" onClick={() => setRemovendoId(c.id)}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-xs">
                  <td colSpan={4} className="pt-3 pr-3 text-right font-bold text-[#003064]">Total dos outros custos</td>
                  <td className="pt-3 pr-3 text-right font-num font-extrabold text-[#003064]">{formatarValor(resumo.totalManuais)}</td>
                  {isAdmin && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {resumo.porCategoria.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {resumo.porCategoria.map((p) => (
              <span key={p.categoria} className="text-[11px] bg-slate-50 border border-slate-200 rounded-full px-3 py-1">
                {p.categoria}: <strong className="font-num">{formatarValor(p.total)}</strong>
              </span>
            ))}
          </div>
        )}
      </section>

      <Modal isOpen={modalAberto} onClose={() => setModalAberto(false)} title={form.id ? 'Editar custo fixo' : 'Novo custo fixo'} subtitle="Valor que a empresa paga todo mês" maxWidth="lg">
        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="font-semibold text-slate-600">Descrição</span>
            <input type="text" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl" placeholder="Ex.: Seguro da Toro" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="font-semibold text-slate-600">Categoria</span>
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                {CATEGORIAS_CUSTO_FIXO.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-slate-600">Valor mensal (R$)</span>
              <input type="text" inputMode="decimal" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-num" placeholder="0,00" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-600">Dia do vencimento</span>
              <input type="number" min={1} max={31} value={form.dia} onChange={(e) => setForm({ ...form, dia: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-num" placeholder="1 a 31" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-600">Forma de pagamento</span>
              <select value={form.forma} onChange={(e) => setForm({ ...form, forma: e.target.value as FormaPagamento | '' })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                <option value="">Não informada</option>
                {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
              </select>
            </label>
            <label className="block col-span-2">
              <span className="font-semibold text-slate-600">Conta de onde sai</span>
              <select value={form.contaId} onChange={(e) => setForm({ ...form, contaId: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                <option value="">Não informada</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
          </div>
          <label className="block">
            <span className="font-semibold text-slate-600">Favorecido (opcional)</span>
            <input type="text" value={form.favorecido} onChange={(e) => setForm({ ...form, favorecido: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl" />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-600">Observação (opcional)</span>
            <input type="text" value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl" />
          </label>
          {erro && <p className="text-[11px] text-red-600">{erro}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalAberto(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 font-semibold">Cancelar</button>
            <button type="button" onClick={salvar} className="px-4 py-2 rounded-xl bg-[#003064] text-white font-semibold">Salvar</button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
