// MT Solar - Gestão Financeira
// Testes da PARTE 33: custos fixos mensais (folha automática + itens manuais)
// Execução: npx tsx scripts/test_parte_33.ts
import {
  custosFixosPadrao,
  validarCustoFixo,
  diaNoMes,
  lerValorMonetario,
  montarLinhasFolhaFixa,
  resumirCustosFixos,
  ordenarPorVencimento,
  CATEGORIAS_CUSTO_FIXO,
} from '../src/utils/custosFixos';
import type { CustoFixo, Funcionario } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

console.log('🧪 PARTE 33\n');

// --- Itens que já vêm preenchidos ---
const contas = [{ id: 'c-san', nome: 'Santander' }, { id: 'c-sic', nome: 'Sicoob' }];
const padrao = custosFixosPadrao(contas);
igual(padrao.length, 5, 'sugestão inicial tem 5 itens');
igual(padrao.map((p) => p.id).join(','), 'cf-aluguel-escritorio,cf-aluguel-deposito,cf-internet-escritorio,cf-internet-deposito,cf-contabilidade', 'ids fixos e ordem');
igual(Math.round(padrao.reduce((a, p) => a + p.valor, 0) * 100) / 100, 3554.9, 'soma dos itens iniciais = 3.554,90');
igual(padrao.find((p) => p.id === 'cf-aluguel-escritorio')?.valor, 1400, 'aluguel do escritório 1.400');
igual(padrao.find((p) => p.id === 'cf-aluguel-escritorio')?.dia_vencimento, 15, 'aluguel do escritório vence dia 15');
igual(padrao.find((p) => p.id === 'cf-aluguel-deposito')?.valor, 800, 'aluguel do depósito 800');
igual(padrao.find((p) => p.id === 'cf-aluguel-deposito')?.dia_vencimento, 20, 'aluguel do depósito vence dia 20');
igual(padrao.find((p) => p.id === 'cf-contabilidade')?.valor, 1200, 'contabilidade 1.200');
igual(padrao.find((p) => p.id === 'cf-contabilidade')?.dia_vencimento, 10, 'contabilidade vence dia 10');
igual(padrao.find((p) => p.id === 'cf-internet-escritorio')?.valor, 89.9, 'internet do escritório 89,90');
igual(padrao.find((p) => p.id === 'cf-internet-deposito')?.valor, 65, 'internet do depósito 65');
igual(padrao.find((p) => p.id === 'cf-aluguel-escritorio')?.conta_id, 'c-sic', 'aluguel do escritório sai do Sicoob');
igual(padrao.find((p) => p.id === 'cf-contabilidade')?.conta_id, 'c-san', 'contabilidade sai do Santander');
igual(custosFixosPadrao([]).find((p) => p.id === 'cf-contabilidade')?.conta_id, undefined, 'sem a conta cadastrada, deixa em branco');
igual(padrao.every((p) => p.ativo), true, 'todos começam ativos');
igual(padrao.every((p) => (CATEGORIAS_CUSTO_FIXO as readonly string[]).includes(p.categoria)), true, 'categorias existem na lista');
igual(padrao.every((p) => validarCustoFixo(p, padrao.filter((o) => o.id !== p.id)) === null), true, 'todos os itens iniciais são válidos');

// --- Validação ---
const base: CustoFixo = { id: 'x', descricao: 'Seguro da Toro', categoria: 'Seguro', valor: 500, dia_vencimento: 5, ativo: true };
igual(validarCustoFixo(base, padrao), null, 'custo válido');
igual(validarCustoFixo({ ...base, descricao: '  ' }, padrao), 'Informe a descrição do custo.', 'sem descrição');
igual(validarCustoFixo({ ...base, categoria: '' }, padrao), 'Escolha a categoria.', 'sem categoria');
igual(validarCustoFixo({ ...base, valor: 0 }, padrao), 'Informe um valor maior que zero.', 'valor zero');
igual(validarCustoFixo({ ...base, valor: -10 }, padrao), 'Informe um valor maior que zero.', 'valor negativo');
igual(validarCustoFixo({ ...base, valor: NaN }, padrao), 'Informe um valor maior que zero.', 'valor inválido');
igual(validarCustoFixo({ ...base, dia_vencimento: 0 }, padrao), 'O dia do vencimento deve ficar entre 1 e 31.', 'dia 0');
igual(validarCustoFixo({ ...base, dia_vencimento: 32 }, padrao), 'O dia do vencimento deve ficar entre 1 e 31.', 'dia 32');
igual(validarCustoFixo({ ...base, dia_vencimento: 10.5 }, padrao), 'O dia do vencimento deve ficar entre 1 e 31.', 'dia fracionado');
igual(validarCustoFixo({ ...base, descricao: 'contabilidade' }, padrao), 'Já existe um custo fixo com essa descrição.', 'descrição repetida (ignora maiúsculas)');
igual(validarCustoFixo({ ...padrao[0], valor: 1500 }, padrao), null, 'editar o próprio item não conta como repetido');

