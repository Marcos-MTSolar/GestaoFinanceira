// MT Solar - Gestão Financeira
// Sugestão Inteligente e Determinística de Categoria para Extratos Bancários (Parte 24C)
// Função PURA sem efeitos colaterais

import { Categoria, Contato, Lancamento } from '../../types';
import { TransacaoExtrato, normalizarDescricao } from './tipos';
import { RegraImportacao, REGRAS_POR_BANCO } from './classificarTransacao';
import { extrairNomeEMensagemPix } from './mensagemPix';

export type OrigemSugestaoCategoria =
  | 'regra_usuario'
  | 'contato'
  | 'historico'
  | 'palavra_chave'
  | 'regra_banco'
  | 'nenhuma';

export interface SugestaoCategoriaResultado {
  categoriaId?: string;
  categoriaNome?: string;
  contatoId?: string;
  origemSugestao: OrigemSugestaoCategoria;
  tipoOrigemEtiqueta?: 'mensagem' | 'historico' | 'contato' | 'regra' | 'banco';
  rotuloBadge?: string;
}

export interface ParametrosSugerirCategoria {
  transacao: TransacaoExtrato;
  bancoCodigo: string;
  contaId: string;
  categorias: Categoria[];
  regrasUsuario?: RegraImportacao[];
  contatos?: Contato[];
  historicoLancamentos?: Lancamento[];
  /** Parte 40: usa o nome da contraparte no histórico (2 ou mais lançamentos iguais). A revisão de categorias tem regra própria e desliga. */
  usarHistoricoPorNome?: boolean;
}

/**
 * Normaliza textos para comparação insensível a caixa, acentos e pontuação.
 */
function normalizar(texto?: string): string {
  if (!texto) return '';
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}


// ---------------------------------------------------------------------------
// Parte 40: mensagem digitada pelo usuário e nome da contraparte
// ---------------------------------------------------------------------------

const PALAVRAS_VAZIAS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'NO', 'NA', 'NOS', 'NAS', 'EM', 'PARA', 'COM', 'A', 'O', 'AS', 'OS', 'P', 'POR', 'REFERENTE', 'REF', 'PIX', 'ENVIADO', 'RECEBIDO']);

/** Palavras que dizem pouco sobre o gasto: nomes de categoria feitos só delas não servem para casar com a mensagem. */
const CATEGORIA_VAGA = /^(DESPESAS?|RECEITAS?|OUTR[AO]S?|NAO LEMBRO|NAO SEI|PAGAMENTOS?|TESTE|VALORES? ANTIGOS?|ESTORNO)\b/;

function palavrasChave(texto: string): string[] {
  return normalizar(texto)
    .replace(/\([^)]*\)/g, ' ')
    .split(' ')
    .filter((p) => p.length >= 3 && !PALAVRAS_VAZIAS.has(p) && !/^\d+$/.test(p));
}

/** Compara pelo começo da palavra, para "terceirizado" casar com "terceirizada" e "alimentacao" com "alimentação". */
function raiz(p: string): string {
  return p.slice(0, 6);
}

/** Devolve o nome e a mensagem da transação, usando os campos novos ou lendo as linhas do banco. */
export function lerNomeEMensagem(t: TransacaoExtrato): { nome?: string; mensagem?: string } {
  if (t.mensagemLimpa !== undefined || t.nomeContraparte !== undefined) {
    return { nome: t.nomeContraparte, mensagem: t.mensagemLimpa };
  }
  return extrairNomeEMensagemPix(t.detalhes);
}

/**
 * Casa a mensagem digitada pelo usuário com o nome de uma categoria existente:
 * todas as palavras do nome da categoria precisam aparecer na mensagem. Se duas categorias empatam, não sugere.
 */
export function categoriaPorMensagem(mensagem: string | undefined, categorias: Categoria[], tipo: 'credito' | 'debito'): Categoria | undefined {
  if (!mensagem) return undefined;
  const palavrasMsg = palavrasChave(mensagem).map(raiz);
  if (palavrasMsg.length === 0) return undefined;
  const conjunto = new Set(palavrasMsg);
  const tipoCat = tipo === 'credito' ? 'receita' : 'despesa';

  let melhor: Categoria | undefined;
  let melhorPontos = 0;
  let empate = false;
  for (const c of categorias) {
    if (c.tipo !== tipoCat) continue;
    if (CATEGORIA_VAGA.test(normalizar(c.nome))) continue;
    const palavrasCat = palavrasChave(c.nome).map(raiz);
    if (palavrasCat.length === 0) continue;
    if (!palavrasCat.every((p) => conjunto.has(p))) continue;
    const pontos = palavrasCat.length;
    if (pontos > melhorPontos) {
      melhor = c;
      melhorPontos = pontos;
      empate = false;
    } else if (pontos === melhorPontos) {
      empate = true;
    }
  }
  return empate ? undefined : melhor;
}

