import React, { useEffect, useMemo, useState } from 'react';
import { UserCheck, Plus, Printer, AlertTriangle, Link2Off, Info } from 'lucide-react';
import { dbService, subscribe } from '../services/storage';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { Modal } from '../components/Modal';
import {
  NATUREZAS_RETIRADA,
  ROTULO_RETIRADA,
  compararLucrosComResultado,
  identificarRetirada,
  montarInformeSocio,
  resumirRetiradas,
  sugerirRetiradas,
  prolaboreCadastrado,
} from '../utils/retiradasSocios';
import type { FormaPagamento, NaturezaRetirada } from '../types';
import { ModalPagamentoJaImportado, type ItemConferencia } from '../components/ModalPagamentoJaImportado';

const hojeIso = () => new Date().toISOString().slice(0, 10);

interface FormRetirada {
  socioNome: string;
  natureza: NaturezaRetirada | '';
  valor: string;
  data: string;
  contaId: string;
  forma: FormaPagamento;
  deliberacao: string;
  observacoes: string;
}

const lerValor = (s: string): number => {
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

/** Retiradas dos sócios: pró-labore, distribuição de lucros, adiantamentos e reembolsos (Parte 36). */
export const Socios: React.FC = () => {
  const { isAdmin } = useAuth();
  const { formatarValor } = usePrivacy();
  const [versao, setVersao] = useState(0);
  const [ano, setAno] = useState(new Date().getFullYear());
  const [modalAberto, setModalAberto] = useState(false);
  const [informeSocio, setInformeSocio] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [marcando, setMarcando] = useState<{ id: string; socio: string; natureza: NaturezaRetirada | '' } | null>(null);
  // Parte 42: a retirada digitada já aparece no extrato importado?
  const [conferencia, setConferencia] = useState<ItemConferencia[] | null>(null);

  useEffect(() => {
    const atualizar = () => setVersao((v) => v + 1);
    const unsubs = [
      subscribe('lancamentos', atualizar),
      subscribe('funcionarios', atualizar),
      subscribe('configuracoes', atualizar),
      subscribe('categorias', atualizar),
      subscribe('contas', atualizar),
      subscribe('carregando', atualizar),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const contas = useMemo(() => dbService.getContas(), [versao]);
  const dados = useMemo(() => dbService.getDadosCadastrais(), [versao]);
  const config = useMemo(() => dbService.getConfiguracoes(), [versao]);
  const lancamentos = useMemo(() => dbService.getLancamentos(), [versao]);
  const funcionarios = useMemo(() => dbService.getFuncionarios(), [versao]);
  const socios = dados.socios;

  const [form, setForm] = useState<FormRetirada>({
    socioNome: '',
    natureza: 'lucros',
    valor: '',
    data: hojeIso(),
    contaId: '',
    forma: 'PIX',
    deliberacao: '',
    observacoes: '',
  });

  const resumo = useMemo(() => resumirRetiradas(lancamentos, socios, funcionarios, ano), [lancamentos, socios, funcionarios, ano]);
  const dre = useMemo(() => dbService.gerarRelatorioDRE(`${ano}-01-01`, `${ano}-12-31`), [versao, ano]);
  const alerta = useMemo(() => compararLucrosComResultado(resumo.lucrosDistribuidos, dre.resultadoLiquido), [resumo, dre]);

  const lista = useMemo(() => {
    return lancamentos
      .map((l) => ({ l, id: identificarRetirada(l, socios, funcionarios) }))
      .filter((x) => x.id && (x.l.data_pagamento || x.l.data_vencimento).startsWith(`${ano}-`))
      .sort((a, b) => (b.l.data_pagamento || b.l.data_vencimento).localeCompare(a.l.data_pagamento || a.l.data_vencimento));
  }, [lancamentos, socios, funcionarios, ano]);

  const candidatos = useMemo(() => sugerirRetiradas(lancamentos, socios, funcionarios), [lancamentos, socios, funcionarios]);
  const sugestoes = useMemo(() => candidatos.filter((c) => c.motivo === 'retirada').slice(0, 30), [candidatos]);
  const paraVerificar = useMemo(() => candidatos.filter((c) => c.motivo === 'sem_descricao').slice(0, 60), [candidatos]);
  const outroMotivo = useMemo(() => candidatos.filter((c) => c.motivo === 'outro_motivo'), [candidatos]);

  const anosDisponiveis = useMemo(() => {
    const anos = new Set<number>([new Date().getFullYear()]);
    lancamentos.forEach((l) => anos.add(Number((l.data_pagamento || l.data_vencimento).slice(0, 4))));
    return [...anos].filter((a) => a > 2000).sort((a, b) => b - a);
  }, [lancamentos]);

  const textoValor = (n: number) => n.toFixed(2).replace('.', ',');
  /** Pró-labore: o valor vem do cadastro em Funcionários. Ao sair do pró-labore, limpa só o que foi preenchido sozinho. */
  const ajustarForm = (mudanca: Partial<FormRetirada>): FormRetirada => {
    const novo = { ...form, ...mudanca };
    const antes = form.natureza === 'prolabore' ? prolaboreCadastrado(form.socioNome, socios, funcionarios) : null;
    const depois = novo.natureza === 'prolabore' ? prolaboreCadastrado(novo.socioNome, socios, funcionarios) : null;
    const vazioOuAuto = !novo.valor.trim() || (antes !== null && lerValor(novo.valor) === antes);
    if (vazioOuAuto) novo.valor = depois !== null ? textoValor(depois) : '';
    return novo;
  };

  const abrirModal = () => {
    setErro('');
    const socioNome = form.socioNome || socios[0]?.nome || '';
    const temProlabore = prolaboreCadastrado(socioNome, socios, funcionarios) !== null;
    const natureza = temProlabore ? 'prolabore' : form.natureza;
    const valor = natureza === 'prolabore' ? textoValor(prolaboreCadastrado(socioNome, socios, funcionarios) ?? 0) : '';
    setForm((f) => ({ ...f, socioNome, natureza, valor: valor === '0,00' ? '' : valor, contaId: f.contaId || contas.find((c) => c.ativa)?.id || '', data: hojeIso() }));
    setModalAberto(true);
  };

  const registrar = (importadoId?: string) => {
    const r = dbService.registrarRetirada({
      socioNome: form.socioNome,
      natureza: form.natureza,
      valor: lerValor(form.valor),
      data: form.data,
      contaId: form.contaId,
      pago: true,
      formaPagamento: form.forma,
      deliberacao: form.deliberacao,
      observacoes: form.observacoes || undefined,
    }, importadoId);
    setConferencia(null);
    if (!r.ok) {
      setErro(r.erro || 'Não foi possível registrar.');
      return;
    }
    setModalAberto(false);
  };

  const salvar = () => {
    // Antes de criar a retirada, confere se o banco já mostra este pagamento (senão sairia duas vezes)
    const valor = lerValor(form.valor);
    const achados = valor > 0 && form.data
      ? dbService.buscarPagamentosImportados({
          tipo: 'despesa',
          valor,
          data: form.data,
          contaId: form.contaId,
          descricao: form.socioNome,
        })
      : [];
    if (achados.length > 0) {
      setConferencia([{ chave: 'retirada', titulo: `Retirada de ${form.socioNome}`, valor, data: form.data, correspondencias: achados }]);
      return;
    }
    registrar();
  };

  const cfgEmpresa = { razaoSocial: config.razao_social, cnpj: config.cnpj };
  const resumoInforme = informeSocio ? resumo.socios.find((s) => s.nome === informeSocio) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <UserCheck className="h-6 w-6 text-slate-600" />
          <h1 className="text-xl font-semibold text-slate-800">Retiradas dos sócios</h1>
        </div>
        <div className="flex items-center gap-2">
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {anosDisponiveis.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          {isAdmin && (
            <button onClick={abrirModal} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
              <Plus className="h-4 w-4" /> Registrar retirada
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Só o pró-labore é despesa da empresa. Distribuição de lucros, adiantamentos e reembolsos saem do caixa, mas ficam <strong>fora do DRE</strong>. Esta tela é um controle interno: a parte isenta do lucro depende da escrituração do contador.
        </p>
      </div>

      {alerta.excede && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Em {ano} foram distribuídos {formatarValor(resumo.lucrosDistribuidos)} em lucros, mas o resultado apurado no app é {formatarValor(dre.resultadoLiquido)}. O excedente de {formatarValor(alerta.excedente)} pode ser tratado como adiantamento ou retirada tributável. Confirme com o contador.
          </p>
        </div>
      )}

      {resumo.desproporcao.length > 0 && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>Os lucros não seguem a participação no capital:</p>
            <ul className="mt-1 list-disc pl-5">
              {resumo.desproporcao.map((d) => (
                <li key={d.socio}>
                  {d.socio}: recebeu {d.realPercentual}% (esperado {d.esperadoPercentual}%), diferença de {formatarValor(d.diferenca)}
                  {d.comDeliberacao ? ' — com deliberação registrada' : ' — sem deliberação registrada (ata ou combinado)'}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {resumo.semSocio > 0 && (
        <div className="flex gap-2 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
          <Link2Off className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{resumo.semSocio} retirada(s) de {ano} estão com um nome que não confere com nenhum sócio do contrato e ficaram fora dos totais.</p>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="p-3">Sócio</th>
              <th className="p-3 text-right">Participação</th>
              <th className="p-3 text-right">Pró-labore</th>
              <th className="p-3 text-right">Lucros</th>
              <th className="p-3 text-right">Adiantamentos</th>
              <th className="p-3 text-right">Reembolsos</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {resumo.socios.map((s) => (
              <tr key={s.nome} className="border-t border-slate-100">
                <td className="p-3 font-medium">{s.nome}</td>
                <td className="p-3 text-right">{s.participacao}%</td>
                <td className="p-3 text-right">{formatarValor(s.totais.prolabore)}</td>
                <td className="p-3 text-right">{formatarValor(s.totais.lucros)}</td>
                <td className="p-3 text-right">{formatarValor(s.totais.adiantamento_lucros)}</td>
                <td className="p-3 text-right">{formatarValor(s.totais.reembolso)}</td>
                <td className="p-3 text-right font-semibold">{formatarValor(s.totais.total)}</td>
                <td className="p-3 text-right">
                  <button onClick={() => setInformeSocio(s.nome)} className="inline-flex items-center gap-1 text-xs text-sky-700 hover:underline">
                    <Printer className="h-3.5 w-3.5" /> Informe
                  </button>
                </td>
              </tr>
            ))}
            <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
              <td className="p-3">Total</td>
              <td className="p-3" />
              <td className="p-3 text-right">{formatarValor(resumo.total.prolabore)}</td>
              <td className="p-3 text-right">{formatarValor(resumo.total.lucros)}</td>
              <td className="p-3 text-right">{formatarValor(resumo.total.adiantamento_lucros)}</td>
              <td className="p-3 text-right">{formatarValor(resumo.total.reembolso)}</td>
              <td className="p-3 text-right">{formatarValor(resumo.total.total)}</td>
              <td className="p-3" />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Lançamentos de {ano}</h2>
        {lista.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma retirada registrada neste ano.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {lista.map(({ l, id }) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {(l.data_pagamento || l.data_vencimento).split('-').reverse().join('/')} • {id!.nome} • {ROTULO_RETIRADA[id!.natureza]}
                  {l.origem === 'folha' || l.funcionario_id ? ' (folha)' : ''}
                </span>
                <span className="flex items-center gap-3">
                  <strong>{formatarValor(l.valor)}</strong>
                  {isAdmin && l.retirada_socio && (
                    <button onClick={() => dbService.desmarcarRetirada(l.id)} className="text-xs text-red-600 hover:underline">
                      Desmarcar
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {isAdmin && sugestoes.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">Parecem retirada de sócio (pela descrição)</h2>
          <p className="mb-3 text-xs text-slate-500">O nome de um sócio e uma descrição de retirada (pró-labore, lucros, adiantamento, pessoal, reembolso) aparecem no lançamento. Ao marcar, a categoria muda para a da retirada.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {sugestoes.map((c) => (
              <li key={c.lancamento.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {(c.lancamento.data_pagamento || c.lancamento.data_vencimento).split('-').reverse().join('/')} • {c.lancamento.descricao} • {formatarValor(c.lancamento.valor)}
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${c.confianca === 'alta' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {c.socio.nome.split(' ')[0]} • confiança {c.confianca}
                  </span>
                  <span className="ml-2 text-xs text-slate-500">descrição: “{c.descricaoLida}”</span>
                </span>
                <span className="inline-flex gap-2">
                  <button
                    onClick={() => setMarcando({ id: c.lancamento.id, socio: c.socio.nome, natureza: c.sugestao ?? '' })}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                  >
                    Marcar como retirada
                  </button>
                  <button onClick={() => dbService.descartarSugestaoRetirada(c.lancamento.id)} className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50">
                    Não é retirada
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isAdmin && paraVerificar.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">Pagamentos a sócios sem descrição: foi retirada?</h2>
          <p className="mb-3 text-xs text-slate-500">Vieram só com o nome do sócio (ou só “despesas”/“pagamento”), então não dá para saber o motivo. Confira e escolha: marcar como retirada ou dizer que não é.</p>
          <ul className="divide-y divide-amber-100 text-sm">
            {paraVerificar.map((c) => (
              <li key={c.lancamento.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {(c.lancamento.data_pagamento || c.lancamento.data_vencimento).split('-').reverse().join('/')} • {c.lancamento.descricao} • {formatarValor(c.lancamento.valor)}
                  <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{c.socio.nome.split(' ')[0]} • sem descrição</span>
                </span>
                <span className="inline-flex gap-2">
                  <button
                    onClick={() => setMarcando({ id: c.lancamento.id, socio: c.socio.nome, natureza: '' })}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-white"
                  >
                    Foi retirada
                  </button>
                  <button onClick={() => dbService.descartarSugestaoRetirada(c.lancamento.id)} className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-white">
                    Não é retirada
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isAdmin && outroMotivo.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer text-xs text-slate-500">
            {outroMotivo.length} pagamento(s) a sócios ignorados: a descrição indica outro motivo (não é retirada)
          </summary>
          <ul className="mt-2 divide-y divide-slate-100">
            {outroMotivo.slice(0, 60).map((c) => (
              <li key={c.lancamento.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {(c.lancamento.data_pagamento || c.lancamento.data_vencimento).split('-').reverse().join('/')} • {c.lancamento.descricao} • {formatarValor(c.lancamento.valor)}
                  <span className="ml-2 text-xs text-slate-500">descrição: “{c.descricaoLida}”</span>
                </span>
                <button
                  onClick={() => setMarcando({ id: c.lancamento.id, socio: c.socio.nome, natureza: '' })}
                  className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50"
                >
                  Foi retirada mesmo assim
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Modal isOpen={modalAberto} onClose={() => setModalAberto(false)} title="Registrar retirada de sócio" maxWidth="lg">
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">Sócio
              <select value={form.socioNome} onChange={(e) => setForm(ajustarForm({ socioNome: e.target.value }))} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                {socios.map((s) => <option key={s.nome} value={s.nome}>{s.nome}</option>)}
              </select>
            </label>
            <label className="block">Tipo
              <select value={form.natureza} onChange={(e) => setForm(ajustarForm({ natureza: e.target.value as NaturezaRetirada }))} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                {NATUREZAS_RETIRADA.map((n) => <option key={n} value={n}>{ROTULO_RETIRADA[n]}</option>)}
              </select>
            </label>
            <label className="block">Valor (R$)
              <input value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} inputMode="decimal" className="mt-1 w-full rounded border border-slate-300 px-2 py-2" />
              {form.natureza === 'prolabore' && prolaboreCadastrado(form.socioNome, socios, funcionarios) !== null && (
                <span className="mt-1 block text-xs text-slate-500">Pró-labore bruto cadastrado em Funcionários. O INSS do sócio (11%) é descontado desse valor.</span>
              )}
            </label>
            <label className="block">Data
              <input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" />
            </label>
            <label className="block">Conta de saída
              <select value={form.contaId} onChange={(e) => setForm({ ...form, contaId: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                {contas.filter((c) => c.ativa).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label className="block">Forma
              <select value={form.forma} onChange={(e) => setForm({ ...form, forma: e.target.value as FormaPagamento })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                <option value="PIX">Pix</option>
                <option value="transferencia">Transferência</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="cheque">Cheque</option>
              </select>
            </label>
          </div>
          {(form.natureza === 'lucros' || form.natureza === 'adiantamento_lucros') && (
            <label className="block">Deliberação (ata ou combinado), se a divisão não segue a participação
              <input value={form.deliberacao} onChange={(e) => setForm({ ...form, deliberacao: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" />
            </label>
          )}
          <label className="block">Observações
            <input value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2" />
          </label>
          {erro && <p className="text-red-600">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setModalAberto(false)} className="rounded border border-slate-300 px-3 py-2">Cancelar</button>
            <button onClick={salvar} className="rounded bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700">Salvar</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!marcando} onClose={() => setMarcando(null)} title="Marcar como retirada" maxWidth="md">
        {marcando && (
          <div className="space-y-3 text-sm">
            <p>Sócio: <strong>{marcando.socio}</strong></p>
            <label className="block">Tipo
              <select value={marcando.natureza} onChange={(e) => setMarcando({ ...marcando, natureza: e.target.value as NaturezaRetirada })} className="mt-1 w-full rounded border border-slate-300 px-2 py-2">
                <option value="">Escolha…</option>
                {NATUREZAS_RETIRADA.map((n) => <option key={n} value={n}>{ROTULO_RETIRADA[n]}</option>)}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button onClick={() => setMarcando(null)} className="rounded border border-slate-300 px-3 py-2">Cancelar</button>
              <button
                disabled={!marcando.natureza}
                onClick={() => {
                  if (marcando.natureza) dbService.marcarComoRetirada(marcando.id, marcando.natureza, marcando.socio);
                  setMarcando(null);
                }}
                className="rounded bg-emerald-600 px-3 py-2 font-medium text-white disabled:opacity-40"
              >
                Marcar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {conferencia && (
        <ModalPagamentoJaImportado
          itens={conferencia}
          onConfirmar={(decisoes) => registrar(decisoes['retirada'] ?? undefined)}
          onCancelar={() => setConferencia(null)}
        />
      )}

      <Modal isOpen={!!resumoInforme} onClose={() => setInformeSocio(null)} title={`Informe ${ano}`} maxWidth="lg">
        {resumoInforme && (
          <div className="space-y-3 text-sm">
            <div className="space-y-1 rounded border border-slate-200 p-3">
              {montarInformeSocio(resumoInforme, ano, cfgEmpresa).map((linha, i) => <p key={i}>{linha}</p>)}
            </div>
            <p className="text-xs text-slate-500">Controle interno com base nos lançamentos pagos. O contador define o que entra como lucro isento na declaração.</p>
            <div className="flex justify-end">
              <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-2">
                <Printer className="h-4 w-4" /> Imprimir
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
