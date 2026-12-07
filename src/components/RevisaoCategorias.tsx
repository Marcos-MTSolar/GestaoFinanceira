import React, { useEffect, useMemo, useState } from 'react';
import { Download, Undo2, Wand2 } from 'lucide-react';
import { dbService, subscribe } from '../services/storage';
import { usePrivacy } from '../context/PrivacyContext';
import { ehCategoriaGenerica, contarPorCategoria, lancamentosRevisados, montarCsvRevisao, ROTULO_ORIGEM_REVISAO } from '../utils/revisaoCategorias';
import type { Lancamento } from '../types';

interface Props {
  isAdmin: boolean;
}

const rotuloOrigem = (o: string) => (o in ROTULO_ORIGEM_REVISAO ? ROTULO_ORIGEM_REVISAO[o as keyof typeof ROTULO_ORIGEM_REVISAO] : 'escolha manual');
const dataBr = (s?: string | null) => (s ? s.split('-').reverse().join('/') : '—');

/** Reclassifica lançamentos em categorias genéricas ("não lembro"...) com sugestão e confirmação (Parte 39). */
export const RevisaoCategorias: React.FC<Props> = ({ isAdmin }) => {
  const { formatarValor } = usePrivacy();
  const [versao, setVersao] = useState(0);
  const [incluirOutras, setIncluirOutras] = useState(false);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [trabalhando, setTrabalhando] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [limite, setLimite] = useState(60);

  useEffect(() => {
    const atualizar = () => setVersao((v) => v + 1);
    const unsubs = ['lancamentos', 'categorias', 'contatos', 'regras_importacao', 'carregando'].map((e) => subscribe(e, atualizar));
    return () => unsubs.forEach((u) => u());
  }, []);

  const categorias = useMemo(() => dbService.getCategoriasUnicas(), [versao]);
  const resultado = useMemo(() => dbService.revisarCategoriasGenericas(incluirOutras), [versao, incluirOutras]);
  const resumo = useMemo(() => contarPorCategoria(resultado.genericos, dbService.getCategorias()), [resultado]);
  const revisados = useMemo(() => lancamentosRevisados(dbService.getLancamentos()), [versao]);

  // Sugestão inicial: alta confiança já vem marcada; média só sugerida.
  useEffect(() => {
    const e: Record<string, string> = {};
    const m: Record<string, boolean> = {};
    for (const s of resultado.sugestoes) {
      e[s.lancamento.id] = s.categoriaId;
      m[s.lancamento.id] = s.confianca === 'alta';
    }
    setEscolha(e);
    setMarcados(m);
  }, [resultado]);

  const origemPorId = useMemo(() => new Map(resultado.sugestoes.map((s) => [s.lancamento.id, s])), [resultado]);
  const nomeCat = (id?: string) => dbService.getCategorias().find((c) => c.id === id)?.nome ?? 'Sem categoria';
  const itensSelecionados = useMemo(
    () =>
      resultado.genericos
        .filter((l) => marcados[l.id] && escolha[l.id])
        .map((l) => ({ lancamento: l, categoriaId: escolha[l.id], origem: origemPorId.get(l.id)?.origem ?? 'manual' })),
    [resultado, marcados, escolha, origemPorId]
  );

  const baixarCsv = () => {
    const csv = montarCsvRevisao(
      itensSelecionados.map((i) => ({ lancamento: i.lancamento, categoriaAnterior: nomeCat(i.lancamento.categoria_id), categoriaNova: nomeCat(i.categoriaId), origem: rotuloOrigem(i.origem) }))
    );
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `revisao-categorias-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const aplicar = async () => {
    if (itensSelecionados.length === 0) return;
    if (!window.confirm(`Trocar a categoria de ${itensSelecionados.length} lançamento(s)? A categoria anterior fica guardada em cada um e você pode desfazer depois.`)) return;
    setTrabalhando(true);
    baixarCsv();
    const r = await dbService.aplicarRevisaoCategorias(itensSelecionados.map((i) => ({ lancamentoId: i.lancamento.id, categoriaId: i.categoriaId, origem: rotuloOrigem(i.origem) })));
    setTrabalhando(false);
    setMensagem(`${r.aplicados} lançamento(s) reclassificado(s)${r.falhas > 0 ? `, ${r.falhas} não foram gravados` : ''}. O arquivo com o antes e o depois foi baixado.`);
  };

  const linha = (l: Lancamento) => {
    const s = origemPorId.get(l.id);
    const opcoes = categorias.filter((c) => c.tipo === l.tipo && !ehCategoriaGenerica(c, true));
    return (
      <tr key={l.id} className="border-t border-slate-100 align-top">
        <td className="p-2">
          {isAdmin && <input type="checkbox" checked={!!marcados[l.id]} disabled={!escolha[l.id]} onChange={(e) => setMarcados({ ...marcados, [l.id]: e.target.checked })} />}
        </td>
        <td className="p-2 whitespace-nowrap">{dataBr(l.data_pagamento || l.data_vencimento)}</td>
        <td className="p-2">
          <p className="font-medium">{l.origem_importacao?.contraparte || l.descricao}</p>
          <p className="text-slate-500">{l.origem_importacao?.descricao_original || l.observacoes || ''}</p>
        </td>
        <td className={`p-2 text-right whitespace-nowrap ${l.tipo === 'receita' ? 'text-emerald-700' : 'text-red-600'}`}>{formatarValor(l.valor)}</td>
        <td className="p-2 text-slate-500">{nomeCat(l.categoria_id)}</td>
        <td className="p-2">
          <select
            disabled={!isAdmin}
            value={escolha[l.id] ?? ''}
            onChange={(e) => {
              setEscolha({ ...escolha, [l.id]: e.target.value });
              setMarcados({ ...marcados, [l.id]: !!e.target.value });
            }}
            className="w-full rounded border border-slate-300 px-1.5 py-1"
          >
            <option value="">Escolher…</option>
            {opcoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          {s && <p className="mt-0.5 text-[10px] text-slate-500">{ROTULO_ORIGEM_REVISAO[s.origem]}{s.evidencias ? ` (${s.evidencias} lançamentos)` : ''} • confiança {s.confianca}</p>}
        </td>
      </tr>
    );
  };

  const comSugestao = resultado.sugestoes.map((s) => s.lancamento);
  const cabecalho = (
    <thead className="bg-slate-50 text-left text-slate-600">
      <tr><th className="p-2 w-8" /><th className="p-2">Data</th><th className="p-2">Quem / o quê</th><th className="p-2 text-right">Valor</th><th className="p-2">Hoje</th><th className="p-2">Nova categoria</th></tr>
    </thead>
  );

  return (
    <div className="space-y-5 text-xs">
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
        <p className="text-sm font-semibold text-[#003064]">Lançamentos em categorias genéricas</p>
        <p className="text-slate-600">
          Procura em contraparte, descrição, mensagem, documento, contatos, regras de importação e no histórico de lançamentos já classificados. O que o app não consegue identificar fica para você escolher. Nada é trocado sem a sua confirmação.
        </p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={incluirOutras} onChange={(e) => setIncluirOutras(e.target.checked)} /> Incluir também "Outras despesas" e "Outras receitas"</label>
        {resumo.length === 0 ? (
          <p className="text-emerald-700 font-medium">Nenhum lançamento em categoria genérica.</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {resumo.map((r) => <li key={r.nome} className="rounded bg-slate-50 px-2 py-1">{r.nome}: <strong>{r.quantidade}</strong> lançamento(s), {formatarValor(r.valor)}</li>)}
          </ul>
        )}
        {resultado.genericos.length > 0 && (
          <p className="text-slate-700">
            <strong>{resultado.sugestoes.length}</strong> com sugestão ({resultado.sugestoes.filter((s) => s.confianca === 'alta').length} de confiança alta) e <strong>{resultado.semSugestao.length}</strong> sem sugestão (ficam manuais).
          </p>
        )}
        {mensagem && <p className="rounded bg-emerald-50 px-2 py-1 text-emerald-800">{mensagem}</p>}
      </div>

      {resultado.sugestoes.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3">
            <p className="font-semibold text-[#003064] flex items-center gap-2"><Wand2 className="w-4 h-4" /> Com sugestão</p>
            {isAdmin && (
              <div className="flex items-center gap-2">
                <button onClick={baixarCsv} disabled={itensSelecionados.length === 0} className="flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 disabled:opacity-40"><Download className="w-3.5 h-3.5" /> Baixar antes/depois</button>
                <button onClick={aplicar} disabled={itensSelecionados.length === 0 || trabalhando} className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40">
                  {trabalhando ? 'Gravando…' : `Aplicar ${itensSelecionados.length} selecionado(s)`}
                </button>
              </div>
            )}
          </div>
          <table className="w-full">{cabecalho}<tbody>{comSugestao.slice(0, limite).map(linha)}</tbody></table>
          {comSugestao.length > limite && <button onClick={() => setLimite(limite + 100)} className="m-3 text-sky-700 underline">Mostrar mais ({comSugestao.length - limite} restantes)</button>}
        </div>
      )}

      {resultado.semSugestao.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <p className="p-3 font-semibold text-[#003064]">Sem sugestão: escolha a categoria à mão</p>
          <table className="w-full">{cabecalho}<tbody>{resultado.semSugestao.slice(0, limite).map(linha)}</tbody></table>
          {resultado.semSugestao.length > limite && <button onClick={() => setLimite(limite + 100)} className="m-3 text-sky-700 underline">Mostrar mais ({resultado.semSugestao.length - limite} restantes)</button>}
          {isAdmin && itensSelecionados.some((i) => !origemPorId.has(i.lancamento.id)) && (
            <div className="p-3"><button onClick={aplicar} disabled={trabalhando} className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40">Aplicar {itensSelecionados.length} selecionado(s)</button></div>
          )}
        </div>
      )}

      {revisados.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="mb-2 font-semibold text-[#003064]">Já revisados ({revisados.length}) — dá para desfazer um a um</p>
          <ul className="divide-y divide-slate-100">
            {revisados.slice(0, 40).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>{dataBr(l.data_pagamento || l.data_vencimento)} • {l.origem_importacao?.contraparte || l.descricao} • {formatarValor(l.valor)} • {nomeCat(l.revisao_categoria?.categoria_anterior_id)} → <strong>{nomeCat(l.categoria_id)}</strong></span>
                {isAdmin && <button onClick={() => dbService.desfazerRevisaoCategoria(l.id)} className="flex items-center gap-1 text-red-600 hover:underline"><Undo2 className="w-3.5 h-3.5" /> Desfazer</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
