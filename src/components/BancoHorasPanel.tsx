import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, FileUp } from 'lucide-react';
import { dbService, subscribe } from '../services/storage';
import { useAuth } from '../context/AuthContext';
import { Modal } from './Modal';
import { formatarDataBR, formatarMoeda } from '../utils/formatters';
import { lerEspelhoPonto, ErroEspelhoPonto, type EspelhoPontoLido } from '../utils/ponto/espelhoPonto';
import {
  avaliarDecisaoHoras, calcularPeriodo, divisorMensalPorJornadaSemanal, formatarSaldoHoras, horasSemanaisDoTexto,
  jornadaSemanalDoExpediente, valorHoraBase, type ClasseDiaPonto,
} from '../utils/ponto/bancoHoras';
import type { Funcionario, PeriodoPonto } from '../types';

const ROTULO_CLASSE: Record<ClasseDiaPonto, string> = {
  normal: 'Normal', tolerancia: 'Tolerância', extra50: 'Extra 50%', extra100: 'Extra 100%', devendo: 'Devendo',
  abonado: 'Abonado', feriado: 'Feriado', folga: 'Folga', sem_batida: 'Sem batida', batida_incompleta: 'Batida incompleta',
};
const COR_CLASSE: Record<ClasseDiaPonto, string> = {
  normal: 'text-slate-600', tolerancia: 'text-slate-500', extra50: 'text-emerald-700 font-semibold', extra100: 'text-emerald-800 font-bold',
  devendo: 'text-red-600 font-semibold', abonado: 'text-sky-700', feriado: 'text-sky-700', folga: 'text-slate-400',
  sem_batida: 'text-red-700 font-bold', batida_incompleta: 'text-amber-700 font-bold',
};

const soDigitos = (s: string) => (s || '').replace(/\D/g, '');
const horasParaMin = (txt: string) => Math.round((parseFloat(txt.replace(',', '.')) || 0) * 60);
const minParaHorasTxt = (min: number) => String(Math.round((min / 60) * 100) / 100);
const proximaCompetencia = (comp: string) => {
  const [m, a] = comp.split('/').map(Number);
  return m === 12 ? `01/${a + 1}` : `${String(m + 1).padStart(2, '0')}/${a}`;
};

