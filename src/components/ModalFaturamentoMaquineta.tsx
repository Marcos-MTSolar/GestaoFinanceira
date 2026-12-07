import React, { useMemo, useState } from 'react';
import { dbService } from '../services/storage';
import { Modal } from './Modal';
import { ModalPagamentoJaImportado, type ItemConferencia } from './ModalPagamentoJaImportado';
import { calcularLiquidoMaquineta, montarLancamentoMaquineta, validarFaturamentoMaquineta } from '../utils/maquineta';
import { formatarMoeda } from '../utils/formatters';
import { ROTULO_NATUREZA } from '../utils/naturezaReceita';
import type { NaturezaReceita } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

/** Informa o faturamento da maquineta: gera a receita líquida pendente na conta vinculada (Parte 30). */
export const ModalFaturamentoMaquineta: React.FC<Props> = ({ isOpen, onClose }) => {
  const hoje = new Date().toISOString().split('T')[0];
  const maquinetas = (dbService.getConfiguracoes().maquinetas || []).filter((m) => m.ativa);
  const categorias = dbService.getCategoriasUnicas('receita');
  const contas = dbService.getContas();

  const [maquinetaId, setMaquinetaId] = useState('');
  const [dataVenda, setDataVenda] = useState(hoje);
  const [dataCredito, setDataCredito] = useState(hoje);
  const [bruto, setBruto] = useState('');
  const [taxa, setTaxa] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [natureza, setNatureza] = useState<NaturezaReceita | ''>('');
  const [recebido, setRecebido] = useState(false);
  const [erro, setErro] = useState('');
  // Parte 42: o crédito marcado como recebido já aparece no extrato importado?
  const [conferencia, setConferencia] = useState<ItemConferencia[] | null>(null);

  const maquineta = maquinetas.find((m) => m.id === maquinetaId);
  const taxaEfetiva = taxa !== '' ? Number(taxa) || 0 : maquineta?.taxa_percentual ?? 0;
  const calc = useMemo(() => calcularLiquidoMaquineta(Number(bruto) || 0, taxaEfetiva), [bruto, taxaEfetiva]);

  const salvar = (e: React.FormEvent | null, decisao?: { importadoId: string | null }) => {
    e?.preventDefault();
    const msg = validarFaturamentoMaquineta({ maquineta, bruto: Number(bruto) || 0, dataVenda, categoriaId, natureza });
    if (msg || !maquineta || !natureza) return setErro(msg || 'Escolha a maquineta.');
    if (recebido && !decisao) {
      const achados = dbService.buscarPagamentosImportados({
        tipo: 'receita',
        valor: calc.liquido,
        valoresAlternativos: [calc.bruto],
        data: dataCredito || dataVenda,
        contaId: maquineta.conta_id,
        descricao: maquineta.nome,
      });
      if (achados.length > 0) {
        setConferencia([{ chave: 'maquineta', titulo: `Maquineta ${maquineta.nome}`, valor: calc.liquido, data: dataCredito || dataVenda, correspondencias: achados }]);
        return;
      }
    }
    const lanc = montarLancamentoMaquineta({ maquineta, dataVenda, dataCredito, bruto: Number(bruto), taxaPercentual: taxaEfetiva, categoriaId, natureza, recebido });
    dbService.saveLancamento(lanc);
    if (decisao?.importadoId) dbService.vincularPagamentoAoImportado(lanc.id, decisao.importadoId);
    setConferencia(null);
    setBruto(''); setTaxa(''); setNatureza(''); setErro('');
    onClose();
  };

  return (
    <>
    <Modal isOpen={isOpen} onClose={onClose} title="Faturamento da maquineta" subtitle="Cria a receita líquida na conta vinculada à maquineta">
      {maquinetas.length === 0 ? (
        <p className="text-xs text-slate-600">Cadastre uma maquineta e o banco dela em Configurações → Maquinetas antes de informar o faturamento.</p>
      ) : (
        <form onSubmit={salvar} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Maquineta *</label>
            <select value={maquinetaId} onChange={(e) => setMaquinetaId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
              <option value="">Selecione…</option>
              {maquinetas.map((m) => <option key={m.id} value={m.id}>{m.nome} → {contas.find((c) => c.id === m.conta_id)?.nome || 'sem conta'}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Data da venda *</label>
              <input type="date" value={dataVenda} onChange={(e) => setDataVenda(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Crédito previsto no banco</label>
              <input type="date" value={dataCredito} onChange={(e) => setDataCredito(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Valor bruto (R$) *</label>
              <input type="number" step="0.01" min="0" value={bruto} onChange={(e) => setBruto(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Taxa (%) {maquineta ? `– padrão ${maquineta.taxa_percentual ?? 0}%` : ''}</label>
              <input type="number" step="0.01" min="0" value={taxa} onChange={(e) => setTaxa(e.target.value)} placeholder={String(maquineta?.taxa_percentual ?? 0)} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Categoria da receita *</label>
            <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
              <option value="">Selecione…</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Natureza da receita *</label>
            <div className="grid grid-cols-2 gap-2">
              {(['venda', 'servico'] as NaturezaReceita[]).map((n) => (
                <label key={n} className={`flex items-center gap-2 px-3 py-2 border rounded-xl cursor-pointer ${natureza === n ? 'border-[#003064] bg-blue-50/60 font-semibold' : 'border-slate-300'}`}>
                  <input type="radio" name="natureza" checked={natureza === n} onChange={() => setNatureza(n)} /> {ROTULO_NATUREZA[n]}
                </label>
              ))}
            </div>
            <p className="text-[10px] text-slate-500 mt-1">Se a passagem no cartão misturou kit e instalação, registre dois faturamentos, um de cada natureza.</p>
          </div>
          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input type="checkbox" checked={recebido} onChange={(e) => setRecebido(e.target.checked)} /> Já caiu no banco (marcar como recebido)
          </label>
          <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl">
            Bruto {formatarMoeda(calc.bruto)} − taxa {formatarMoeda(calc.taxaValor)} = <strong>líquido {formatarMoeda(calc.liquido)}</strong>
          </div>
          {erro && <p className="text-red-600">{erro}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={onClose} className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl">Cancelar</button>
            <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#003064] rounded-xl border-b-2 border-[#FCBC00]">Registrar faturamento</button>
          </div>
        </form>
      )}
    </Modal>
    {conferencia && (
      <ModalPagamentoJaImportado
        itens={conferencia}
        onCancelar={() => setConferencia(null)}
        onConfirmar={(decisoes) => salvar(null, { importadoId: decisoes['maquineta'] ?? null })}
      />
    )}
    </>
  );
};