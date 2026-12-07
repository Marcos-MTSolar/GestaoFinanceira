import React, { useEffect, useMemo, useState } from 'react';
import { Truck, Plus, Pencil, Trash2, AlertTriangle, Info, BadgeDollarSign } from 'lucide-react';
import { dbService, subscribe } from '../services/storage';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { Modal } from '../components/Modal';
import { OpcaoLancamentoAtivo, type EscolhaLancamento } from '../components/OpcaoLancamentoAtivo';
import { ModalPagamentoJaImportado, type ItemConferencia } from '../components/ModalPagamentoJaImportado';
import {
  ROTULO_CATEGORIA_ATIVO,
  ROTULO_FINALIDADE_ATIVO,
  ROTULO_STATUS_ATIVO,
  ROTULO_VENCIMENTO,
  custoTotalAtivo,
  resultadoVenda,
  resumirAtivos,
  statusInicial,
  sugerirVinculo,
  vencimentosProximos,
} from '../utils/ativos';
import type { Ativo, CategoriaAtivo, CustoAtivo, FinalidadeAtivo, StatusAtivo, TipoVencimentoAtivo, VencimentoAtivo } from '../types';

const hojeIso = () => new Date().toISOString().slice(0, 10);
const dataBr = (s?: string) => (s ? s.split('-').reverse().join('/') : '—');
const lerValor = (s: string): number => {
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const idCurto = () => Math.random().toString(36).slice(2, 8);
const ESCOLHA_VAZIA: EscolhaLancamento = { modo: 'nenhum', contaId: '', forma: 'PIX', vinculoId: '' };

interface FormAtivo {
  id?: string;
  categoria: CategoriaAtivo;
  finalidade: FinalidadeAtivo;
  status: StatusAtivo;
  descricao: string;
  marca: string;
  modelo: string;
  identificacao: string;
  ano: string;
  data_compra: string;
  valor_compra: string;
  fornecedor: string;
  nf_compra: string;
  financiado: boolean;
  projeto_id: string;
  observacoes: string;
  custos: CustoAtivo[];
  vencimentos: VencimentoAtivo[];
  lancamento_compra_id?: string;
  criado_em?: string;
  // dados da venda quando o cadastro já está vendido
  data_venda?: string;
  valor_venda?: number;
  comprador?: string;
  nf_venda?: string;
  lancamento_venda_id?: string;
}

const formVazio = (): FormAtivo => ({
  categoria: 'equipamento', finalidade: 'revenda', status: 'em_estoque', descricao: '', marca: '', modelo: '', identificacao: '', ano: '',
  data_compra: hojeIso(), valor_compra: '', fornecedor: '', nf_compra: '', financiado: false, projeto_id: '', observacoes: '', custos: [], vencimentos: [],
});

/** Veículos e equipamentos: cadastro, custos, venda com lucro e vencimentos (Parte 37). */
export const Ativos: React.FC = () => {
  const { isAdmin } = useAuth();
  const { formatarValor } = usePrivacy();
  const [versao, setVersao] = useState(0);
  const [filtro, setFiltro] = useState<'ativos' | 'vendidos' | 'todos'>('ativos');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<FormAtivo>(formVazio());
  const [escolhaCompra, setEscolhaCompra] = useState<EscolhaLancamento>(ESCOLHA_VAZIA);
  const [erro, setErro] = useState('');
  const [venda, setVenda] = useState<{ ativo: Ativo; data: string; valor: string; comprador: string; nf: string; escolha: EscolhaLancamento } | null>(null);
  const [erroVenda, setErroVenda] = useState('');
  // Parte 42: a compra ou venda que vai virar lançamento já aparece no extrato importado?
  const [conferenciaAtivo, setConferenciaAtivo] = useState<{ papel: 'compra' | 'venda'; itens: ItemConferencia[] } | null>(null);

  useEffect(() => {
    const atualizar = () => setVersao((v) => v + 1);
    const unsubs = ['ativos', 'lancamentos', 'contas', 'projetos', 'categorias', 'carregando'].map((e) => subscribe(e, atualizar));
    return () => unsubs.forEach((u) => u());
  }, []);

  const ativos = useMemo(() => dbService.getAtivos(), [versao]);
  const contas = useMemo(() => dbService.getContas(), [versao]);
  const projetos = useMemo(() => dbService.getProjetos(), [versao]);
  const lancamentos = useMemo(() => dbService.getLancamentos(), [versao]);
  const hoje = hojeIso();
  const ano = new Date().getFullYear();
  const resumo = useMemo(() => resumirAtivos(ativos, ano, hoje), [ativos, ano, hoje]);
  const alertas = useMemo(() => vencimentosProximos(ativos, hoje, 30), [ativos, hoje]);
  const lista = useMemo(
    () =>
      ativos
        .filter((a) => (filtro === 'todos' ? true : filtro === 'vendidos' ? a.status === 'vendido' : a.status !== 'vendido' && a.status !== 'baixado'))
        .sort((a, b) => b.data_compra.localeCompare(a.data_compra)),
    [ativos, filtro]
  );

  const valorCompra = lerValor(form.valor_compra);
  const candidatosCompra = useMemo(() => sugerirVinculo(lancamentos, 'compra', valorCompra, form.data_compra), [lancamentos, valorCompra, form.data_compra]);
  const candidatosVenda = useMemo(
    () => (venda ? sugerirVinculo(lancamentos, 'venda', lerValor(venda.valor), venda.data) : []),
    [lancamentos, venda]
  );

  const abrirNovo = () => {
    setErro('');
    setForm(formVazio());
    setEscolhaCompra({ ...ESCOLHA_VAZIA, contaId: contas.find((c) => c.ativa)?.id || '' });
    setModal(true);
  };

  const abrirEdicao = (a: Ativo) => {
    setErro('');
    setForm({
      ...a,
      ano: a.ano ? String(a.ano) : '',
      marca: a.marca ?? '', modelo: a.modelo ?? '', identificacao: a.identificacao ?? '',
      valor_compra: String(a.valor_compra).replace('.', ','),
      fornecedor: a.fornecedor ?? '', nf_compra: a.nf_compra ?? '', financiado: !!a.financiado, projeto_id: a.projeto_id ?? '', observacoes: a.observacoes ?? '',
    });
    setEscolhaCompra(ESCOLHA_VAZIA);
    setModal(true);
  };

  const salvar = (escolhaFinal?: EscolhaLancamento) => {
    const escolhaAtual = escolhaFinal ?? escolhaCompra;
    const novo = !form.id;
    const ativo: Ativo = {
      id: form.id || `ativo-${Date.now()}`,
      categoria: form.categoria,
      finalidade: form.finalidade,
      status: novo ? statusInicial(form.finalidade) : form.status,
      descricao: form.descricao.trim(),
      marca: form.marca.trim() || undefined,
      modelo: form.modelo.trim() || undefined,
      identificacao: form.identificacao.trim() || undefined,
      ano: form.ano ? Number(form.ano) : undefined,
      data_compra: form.data_compra,
      valor_compra: valorCompra,
      fornecedor: form.fornecedor.trim() || undefined,
      nf_compra: form.nf_compra.trim() || undefined,
      financiado: form.financiado,
      lancamento_compra_id: form.lancamento_compra_id,
      custos: form.custos,
      projeto_id: form.projeto_id || undefined,
      data_venda: form.data_venda,
      valor_venda: form.valor_venda,
      comprador: form.comprador,
      nf_venda: form.nf_venda,
      lancamento_venda_id: form.lancamento_venda_id,
      vencimentos: form.vencimentos,
      observacoes: form.observacoes.trim() || undefined,
      criado_em: form.criado_em || new Date().toISOString(),
    };
    if (novo && escolhaAtual.modo === 'criar' && !escolhaAtual.contaId) return setErro('Escolha a conta de onde saiu o dinheiro da compra.');
    if (novo && escolhaAtual.modo === 'vincular' && !escolhaAtual.vinculoId) return setErro('Escolha o lançamento da compra ou mude a opção.');
    if (novo && escolhaAtual.modo === 'criar' && !escolhaFinal) {
      const achados = dbService.buscarPagamentosImportados({ tipo: 'despesa', valor: ativo.valor_compra, data: ativo.data_compra, contaId: escolhaAtual.contaId, descricao: ativo.descricao });
      if (achados.length > 0) {
        setConferenciaAtivo({ papel: 'compra', itens: [{ chave: 'ativo', titulo: `Compra: ${ativo.descricao}`, valor: ativo.valor_compra, data: ativo.data_compra, correspondencias: achados }] });
        return;
      }
    }
    const r = dbService.saveAtivo(ativo);
    if (!r.ok || !r.ativo) return setErro(r.erro || 'Não foi possível salvar.');
    let salvo = r.ativo;
    if (novo && escolhaAtual.modo === 'criar') {
      const id = dbService.criarLancamentoAtivo({ ativoId: salvo.id, descricao: salvo.descricao, finalidade: salvo.finalidade, papel: 'compra', valor: salvo.valor_compra, data: salvo.data_compra, contaId: escolhaAtual.contaId, forma: escolhaAtual.forma });
      if (id) salvo = dbService.saveAtivo({ ...salvo, lancamento_compra_id: id }).ativo ?? salvo;
    } else if (novo && escolhaAtual.modo === 'vincular') {
      if (dbService.vincularLancamentoAtivo(escolhaAtual.vinculoId, salvo, 'compra')) salvo = dbService.saveAtivo({ ...salvo, lancamento_compra_id: escolhaAtual.vinculoId }).ativo ?? salvo;
    }
    setConferenciaAtivo(null);
    setModal(false);
  };

  const abrirVenda = (a: Ativo) => {
    setErroVenda('');
    setVenda({ ativo: a, data: hoje, valor: '', comprador: '', nf: '', escolha: { ...ESCOLHA_VAZIA, contaId: contas.find((c) => c.ativa)?.id || '' } });
  };

  const confirmarVenda = (escolhaFinal?: EscolhaLancamento) => {
    if (!venda) return;
    const valor = lerValor(venda.valor);
    const e = escolhaFinal ?? venda.escolha;
    if (e.modo === 'criar' && !e.contaId) return setErroVenda('Escolha a conta onde o dinheiro entrou.');
    if (e.modo === 'vincular' && !e.vinculoId) return setErroVenda('Escolha o lançamento da venda ou mude a opção.');
    if (e.modo === 'criar' && !escolhaFinal) {
      const achados = dbService.buscarPagamentosImportados({ tipo: 'receita', valor, data: venda.data, contaId: e.contaId, descricao: venda.ativo.descricao });
      if (achados.length > 0) {
        setConferenciaAtivo({ papel: 'venda', itens: [{ chave: 'ativo', titulo: `Venda: ${venda.ativo.descricao}`, valor, data: venda.data, correspondencias: achados }] });
        return;
      }
    }
    const r = dbService.saveAtivo({ ...venda.ativo, status: 'vendido', data_venda: venda.data, valor_venda: valor, comprador: venda.comprador.trim() || undefined, nf_venda: venda.nf.trim() || undefined });
    if (!r.ok || !r.ativo) return setErroVenda(r.erro || 'Não foi possível registrar a venda.');
    let salvo = r.ativo;
    if (e.modo === 'criar') {
      const id = dbService.criarLancamentoAtivo({ ativoId: salvo.id, descricao: salvo.descricao, finalidade: salvo.finalidade, papel: 'venda', valor, data: venda.data, contaId: e.contaId, forma: e.forma });
      if (id) salvo = dbService.saveAtivo({ ...salvo, lancamento_venda_id: id }).ativo ?? salvo;
    } else if (e.modo === 'vincular') {
      if (dbService.vincularLancamentoAtivo(e.vinculoId, salvo, 'venda')) salvo = dbService.saveAtivo({ ...salvo, lancamento_venda_id: e.vinculoId }).ativo ?? salvo;
    }
    setConferenciaAtivo(null);
    setVenda(null);
  };

  const remover = (a: Ativo) => {
    if (window.confirm(`Excluir "${a.descricao}"? Os lançamentos ligados continuam, mas perdem o vínculo com este cadastro.`)) dbService.deleteAtivo(a.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Truck className="h-6 w-6 text-slate-600" />
          <h1 className="text-xl font-semibold text-slate-800">Veículos e equipamentos</h1>
        </div>
        <div className="flex items-center gap-2">
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="ativos">Que a empresa tem</option>
            <option value="vendidos">Vendidos</option>
            <option value="todos">Todos</option>
          </select>
          {isAdmin && (
            <button onClick={abrirNovo} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
              <Plus className="h-4 w-4" /> Cadastrar
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Compra e venda de itens <strong>de uso da empresa</strong> ficam fora do DRE (são investimento). Equipamento <strong>comprado para revenda</strong> entra no DRE: a compra como custo e a venda como receita de venda. O tratamento fiscal da venda de bem de uso deve ser confirmado com o contador.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Estoque para revenda', `${resumo.estoqueQuantidade} item(ns)`, formatarValor(resumo.estoqueInvestido)],
          ['Em uso na empresa', `${resumo.usoQuantidade} item(ns)`, formatarValor(resumo.usoInvestido)],
          [`Vendidos em ${ano}`, `${resumo.vendidosNoAno} item(ns)`, formatarValor(resumo.lucroVendasNoAno + resumo.prejuizoVendasNoAno)],
          ['Parados há +90 dias', `${resumo.paradosMais90Dias} item(ns)`, 'em estoque'],
        ].map(([t, a, b]) => (
          <div key={t} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{t}</p>
            <p className="text-lg font-semibold">{a}</p>
            <p className="text-xs text-slate-500">{b}</p>
          </div>
        ))}
      </div>

      {alertas.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Vencimentos</p>
          <ul className="list-disc pl-6">
            {alertas.map((al, i) => (
              <li key={i}>
                {ROTULO_VENCIMENTO[al.tipo]} de {al.ativo} • {dataBr(al.data)} • {al.dias < 0 ? `vencido há ${-al.dias} dia(s)` : al.dias === 0 ? 'vence hoje' : `em ${al.dias} dia(s)`}
                {al.valor ? ` • ${formatarValor(al.valor)}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="p-3">Item</th>
              <th className="p-3">Situação</th>
              <th className="p-3">Compra</th>
              <th className="p-3 text-right">Custo total</th>
              <th className="p-3 text-right">Venda / lucro</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-slate-500">Nada cadastrado nesta visão.</td></tr>
            )}
            {lista.map((a) => {
              const rv = resultadoVenda(a);
              const projeto = projetos.find((p) => p.id === a.projeto_id);
              return (
                <tr key={a.id} className="border-t border-slate-100 align-top">
                  <td className="p-3">
                    <p className="font-medium">{a.descricao}</p>
                    <p className="text-xs text-slate-500">
                      {ROTULO_CATEGORIA_ATIVO[a.categoria]} • {ROTULO_FINALIDADE_ATIVO[a.finalidade]}
                      {a.identificacao ? ` • ${a.identificacao}` : ''}{projeto ? ` • projeto ${projeto.nome}` : ''}
                    </p>
                  </td>
                  <td className="p-3">{ROTULO_STATUS_ATIVO[a.status]}{a.financiado ? ' • financiado' : ''}</td>
                  <td className="p-3">{dataBr(a.data_compra)}<br /><span className="text-xs text-slate-500">{a.fornecedor || ''}{a.nf_compra ? ` • NF ${a.nf_compra}` : ''}</span>
                    {!a.lancamento_compra_id && <p className="text-xs text-amber-700">sem lançamento ligado</p>}
                  </td>
                  <td className="p-3 text-right">{formatarValor(custoTotalAtivo(a))}</td>
                  <td className="p-3 text-right">
                    {rv ? (
                      <>
                        {formatarValor(rv.valorVenda)}<br />
                        <span className={rv.lucro >= 0 ? 'text-emerald-700' : 'text-red-600'}>{rv.lucro >= 0 ? 'lucro' : 'prejuízo'} {formatarValor(rv.lucro)} ({rv.margemSobreVenda}%)</span>
                        {!a.lancamento_venda_id && <p className="text-xs text-amber-700">sem lançamento ligado</p>}
                      </>
                    ) : '—'}
                  </td>
                  <td className="p-3 text-right">
                    {isAdmin && (
                      <div className="flex justify-end gap-2">
                        {a.status !== 'vendido' && a.status !== 'baixado' && (
                          <button title="Registrar venda" onClick={() => abrirVenda(a)} className="text-emerald-700 hover:text-emerald-900"><BadgeDollarSign className="h-4 w-4" /></button>
                        )}
                        <button title="Editar" onClick={() => abrirEdicao(a)} className="text-slate-600 hover:text-slate-900"><Pencil className="h-4 w-4" /></button>
                        <button title="Excluir" onClick={() => remover(a)} className="text-red-600 hover:text-red-800"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal isOpen={modal} onClose={() => setModal(false)} title={form.id ? 'Editar cadastro' : 'Cadastrar veículo ou equipamento'} maxWidth="2xl">
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <label>Tipo
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value as CategoriaAtivo })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                <option value="equipamento">Equipamento</option>
                <option value="veiculo">Veículo</option>
              </select>
            </label>
            <label>Finalidade
              <select value={form.finalidade} disabled={!!form.id} onChange={(e) => setForm({ ...form, finalidade: e.target.value as FinalidadeAtivo })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                <option value="revenda">Compra para revenda</option>
                <option value="uso">Uso da empresa</option>
              </select>
            </label>
            {form.id && (
              <label>Situação
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StatusAtivo })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                  {(Object.keys(ROTULO_STATUS_ATIVO) as StatusAtivo[]).map((s) => <option key={s} value={s}>{ROTULO_STATUS_ATIVO[s]}</option>)}
                </select>
              </label>
            )}
          </div>
          <label className="block">Descrição
            <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" placeholder="Ex.: Fiat Strada 2022, Inversor 5 kW" />
          </label>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label>Marca<input value={form.marca} onChange={(e) => setForm({ ...form, marca: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            <label>Modelo<input value={form.modelo} onChange={(e) => setForm({ ...form, modelo: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            <label>{form.categoria === 'veiculo' ? 'Placa / RENAVAM' : 'Nº de série'}<input value={form.identificacao} onChange={(e) => setForm({ ...form, identificacao: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            <label>Ano<input value={form.ano} onChange={(e) => setForm({ ...form, ano: e.target.value })} inputMode="numeric" className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label>Data da compra<input type="date" value={form.data_compra} onChange={(e) => setForm({ ...form, data_compra: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            <label>Valor da compra (R$)<input value={form.valor_compra} onChange={(e) => setForm({ ...form, valor_compra: e.target.value })} inputMode="decimal" className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            <label>Fornecedor<input value={form.fornecedor} onChange={(e) => setForm({ ...form, fornecedor: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            <label>NF da compra<input value={form.nf_compra} onChange={(e) => setForm({ ...form, nf_compra: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.financiado} onChange={(e) => setForm({ ...form, financiado: e.target.checked })} /> Comprado financiado (parcelas ficam em Custos Fixos ou Contas a Pagar)</label>
            <label>Projeto ligado
              <select value={form.projeto_id} onChange={(e) => setForm({ ...form, projeto_id: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                <option value="">Nenhum</option>
                {projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold text-slate-600">Custos adicionais (frete, reparo, instalação)</p>
              <button type="button" onClick={() => setForm({ ...form, custos: [...form.custos, { id: idCurto(), descricao: '', valor: 0, data: hoje }] })} className="text-xs text-sky-700 hover:underline">+ custo</button></div>
            {form.custos.map((c, i) => (
              <div key={c.id} className="mb-2 grid grid-cols-12 gap-2">
                <input value={c.descricao} placeholder="Descrição" onChange={(e) => setForm({ ...form, custos: form.custos.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)) })} className="col-span-5 rounded border border-slate-300 px-2 py-1.5" />
                <input value={c.valor ? String(c.valor).replace('.', ',') : ''} placeholder="Valor" inputMode="decimal" onChange={(e) => setForm({ ...form, custos: form.custos.map((x, j) => (j === i ? { ...x, valor: lerValor(e.target.value) } : x)) })} className="col-span-3 rounded border border-slate-300 px-2 py-1.5" />
                <input type="date" value={c.data} onChange={(e) => setForm({ ...form, custos: form.custos.map((x, j) => (j === i ? { ...x, data: e.target.value } : x)) })} className="col-span-3 rounded border border-slate-300 px-2 py-1.5" />
                <button type="button" onClick={() => setForm({ ...form, custos: form.custos.filter((_, j) => j !== i) })} className="col-span-1 text-red-600">×</button>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold text-slate-600">Vencimentos (IPVA, seguro, licenciamento, revisão, garantia)</p>
              <button type="button" onClick={() => setForm({ ...form, vencimentos: [...form.vencimentos, { id: idCurto(), tipo: form.categoria === 'veiculo' ? 'ipva' : 'garantia', data: hoje }] })} className="text-xs text-sky-700 hover:underline">+ vencimento</button></div>
            {form.vencimentos.map((v, i) => (
              <div key={v.id} className="mb-2 grid grid-cols-12 gap-2">
                <select value={v.tipo} onChange={(e) => setForm({ ...form, vencimentos: form.vencimentos.map((x, j) => (j === i ? { ...x, tipo: e.target.value as TipoVencimentoAtivo } : x)) })} className="col-span-4 rounded border border-slate-300 px-2 py-1.5">
                  {(Object.keys(ROTULO_VENCIMENTO) as TipoVencimentoAtivo[]).map((t) => <option key={t} value={t}>{ROTULO_VENCIMENTO[t]}</option>)}
                </select>
                <input type="date" value={v.data} onChange={(e) => setForm({ ...form, vencimentos: form.vencimentos.map((x, j) => (j === i ? { ...x, data: e.target.value } : x)) })} className="col-span-4 rounded border border-slate-300 px-2 py-1.5" />
                <input value={v.valor ? String(v.valor).replace('.', ',') : ''} placeholder="Valor" inputMode="decimal" onChange={(e) => setForm({ ...form, vencimentos: form.vencimentos.map((x, j) => (j === i ? { ...x, valor: lerValor(e.target.value) || undefined } : x)) })} className="col-span-3 rounded border border-slate-300 px-2 py-1.5" />
                <button type="button" onClick={() => setForm({ ...form, vencimentos: form.vencimentos.filter((_, j) => j !== i) })} className="col-span-1 text-red-600">×</button>
              </div>
            ))}
          </div>

          {!form.id && (
            <OpcaoLancamentoAtivo titulo="Como a compra entra no caixa" valor={escolhaCompra} onChange={setEscolhaCompra} contas={contas} candidatos={candidatosCompra} formatarValor={formatarValor} />
          )}
          <label className="block">Observações<input value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
          {erro && <p className="text-red-600">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setModal(false)} className="rounded border border-slate-300 px-3 py-2">Cancelar</button>
            <button onClick={() => salvar()} className="rounded bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700">Salvar</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!venda} onClose={() => setVenda(null)} title="Registrar venda" subtitle={venda?.ativo.descricao} maxWidth="lg">
        {venda && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">Custo total até agora: <strong>{formatarValor(custoTotalAtivo(venda.ativo))}</strong></p>
            <div className="grid grid-cols-2 gap-3">
              <label>Data da venda<input type="date" value={venda.data} onChange={(e) => setVenda({ ...venda, data: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
              <label>Valor da venda (R$)<input value={venda.valor} onChange={(e) => setVenda({ ...venda, valor: e.target.value })} inputMode="decimal" className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
              <label>Comprador<input value={venda.comprador} onChange={(e) => setVenda({ ...venda, comprador: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
              <label>NF da venda<input value={venda.nf} onChange={(e) => setVenda({ ...venda, nf: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" /></label>
            </div>
            {lerValor(venda.valor) > 0 && (
              <p className="rounded bg-slate-50 p-2">
                Resultado: <strong className={lerValor(venda.valor) - custoTotalAtivo(venda.ativo) >= 0 ? 'text-emerald-700' : 'text-red-600'}>{formatarValor(lerValor(venda.valor) - custoTotalAtivo(venda.ativo))}</strong>
              </p>
            )}
            <OpcaoLancamentoAtivo titulo="Como o valor entra no caixa" valor={venda.escolha} onChange={(escolha) => setVenda({ ...venda, escolha })} contas={contas} candidatos={candidatosVenda} formatarValor={formatarValor} />
            {erroVenda && <p className="text-red-600">{erroVenda}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setVenda(null)} className="rounded border border-slate-300 px-3 py-2">Cancelar</button>
              <button onClick={() => confirmarVenda()} className="rounded bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700">Confirmar venda</button>
            </div>
          </div>
        )}
      </Modal>

      {conferenciaAtivo && (
        <ModalPagamentoJaImportado
          itens={conferenciaAtivo.itens}
          onCancelar={() => setConferenciaAtivo(null)}
          onConfirmar={(decisoes) => {
            const importadoId = decisoes['ativo'] ?? null;
            if (conferenciaAtivo.papel === 'compra') {
              salvar(importadoId ? { ...escolhaCompra, modo: 'vincular', vinculoId: importadoId } : { ...escolhaCompra, modo: 'criar' });
            } else if (venda) {
              confirmarVenda(importadoId ? { ...venda.escolha, modo: 'vincular', vinculoId: importadoId } : { ...venda.escolha, modo: 'criar' });
            }
          }}
        />
      )}
    </div>
  );
};
