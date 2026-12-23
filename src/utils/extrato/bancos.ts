// MT Solar - Gestão Financeira
// Registro e Configuração de Bancos Homologados para Extratos (Parte 15A)

import { DefinicaoBanco, ErroBancoNaoSuportado, ExtratoLido } from './tipos';
import { parsearOfx } from './parsers/ofx';
import { parsearSantanderXlsx } from './parsers/santanderXlsx';
import { parsearSicoobPdf } from './parsers/sicoobPdf';
import { parsearSicoobOfx } from './parsers/sicoobOfx';
import { parsearMercadoPagoPdf, pareceExtratoMercadoPago, CODIGO_MERCADO_PAGO } from './parsers/mercadoPagoPdf';

/**
 * Definição do Banco Santander (Código 033)
 * Suporta formatos OFX e XLSX
 */
export const BANCO_SANTANDER: DefinicaoBanco = {
  codigo: '033',
  nome: 'Santander',
  formatosSuportados: ['ofx', 'xlsx'],
  detectar: (contexto) => {
    // Detecção no formato OFX por conteúdo: BANKID 033 ou ORG / FID SANTANDER
    if (contexto.formato === 'ofx' && contexto.textoOfx) {
      const temBankId = /<BANKID>\s*0?33\b/i.test(contexto.textoOfx);
      const temOrg = /<ORG>\s*SANTANDER/i.test(contexto.textoOfx);
      const temFid = /<FID>\s*SANTANDER/i.test(contexto.textoOfx);
      return temBankId || temOrg || temFid;
    }

    // Detecção no formato XLSX por conteúdo: "EXTRATO DE CONTA CORRENTE" + colunas de cabeçalho
    if (contexto.formato === 'xlsx' && contexto.linhasXlsx) {
      const primeirasLinhas = contexto.linhasXlsx.slice(0, 12);
      const temTituloExtrato = primeirasLinhas.some(linha =>
        Array.isArray(linha) &&
        linha.some(celula => typeof celula === 'string' && celula.toUpperCase().includes('EXTRATO DE CONTA CORRENTE'))
      );

      const temColunasSantander = primeirasLinhas.some(linha => {
        if (!Array.isArray(linha)) return false;
        const texto = linha.map(c => (typeof c === 'string' ? c.toLowerCase().trim() : '')).join(' ');
        const temCredito = texto.includes('crédito') || texto.includes('credito');
        const temDebito = texto.includes('débito') || texto.includes('debito');
        return temCredito && temDebito;
      });

      return temTituloExtrato && temColunasSantander;
    }

    return false;
  },
  parser: async (contexto, buffer): Promise<ExtratoLido> => {
    if (contexto.formato === 'ofx') {
      if (!contexto.textoOfx) {
        throw new ErroBancoNaoSuportado('Conteúdo textual OFX não fornecido para o parser do Santander.');
      }
      return parsearOfx(contexto.textoOfx, buffer);
    }

    if (contexto.formato === 'xlsx') {
      return parsearSantanderXlsx(buffer);
    }

    throw new ErroBancoNaoSuportado(`Formato "${contexto.formato}" não é suportado pelo Santander.`);
  }
};

/**
 * Definição do Banco Sicoob (Código 756)
 * Suporta formatos PDF (Parte 22B) e OFX
 */
export const BANCO_SICOOB: DefinicaoBanco = {
  codigo: '756',
  nome: 'Sicoob',
  formatosSuportados: ['ofx', 'pdf'],
  detectar: (contexto) => {
    // OFX: código 756 no BANKID
    if (contexto.formato === 'ofx' && contexto.textoOfx) {
      return /<BANKID>\s*0*756\b/i.test(contexto.textoOfx);
    }
    if (contexto.formato !== 'pdf' || !contexto.itensPdf || contexto.itensPdf.length === 0) {
      return false;
    }
    // Verifica se os itens de texto contêm "SICOOB" e "EXTRATO CONTA CORRENTE"
    const textoCompleto = contexto.itensPdf
      .slice(0, 40) // primeiros itens suficientes para o cabeçalho
      .map(i => i.texto.toUpperCase())
      .join(' ');

    const temSicoob = textoCompleto.includes('SICOOB');
    const temExtratoContaCorrente = textoCompleto.includes('EXTRATO CONTA CORRENTE');

    return temSicoob && temExtratoContaCorrente;
  },
  parser: async (contexto): Promise<ExtratoLido> => {
    if (contexto.formato === 'ofx' && contexto.textoOfx) {
      return parsearSicoobOfx(contexto.textoOfx);
    }
    if (contexto.formato !== 'pdf') {
      throw new ErroBancoNaoSuportado(`Formato "${contexto.formato}" não é suportado pelo Sicoob.`);
    }
    if (!contexto.itensPdf || contexto.itensPdf.length === 0) {
      throw new ErroBancoNaoSuportado('Itens de texto PDF não fornecidos para o parser do Sicoob.');
    }
    return parsearSicoobPdf(contexto.itensPdf);
  }
};

/**
 * Definição do Mercado Pago (Código 323) - extrato PDF (Parte 28)
 */
export const BANCO_MERCADO_PAGO: DefinicaoBanco = {
  codigo: CODIGO_MERCADO_PAGO,
  nome: 'Mercado Pago',
  formatosSuportados: ['pdf'],
  detectar: (contexto) =>
    contexto.formato === 'pdf' && !!contexto.itensPdf && contexto.itensPdf.length > 0 && pareceExtratoMercadoPago(contexto.itensPdf),
  parser: async (contexto): Promise<ExtratoLido> => {
    if (contexto.formato !== 'pdf' || !contexto.itensPdf || contexto.itensPdf.length === 0) {
      throw new ErroBancoNaoSuportado('Itens de texto PDF não fornecidos para o parser do Mercado Pago.');
    }
    return parsearMercadoPagoPdf(contexto.itensPdf);
  }
};

/**
 * Registro de todos os bancos homologados no sistema
 * Pronto para expansão (outros bancos podem ser plugados aqui)
 */
export const BANCOS_REGISTRADOS: DefinicaoBanco[] = [
  BANCO_SANTANDER,
  BANCO_SICOOB,
  BANCO_MERCADO_PAGO,
];

/**
 * Busca a definição de um banco pelo seu código Febraban
 */
export function obterBancoPorCodigo(codigo: string): DefinicaoBanco | undefined {
  return BANCOS_REGISTRADOS.find(b => b.codigo === codigo);
}