// --- Dia do vencimento em meses curtos ---
igual(diaNoMes(31, 2026, 2), 28, 'dia 31 em fevereiro/2026 vira 28');
igual(diaNoMes(31, 2028, 2), 29, 'dia 31 em fevereiro/2028 (bissexto) vira 29');
igual(diaNoMes(31, 2026, 4), 30, 'dia 31 em abril vira 30');
igual(diaNoMes(15, 2026, 12), 15, 'dia 15 em dezembro continua 15');

// --- Leitura do valor digitado ---
igual(lerValorMonetario('1.400,00'), 1400, '"1.400,00" = 1400');
igual(lerValorMonetario('1400,5'), 1400.5, '"1400,5" = 1400,50');
igual(lerValorMonetario('89,90'), 89.9, '"89,90"');
igual(lerValorMonetario('89.90'), 89.9, '"89.90" com ponto decimal');
igual(lerValorMonetario('R$ 65'), 65, '"R$ 65"');
igual(lerValorMonetario('1.400'), 1400, '"1.400" é mil e quatrocentos');
igual(lerValorMonetario(''), 0, 'vazio = 0');
igual(lerValorMonetario('abc'), 0, 'texto inválido = 0');

// --- Folha automática: o fixo é o que se paga (remuneração, benefícios, FGTS e INSS); só a reserva de 13º/férias fica de fora ---
function func(id: string, nome: string, tipo: Funcionario['tipo_contrato'], status: Funcionario['status'] = 'ativo'): Funcionario {
  return { id, nome, cargo: 'Cargo ' + nome, tipo_contrato: tipo, status } as unknown as Funcionario;
}
type Calc = ReturnType<Parameters<typeof montarLinhasFolhaFixa>[1]>;
const custos: Record<string, Calc> = {
  ana: { remuneracaoBruta: 2000, totalBeneficios: 440, fgts: 160, provisaoFerias: 222.2, provisao13: 166.6, totalEncargosProvisoes: 548.8, custoTotalMensal: 2988.8 },
  bia: { remuneracaoBruta: 1621, totalBeneficios: 300.5, fgts: 129.68, provisaoFerias: 180.1, provisao13: 135.03, totalEncargosProvisoes: 444.81, custoTotalMensal: 2366.31 },
  socio: { remuneracaoBruta: 3242, totalBeneficios: 500, totalEncargosProvisoes: 0, custoTotalMensal: 3742 },
  pj: { remuneracaoBruta: 1000, totalBeneficios: 0, totalEncargosProvisoes: 0, custoTotalMensal: 1000 },
  anexo4: { remuneracaoBruta: 1000, totalBeneficios: 0, inssPatronal: 200, fgts: 80, provisaoFerias: 111.1, provisao13: 83.3, totalEncargosProvisoes: 474.4, custoTotalMensal: 1474.4 },
  fora: { remuneracaoBruta: 9999, totalBeneficios: 0, totalEncargosProvisoes: 0, custoTotalMensal: 9999 },
};
const lista = [
  func('socio', 'Marcos', 'prolabore'),
  func('bia', 'Bia', 'CLT'),
  func('ana', 'Ana', 'CLT'),
  func('pj', 'Paulo', 'PJ'),
  func('fora', 'Desligado', 'CLT', 'desligado'),
];
const linhas = montarLinhasFolhaFixa(lista, (f) => custos[f.id]);
igual(linhas.length, 4, 'desligado fica de fora');
igual(linhas.map((l) => l.nome).join(','), 'Ana,Bia,Paulo,Marcos', 'ordem: CLT, outros contratos, pró-labore');
igual(linhas[0].pagoMensal, 2600, 'Ana: pago = remuneração 2.000 + benefícios 440 + FGTS 160');
igual(linhas[0].fgts, 160, 'Ana: FGTS aparece em coluna própria e já está no pago');
igual(linhas[0].reserva, 388.8, 'Ana: reserva = férias 222,20 + 13º 166,60');
igual(linhas[0].custoComEncargos, 2988.8, 'Ana: custo completo continua igual ao da tela Funcionários');
igual(linhas[0].grupo, 'clt', 'grupo CLT');
igual(linhas[3].grupo, 'prolabore', 'grupo pró-labore');
igual(linhas[3].pagoMensal, 3742, 'sócio: pago = pró-labore + alimentação');
igual(linhas[3].reserva, 0, 'sócio não tem reserva de 13º');
igual(montarLinhasFolhaFixa([func('ana', 'Ana', 'CLT', 'afastado')], (f) => custos[f.id]).length, 1, 'afastado ainda gera custo');
igual(montarLinhasFolhaFixa([func('ana', 'Ana', 'CLT', 'ferias')], (f) => custos[f.id]).length, 1, 'em férias ainda gera custo');
const a4 = montarLinhasFolhaFixa([func('anexo4', 'Anexo 4', 'CLT')], (f) => custos[f.id])[0];
igual(a4.inssPatronal, 200, 'INSS patronal (Anexo IV) aparece');
igual(a4.pagoMensal, 1280, 'INSS patronal e FGTS entram no que se paga todo mês (1.000 + 200 + 80)');
igual(a4.fgts, 80, 'FGTS do Anexo IV');

