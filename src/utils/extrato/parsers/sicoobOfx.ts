// MT Solar - Gestão Financeira
// Parser de Extratos OFX do Sicoob.
// Lê o OFX comum e devolve os mesmos campos que o leitor do PDF do Sicoob: tipo de operação,
// nome da contraparte, favorecido e descrição do título.
//
// No OFX do Sicoob, o MEMO traz o tipo da operação e o NAME (que nem sempre vem) traz o complemento:
//   "Pix enviado Fulano de Tal", "Pix recebido Cliente", "FAV.: Empresa" ou o texto digitado no boleto.

import { ExtratoLido, TransacaoExtrato } from '../tipos';
import { extrairTagOfx, parsearOfx } from './ofx';

// O OFX escreve o histórico por extenso. Usamos o texto do PDF para que as regras já criadas e a
// identificação de duplicatas valham para os dois formatos.
const HISTORICOS_DO_PDF: Array<[RegExp, string]> = [
  [/^PIX EMITIDO OUTRA IF$/i, 'PIX EMIT.OUTRA IF'],
  [/^PIX RECEBIDO - OUTRA IF$/i, 'PIX RECEB.OUTRA IF'],
  [/^D[EÉ]B\.TIT\.COMPE EFETIVADO$/i, 'DÉB.TIT.COMPE.EFETI'],
  [/^D[EÉ]B\.TRANSF\.CONTAS DIF\.TIT\. INTERCREDIS$/i, 'DB.TR.C.DIF.TIT.INT'],
  [/^DEPOSITO EM DINHEIRO AG$/i, 'DEP DIN AG'],
];

/**
 * O Sicoob corta o NAME em 32 caracteres e às vezes deixa um pedaço de CPF/CNPJ junto do nome
 * ("Fulano *", "Posto X 47.799.", "55850825 Fulano"). Devolve só o nome.
 */
function limparNome(nome: string): string {
  return nome
    .replace(/^\d{8}\s+/, '')
    .replace(/\s+(\*[\d.*/-]*|\d{2}\.[\d./-]*)$/, '')
    .trim();
}

function ajustarTransacao(bloco: string, memo: string): Partial<TransacaoExtrato> {
  const nomeBruto = extrairTagOfx(bloco, 'NAME') ?? '';
  const historico = HISTORICOS_DO_PDF.find(([re]) => re.test(memo))?.[1] ?? memo;

  let tipoOperacaoBanco: TransacaoExtrato['tipoOperacaoBanco'] = 'outro';
  if (/^PIX EMIT/i.test(historico)) tipoOperacaoBanco = 'pix_emitido';
  else if (/^PIX RECEB/i.test(historico)) tipoOperacaoBanco = 'pix_recebido';
  else if (historico === 'DB.TR.C.DIF.TIT.INT') tipoOperacaoBanco = 'db_tr_dif_tit';
  else if (historico === 'DÉB.TIT.COMPE.EFETI') tipoOperacaoBanco = 'titulo_boleto';

  const ajustes: Partial<TransacaoExtrato> = {
    descricaoOriginal: historico,
    tipoOperacaoBanco,
    ehPropriaEmpresa: /IF[- ]MSM/i.test(historico),
  };
  if (!nomeBruto) return ajustes;

  const pix = nomeBruto.match(/^(Pix (?:enviado|recebido|agendado))\s+(.+)$/i);
  const favorecido = nomeBruto.match(/^FAV\.:\s*(.+)$/i);

  if (pix) {
    const nome = limparNome(pix[2]);
    ajustes.contraparte = ajustes.contraparteNome = ajustes.nomeContraparte = nome;
    ajustes.detalhes = `${pix[1]} | ${nome}`;
  } else if (favorecido) {
    ajustes.contraparte = ajustes.favorecido = limparNome(favorecido[1]);
    ajustes.detalhes = nomeBruto;
  } else {
    ajustes.detalhes = nomeBruto;
    // No boleto o NAME é o texto que identifica a conta paga (ex.: "Ponto eletrônico")
    if (tipoOperacaoBanco === 'titulo_boleto') ajustes.mensagemUsuario = ajustes.mensagemLimpa = nomeBruto;
  }
  return ajustes;
}

export function parsearSicoobOfx(conteudoTexto: string): ExtratoLido {
  const extrato = parsearOfx(conteudoTexto, undefined, ajustarTransacao);
  const agencia = extrairTagOfx(conteudoTexto, 'BRANCHID')?.split('-')[0];
  return { ...extrato, bancoCodigo: '756', bancoNome: 'Sicoob', agencia };
}
