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

// --- Folha automática ---
function func(id: string, nome: string, tipo: Funcionario['tipo_contrato'], status: Funcionario['status'] = 'ativo'): Funcionario {
  return { id, nome, cargo: 'Cargo ' + nome, tipo_contrato: tipo, status } as unknown as Funcionario;
}
const custos: Record<string, { remuneracaoBruta: number; totalBeneficios: number; totalEncargosProvisoes: number; custoTotalMensal: number }> = {
  ana: { remuneracaoBruta: 2000, totalBeneficios: 440, totalEncargosProvisoes: 600, custoTotalMensal: 3040 },
  bia: { remuneracaoBruta: 1621, totalBeneficios: 300.5, totalEncargosProvisoes: 480.25, custoTotalMensal: 2401.75 },
  socio: { remuneracaoBruta: 3242, totalBeneficios: 500, totalEncargosProvisoes: 0, custoTotalMensal: 3742 },
  pj: { remuneracaoBruta: 1000, totalBeneficios: 0, totalEncargosProvisoes: 0, custoTotalMensal: 1000 },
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
igual(linhas[0].custoMensal, 3040, 'custo mensal da Ana');
igual(linhas[0].grupo, 'clt', 'grupo CLT');
igual(linhas[3].grupo, 'prolabore', 'grupo pró-labore');
igual(montarLinhasFolhaFixa([func('ana', 'Ana', 'CLT', 'afastado')], (f) => custos[f.id]).length, 1, 'afastado ainda gera custo');
igual(montarLinhasFolhaFixa([func('ana', 'Ana', 'CLT', 'ferias')], (f) => custos[f.id]).length, 1, 'em férias ainda gera custo');

// --- Resumo ---
const manuais: CustoFixo[] = [
  { ...base, id: 'a', descricao: 'Aluguel A', categoria: 'Aluguel', valor: 1400 },
  { ...base, id: 'b', descricao: 'Aluguel B', categoria: 'Aluguel', valor: 800 },
  { ...base, id: 'c', descricao: 'Contabilidade', categoria: 'Contabilidade', valor: 1200 },
  { ...base, id: 'd', descricao: 'Desativado', categoria: 'Seguro', valor: 700, ativo: false },
];
const r = resumirCustosFixos(manuais, linhas);
igual(r.folhaClt, 5441.75, 'folha CLT = 3.040 + 2.401,75');
igual(r.folhaOutrosContratos, 1000, 'outros contratos');
igual(r.prolabore, 3742, 'pró-labore');
igual(r.totalFolha, 10183.75, 'total da folha');
igual(r.totalManuais, 3400, 'manuais ativos (desativado fora da soma)');
igual(r.quantidadeManuaisAtivos, 3, '3 itens ativos');
igual(r.totalGeral, 13583.75, 'total geral = folha + manuais');
igual(r.totalSemProlabore, 9841.75, 'sem pró-labore = total geral - 3.742');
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
