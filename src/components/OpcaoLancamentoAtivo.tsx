import React from 'react';
import type { ContaBancaria, FormaPagamento } from '../types';
import type { CandidatoVinculo } from '../utils/ativos';

export type ModoLancamento = 'nenhum' | 'criar' | 'vincular';

export interface EscolhaLancamento {
  modo: ModoLancamento;
  contaId: string;
  forma: FormaPagamento;
  vinculoId: string;
}

interface Props {
  titulo: string;
  valor: EscolhaLancamento;
  onChange: (v: EscolhaLancamento) => void;
  contas: ContaBancaria[];
  candidatos: CandidatoVinculo[];
  formatarValor: (n: number) => string;
}

/** Escolha de como o valor entra no caixa: criar o lançamento, ligar a um que já existe ou deixar sem lançamento. */
export const OpcaoLancamentoAtivo: React.FC<Props> = ({ titulo, valor, onChange, contas, candidatos, formatarValor }) => (
  <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
    <legend className="px-1 text-xs font-semibold text-slate-600">{titulo}</legend>
    <label className="flex items-center gap-2">
      <input type="radio" checked={valor.modo === 'criar'} onChange={() => onChange({ ...valor, modo: 'criar' })} /> Criar o lançamento pago agora
    </label>
    {valor.modo === 'criar' && (
      <div className="grid grid-cols-2 gap-2 pl-6">
        <select value={valor.contaId} onChange={(e) => onChange({ ...valor, contaId: e.target.value })} className="rounded border border-slate-300 px-2 py-1.5">
          <option value="">Conta…</option>
          {contas.filter((c) => c.ativa).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select value={valor.forma} onChange={(e) => onChange({ ...valor, forma: e.target.value as FormaPagamento })} className="rounded border border-slate-300 px-2 py-1.5">
          <option value="PIX">Pix</option>
          <option value="boleto">Boleto</option>
          <option value="transferencia">Transferência</option>
          <option value="cartao">Cartão</option>
          <option value="dinheiro">Dinheiro</option>
        </select>
      </div>
    )}
    <label className="flex items-center gap-2">
      <input type="radio" checked={valor.modo === 'vincular'} onChange={() => onChange({ ...valor, modo: 'vincular' })} /> Ligar a um lançamento que já existe (mesmo valor, datas próximas)
    </label>
    {valor.modo === 'vincular' && (
      <div className="pl-6">
        {candidatos.length === 0 ? (
          <p className="text-xs text-amber-700">Nenhum lançamento pago com esse valor e data próxima. Confira o valor e a data, ou escolha outra opção.</p>
        ) : (
          <select value={valor.vinculoId} onChange={(e) => onChange({ ...valor, vinculoId: e.target.value })} className="w-full rounded border border-slate-300 px-2 py-1.5">
            <option value="">Escolha…</option>
            {candidatos.map((c) => (
              <option key={c.lancamento.id} value={c.lancamento.id}>
                {(c.lancamento.data_pagamento || c.lancamento.data_vencimento).split('-').reverse().join('/')} • {c.lancamento.descricao} • {formatarValor(c.lancamento.valor)}
              </option>
            ))}
          </select>
        )}
      </div>
    )}
    <label className="flex items-center gap-2">
      <input type="radio" checked={valor.modo === 'nenhum'} onChange={() => onChange({ ...valor, modo: 'nenhum' })} /> Não lançar agora (ex.: compra antiga, financiada ou ainda sem extrato)
    </label>
  </fieldset>
);