// --- Resumo ---
const manuais: CustoFixo[] = [
  { ...base, id: 'a', descricao: 'Aluguel A', categoria: 'Aluguel', valor: 1400 },
  { ...base, id: 'b', descricao: 'Aluguel B', categoria: 'Aluguel', valor: 800 },
  { ...base, id: 'c', descricao: 'Contabilidade', categoria: 'Contabilidade', valor: 1200 },
  { ...base, id: 'd', descricao: 'Desativado', categoria: 'Seguro', valor: 700, ativo: false },
];
const r = resumirCustosFixos(manuais, linhas);
igual(r.folhaClt, 4651.18, 'folha CLT paga = 2.600 + 2.051,18');
igual(r.folhaOutrosContratos, 1000, 'outros contratos');
igual(r.prolabore, 3742, 'pró-labore');
igual(r.totalFolha, 9393.18, 'total da folha paga (com FGTS)');
igual(r.totalFgts, 289.68, 'FGTS total (informativo, já está na folha paga)');
igual(r.totalReserva, 703.93, 'reserva total de 13º e férias (fora do fixo)');
igual(r.totalFolhaComEncargos, 10097.11, 'custo completo = pago (com FGTS) + reserva');
igual(r.totalFolhaComEncargos, linhas.reduce((a, l) => Math.round((a + l.custoComEncargos) * 100) / 100, 0), 'custo completo bate com a soma da tela Funcionários');
igual(r.totalManuais, 3400, 'manuais ativos (desativado fora da soma)');
igual(r.quantidadeManuaisAtivos, 3, '3 itens ativos');
igual(r.totalGeral, 12793.18, 'total fixo = folha paga (com FGTS) + manuais, sem a reserva');
igual(r.totalSemProlabore, 9051.18, 'sem pró-labore = total fixo - 3.742');
igual(r.porCategoria[0].categoria, 'Aluguel', 'categoria maior primeiro');
igual(r.porCategoria[0].total, 2200, 'aluguéis somam 2.200');
igual(r.porCategoria.some((p) => p.categoria === 'Seguro'), false, 'categoria só com item desativado não aparece');
const vazio = resumirCustosFixos([], []);
igual(vazio.totalGeral, 0, 'sem dados, total zero');

// --- Ordenação ---
const ord = ordenarPorVencimento(padrao);
igual(ord.map((o) => o.dia_vencimento).join(','), '3,10,15,20,21', 'ordenado pelo dia do vencimento');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
