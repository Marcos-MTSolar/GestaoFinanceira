import React, { useMemo, useState } from 'react';
import { Target } from 'lucide-react';
import { dbService } from '../services/storage';
import { analisarProjeto, resumirCarteira } from '../utils/projetosMargem';
import type { Projeto } from '../types';

interface Props {
  projetos: Projeto[];
  isAdmin: boolean;
  formatarValor: (n: number) => string;
}

/** Visão da carteira: margem média, projetos abaixo da meta e quanto é preciso vender por mês (Parte 38). */
export const CarteiraProjetos: React.FC<Props> = ({ projetos, isAdmin, formatarValor }) => {
  const params = dbService.getParametrosMargem();
  const custoFixo = dbService.getCustoFixoMensalTotal();
  const lancamentos = dbService.getLancamentos();
  const [editandoMeta, setEditandoMeta] = useState(false);
  const [meta, setMeta] = useState(String(params.margemMinima));
  const cart = useMemo(
    () => resumirCarteira(projetos.map((p) => ({ projeto: p, analise: analisarProjeto(p, lancamentos, params) })), custoFixo),
    [projetos, lancamentos, params.aliquotaImposto, params.margemMinima, custoFixo]
  );

  if (cart.projetosAnalisados === 0) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <p className="font-semibold">Margem dos projetos ainda não calculada</p>
        <p>Abra um projeto, clique em Editar e informe a modalidade, quem executa e os custos previstos (kit, material, mão de obra, deslocamento). {cart.semCustos > 0 ? `${cart.semCustos} projeto(s) estão sem custos previstos.` : ''}</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-serif text-lg font-bold text-[#003064]"><Target className="w-5 h-5" /> Os projetos estão dando lucro?</h3>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          Meta de margem:
          {editandoMeta ? (
            <>
              <input value={meta} onChange={(e) => setMeta(e.target.value)} inputMode="decimal" className="w-16 rounded border border-slate-300 px-2 py-1" />%
              <button onClick={() => { if (dbService.setMargemMinimaProjetos(Number(meta.replace(',', '.')))) setEditandoMeta(false); }} className="font-semibold text-sky-700">salvar</button>
            </>
          ) : (
            <>
              <strong>{params.margemMinima}%</strong>
              {isAdmin && <button onClick={() => setEditandoMeta(true)} className="text-sky-700 underline">alterar</button>}
            </>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-4 text-xs lg:grid-cols-4">
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Margem média (com equipe)</span>
          <p className={`font-num text-xl font-bold ${cart.margemMedia >= params.margemMinima ? 'text-emerald-700' : cart.margemMedia >= 0 ? 'text-amber-700' : 'text-red-600'}`}>{cart.margemMedia}%</p>
          <span className="text-slate-500">lucro estimado {formatarValor(cart.lucroTotal)} em {cart.projetosAnalisados} projeto(s)</span>
        </div>
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Abaixo da meta / prejuízo</span>
          <p className="font-num text-xl font-bold text-[#003064]">{cart.abaixoDaMeta} / {cart.emPrejuizo}</p>
          <span className="text-slate-500">{cart.semCustos > 0 ? `${cart.semCustos} sem custos previstos` : 'todos com custos previstos'}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Custos fixos por mês</span>
          <p className="font-num text-xl font-bold text-red-600">{formatarValor(custoFixo)}</p>
          <span className="text-slate-500">margem que sobra para pagá-los: {cart.margemDeContribuicao}%</span>
        </div>
        <div>
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Para empatar no mês</span>
          <p className="font-num text-xl font-bold text-[#003064]">{cart.faturamentoEquilibrioMensal > 0 ? formatarValor(cart.faturamentoEquilibrioMensal) : '—'}</p>
          <span className="text-slate-500">{cart.projetosPorMesEquilibrio > 0 ? `cerca de ${cart.projetosPorMesEquilibrio.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} projeto(s) de ${formatarValor(cart.ticketMedio)}` : 'sem margem positiva para pagar os custos fixos'}</span>
        </div>
      </div>
    </div>
  );
};
