import {
  acharContatoPorDocumento, montarProjetoDaVenda, montarLancamentosDaVenda, planejarCancelamento, valorAReceber, somarMesesISO, idProjetoDaVenda, idContatoDaVenda, descreverPagamento,
  type VendaMtsolar,
} from '../src/services/vendasMtsolar';

let falhas = 0;
const ok = (c: boolean, m: string) => { if (!c) { falhas++; console.error('FALHOU:', m); } else console.log('ok:', m); };

const venda: VendaMtsolar = {
  id: '12-v1', schema: 1, tipo: 'venda_aprovada', project_id: 12, versao: 1, status_caixa: 'pendente',
  criado_em: '2026-12-12T10:00:00.000Z', cliente: { nome: 'Maria', cpf_cnpj: '123.456.789-09' },
  valor_total: 25000, forma_pagamento: 'financiamento',
  pagamento: { banco: 'Banco X', parcelas_qtd: 60, valor_parcela: 520, valor_nf_servico: 9000 }, carencia_dias: 90,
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
ok(p.modalidade === 'financiado' && p.valor_servico === 9000 && p.valor_kit === 16000 && p.valor_contratado === 25000, 'financiamento: serviço = NF, kit = total - NF');
ok(valorAReceber(venda) === 9000, 'a receber em financiamento = NF de serviço');
ok(valorAReceber({ ...venda, pagamento: { banco: 'X' } }) === 0, 'financiamento sem NF: a receber = 0 (bloqueia confirmação)');
ok(somarMesesISO('2026-01-31', 1) === '2026-02-28', 'somar mês clampa dia 31 para 28');
ok(somarMesesISO('2026-11-15', 2) === '2027-01-15', 'somar mês vira o ano');
const opt = { hojeISO: '2026-12-12', contaId: 'c', contatoId: 'k', funcionarioId: 'f', categoriaReceitaVenda: 'v', categoriaReceitaServico: 's', categoriaComissao: 'm' };
const fin = montarLancamentosDaVenda({ ...venda, comissao: { valor_vendedor: 250, valor_amigo: 0 } }, opt);
ok(fin.length === 2 && fin[0].valor === 9000 && fin[0].tipo === 'receita' && fin[1].valor === 250 && fin[1].tipo === 'despesa', 'financiamento: 1 receita (NF) + 1 comissão');
ok(fin[0].id === 'lanc-mtsolar-12-rec-1' && fin[1].id === 'lanc-mtsolar-12-com', 'ids determinísticos dos lançamentos');
const cart = montarLancamentosDaVenda({ ...venda, forma_pagamento: 'cartao', pagamento: { banco_maquineta: 'Stone', parcelas_qtd: 3, valor_parcela: 100 }, comissao: null }, opt);
ok(cart.length === 1 && cart[0].valor === 25000 && cart[0].data_vencimento === '2026-12-12' && !cart[0].total_parcelas && cart[0].id === 'lanc-mtsolar-12-rec-1', 'cartão parcelado: 1 recebimento do valor total');
ok(cart[0].descricao === 'Cartão Stone · Maria' && !!cart[0].observacoes?.includes('3x de R$ 100,00'), 'cartão: parcelamento do cliente fica só na observação');
const ind = montarLancamentosDaVenda({ ...venda, forma_pagamento: 'avista', pagamento: { modo: 'uma_vez' }, comissao: { valor_vendedor: 250, valor_amigo: 1250 }, indicacao: { ativa: true, nome_amigo: 'João' } }, opt);
ok(ind.length === 2 && ind[0].valor === 25000 && ind[1].valor === 1500 && ind[1].descricao.includes('repasse ao amigo'), 'indicação: comissão única 6% com repasse descrito');
const boletoTotal = montarLancamentosDaVenda({ ...venda, forma_pagamento: 'avista', pagamento: { modo: 'boleto', boleto_tipo: 'total', valor_total: 24000 }, comissao: null }, opt);
ok(boletoTotal.length === 1 && boletoTotal[0].valor === 24000 && boletoTotal[0].forma_pagamento === 'boleto', 'boleto total: 1 recebimento');
const comPremio = montarLancamentosDaVenda({ ...venda, comissao: { valor_vendedor: 250, valor_amigo: 0, premio_meta: 1000 } }, opt);
ok(comPremio.length === 3 && comPremio[2].id === 'lanc-mtsolar-12-premio' && comPremio[2].valor === 1000 && comPremio[2].tipo === 'despesa', 'prêmio de meta vira despesa única');
const lancs = [...fin].map((l, i) => ({ ...l, status: i === 1 ? 'pago' : 'pendente' }) as any);
const plano = planejarCancelamento(lancs, 12);
ok(plano.cancelados.length === 1 && plano.jaPagos.length === 1 && plano.avisos[0].includes('descontar na próxima comissão'), 'cancelamento: cancela pendente e avisa comissão paga');
ok(idContatoDaVenda(12) === 'contato-mtsolar-12', 'id do contato determinístico');
ok(descreverPagamento(venda) === 'Financiamento · Banco X · 60x de R$ 520,00 · carência 90 dias', 'descrição do financiamento');
ok(descreverPagamento({ forma_pagamento: 'cartao', pagamento: { banco_maquineta: 'Stone', parcelas_qtd: 10, valor_parcela: 100 } }) === 'Cartão · maquineta Stone · 10x de R$ 100,00', 'descrição do cartão');
ok(descreverPagamento({ forma_pagamento: 'avista', pagamento: { modo: 'uma_vez' } }) === 'À vista · de uma vez', 'descrição à vista');
if (falhas) { console.error(falhas + ' falha(s)'); process.exit(1); }
console.log('Todos os testes passaram.');