/** Nome da pessoa ou empresa em forma comparável (só letras, sem prefixos como "Pix enviado"). */
function chaveNome(nome?: string): string {
  const k = palavrasChave(nome || '').join(' ');
  return k.length >= 8 ? k : '';
}

/**
 * Sugere categoria e contato para uma transação de extrato seguindo precedência rigorosa:
 * 1) Regra do usuário (RegraImportacao com campos 'mensagem', 'documento', 'favorecido', 'contraparte', 'descricao')

 * 1b) Mensagem digitada pelo usuário que bate com o nome de uma categoria (ex: "servico terceirizado")
 * 2) Contato por documento completo (CNPJ/CPF) ou CPF mascarado único -> categoria habitual
 * 3) Histórico: lançamentos anteriores com mesma mensagem ou documento -> categoria mais frequente (mínimo 60%)
 * 4) Palavras-chave da mensagem ou favorecido casadas contra categorias EXISTENTES (ex: almoco -> "aliment", posto -> "combust")
 * 5) Regra do banco
 */
export function sugerirCategoria(params: ParametrosSugerirCategoria): SugestaoCategoriaResultado {
  const {
    transacao,
    bancoCodigo,
    contaId,
    categorias,
    regrasUsuario = [],
    contatos = [],
    historicoLancamentos = [],
    usarHistoricoPorNome = true
  } = params;

  // -------------------------------------------------------------------------
  // 1. REGRA DO USUÁRIO (Precedência máxima)
  // -------------------------------------------------------------------------
  const regrasAplicaveis = regrasUsuario.filter((r) => {
    if (!r.ativa) return false;
    if (r.banco_codigo !== '*' && r.banco_codigo !== bancoCodigo) return false;
    if (r.conta_id !== '*' && r.conta_id !== contaId) return false;
    return true;
  });

  for (const r of regrasAplicaveis) {
    const campo = r.campo || 'descricao';
    let valorAlvo = '';
    if (campo === 'mensagem') {
      valorAlvo = transacao.mensagemUsuario || '';
    } else if (campo === 'favorecido') {
      valorAlvo = transacao.favorecido || '';
    } else if (campo === 'documento') {
      valorAlvo = transacao.contraparteDocumento || transacao.documento || '';
    } else if (campo === 'contraparte') {
      valorAlvo = transacao.contraparte || transacao.contraparteNome || '';
    } else {
      valorAlvo = transacao.descricaoNormalizada || transacao.descricaoOriginal;
    }

    if (!valorAlvo) continue;

    const valorAlvoNorm = normalizar(valorAlvo);
    const valorRegraNorm = normalizar(r.valor);
    if (!valorRegraNorm) continue;

    let casou = false;
    if (r.operador === 'comeca_com') {
      casou = valorAlvoNorm.startsWith(valorRegraNorm);
    } else if (r.operador === 'igual') {
      casou = valorAlvoNorm === valorRegraNorm;
    } else {
      casou = valorAlvoNorm.includes(valorRegraNorm);
    }

    if (casou) {
      const cat = categorias.find((c) => c.id === r.categoria_id);
      return {
        categoriaId: r.categoria_id,
        categoriaNome: cat?.nome,
        contatoId: r.contato_id,
        origemSugestao: 'regra_usuario',
        tipoOrigemEtiqueta: 'regra',
        rotuloBadge: 'Sugerida (regra)',
      };
    }
  }

  // -------------------------------------------------------------------------
  // 1b. MENSAGEM DIGITADA PELO USUÁRIO CASADA COM O NOME DE UMA CATEGORIA (Parte 40)
  // -------------------------------------------------------------------------
  const { nome: nomeContraparte, mensagem: mensagemLimpa } = lerNomeEMensagem(transacao);
  const catPorMensagem = categoriaPorMensagem(mensagemLimpa, categorias, transacao.tipo);
  if (catPorMensagem) {
    return {
      categoriaId: catPorMensagem.id,
      categoriaNome: catPorMensagem.nome,
      origemSugestao: 'palavra_chave',
      tipoOrigemEtiqueta: 'mensagem',
      rotuloBadge: 'Sugerida (mensagem)',
    };
  }

  // -------------------------------------------------------------------------
  // 2. CONTATO POR DOCUMENTO COMPLETO OU CPF MASCARADO ÚNICO
  // -------------------------------------------------------------------------
  const docTransacao = transacao.contraparteDocumento || transacao.documento;
  let contatoEncontrado: Contato | undefined;

  if (docTransacao) {
    const digitosDoc = docTransacao.replace(/\D/g, '');

    if (transacao.documentoMascarado || /^\*{3}/.test(docTransacao)) {
      // CPF Mascarado: ex: ***.791.454-** -> 6 dígitos centrais visíveis
      if (digitosDoc.length === 6) {
        const contatosCandidatos = contatos.filter((c) => {
          const digitosContato = (c.cpf_cnpj || '').replace(/\D/g, '');
          if (digitosContato.length === 11) {
            const miolo = digitosContato.slice(3, 9);
            return miolo === digitosDoc;
          }
          return false;
        });

        // Só sugere se casar com UM único contato
        if (contatosCandidatos.length === 1) {
          contatoEncontrado = contatosCandidatos[0];
        }
      }
    } else if (digitosDoc.length >= 11) {
      // Documento COMPLETO
      contatoEncontrado = contatos.find((c) => {
        const digitosContato = (c.cpf_cnpj || '').replace(/\D/g, '');
        return digitosContato.length >= 11 && digitosContato === digitosDoc;
      });
    }
  }

  if (contatoEncontrado) {
    let categoriaDoContatoId: string | undefined =
      (contatoEncontrado as any).categoria_padrao_id || (contatoEncontrado as any).categoria_id;

    if (!categoriaDoContatoId && historicoLancamentos.length > 0) {
      const lancsDoContato = historicoLancamentos.filter(
        (l) => l.contato_id === contatoEncontrado!.id && l.categoria_id
      );
      if (lancsDoContato.length > 0) {
        const freq = new Map<string, number>();
        for (const l of lancsDoContato) {
          freq.set(l.categoria_id, (freq.get(l.categoria_id) || 0) + 1);
        }
        let maisFreqId = '';
        let maxFreq = 0;
        for (const [id, count] of freq.entries()) {
          if (count > maxFreq) {
            maxFreq = count;
            maisFreqId = id;
          }
        }
        categoriaDoContatoId = maisFreqId;
      }
    }

    if (categoriaDoContatoId) {
      const cat = categorias.find((c) => c.id === categoriaDoContatoId);
      return {
        categoriaId: categoriaDoContatoId,
        categoriaNome: cat?.nome,
        contatoId: contatoEncontrado.id,
        origemSugestao: 'contato',
        tipoOrigemEtiqueta: 'contato',
        rotuloBadge: 'Sugerida (contato)',
      };
    }
  }

  // -------------------------------------------------------------------------
  // 3. HISTÓRICO: LANÇAMENTOS ANTERIORES (MENSAGEM, DOCUMENTO OU NOME, >= 60%)
  // -------------------------------------------------------------------------
  if (historicoLancamentos.length > 0) {
    const docTransacaoLimpo = docTransacao ? docTransacao.trim() : '';
    const docMascarado = !!docTransacaoLimpo && (transacao.documentoMascarado || /^\*{3}/.test(docTransacaoLimpo));
    const temCamposNovos = nomeContraparte !== undefined || mensagemLimpa !== undefined;
    // Pix do Sicoob: usa só a mensagem digitada. Outros casos mantêm o comportamento anterior.
    const textoMensagem = temCamposNovos ? mensagemLimpa : transacao.mensagemUsuario;
    const msgTransacaoNorm = textoMensagem && normalizar(textoMensagem).length >= 4 ? normalizar(textoMensagem) : '';
    const nomeChave = chaveNome(nomeContraparte || transacao.contraparteNome || transacao.contraparte);

    const catsPorId = new Map(categorias.map((c) => [c.id, c]));
    const usavel = (l: Lancamento) => {
      const c = l.categoria_id ? catsPorId.get(l.categoria_id) : undefined;
      return !!c && c.tipo === l.tipo && !CATEGORIA_VAGA.test(normalizar(c.nome));
    };
    const textoDoLancamento = (l: Lancamento) =>
      normalizar([l.descricao, l.observacoes, l.origem_importacao?.contraparte, l.origem_importacao?.detalhes].filter(Boolean).join(' '));

    const porMensagem = (l: Lancamento) => {
      if (!msgTransacaoNorm) return false;
      return (!!l.observacoes && normalizar(l.observacoes).includes(msgTransacaoNorm)) ||
        (!!l.descricao && normalizar(l.descricao).includes(msgTransacaoNorm));
    };
    // CPF mascarado mostra só 6 dígitos e casa com pessoas diferentes: só vale junto com o nome.
    const porDocumento = (l: Lancamento) => {
      if (!docTransacaoLimpo) return false;
      const dig = docTransacaoLimpo;
      const achou =
        (!!l.observacoes && l.observacoes.includes(dig)) ||
        (l.origem_importacao as any)?.contraparteDocumento === dig ||
        (l.origem_importacao as any)?.documento === dig;
      if (!achou) return false;
      if (!docMascarado) return true;
      return !!nomeChave && textoDoLancamento(l).includes(nomeChave);
    };
    const porNome = (l: Lancamento) => usarHistoricoPorNome && !!nomeChave && textoDoLancamento(l).includes(nomeChave);

    for (const criterio of [porMensagem, porDocumento, porNome]) {
      const lancsCasados = historicoLancamentos.filter((l) => usavel(l) && criterio(l));
      if (lancsCasados.length === 0) continue;

      const freq = new Map<string, number>();
      for (const l of lancsCasados) {
        freq.set(l.categoria_id, (freq.get(l.categoria_id) || 0) + 1);
      }
      let catMaisFrequenteId = '';
      let maxContagem = 0;
      for (const [catId, count] of freq.entries()) {
        if (count > maxContagem) {
          maxContagem = count;
          catMaisFrequenteId = catId;
        }
      }
      const participacao = maxContagem / lancsCasados.length;
      // Só pelo nome da pessoa, exige 2 ou mais lançamentos e 80% de concordância
      const minimo = criterio === porNome ? 0.8 : 0.6;
      if (criterio === porNome && lancsCasados.length < 2) continue;
      if (participacao >= minimo && catMaisFrequenteId) {
        const cat = categorias.find((c) => c.id === catMaisFrequenteId);
        return {
          categoriaId: catMaisFrequenteId,
          categoriaNome: cat?.nome,
          contatoId: contatoEncontrado?.id,
          origemSugestao: 'historico',
          tipoOrigemEtiqueta: 'historico',
          rotuloBadge: 'Sugerida (histórico)',
        };
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. PALAVRAS-CHAVE DA MENSAGEM OU FAVORECIDO CONTRA CATEGORIAS EXISTENTES
  // -------------------------------------------------------------------------
  const textoParaAnalise = [
    mensagemLimpa !== undefined || nomeContraparte !== undefined ? mensagemLimpa : transacao.mensagemUsuario,
    transacao.favorecido,
    transacao.contraparteNome,
    nomeContraparte
  ].filter(Boolean).join(' ');

  if (textoParaAnalise.trim()) {
    const textoNorm = normalizar(textoParaAnalise);

    const MAPA_RADICAIS: Array<{ termos: string[]; radicalCategoria: string }> = [
      {
        termos: ['ALMOCO', 'REFEICAO', 'ALIMENTACAO', 'ALIMENT', 'RESTAURANTE', 'LANCHE', 'MARMITA', 'BUFFET'],
        radicalCategoria: 'ALIMENT',
      },
      {
        termos: ['POSTO', 'COMBUSTIVEL', 'COMBUST', 'GASOLINA', 'DIESEL', 'ETANOL', 'ABASTECIMENTO'],
        radicalCategoria: 'COMBUST',
      },
      {
        termos: ['PEDAGIO', 'SEM PARAR', 'CONCESSIONARIA RODOVIA', 'AUTOPISTA'],
        radicalCategoria: 'PEDAG',
      },
      {
        termos: ['HOTEL', 'POUSADA', 'HOSPEDAGEM', 'HOSTEL'],
        radicalCategoria: 'HOSPED',
      },
    ];

    for (const regraRadical of MAPA_RADICAIS) {
      const bateTermo = regraRadical.termos.some((termo) => {
        const regexTermo = new RegExp(`\\b${termo}\\b`, 'i');
        return regexTermo.test(textoNorm) || textoNorm.includes(termo);
      });

      if (bateTermo) {
        // Busca se existe categoria cadastrada compatível com o radical
        const catExistente = categorias.find((c) =>
          normalizar(c.nome).includes(regraRadical.radicalCategoria)
        );
        if (catExistente) {
          return {
            categoriaId: catExistente.id,
            categoriaNome: catExistente.nome,
            contatoId: contatoEncontrado?.id,
            origemSugestao: 'palavra_chave',
            tipoOrigemEtiqueta: 'mensagem',
            rotuloBadge: 'Sugerida (mensagem)',
          };
        }
        // Se a categoria não existir, NÃO cria nada
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. REGRA DO BANCO (Heurística genérica do banco emissor)
  // -------------------------------------------------------------------------
  const regrasBanco = REGRAS_POR_BANCO[bancoCodigo] ?? [];
  const regraBanco = regrasBanco.find((r) => r.testar(transacao.descricaoNormalizada));

  if (regraBanco && regraBanco.categoriaSugeridaNome) {
    const nomeSugeridoNorm = normalizar(regraBanco.categoriaSugeridaNome);
    const catBanco = categorias.find((c) => normalizar(c.nome).includes(nomeSugeridoNorm));
    if (catBanco) {
      return {
        categoriaId: catBanco.id,
        categoriaNome: catBanco.nome,
        contatoId: contatoEncontrado?.id,
        origemSugestao: 'regra_banco',
        tipoOrigemEtiqueta: 'banco',
        rotuloBadge: 'Sugerida (regra)',
      };
    }
  }

  return {
    contatoId: contatoEncontrado?.id,
    origemSugestao: 'nenhuma',
  };
}

