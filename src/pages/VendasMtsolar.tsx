import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { dbService } from '../services/storage';
import { formatarMoeda, formatarDataBR } from '../utils/formatters';
import { obterHojeISO } from '../utils/formatters';
import {
  VendaMtsolar, assinarVendas, confirmarVenda, confirmarCancelamento, marcarComoIgnorada, criarVendaDeTeste,
  descreverPagamento, valorAReceber,
} from '../services/vendasMtsolar';
import { Inbox, CheckCircle2, XCircle, FlaskConical, AlertTriangle } from 'lucide-react';

const ROTULO_STATUS = { pendente: 'Aguardando confirmação', confirmada: 'Confirmada', ignorada: 'Ignorada' } as const;

export const VendasMtsolar: React.FC = () => {
  const { isAdmin, usuario } = useAuth();
  const [vendas, setVendas] = useState<VendaMtsolar[]>([]);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<'pendente' | 'todas'>('pendente');
  const contas = dbService.getContasBancarias();
  const [contaId, setContaId] = useState<string>(() => contas[0]?.id || '');

  useEffect(() => assinarVendas(setVendas, () => setErro('Não foi possível ler as vendas. Verifique se as regras do Firestore foram publicadas.')), []);

  const email = usuario?.email || '';
  const lista = vendas.filter((v) => filtro === 'todas' || v.status_caixa === 'pendente');

  const executar = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setOcupado(id); setMsg(null);
    try { const r = await fn(); setMsg(typeof r === 'object' && r && 'texto' in (r as any) ? (r as any) : { tipo: 'ok', texto: ok }); }
    catch (e: any) { setMsg({ tipo: 'erro', texto: e?.message || 'Não foi possível concluir.' }); }
    finally { setOcupado(null); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[#003064]">
          <Inbox className="w-6 h-6" />
          <div>
            <h2 className="text-lg font-bold leading-tight">Vendas do MTSolar</h2>
            <p className="text-xs text-slate-500">Vendas aprovadas no app de gestão chegam aqui. Nada entra no financeiro sem a sua confirmação.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as any)} className="text-sm border border-slate-200 rounded-lg px-2 py-1.5">
            <option value="pendente">Só pendentes</option>
            <option value="todas">Todas</option>
          </select>
          {isAdmin && (
            <button
              type="button"
              onClick={() => executar('teste', criarVendaDeTeste, 'Venda de teste criada.')}
              className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
            >
              <FlaskConical className="w-4 h-4" /> Criar venda de teste
            </button>
          )}
        </div>
      </div>

      {erro && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm flex gap-2"><AlertTriangle className="w-4 h-4 mt-0.5" />{erro}</div>}
      {msg && <div className={`p-3 rounded-lg text-sm ${msg.tipo === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.texto}</div>}

      {!erro && lista.length === 0 && (
        <div className="p-8 text-center text-slate-500 bg-white rounded-xl border border-slate-200">
          Nenhuma venda {filtro === 'pendente' ? 'pendente' : 'recebida'} ainda.
        </div>
      )}

      <div className="space-y-3">
        {lista.map((v) => (
          <div key={v.id} className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-bold text-slate-800">
                  {v.cliente?.nome || 'Cliente'}
                  {v.teste && <span className="ml-2 text-[10px] font-bold uppercase bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">teste</span>}
                  {v.tipo === 'venda_cancelada' && <span className="ml-2 text-[10px] font-bold uppercase bg-red-100 text-red-700 px-1.5 py-0.5 rounded">cancelamento</span>}
                </p>
                <p className="text-xs text-slate-500">
                  {v.cliente?.cpf_cnpj ? `CPF/CNPJ ${v.cliente.cpf_cnpj} · ` : ''}Vendedor: {v.vendedor?.nome || '—'} · Recebida em {formatarDataBR((v.criado_em || '').slice(0, 10))}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-[#003064]">{formatarMoeda(Number(v.valor_total) || 0)}</p>
                <p className="text-xs text-slate-500">{ROTULO_STATUS[v.status_caixa]}</p>
              </div>
            </div>
            <div className="mt-3 text-sm text-slate-600 space-y-0.5">
              <p>Pagamento: {descreverPagamento(v)}</p>
              {v.tipo === 'venda_aprovada' && v.forma_pagamento === 'cartao' && !(valorAReceber(v) > 0) && (
                <p className="text-xs font-semibold text-amber-700">Atenção: valor total zerado nesta venda de cartão. Peça ao vendedor para corrigir no MTSolar antes de confirmar.</p>
              )}
              {v.forma_pagamento === 'financiamento' && (
                <p>
                  Valor total da venda (informativo): {formatarMoeda(Number(v.valor_total) || 0)} · <b>A receber (NF de serviço): {valorAReceber(v) > 0 ? formatarMoeda(valorAReceber(v)) : 'não informado'}</b>
                </p>
              )}
              {v.comissao && (Number(v.comissao.valor_vendedor) > 0 || Number(v.comissao.valor_amigo) > 0) && (
                <p>Comissão: {formatarMoeda((Number(v.comissao.valor_vendedor) || 0) + (Number(v.comissao.valor_amigo) || 0))}{Number(v.comissao.valor_amigo) > 0 ? ` (inclui ${formatarMoeda(Number(v.comissao.valor_amigo))} de repasse ao amigo)` : ''}</p>
              )}
              {v.avisos_cancelamento?.map((a, i) => <p key={i} className="text-amber-700 font-semibold">{a}</p>)}
              {v.kit_fornecedor && <p>Fornecedor do kit: {v.kit_fornecedor}</p>}
              {v.nf_solicitada != null && <p>Nota fiscal: {v.nf_solicitada ? 'solicitada' : 'não solicitada'}</p>}
              {v.indicacao?.ativa && <p>Venda por indicação{v.indicacao.nome_amigo ? ` de ${v.indicacao.nome_amigo}` : ''}</p>}
            </div>
            {v.status_caixa === 'pendente' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {v.tipo === 'venda_aprovada' ? (
                  <>
                    <select value={contaId} onChange={(e) => setContaId(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-2 py-1.5" aria-label="Conta que vai receber">
                      {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                    <button
                      type="button" disabled={!isAdmin || ocupado === v.id || !contaId || ((v.forma_pagamento === 'financiamento' || v.forma_pagamento === 'cartao') && !(valorAReceber(v) > 0))}
                      onClick={() => executar(v.id, async () => {
                        const r = await confirmarVenda(v, email, obterHojeISO(), contaId);
                        return { tipo: 'ok', texto: `Venda confirmada: projeto, cliente e ${r.lancamentos} lançamento(s) pendente(s) criados. Confira datas e valores em Contas a Receber.` };
                      }, 'Venda confirmada.')}
                      className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-[#003064] text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Confirmar e lançar
                    </button>
                  </>
                ) : (
                  <button
                    type="button" disabled={!isAdmin || ocupado === v.id}
                    onClick={() => executar(v.id, async () => {
                      const r = await confirmarCancelamento(v, email);
                      return { tipo: r.avisos.length ? 'erro' : 'ok', texto: `Cancelamento tratado: ${r.cancelados.length} lançamento(s) pendente(s) cancelado(s).${r.avisos.length ? ' ' + r.avisos.join(' ') : ''}` };
                    }, 'Cancelamento tratado.')}
                    className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-red-700 text-white disabled:opacity-50"
                  >
                    <XCircle className="w-4 h-4" /> Cancelar lançamentos da venda
                  </button>
                )}
                <button
                  type="button" disabled={!isAdmin || ocupado === v.id}
                  onClick={() => executar(v.id, () => marcarComoIgnorada(v, email), 'Venda marcada como ignorada.')}
                  className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" /> Ignorar
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