/** Aba de banco de horas: importa o espelho de ponto, mostra o saldo e registra a decisão do RH/contabilidade (Parte 32). */
export const BancoHorasPanel: React.FC = () => {
  const { usuario, isAdmin } = useAuth();
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>(dbService.getFuncionarios());
  const [previa, setPrevia] = useState<{ lido: EspelhoPontoLido; func: Funcionario | null; arquivo: string } | null>(null);
  const [erroImport, setErroImport] = useState('');
  const [aviso, setAviso] = useState('');
  const [detalhe, setDetalhe] = useState<{ funcId: string; periodoId: string } | null>(null);
  const [lendo, setLendo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const atualizar = () => setFuncionarios(dbService.getFuncionarios());
    const a = subscribe('funcionarios', atualizar);
    const b = subscribe('folha', atualizar);
    return () => { a(); b(); };
  }, []);

  const linhas = useMemo(
    () => funcionarios.filter((f) => f.status === 'ativo' || (f.registros_ponto || []).length > 0).map((f) => {
      const regs = (f.registros_ponto || []).slice().sort((x, y) => x.id.localeCompare(y.id));
      const ultimo = regs[regs.length - 1];
      return { f, ultimo, calc: ultimo ? calcularPeriodo(ultimo) : null };
    }),
    [funcionarios]
  );

  const aoEscolherArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    setErroImport(''); setAviso(''); setLendo(true);
    try {
      const lido = await lerEspelhoPonto(await arquivo.arrayBuffer());
      const func = dbService.getFuncionarios().find((f) => soDigitos(f.cpf) === lido.cpf) || null;
      setPrevia({ lido, func, arquivo: arquivo.name });
    } catch (err) {
      setErroImport(err instanceof ErroEspelhoPonto ? err.message : err instanceof Error ? err.message : 'Não consegui ler este PDF.');
    } finally {
      setLendo(false);
    }
  };

  const confirmarImportacao = () => {
    if (!previa?.func) return;
    const periodo: PeriodoPonto = { ...previa.lido.periodo, importado_em: new Date().toISOString(), importado_por: usuario?.email, nome_arquivo: previa.arquivo };
    const r = dbService.salvarPeriodoPonto(previa.func.id, periodo);
    setAviso(r.mensagem);
    setDetalhe({ funcId: previa.func.id, periodoId: periodo.id });
    setPrevia(null);
  };

  const previaCalc = previa ? calcularPeriodo({ ...previa.lido.periodo, importado_em: '' } as PeriodoPonto) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="font-serif text-lg font-bold text-[#003064] flex items-center gap-2"><Clock className="w-5 h-5 text-[#FCBC00]" />Horas trabalhadas e banco de horas</h3>
          <p className="text-xs text-slate-500 mt-1">
            Importe o espelho de ponto (PDF) de cada funcionário. O app lê as batidas, calcula o saldo e compara com o resumo impresso no relatório.
            As horas ficam no banco de horas; só viram hora extra paga se o RH ou a contabilidade decidir, e só quando o banco estiver positivo.
          </p>
        </div>
        {isAdmin && (
          <div>
            <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={aoEscolherArquivo} />
            <button type="button" disabled={lendo} onClick={() => inputRef.current?.click()} className="flex items-center gap-2 bg-[#003064] text-white px-4 py-2 rounded-xl text-xs font-bold border-b-2 border-[#FCBC00] disabled:opacity-60">
              <FileUp className="w-4 h-4 text-[#FCBC00]" />{lendo ? 'Lendo…' : 'Importar espelho de ponto (PDF)'}
            </button>
          </div>
        )}
      </div>
      {erroImport && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{erroImport}</div>}
      {aviso && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{aviso}</div>}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <th className="py-3 px-4">Colaborador</th>
              <th className="py-3 px-4">Último espelho</th>
              <th className="py-3 px-4 text-right">Saldo do banco</th>
              <th className="py-3 px-4 text-right">Extras no mês</th>
              <th className="py-3 px-4 text-right">Débitos no mês</th>
              <th className="py-3 px-4">Situação</th>
              <th className="py-3 px-4 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {linhas.map(({ f, ultimo, calc }) => {
              const saldo = ultimo ? (ultimo.decisao ? ultimo.decisao.saldo_final_min : ultimo.resumo_relatorio.saldo_acumulado_min) : null;
              const diverge = calc ? calc.conferencia.some((c) => !c.confere) : false;
              return (
                <tr key={f.id}>
                  <td className="py-3 px-4 font-semibold text-slate-800">{f.nome}</td>
                  <td className="py-3 px-4">{ultimo ? ultimo.competencia : <span className="text-slate-400">sem ponto importado</span>}</td>
                  <td className={`py-3 px-4 text-right font-num font-bold ${saldo !== null && saldo < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{saldo !== null ? formatarSaldoHoras(saldo) : '-'}</td>
                  <td className="py-3 px-4 text-right font-num">{ultimo ? formatarSaldoHoras(ultimo.resumo_relatorio.he50_min + ultimo.resumo_relatorio.he100_min) : '-'}</td>
                  <td className="py-3 px-4 text-right font-num">{ultimo ? formatarSaldoHoras(ultimo.resumo_relatorio.faltas_min) : '-'}</td>
                  <td className="py-3 px-4">
                    {!ultimo ? <span className="text-slate-400">-</span> : ultimo.decisao ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="w-3.5 h-3.5" />Decidido</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">Aguardando RH/contabilidade</span>
                    )}
                    {diverge && <span className="ml-2 inline-flex items-center gap-1 text-amber-700" title="O relatório e as batidas não batem"><AlertTriangle className="w-3.5 h-3.5" />diverge</span>}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {ultimo && <button type="button" onClick={() => setDetalhe({ funcId: f.id, periodoId: ultimo.id })} className="px-3 py-1 font-bold text-[#003064] bg-[#003064]/10 hover:bg-[#003064]/15 rounded-lg">Abrir</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Prévia da importação */}
      <Modal isOpen={!!previa} onClose={() => setPrevia(null)} title="Conferir antes de importar" subtitle={previa ? `${previa.lido.colaborador} • ${previa.lido.periodo.competencia}` : ''} maxWidth="2xl">
        {previa && previaCalc && (
          <div className="space-y-3 text-xs">
            {previa.func ? (
              <p className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">Funcionário encontrado pelo CPF: <strong>{previa.func.nome}</strong>.</p>
            ) : (
              <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700">Nenhum funcionário cadastrado com o CPF deste espelho ({previa.lido.cpf}). Cadastre o funcionário antes de importar.</p>
            )}
            <p>Período {formatarDataBR(previa.lido.periodo.inicio)} a {formatarDataBR(previa.lido.periodo.fim)} • {previa.lido.periodo.dias.length} linhas • saldo anterior do relatório {formatarSaldoHoras(previa.lido.periodo.resumo_relatorio.saldo_anterior_min)}.</p>
            {previaCalc.alertasGerais.length > 0 && (
              <ul className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1 list-disc list-inside">
                {previaCalc.alertasGerais.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setPrevia(null)} className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl">Cancelar</button>
              <button type="button" disabled={!previa.func} onClick={confirmarImportacao} className="px-4 py-2 font-semibold text-white bg-[#003064] rounded-xl border-b-2 border-[#FCBC00] disabled:opacity-50">Importar</button>
            </div>
          </div>
        )}
      </Modal>

      {detalhe && <DetalhePeriodo funcId={detalhe.funcId} periodoId={detalhe.periodoId} onClose={() => setDetalhe(null)} isAdmin={isAdmin} quem={usuario?.email || ''} />}
    </div>
  );
};

const DetalhePeriodo: React.FC<{ funcId: string; periodoId: string; onClose: () => void; isAdmin: boolean; quem: string }> = ({ funcId, periodoId, onClose, isAdmin, quem }) => {
  const func = dbService.getFuncionarioById(funcId);
  const periodo = (func?.registros_ponto || []).find((p) => p.id === periodoId);
  const contas = dbService.getContas();

  const calc = useMemo(() => (periodo ? calcularPeriodo(periodo) : null), [periodo]);
  const saldoInicial = dbService.saldoInicialBancoHoras(funcId, periodoId);

  const [base, setBase] = useState<'relatorio' | 'calculado'>(periodo?.decisao?.base || 'relatorio');
  const [saldoAnteriorTxt, setSaldoAnteriorTxt] = useState(minParaHorasTxt(periodo?.decisao?.saldo_anterior_min ?? saldoInicial?.minutos ?? 0));
  const [pagar50, setPagar50] = useState(minParaHorasTxt(periodo?.decisao?.pagar_he50_min ?? 0));
  const [pagar100, setPagar100] = useState(minParaHorasTxt(periodo?.decisao?.pagar_he100_min ?? 0));
  const [obs, setObs] = useState(periodo?.decisao?.observacoes || '');

  const horasSem = horasSemanaisDoTexto(func?.carga_horaria);
  const horasEspelho = periodo ? jornadaSemanalDoExpediente(periodo.expediente) : 0;
  const [divisor, setDivisor] = useState(String(divisorMensalPorJornadaSemanal(horasEspelho || horasSem || 44)));
  const [competenciaPag, setCompetenciaPag] = useState(proximaCompetencia(periodo?.competencia || '01/2026'));
  const [contaId, setContaId] = useState(contas[0]?.id || '');
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  if (!func || !periodo || !calc) return null;

  const rr = periodo.resumo_relatorio;
  const extra50 = base === 'relatorio' ? rr.he50_min : calc.totais.extra50Min;
  const extra100 = base === 'relatorio' ? rr.he100_min : calc.totais.extra100Min;
  const saldoPeriodo = base === 'relatorio' ? rr.saldo_periodo_min : calc.totais.saldoPeriodoMin;
  const adicionais = func.adicional_tipo === 'periculosidade' || func.adicional_tipo === 'insalubridade' ? (func.salario_base * (func.adicional_percentual || 0)) / 100 : func.adicional_valor_fixo || 0;
  const valorHora = valorHoraBase(func.salario_base, adicionais, Number(divisor) || 220);
  const entrada = { base, saldoAnteriorMin: horasParaMin(saldoAnteriorTxt), saldoPeriodoMin: saldoPeriodo, extra50PeriodoMin: extra50, extra100PeriodoMin: extra100, pagarHe50Min: horasParaMin(pagar50), pagarHe100Min: horasParaMin(pagar100), valorHora };
  const av = avaliarDecisaoHoras(entrada);
  const decidido = !!periodo.decisao;
  const dataPrev = (() => {
    const [m, a] = competenciaPag.split('/');
    return `${a}-${m}-${String(func.dia_pagamento || 5).padStart(2, '0')}`;
  })();

  const registrar = () => {
    const r = dbService.decidirBancoHoras({ funcionarioId: funcId, periodoId, entrada, quem, observacoes: obs.trim() || undefined, competenciaPagamento: competenciaPag, dataPrevista: dataPrev, contaId });
    setMsg({ ok: r.sucesso, texto: r.mensagem });
  };

  return (
    <Modal isOpen onClose={onClose} title={`Banco de horas – ${func.nome}`} subtitle={`Espelho ${periodo.competencia} • importado de ${periodo.nome_arquivo || 'arquivo'}`} maxWidth="6xl">
      <div className="space-y-4 text-xs">
        {calc.alertasGerais.length > 0 && (
          <ul className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1 list-disc list-inside">
            {calc.alertasGerais.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead><tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200"><th className="py-2 px-3">Conferência</th><th className="py-2 px-3 text-right">Relatório</th><th className="py-2 px-3 text-right">Pelas batidas</th><th className="py-2 px-3 text-right">Diferença</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {calc.conferencia.map((c) => (
                <tr key={c.campo} className={c.confere ? '' : 'bg-amber-50/60'}>
                  <td className="py-1.5 px-3">{c.campo}</td>
                  <td className="py-1.5 px-3 text-right font-num">{formatarSaldoHoras(c.relatorioMin)}</td>
                  <td className="py-1.5 px-3 text-right font-num">{formatarSaldoHoras(c.calculadoMin)}</td>
                  <td className={`py-1.5 px-3 text-right font-num ${c.confere ? 'text-slate-400' : 'text-amber-700 font-bold'}`}>{c.confere ? 'confere' : formatarSaldoHoras(c.diferencaMin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left">
            <thead className="sticky top-0"><tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200"><th className="py-2 px-3">Dia</th><th className="py-2 px-3">Batidas</th><th className="py-2 px-3 text-right">Trabalhado</th><th className="py-2 px-3">Relatório</th><th className="py-2 px-3">Cálculo</th><th className="py-2 px-3 text-right">Efeito no banco</th><th className="py-2 px-3">Observações</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {calc.dias.map((d) => (
                <tr key={d.dia.data}>
                  <td className="py-1.5 px-3 whitespace-nowrap">{formatarDataBR(d.dia.data).slice(0, 5)} {d.dia.semana}</td>
                  <td className="py-1.5 px-3 font-num whitespace-nowrap">{d.dia.entrada ? `${d.dia.entrada} ${d.dia.saida_almoco || '-'} ${d.dia.retorno_almoco || '-'} ${d.dia.saida || '-'}` : '-'}</td>
                  <td className="py-1.5 px-3 text-right font-num">{d.trabalhadoMin !== null ? formatarSaldoHoras(d.trabalhadoMin).replace('+', '') : '-'}</td>
                  <td className="py-1.5 px-3">{d.dia.tipo_dia}</td>
                  <td className={`py-1.5 px-3 ${COR_CLASSE[d.classe]}`}>{ROTULO_CLASSE[d.classe]}</td>
                  <td className="py-1.5 px-3 text-right font-num">{d.efeitoMin !== 0 ? formatarSaldoHoras(d.efeitoMin) : '-'}</td>
                  <td className="py-1.5 px-3 text-slate-500">{[d.dia.observacoes, ...d.alertas.filter((a) => !a.startsWith('Intervalo de'))].filter(Boolean).join(' • ')}{d.intervaloSuprimidoMin > 0 ? ` • intervalo ${d.intervaloMin} min` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {periodo.ajustes.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-700">Ajustes de ponto solicitados</p>
            {periodo.ajustes.map((a) => (
              <p key={a.numero}>{a.numero} • {formatarDataBR(a.data)} • {a.batida}: {a.horario_original} → {a.horario_solicitado} • <strong>{a.situacao}</strong>{a.horario_original === a.horario_solicitado ? ' (o horário não mudou)' : ''}</p>
            ))}
          </div>
        )}

        <div className="p-4 rounded-xl border border-[#003064]/20 bg-blue-50/40 space-y-3">
          <p className="font-bold text-[#003064] text-sm">Decisão do RH / contabilidade</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Base do saldo</label>
              <select disabled={!isAdmin || decidido} value={base} onChange={(e) => setBase(e.target.value as 'relatorio' | 'calculado')} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white">
                <option value="relatorio">Resumo do relatório</option>
                <option value="calculado">Recalculado pelas batidas</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Saldo anterior (h) {saldoInicial?.origem === 'decisao_anterior' ? '– do mês anterior' : '– do relatório'}</label>
              <input disabled={!isAdmin || decidido} type="number" step="0.01" value={saldoAnteriorTxt} onChange={(e) => setSaldoAnteriorTxt(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <p className="font-semibold text-slate-700 mb-1">Saldo do mês</p>
              <p className="font-num font-bold py-1.5">{formatarSaldoHoras(saldoPeriodo)} <span className="font-normal text-slate-500">(50%: {formatarSaldoHoras(extra50)} • 100%: {formatarSaldoHoras(extra100)})</span></p>
            </div>
            <div>
              <p className="font-semibold text-slate-700 mb-1">Banco acumulado</p>
              <p className={`font-num font-bold py-1.5 ${av.saldoAcumuladoMin < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{formatarSaldoHoras(av.saldoAcumuladoMin)}</p>
            </div>
          </div>

          {av.saldoAcumuladoMin <= 0 ? (
            <p className="text-slate-600">O banco está {av.saldoAcumuladoMin < 0 ? 'negativo' : 'zerado'}: as horas extras do mês compensam o que o funcionário deve. Não há hora extra a pagar.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div><label className="block font-semibold text-slate-700 mb-1">Pagar a 50% (h)</label><input disabled={!isAdmin || decidido} type="number" step="0.01" min="0" value={pagar50} onChange={(e) => setPagar50(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div><label className="block font-semibold text-slate-700 mb-1">Pagar a 100% (h)</label><input disabled={!isAdmin || decidido} type="number" step="0.01" min="0" value={pagar100} onChange={(e) => setPagar100(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div><label className="block font-semibold text-slate-700 mb-1">Divisor da hora (h/mês)</label><input disabled={!isAdmin || decidido} type="number" value={divisor} onChange={(e) => setDivisor(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div><label className="block font-semibold text-slate-700 mb-1">Pagar na folha de</label><input disabled={!isAdmin || decidido} type="text" value={competenciaPag} onChange={(e) => setCompetenciaPag(e.target.value)} placeholder="MM/AAAA" className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div><label className="block font-semibold text-slate-700 mb-1">Conta de pagamento</label><select disabled={!isAdmin || decidido} value={contaId} onChange={(e) => setContaId(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white">{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
            </div>
          )}
          {horasSem && horasEspelho && horasSem !== horasEspelho && (
            <p className="text-amber-800">O cadastro do funcionário diz {horasSem}h semanais, mas o espelho espera {horasEspelho}h por semana (sem sábado). Isso muda o valor da hora (divisor {divisorMensalPorJornadaSemanal(horasSem)} ou {divisorMensalPorJornadaSemanal(horasEspelho)}). Confirme com a contabilidade.</p>
          )}
          {av.saldoAcumuladoMin > 0 && <p className="text-slate-600">Valor da hora normal: {formatarMoeda(valorHora)} • valor a pagar: <strong>{formatarMoeda(av.valorTotal)}</strong> • banco depois da decisão: <strong>{formatarSaldoHoras(av.saldoFinalMin)}</strong></p>}
          <textarea disabled={!isAdmin || decidido} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observações da decisão (opcional)" className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" rows={2} />
          {av.erro && !decidido && <p className="text-red-600">{av.erro}</p>}
          {msg && <p className={msg.ok ? 'text-emerald-700' : 'text-red-600'}>{msg.texto}</p>}
          {decidido && <p className="text-emerald-700 font-semibold">Decidido por {periodo.decisao!.decidido_por || '-'} em {formatarDataBR(periodo.decisao!.decidido_em.slice(0, 10))}: {periodo.decisao!.valor_total > 0 ? `${formatarMoeda(periodo.decisao!.valor_total)} em hora extra (pendente na folha)` : 'horas mantidas no banco'}. Banco final {formatarSaldoHoras(periodo.decisao!.saldo_final_min)}.</p>}
          {isAdmin && (
            <div className="flex justify-end gap-2">
              {decidido ? (
                <button type="button" onClick={() => { const r = dbService.desfazerDecisaoBancoHoras(funcId, periodoId); setMsg({ ok: r.sucesso, texto: r.mensagem }); }} className="px-4 py-2 font-semibold text-red-700 hover:bg-red-50 rounded-xl border border-red-200">Desfazer decisão</button>
              ) : (
                <button type="button" disabled={!!av.erro} onClick={registrar} className="px-4 py-2 font-semibold text-white bg-[#003064] rounded-xl border-b-2 border-[#FCBC00] disabled:opacity-50">
                  {horasParaMin(pagar50) + horasParaMin(pagar100) > 0 ? 'Registrar e enviar hora extra para a folha' : 'Registrar: manter no banco de horas'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
