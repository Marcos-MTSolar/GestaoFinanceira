import React, { useState } from 'react';
import { Building2, Pencil, Plus, Trash2, Info, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { ConfiguracoesEmpresa, DadosCadastraisEmpresa as Dados, RegimeTributario } from '../types';
import { cnpjValido, formatarCnpj, listarCnaes, ROTULO_REGIME, somenteDigitos, validarDadosCadastrais } from '../utils/dadosEmpresa';
import { formatarDataBR, formatarMoeda } from '../utils/formatters';

interface Props {
  empresa: ConfiguracoesEmpresa;
  dados: Dados;
  /** Já foi gravado no Firestore? Se não, mostra os dados dos documentos como sugestão. */
  gravado: boolean;
  somenteLeitura?: boolean;
  /** Devolve falso quando a gravação foi recusada (ainda carregando ou sem permissão). */
  onSalvar: (dados: Dados) => boolean;
}

const campo = 'w-full px-3 py-1.5 border border-slate-300 rounded-xl text-sm bg-white';
const rotulo = 'block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1';

const Item: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div>
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{titulo}</p>
    <p className="text-sm text-slate-800 mt-0.5 break-words">{children || <span className="text-slate-400">—</span>}</p>
  </div>
);

/** Dados do Cartão CNPJ, do contrato social e da inscrição estadual. A identificação (razão social, CNPJ, endereço) vem dos parâmetros acima. */
export const DadosCadastraisEmpresa: React.FC<Props> = ({ empresa, dados, gravado, somenteLeitura, onSalvar }) => {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<Dados>(dados);
  const [erros, setErros] = useState<string[]>([]);
  const [capitalTexto, setCapitalTexto] = useState('');

  const cnpjOk = cnpjValido(empresa.cnpj);
  const cnaes = listarCnaes(dados);

  const abrirEdicao = () => {
    setRascunho(dados);
    setCapitalTexto(String(dados.capital_social).replace('.', ','));
    setErros([]);
    setEditando(true);
  };

  const salvar = () => {
    const capital = Number(capitalTexto.replace(/\./g, '').replace(',', '.'));
    const final: Dados = {
      ...rascunho,
      capital_social: Number.isFinite(capital) ? capital : NaN,
      cnae_principal: { ...rascunho.cnae_principal, codigo: somenteDigitos(rascunho.cnae_principal.codigo) },
      cnaes_secundarios: rascunho.cnaes_secundarios.map((c) => ({ ...c, codigo: somenteDigitos(c.codigo) })),
      socios: rascunho.socios.map((s) => ({ ...s, nome: s.nome.trim(), participacao_percentual: Number(s.participacao_percentual) || 0 })),
    };
    const lista = validarDadosCadastrais(final);
    if (lista.length > 0) return setErros(lista);
    if (!onSalvar(final)) return setErros(['Não foi possível gravar. Aguarde o carregamento e confirme que você é administrador.']);
    setEditando(false);
  };

  const atualizar = (parcial: Partial<Dados>) => setRascunho((r) => ({ ...r, ...parcial }));

  return (
    <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h3 className="font-serif text-lg font-bold text-[#003064] flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#FCBC00]" />
            Dados cadastrais da empresa
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 flex items-start gap-1">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Cartão CNPJ, contrato social e inscrição estadual. Razão social, CNPJ, endereço e contatos ficam nos parâmetros acima. Estes dados alimentam os relatórios e o Simples Nacional.
            </span>
          </p>
        </div>
        {!somenteLeitura && !editando && (
          <button type="button" onClick={abrirEdicao} className="flex items-center gap-1 text-xs font-semibold border border-slate-300 rounded-xl px-3 py-1.5 hover:bg-slate-50">
            <Pencil className="w-3.5 h-3.5" /> Editar
          </button>
        )}
      </div>

      {!gravado && !somenteLeitura && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          Estes dados vieram dos documentos enviados e serão gravados na nuvem na primeira vez que um administrador abrir esta tela.
        </p>
      )}

      {/* Identificação (lida dos parâmetros) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Item titulo="Razão social">{empresa.razao_social}</Item>
        <Item titulo="Nome fantasia">{empresa.nome_fantasia}</Item>
        <Item titulo="CNPJ">
          <span className="font-num">{formatarCnpj(empresa.cnpj)}</span>{' '}
          {cnpjOk ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700"><CheckCircle2 className="w-3 h-3" /> dígitos conferem</span>
          ) : (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-700"><AlertTriangle className="w-3 h-3" /> CNPJ inválido</span>
          )}
        </Item>
        <Item titulo="Inscrição estadual">{empresa.inscricao_estadual}</Item>
        <Item titulo="Endereço">{[empresa.endereco, empresa.cidade_uf].filter(Boolean).join(' — ')}</Item>
        <Item titulo="Contato">{[empresa.telefone, empresa.email].filter(Boolean).join(' • ')}</Item>
      </div>

      {/* Cadastro */}
      {!editando ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
          <Item titulo="Natureza jurídica">{dados.natureza_juridica}</Item>
          <Item titulo="Porte">{dados.porte}</Item>
          <Item titulo="Data de abertura">{formatarDataBR(dados.data_abertura)}</Item>
          <Item titulo="Capital social"><span className="font-num">{formatarMoeda(dados.capital_social)}</span></Item>
          <Item titulo="Regime tributário">{ROTULO_REGIME[dados.regime_tributario]}</Item>
          <Item titulo="Inscrição municipal">{dados.inscricao_municipal}</Item>
          {dados.situacao_cadastral && <Item titulo="Situação cadastral">{dados.situacao_cadastral}</Item>}
          <Item titulo="NIRE (Junta Comercial)"><span className="font-num">{dados.nire}</span></Item>
          <Item titulo="CEP da sede"><span className="font-num">{dados.cep ? `${dados.cep.slice(0, 2)}.${dados.cep.slice(2, 5)}-${dados.cep.slice(5)}` : ''}</span></Item>
          <Item titulo="Nome anterior">{dados.nome_empresarial_anterior}</Item>
          <Item titulo="Última alteração contratual">{dados.ultima_alteracao_contratual ? formatarDataBR(dados.ultima_alteracao_contratual) : ''}</Item>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
          <div><label className={rotulo}>Natureza jurídica</label><input className={campo} value={rascunho.natureza_juridica} onChange={(e) => atualizar({ natureza_juridica: e.target.value })} /></div>
          <div><label className={rotulo}>Porte</label>
            <select className={campo} value={rascunho.porte} onChange={(e) => atualizar({ porte: e.target.value })}>
              <option value="MEI">MEI</option><option value="ME">ME</option><option value="EPP">EPP</option><option value="DEMAIS">Demais</option>
            </select>
          </div>
          <div><label className={rotulo}>Data de abertura</label><input type="date" className={campo} value={rascunho.data_abertura} onChange={(e) => atualizar({ data_abertura: e.target.value })} /></div>
          <div><label className={rotulo}>Capital social (R$)</label><input className={campo} inputMode="decimal" value={capitalTexto} onChange={(e) => setCapitalTexto(e.target.value)} /></div>
          <div><label className={rotulo}>Regime tributário</label>
            <select className={campo} value={rascunho.regime_tributario} onChange={(e) => atualizar({ regime_tributario: e.target.value as RegimeTributario })}>
              {(Object.keys(ROTULO_REGIME) as RegimeTributario[]).map((k) => <option key={k} value={k}>{ROTULO_REGIME[k]}</option>)}
            </select>
          </div>
          <div><label className={rotulo}>Inscrição municipal</label><input className={campo} value={rascunho.inscricao_municipal ?? ''} onChange={(e) => atualizar({ inscricao_municipal: e.target.value })} /></div>
          <div><label className={rotulo}>Situação cadastral</label><input className={campo} value={rascunho.situacao_cadastral ?? ''} onChange={(e) => atualizar({ situacao_cadastral: e.target.value })} placeholder="Ex.: Ativa" /></div>
          <div><label className={rotulo}>NIRE</label><input className={campo} inputMode="numeric" value={rascunho.nire ?? ''} onChange={(e) => atualizar({ nire: e.target.value })} /></div>
          <div><label className={rotulo}>CEP da sede</label><input className={campo} inputMode="numeric" value={rascunho.cep ?? ''} onChange={(e) => atualizar({ cep: e.target.value })} /></div>
          <div><label className={rotulo}>Nome empresarial anterior</label><input className={campo} value={rascunho.nome_empresarial_anterior ?? ''} onChange={(e) => atualizar({ nome_empresarial_anterior: e.target.value })} /></div>
          <div><label className={rotulo}>Última alteração contratual</label><input type="date" className={campo} value={rascunho.ultima_alteracao_contratual ?? ''} onChange={(e) => atualizar({ ultima_alteracao_contratual: e.target.value })} /></div>
        </div>
      )}

      {/* CNAEs */}
      <div className="pt-4 border-t border-slate-100 space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Atividades (CNAE)</h4>
        {!editando ? (
          <table className="w-full text-xs">
            <tbody>
              {cnaes.map((c) => (
                <tr key={c.codigo + c.descricao} className="border-b border-slate-50">
                  <td className="py-1.5 pr-3 font-num whitespace-nowrap">{c.codigo}</td>
                  <td className="py-1.5 pr-3">{c.descricao}</td>
                  <td className="py-1.5 text-right">{c.principal && <span className="text-[10px] font-bold text-[#003064] bg-[#FCBC00]/30 rounded-full px-2 py-0.5">Principal</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input className={`${campo} max-w-[140px]`} placeholder="CNAE principal" value={rascunho.cnae_principal.codigo} onChange={(e) => atualizar({ cnae_principal: { ...rascunho.cnae_principal, codigo: e.target.value } })} />
              <input className={campo} placeholder="Descrição" value={rascunho.cnae_principal.descricao} onChange={(e) => atualizar({ cnae_principal: { ...rascunho.cnae_principal, descricao: e.target.value } })} />
            </div>
            {rascunho.cnaes_secundarios.map((c, i) => (
              <div key={i} className="flex gap-2">
                <input className={`${campo} max-w-[140px]`} placeholder="Código" value={c.codigo} onChange={(e) => atualizar({ cnaes_secundarios: rascunho.cnaes_secundarios.map((x, j) => (j === i ? { ...x, codigo: e.target.value } : x)) })} />
                <input className={campo} placeholder="Descrição" value={c.descricao} onChange={(e) => atualizar({ cnaes_secundarios: rascunho.cnaes_secundarios.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)) })} />
                <button type="button" title="Remover" onClick={() => atualizar({ cnaes_secundarios: rascunho.cnaes_secundarios.filter((_, j) => j !== i) })} className="px-2 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => atualizar({ cnaes_secundarios: [...rascunho.cnaes_secundarios, { codigo: '', descricao: '' }] })} className="flex items-center gap-1 text-xs font-semibold text-[#003064]">
              <Plus className="w-3.5 h-3.5" /> Adicionar CNAE secundário
            </button>
          </div>
        )}
      </div>

      {/* Sócios */}
      <div className="pt-4 border-t border-slate-100 space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Sócios (contrato social)</h4>
        {!editando ? (
          <table className="w-full text-xs">
            <tbody>
              {dados.socios.map((s) => (
                <tr key={s.nome} className="border-b border-slate-50">
                  <td className="py-1.5 pr-3 font-semibold text-slate-800">{s.nome}</td>
                  <td className="py-1.5 pr-3 font-num">{s.participacao_percentual}%{s.quotas != null ? ` • ${s.quotas.toLocaleString('pt-BR')} quotas` : ''}</td>
                  <td className="py-1.5 pr-3 text-slate-500">{s.data_ingresso ? `entrou em ${formatarDataBR(s.data_ingresso)}` : ''}</td>
                  <td className="py-1.5 text-right">{s.administrador && <span className="text-[10px] font-bold text-[#003064] bg-[#FCBC00]/30 rounded-full px-2 py-0.5">Administrador</span>}</td>
                </tr>
              ))}
              {dados.socios.length === 0 && <tr><td className="py-1.5 text-slate-400">Nenhum sócio cadastrado.</td></tr>}
            </tbody>
          </table>
        ) : (
          <div className="space-y-2">
            {rascunho.socios.map((s, i) => (
              <div key={i} className="flex flex-wrap gap-2 items-center">
                <input className={`${campo} flex-1 min-w-[200px]`} placeholder="Nome" value={s.nome} onChange={(e) => atualizar({ socios: rascunho.socios.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })} />
                <input className={`${campo} max-w-[110px]`} inputMode="numeric" placeholder="Quotas" value={s.quotas ?? ''} onChange={(e) => atualizar({ socios: rascunho.socios.map((x, j) => (j === i ? { ...x, quotas: e.target.value === '' ? undefined : Number(e.target.value.replace(/\D/g, '')) } : x)) })} />
                <input className={`${campo} max-w-[90px]`} inputMode="decimal" placeholder="%" value={s.participacao_percentual} onChange={(e) => atualizar({ socios: rascunho.socios.map((x, j) => (j === i ? { ...x, participacao_percentual: Number(e.target.value.replace(',', '.')) } : x)) })} />
                <label className="flex items-center gap-1 text-xs text-slate-600">
                  <input type="checkbox" checked={s.administrador} onChange={(e) => atualizar({ socios: rascunho.socios.map((x, j) => (j === i ? { ...x, administrador: e.target.checked } : x)) })} /> Administrador
                </label>
                <button type="button" title="Remover" onClick={() => atualizar({ socios: rascunho.socios.filter((_, j) => j !== i) })} className="px-2 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => atualizar({ socios: [...rascunho.socios, { nome: '', participacao_percentual: 0, administrador: false }] })} className="flex items-center gap-1 text-xs font-semibold text-[#003064]">
              <Plus className="w-3.5 h-3.5" /> Adicionar sócio
            </button>
          </div>
        )}
      </div>

      {/* Observações */}
      <div className="pt-4 border-t border-slate-100 space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Observações</h4>
        {!editando ? (
          <p className="text-xs text-slate-600 whitespace-pre-line">{dados.observacoes || <span className="text-slate-400">—</span>}</p>
        ) : (
          <textarea className={campo} rows={5} value={rascunho.observacoes ?? ''} onChange={(e) => atualizar({ observacoes: e.target.value })} />
        )}
      </div>

      {editando && (
        <div className="space-y-2">
          {erros.length > 0 && (
            <ul className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 list-disc list-inside">
              {erros.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={salvar} className="bg-[#003064] text-white text-sm font-semibold rounded-xl px-4 py-2">Salvar dados cadastrais</button>
            <button type="button" onClick={() => setEditando(false)} className="text-sm font-semibold border border-slate-300 rounded-xl px-4 py-2">Cancelar</button>
          </div>
        </div>
      )}
    </section>
  );
};
