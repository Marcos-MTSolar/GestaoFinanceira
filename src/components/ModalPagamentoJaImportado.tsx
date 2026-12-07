import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { dbService } from '../services/storage';
import { formatarDataBR, formatarMoeda } from '../utils/formatters';
import type { CorrespondenciaImportada } from '../utils/pagamentoImportado';

/** Um pagamento que o usuário está lançando e que talvez já esteja no extrato importado. */
export interface ItemConferencia {
  chave: string;
  titulo: string;
  valor: number;
  data: string;
  correspondencias: CorrespondenciaImportada[];
}

/** Para cada item: o id do lançamento do extrato a ligar, ou null para registrar como pagamento novo. */
export type DecisoesConferencia = Record<string, string | null>;

interface Props {
  itens: ItemConferencia[];
  onConfirmar: (decisoes: DecisoesConferencia) => void;
  onCancelar: () => void;
  /** Para operações que não têm como ligar ao extrato (ex.: transferência entre contas): só avisa. */
  apenasAviso?: boolean;
}

const NOVO = '__novo__';

export const ModalPagamentoJaImportado: React.FC<Props> = ({ itens, onConfirmar, onCancelar, apenasAviso = false }) => {
  const contas = dbService.getContas();
  const nomeConta = (id: string) => contas.find((c) => c.id === id)?.nome ?? 'conta';

  // Já vem marcado só quando o extrato bate bem (mesma conta e poucos dias); senão a pessoa escolhe.
  const [escolhas, setEscolhas] = useState<Record<string, string | undefined>>(() =>
    Object.fromEntries(itens.map((i) => [i.chave, i.correspondencias[0]?.forte ? i.correspondencias[0].lancamento.id : undefined]))
  );
  const faltaEscolher = !apenasAviso && itens.some((i) => !escolhas[i.chave]);
  // O mesmo lançamento do extrato não pode ser ligado a dois pagamentos
  const escolhidos = Object.values(escolhas).filter((e): e is string => !!e && e !== NOVO);
  const repetido = !apenasAviso && new Set(escolhidos).size !== escolhidos.length;

  const confirmar = () => {
    const decisoes: DecisoesConferencia = {};
    for (const i of itens) {
      const e = escolhas[i.chave];
      decisoes[i.chave] = !e || e === NOVO ? null : e;
    }
    onConfirmar(decisoes);
  };

  return (
    <Modal
      isOpen
      onClose={onCancelar}
      title="Este pagamento já aparece no extrato do banco"
      subtitle="Registrar de novo faria o valor sair duas vezes e o saldo deixaria de bater com o banco."
      maxWidth="xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <p>
            {apenasAviso
              ? 'Achei no extrato importado lançamentos com o mesmo valor e data próxima. Confira antes de registrar.'
              : 'Ligar ao extrato usa o lançamento do banco e não cria pagamento novo: a descrição, a categoria e o projeto que você informou ficam, e a data, a conta e o valor passam a ser os do banco.'}
          </p>
        </div>

        {itens.map((item) => (
          <fieldset key={item.chave} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-[11px] font-bold text-[#003064]">
              {item.titulo} • {formatarMoeda(item.valor)} • {formatarDataBR(item.data)}
            </legend>

            {item.correspondencias.slice(0, 4).map((c) => (
              <label key={c.lancamento.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2 hover:bg-slate-50">
                {!apenasAviso && (
                  <input
                    type="radio"
                    name={item.chave}
                    checked={escolhas[item.chave] === c.lancamento.id}
                    onChange={() => setEscolhas({ ...escolhas, [item.chave]: c.lancamento.id })}
                    className="mt-0.5"
                  />
                )}
                <span>
                  <strong className="block text-slate-800">
                    {apenasAviso ? '' : 'Ligar ao extrato: '}
                    {formatarDataBR(c.lancamento.data_pagamento || c.lancamento.data_vencimento)} • {c.lancamento.descricao} • {formatarMoeda(c.lancamento.valor)} • {nomeConta(c.lancamento.conta_id)}
                  </strong>
                  <span className="text-slate-500">
                    {c.motivos.join(', ')}
                    {c.forte ? ' (recomendado)' : ''}
                  </span>
                </span>
              </label>
            ))}

            {!apenasAviso && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2 hover:bg-slate-50">
                <input
                  type="radio"
                  name={item.chave}
                  checked={escolhas[item.chave] === NOVO}
                  onChange={() => setEscolhas({ ...escolhas, [item.chave]: NOVO })}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-slate-800">É outro pagamento: registrar mesmo assim</strong>
                  <span className="text-slate-500">Use só se o valor parecido for outra conta, outro dia ou outra pessoa.</span>
                </span>
              </label>
            )}
          </fieldset>
        ))}

        {repetido && (
          <p className="text-[11px] font-semibold text-red-600">O mesmo lançamento do extrato foi escolhido para dois pagamentos. Escolha um diferente para cada um.</p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancelar} className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={faltaEscolher || repetido}
            className="rounded-xl bg-[#003064] px-4 py-2 font-semibold text-white hover:bg-[#002347] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {apenasAviso ? 'Registrar mesmo assim' : 'Confirmar'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
