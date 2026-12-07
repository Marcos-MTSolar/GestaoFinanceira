import React, { useMemo, useState } from 'react';
import { CalendarDays, Plus, Trash2 } from 'lucide-react';
import { feriadosNacionais, diasDeTrabalhoDoMes, type FeriadoCalendario } from '../utils/folha/diasUteis';
import { formatarDataBR, formatarMoeda } from '../utils/formatters';
import { dbService } from '../services/storage';
import { contarDiasDoMes, valorHoraNormal, valorHoraExtra } from '../utils/folha/horasExtras';

interface Props {
  feriadosExtras: FeriadoCalendario[];
  onChange: (lista: FeriadoCalendario[]) => void;
  somenteLeitura?: boolean;
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** Calendário para RH/contabilidade: feriados nacionais fixos + municipais/estaduais/facultativos cadastrados, com dias de trabalho por mês. */
export const CalendarioFeriados: React.FC<Props> = ({ feriadosExtras, onChange, somenteLeitura }) => {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [data, setData] = useState('');
  const [nome, setNome] = useState('');
  const [mesConf, setMesConf] = useState(new Date().getMonth() + 1);
  const [funcId, setFuncId] = useState('');
  const [abrangencia, setAbrangencia] = useState<FeriadoCalendario['abrangencia']>('municipal');

  const nacionais = useMemo(() => feriadosNacionais(ano), [ano]);
  const extrasDoAno = useMemo(
    () => feriadosExtras.filter((f) => f.data.startsWith(`${ano}-`)).sort((a, b) => a.data.localeCompare(b.data)),
    [feriadosExtras, ano]
  );
  const diasPorMes = useMemo(
    () => MESES.map((_, i) => diasDeTrabalhoDoMes(ano, i + 1, { feriadosExtras }).length),
    [ano, feriadosExtras]
  );

  const funcionarios = dbService.getFuncionarios().filter((f) => f.status === 'ativo' && f.tipo_contrato === 'CLT');
  const contagem = useMemo(() => contarDiasDoMes(ano, mesConf, feriadosExtras), [ano, mesConf, feriadosExtras]);
  const func = funcionarios.find((f) => f.id === funcId);
  const adicionaisFunc = func
    ? func.adicional_tipo === 'periculosidade' || func.adicional_tipo === 'insalubridade'
      ? (func.salario_base * (func.adicional_percentual || 0)) / 100
      : func.adicional_valor_fixo || 0
    : 0;
  const horaNormal = func ? valorHoraNormal(func.salario_base, adicionaisFunc) : 0;

  const adicionar = () => {
    if (!data || !nome.trim()) return;
    if (feriadosExtras.some((f) => f.data === data)) return;
    onChange([...feriadosExtras, { data, nome: nome.trim(), abrangencia }]);
    setData('');
    setNome('');
  };

  const rotulo = { nacional: 'Nacional', estadual: 'Estadual', municipal: 'Municipal', facultativo: 'Facultativo' } as const;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div>
          <h3 className="font-serif text-lg font-bold text-[#003064] flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#FCBC00]" />
            Feriados e dias de trabalho (RH e contabilidade)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Os feriados nacionais já vêm carregados. Cadastre os municipais, estaduais e pontos facultativos (ex.: Carnaval, Corpus Christi)
            para descontar do vale-transporte, da alimentação e para conferir horas extras e banco de horas.
          </p>
        </div>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))} className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-semibold">
          {[ano - 1, ano, ano + 1].filter((v, i, a) => a.indexOf(v) === i).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 text-center text-[11px]">
        {MESES.map((m, i) => (
          <div key={m} className="rounded-lg bg-slate-50 border border-slate-200 py-1.5">
            <div className="text-slate-500 font-semibold">{m}</div>
            <div className="font-bold text-[#003064]">{diasPorMes[i]}</div>
            <div className="text-[9px] text-slate-400">dias</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <th className="py-2 px-3">Data</th>
              <th className="py-2 px-3">Feriado</th>
              <th className="py-2 px-3">Tipo</th>
              <th className="py-2 px-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {nacionais.map((f) => (
              <tr key={f.data}>
                <td className="py-1.5 px-3 font-num">{formatarDataBR(f.data)}</td>
                <td className="py-1.5 px-3">{f.nome}</td>
                <td className="py-1.5 px-3 text-slate-500">{rotulo.nacional}</td>
                <td className="py-1.5 px-3" />
              </tr>
            ))}
            {extrasDoAno.map((f) => (
              <tr key={f.data} className="bg-amber-50/40">
                <td className="py-1.5 px-3 font-num">{formatarDataBR(f.data)}</td>
                <td className="py-1.5 px-3">{f.nome}</td>
                <td className="py-1.5 px-3 text-slate-600">{rotulo[f.abrangencia]}</td>
                <td className="py-1.5 px-3 text-right">
                  {!somenteLeitura && (
                    <button type="button" title="Remover" onClick={() => onChange(feriadosExtras.filter((x) => x.data !== f.data))} className="text-slate-400 hover:text-red-600">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!somenteLeitura && (
        <div className="flex flex-wrap gap-2 items-end text-xs">
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-xl" />
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome (ex.: Padroeira do município)" className="flex-1 min-w-[180px] px-3 py-1.5 border border-slate-300 rounded-xl" />
          <select value={abrangencia} onChange={(e) => setAbrangencia(e.target.value as FeriadoCalendario['abrangencia'])} className="px-3 py-1.5 border border-slate-300 rounded-xl bg-white">
            <option value="municipal">Municipal</option>
            <option value="estadual">Estadual</option>
            <option value="facultativo">Ponto facultativo</option>
          </select>
          <button type="button" onClick={adicionar} className="flex items-center gap-1 bg-[#003064] text-white px-3 py-1.5 rounded-xl font-semibold">
            <Plus className="w-3.5 h-3.5 text-[#FCBC00]" /> Adicionar
          </button>
        </div>
      )}
      <p className="text-[10px] text-slate-400">As alterações na lista são gravadas na hora.</p>

      <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
        <p className="font-semibold text-slate-700">Conferência de horas extras (RH e contabilidade)</p>
        <div className="flex flex-wrap gap-2">
          <select value={mesConf} onChange={(e) => setMesConf(Number(e.target.value))} className="px-3 py-1.5 border border-slate-300 rounded-xl bg-white">
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}/{ano}</option>)}
          </select>
          <select value={funcId} onChange={(e) => setFuncId(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-xl bg-white">
            <option value="">Funcionário CLT…</option>
            {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </div>
        <p className="text-slate-600">
          {contagem.util} dias úteis • {contagem.sabado} sábados • {contagem.domingo} domingos • {contagem.feriado} feriados
          {contagem.feriadosNoMes.length > 0 && ` (${contagem.feriadosNoMes.map((f) => `${formatarDataBR(f.data).slice(0, 5)} ${f.nome}`).join('; ')})`}
        </p>
        {func && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2"><div className="text-[10px] text-slate-500">Hora normal (220h)</div><strong>{formatarMoeda(horaNormal)}</strong></div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2"><div className="text-[10px] text-slate-500">Hora extra 50% (dia útil/sábado)</div><strong>{formatarMoeda(valorHoraExtra(horaNormal, 'util'))}</strong></div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2"><div className="text-[10px] text-slate-500">Hora extra 100% (domingo/feriado)</div><strong>{formatarMoeda(valorHoraExtra(horaNormal, 'feriado'))}</strong></div>
          </div>
        )}
        <p className="text-[10px] text-slate-400">Base: salário + adicional (periculosidade integra a hora extra), jornada de 220h/mês. Convenção coletiva ou acordo de banco de horas pode mudar os percentuais: confirme com a contabilidade.</p>
      </div>
    </div>
  );
};
