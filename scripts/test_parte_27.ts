// MT Solar - Gestão Financeira
// Testes da PARTE 27: INSS progressivo, INSS do sócio, feriados nacionais, dias de trabalho, VT e alimentação
// Execução: npx tsx scripts/test_parte_27.ts

import { calcularInssEmpregado, calcularInssProlabore, SALARIO_MINIMO_2026, TETO_INSS_2026 } from '../src/utils/folha/inss';
import { calcularDescontosRecorrentes } from '../src/utils/descontos';
import {
  feriadosNacionais, diasDeTrabalhoDoMes, calcularValeTransporte, calcularAlimentacao, domingoDePascoa,
} from '../src/utils/folha/diasUteis';

let passou = 0;
let falhou = 0;
function igual<T>(obtido: T, esperado: T, desc: string): void {
  if (obtido === esperado) { console.log(`  [PASSOU] ${desc}`); passou++; }
  else { console.error(`  [FALHOU] ${desc} -> esperado ${String(esperado)}, obtido ${String(obtido)}`); falhou++; }
}

console.log('🧪 PARTE 27\n');
console.log('--- INSS do empregado: valores do extrato mensal da contabilidade (11/2026) ---');
igual(SALARIO_MINIMO_2026, 1621, 'salário mínimo 2026');
igual(calcularInssEmpregado(1621), 121.57, 'R$ 1.621,00 -> 121,57');
igual(calcularInssEmpregado(2107.3), 165.33, 'R$ 2.107,30 (Alisson/Paulo com periculosidade) -> 165,33');
igual(calcularInssEmpregado(2600), 209.68, 'R$ 2.600,00 (Witally) -> 209,68');
igual(calcularInssEmpregado(1800), 137.68, 'R$ 1.800,00 (Manoel) -> 137,68');
igual(calcularInssEmpregado(1740), 132.28, 'R$ 1.740,00 (Soraia) -> 132,28');
igual(calcularInssEmpregado(0), 0, 'zero');
igual(calcularInssEmpregado(10000), calcularInssEmpregado(TETO_INSS_2026), 'acima do teto não aumenta');
igual(calcularInssEmpregado(TETO_INSS_2026), 988.07, 'no teto 8.475,55 (truncando cada faixa)');

console.log('\n--- INSS do sócio (pró-labore) ---');
igual(calcularInssProlabore(3242), 356.62, 'pró-labore 3.242,00 -> 356,62 (extrato da contabilidade)');
igual(calcularInssProlabore(5000), 550, '5.000,00 -> 550,00');
igual(calcularInssProlabore(20000), 932.31, 'limitado ao teto -> 932,31');

console.log('\n--- Feriados nacionais ---');
const p26 = domingoDePascoa(2026);
igual(`${p26.dia}/${p26.mes}`, '5/4', 'Páscoa 2026 = 05/04');
const f26 = feriadosNacionais(2026).map(f => f.data);
igual(f26.length, 10, '10 feriados nacionais');
igual(f26.includes('2026-04-03'), true, 'Sexta-feira Santa 03/04/2026');
igual(f26.includes('2026-11-20'), true, 'Consciência Negra 20/11');
igual(f26.includes('2026-02-17'), false, 'Carnaval não é feriado nacional');

console.log('\n--- Dias de trabalho (segunda a sexta) ---');
igual(diasDeTrabalhoDoMes(2026, 12).length, 22, 'dezembro/2026 = 22 dias (23 úteis - Natal)');
igual(diasDeTrabalhoDoMes(2026, 11).length, 19, 'novembro/2026 = 19 dias (21 úteis - Finados 02/11 - Consciência Negra 20/11; 15/11 é domingo)');
igual(diasDeTrabalhoDoMes(2026, 12, { feriadosExtras: [{ data: '2026-12-08', nome: 'Feriado municipal (exemplo)', abrangencia: 'municipal' }] }).length, 21, 'feriado municipal extra desconta 1 dia');
igual(diasDeTrabalhoDoMes(2026, 12, { trabalhaSabado: true }).length, 26, 'com sábado: 22 + 4 sábados');

console.log('\n--- Vale-transporte (recibos de 12/2026) ---');
const dias = diasDeTrabalhoDoMes(2026, 12).length;
const vt2000 = calcularValeTransporte({ valorPassagem: 4.5, passagensPorDia: 2, diasTrabalhados: dias, salarioBase: 2000 });
igual(vt2000.quantidade, 44, '44 vales');
igual(vt2000.custoTotal, 198, 'custo R$ 198,00');
igual(vt2000.descontoEmpregado, 120, 'desconto R$ 120,00 (6% de 2.000)');
igual(vt2000.custoEmpresa, 78, 'custo da empresa R$ 78,00');
const vtMin = calcularValeTransporte({ valorPassagem: 4.5, passagensPorDia: 2, diasTrabalhados: dias, salarioBase: 1621 });
igual(vtMin.descontoEmpregado, 97.26, 'desconto R$ 97,26 (6% de 1.621)');
const vtLic = calcularValeTransporte({ valorPassagem: 4.5, passagensPorDia: 2, diasTrabalhados: 1, salarioBase: 1740 });
igual(vtLic.custoTotal, 9, '2 vales = R$ 9,00 (Soraia, licença)');

console.log('\n--- Alimentação ---');
igual(calcularAlimentacao(20, dias), 440, 'R$ 20,00 x 22 dias = R$ 440,00');
igual(calcularAlimentacao(25, 0), 0, 'sem dias = zero');

console.log('\n--- Descontos recorrentes automáticos ---');
const recs = calcularDescontosRecorrentes(
  [
    { id: 'a', nome: 'INSS', tipo: 'inss_clt', valor: 0, base: 'bruto', ativo: true },
    { id: 'b', nome: 'Vale-transporte', tipo: 'percentual', valor: 6, base: 'salario_base', ativo: true },
  ],
  { salarioBase: 2000, bruto: 2600 }
);
igual(recs[0].valor, 209.68, 'INSS CLT automático sobre o bruto 2.600,00');
igual(recs[1].valor, 120, 'VT 6% sobre o salário base');
const socio = calcularDescontosRecorrentes([{ id: 's', nome: 'INSS do sócio', tipo: 'inss_prolabore', valor: 11, base: 'bruto', ativo: true }], { salarioBase: 3242, bruto: 3242 });
igual(socio[0].valor, 356.62, 'INSS do sócio automático sobre 3.242,00');
igual(calcularDescontosRecorrentes([{ id: 'x', nome: 'INSS', tipo: 'inss_clt', valor: 0, base: 'bruto', ativo: false }], { salarioBase: 2000, bruto: 2600 }).length, 0, 'desconto inativo é ignorado');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
