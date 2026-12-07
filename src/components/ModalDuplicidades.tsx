import React from 'react';
import { Modal } from './Modal';
import { dbService } from '../services/storage';
import { formatarDataBR, formatarMoeda } from '../utils/formatters';
import type { DuplicidadeProvavel } from '../utils/pagamentoImportado';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  duplicidades: DuplicidadeProvavel[];
}

/** Pagamentos que já estão registrados duas vezes: um lançado no app e o mesmo vindo do extrato do banco (Parte 42). */
export const ModalDuplicidades: React.FC<Props> = ({ isOpen, onClose, duplicidades }) => {
  const contas = dbService.getContas();
  const nomeConta = (id: string) => contas.find((c) => c.id === id)?.nome ?? 'conta';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pagamentos registrados duas vezes"
      subtitle="Mesmo valor, mesma conta e até 20 dias de diferença entre o que foi lançado no app e o que veio do extrato."
      maxWidth="2xl"
    >
      <div className="space-y-3 text-xs">
        {duplicidades.length === 0 ? (
          <p className="text-slate-600">Nenhuma duplicidade encontrada.</p>
        ) : (
          <>
            <p className="text-slate-600">
              “Juntar” mantém a descrição, a categoria e o projeto do lançamento do app, usa a data, a conta e o valor do banco e apaga a cópia
              do extrato. Se for outro pagamento de mesmo valor, deixe como está.
            </p>
            {duplicidades.map(({ pagamentoApp: p, importado: c }) => (
              <div key={p.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div>
                  <span className="font-bold text-[#003064]">No app: </span>
                  {formatarDataBR(p.data_pagamento || p.data_vencimento)} • {p.descricao} • {formatarMoeda(p.valor)} • {nomeConta(p.conta_id)}
                </div>
                <div>
                  <span className="font-bold text-[#003064]">No extrato: </span>
                  {formatarDataBR(c.lancamento.data_pagamento || c.lancamento.data_vencimento)} • {c.lancamento.descricao} • {formatarMoeda(c.lancamento.valor)} • {nomeConta(c.lancamento.conta_id)}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => dbService.vincularPagamentoAoImportado(p.id, c.lancamento.id)}
                    className="rounded-xl bg-[#003064] px-3 py-1.5 font-semibold text-white hover:bg-[#002347]"
                  >
                    Juntar
                  </button>
                </div>
              </div>
            ))}
          </>
        )}
        <div className="flex justify-end pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">
            Fechar
          </button>
        </div>
      </div>
    </Modal>
  );
};
