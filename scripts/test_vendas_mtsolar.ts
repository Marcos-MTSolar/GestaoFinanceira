import {
  acharContatoPorDocumento, montarProjetoDaVenda, idProjetoDaVenda, idContatoDaVenda, descreverPagamento,
  type VendaMtsolar,
} from '../src/services/vendasMtsolar';

let falhas = 0;
const ok = (c: boolean, m: string) => { if (!c) { falhas++; console.error('FALHOU:', m); } else console.log('ok:', m); };

const venda: VendaMtsolar = {
  id: '12-v1', schema: 1, tipo: 'venda_aprovada', project_id: 12, versao: 1, status_caixa: 'pendente',
  criado_em: '2026-12-12T10:00:00.000Z', cliente: { nome: 'Maria', cpf_cnpj: '123.456.789-09' },
  valor_total: 25000, forma_pagamento: 'financiamento',
  pagamento: { banco: 'Banco X', parcelas_qtd: 60, valor_parcela: 520 }, carencia_dias: 90,
};
const contatos: any[] = [
  { id: 'c1', nome: 'Outro', tipo: 'cliente', cpf_cnpj: '999.999.999-99', telefone: '', email: '', cidade: '' },
  { id: 'c2', nome: 'Maria da Silva', tipo: 'cliente', cpf_cnpj: '12345678909', telefone: '', email: '', cidade: '' },
];
ok(acharContatoPorDocumento(contatos, '123.456.789-09')?.id === 'c2', 'acha contato por CPF com e sem máscara');
ok(acharContatoPorDocumento(contatos, '')?.id === undefined, 'CPF vazio não casa com ninguém');
ok(acharContatoPorDocumento(contatos, '123')?.id === undefined, 'CPF curto não casa');
const p = montarProjetoDaVenda(venda, '2026-12-12');
ok(p.id === idProjetoDaVenda(12) && p.id === 'proj-mtsolar-12', 'id do projeto é determinístico (idempotência)');
ok(p.valor_contratado === 25000 && p.status === 'em_andamento', 'valor e status do projeto');
ok(p.modalidade === undefined, 'modalidade não é adivinhada na Parte 1');
ok(idContatoDaVenda(12) === 'contato-mtsolar-12', 'id do contato determinístico');
ok(descreverPagamento(venda) === 'Financiamento · Banco X · 60x de R$ 520,00 · carência 90 dias', 'descrição do financiamento');
ok(descreverPagamento({ forma_pagamento: 'cartao', pagamento: { banco_maquineta: 'Stone', parcelas_qtd: 10, valor_parcela: 100 } }) === 'Cartão · maquineta Stone · 10x de R$ 100,00', 'descrição do cartão');
ok(descreverPagamento({ forma_pagamento: 'avista', pagamento: { modo: 'uma_vez' } }) === 'À vista · de uma vez', 'descrição à vista');
if (falhas) { console.error(falhas + ' falha(s)'); process.exit(1); }
console.log('Todos os testes passaram.');
