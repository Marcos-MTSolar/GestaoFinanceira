import React from 'react';
import { AlertTriangle, Info, XCircle } from 'lucide-react';
import type { Lancamento, Projeto } from '../types';
import { analisarProjeto, diagnosticarProjeto, ROTULO_MODALIDADE, ROTULO_EXECUCAO, ROTULO_CATEGORIA_CUSTO, type ParametrosMargem } from '../utils/projetosMargem';

interface Props {
  projeto: Projeto;
  lancamentos: Lancamento[];
  params: ParametrosMargem;
  formatarValor: (n: number) => string;
}

const COR_SITUACAO = {
  ok: 'text-emerald-700',
  abaixo_da_meta: 'text-amber-700',
  prejuizo: 'text-red-600',
  sem_custos: 'text-slate-500',
} as const;

/** Margem estimada, preço mínimo e pendências de um projeto (Parte 38). */
export const AnaliseMargemProjeto: React.FC<Props> = ({ projeto, lancamentos, params, formatarValor }) => {
  const a = analisarProjeto(projeto, lancamentos, params);
  const diag = diagnosticarProjeto(projeto, a, params);
  const custos = projeto.custos_previstos ?? [];
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      <div className="p-5 border-b border-slate-100">
        <h3 className="font-serif text-lg font-bold text-[#003064]">Margem e preço do projeto</h3>
        <p className="text-xs text-slate-500">
          {projeto.modalidade ? ROTULO_MODALIDADE[projeto.modalidade] : 'Modalidade não informada'}
          {projeto.execucao ? ` • ${ROTULO_EXECUCAO[projeto.execucao]}` : ''} • imposto estimado {params.aliquotaImposto}% • meta de margem {params.margemMinima}%
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 p-5 text-xs">
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Receita da empresa</span>
          <p className="font-num text-lg font-bold text-[#003064]">{formatarValor(a.receita)}</p>
          {projeto.modalidade === 'financiado' && <span className="text-slate-500">só o serviço (contrato total {formatarValor(projeto.valor_contratado)})</span>}
        </div>
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Custo estimado</span>
          <p className="font-num text-lg font-bold text-red-600">{formatarValor(a.custoTotalEstimado)}</p>
          <span className="text-slate-500">imposto {formatarValor(a.impostoEstimado)} à parte</span>
        </div>
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Lucro estimado</span>
          <p className={`font-num text-lg font-bold ${COR_SITUACAO[a.situacao]}`}>{a.situacao === 'sem_custos' ? '—' : formatarValor(a.lucroEstimado)}</p>
          <span className={COR_SITUACAO[a.situacao]}>{a.situacao === 'sem_custos' ? 'cadastre os custos' : `margem ${a.margemEstimada}%`}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Preço mínimo para a meta</span>
          <p className="font-num text-lg font-bold text-[#003064]">{a.situacao === 'sem_custos' ? '—' : formatarValor(a.precoMinimo)}</p>
          {a.situacao !== 'sem_custos' && (
            <span className={a.folgaSobreMinimo >= 0 ? 'text-emerald-700' : 'text-red-600'}>
              {a.folgaSobreMinimo >= 0 ? `folga de ${formatarValor(a.folgaSobreMinimo)}` : `faltam ${formatarValor(-a.folgaSobreMinimo)}`} • sem lucro: {formatarValor(a.precoEquilibrio)}
            </span>
          )}
        </div>
      </div>

      {custos.length > 0 && (
        <div className="px-5 pb-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200"><th className="py-1.5">Custo previsto</th><th className="py-1.5">Detalhe</th><th className="py-1.5 text-right">Valor</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {custos.map((c) => (
                <tr key={c.id} className={projeto.modalidade === 'financiado' && c.categoria === 'kit' ? 'opacity-50' : ''}>
                  <td className="py-1.5">{ROTULO_CATEGORIA_CUSTO[c.categoria]}</td>
                  <td className="py-1.5 text-slate-500">{[c.terceiro_nome, c.descricao].filter(Boolean).join(' • ') || '—'}</td>
                  <td className="py-1.5 text-right font-num">{formatarValor(c.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-slate-500">
            Lançado até agora no projeto: {formatarValor(a.custoLancado)}
            {a.faltaLancar > 0 ? ` • falta lançar ${formatarValor(a.faltaLancar)}` : ''}. Sem a equipe própria a margem seria {a.margemAntesDaEquipe}%.
          </p>
        </div>
      )}

      {diag.length > 0 && (
        <ul className="border-t border-slate-100 p-5 space-y-1.5 text-xs">
          {diag.map((d, i) => (
            <li key={i} className={`flex gap-2 ${d.nivel === 'erro' ? 'text-red-700' : d.nivel === 'aviso' ? 'text-amber-800' : 'text-slate-600'}`}>
              {d.nivel === 'erro' ? <XCircle className="w-4 h-4 shrink-0" /> : d.nivel === 'aviso' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Info className="w-4 h-4 shrink-0" />}
              <span>{d.texto}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
