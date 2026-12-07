// MT Solar - Gestão Financeira
// Separa, num Pix do Sicoob, o nome da pessoa e a mensagem que o usuário digitou (Parte 40).
// Função PURA. O banco entrega as linhas: "Pix enviado | Fabiolo Alves Lins | ***.107.454-** | servico terceirizado | DOC.: Pix".
// Os campos antigos (mensagemUsuario, contraparte) continuam como estão, porque o que já foi gravado depende deles.

export interface NomeEMensagemPix {
  nome?: string;
  mensagem?: string;
}

const RE_ROTULO_PIX = /^pix\s+(enviado|recebido|agendado|transfer[eê]ncia)\b/i;
const RE_DOC_LINHA = /^doc\.?\s*:/i;
const RE_DOCUMENTO = /^(\*{3}\.\d{3}\.\d{3}-\*{2}|\d{2}\.\d{3}\.\d{3}[\s/]\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2})$/;
const RE_CPF_CNPJ_ROTULO = /^(cpf|cnpj)\s*:/i;

/**
 * Lê as linhas de detalhe do banco (separadas por " | ") e devolve o nome e a mensagem.
 * Só funciona quando a primeira linha é o rótulo do Pix; nos demais casos devolve vazio.
 */
export function extrairNomeEMensagemPix(detalhes?: string): NomeEMensagemPix {
  if (!detalhes) return {};
  const partes = detalhes.split('|').map((p) => p.trim()).filter(Boolean);
  if (partes.length === 0 || !RE_ROTULO_PIX.test(partes[0])) return {};

  const uteis = partes.slice(1).filter((p) => !RE_DOC_LINHA.test(p) && !RE_DOCUMENTO.test(p) && !RE_CPF_CNPJ_ROTULO.test(p));
  if (uteis.length === 0) return {};
  const [nome, ...resto] = uteis;
  const mensagem = resto.join(' ').trim();
  return { nome, mensagem: mensagem || undefined };
}
