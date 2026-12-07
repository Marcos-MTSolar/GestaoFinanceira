import React, { useState } from 'react';
import { CreditCard, Plus, Trash2 } from 'lucide-react';
import type { ContaBancaria, Maquineta } from '../types';

interface Props {
  maquinetas: Maquineta[];
  contas: ContaBancaria[];
  onChange: (lista: Maquineta[]) => void;
  somenteLeitura?: boolean;
}

/** Cadastro das maquinetas e do banco onde cada uma credita (Parte 30). */
export const MaquinetasConfig: React.FC<Props> = ({ maquinetas, contas, onChange, somenteLeitura }) => {
  const [nome, setNome] = useState('');
  const [operadora, setOperadora] = useState('');
  const [contaId, setContaId] = useState(contas[0]?.id || '');
  const [taxa, setTaxa] = useState('');
  const [erro, setErro] = useState('');

  const adicionar = () => {
    if (!nome.trim()) return setErro('Informe o nome da maquineta.');
    if (!contaId) return setErro('Escolha a conta bancária onde esta maquineta credita.');
    const t = Number(taxa) || 0;
    if (t < 0 || t > 100) return setErro('A taxa deve ficar entre 0 e 100%.');
    onChange([...maquinetas, { id: 'maq-' + Date.now(), nome: nome.trim(), operadora: operadora.trim() || undefined, conta_id: contaId, taxa_percentual: t, ativa: true }]);
    setNome(''); setOperadora(''); setTaxa(''); setErro('');
  };

  const nomeConta = (id: string) => contas.find((c) => c.id === id)?.nome || '(conta removida)';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
      <div className="pb-3 border-b border-slate-100">
        <h3 className="font-serif text-lg font-bold text-[#003064] flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-[#FCBC00]" />
          Maquinetas e banco de cada uma
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Cadastre cada maquineta com a conta bancária onde ela credita. O faturamento informado em Lançamentos vira uma receita
          pendente nessa conta, para conciliar com a linha do extrato quando o dinheiro cair.
        </p>
      </div>

      {maquinetas.length === 0 ? (
        <p className="text-xs text-slate-400">Nenhuma maquineta cadastrada.</p>
      ) : (
        <div className="space-y-1.5">
          {maquinetas.map((m) => (
            <div key={m.id} className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <span>
                <strong>{m.nome}</strong>{m.operadora ? ` (${m.operadora})` : ''} → {nomeConta(m.conta_id)} • taxa {m.taxa_percentual ?? 0}%
                {!m.ativa && <em className="text-slate-400"> • inativa</em>}
              </span>
              {!somenteLeitura && (
                <span className="flex items-center gap-3">
                  <button type="button" className="text-[10px] underline text-slate-500" onClick={() => onChange(maquinetas.map((x) => (x.id === m.id ? { ...x, ativa: !x.ativa } : x)))}>
                    {m.ativa ? 'Desativar' : 'Ativar'}
                  </button>
                  <button type="button" className="text-slate-400 hover:text-red-600" title="Remover" onClick={() => onChange(maquinetas.filter((x) => x.id !== m.id))}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {!somenteLeitura && (
        <div className="flex flex-wrap gap-2 items-end text-xs">
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome (ex.: Point Mercado Pago)" className="flex-1 min-w-[170px] px-3 py-1.5 border border-slate-300 rounded-xl" />
          <input type="text" value={operadora} onChange={(e) => setOperadora(e.target.value)} placeholder="Operadora" className="w-32 px-3 py-1.5 border border-slate-300 rounded-xl" />
          <select value={contaId} onChange={(e) => setContaId(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-xl bg-white">
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <input type="number" step="0.01" min="0" value={taxa} onChange={(e) => setTaxa(e.target.value)} placeholder="Taxa %" className="w-20 px-3 py-1.5 border border-slate-300 rounded-xl" />
          <button type="button" onClick={adicionar} className="flex items-center gap-1 bg-[#003064] text-white px-3 py-1.5 rounded-xl font-semibold">
            <Plus className="w-3.5 h-3.5 text-[#FCBC00]" /> Adicionar
          </button>
        </div>
      )}
      {erro && <p className="text-[11px] text-red-600">{erro}</p>}
    </div>
  );
};
