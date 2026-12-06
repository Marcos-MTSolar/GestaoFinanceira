// MT Solar - Gestão Financeira
// Testes da PARTE 25: inferência de ano no parser Sicoob PDF (extrato com lançamento datado após o fim do período)
// Execução: npx tsx scripts/test_parte_25.ts

import { inferirAno } from '../src/utils/extrato/parsers/sicoobPdf';

let passou = 0;
let falhou = 0;

function asserir(condicao: boolean, descricao: string, detalhe?: string): void {
  if (condicao) { console.log(`  [PASSOU] ${descricao}`); passou++; }
  else { console.error(`  [FALHOU] ${descricao}${detalhe ? ` -> ${detalhe}` : ''}`); falhou++; }
}

function igual(obtido: string, esperado: string, descricao: string): void {
  asserir(obtido === esperado, descricao, `esperado ${esperado}, obtido ${obtido}`);
}

console.log('🧪 PARTE 25 — inferirAno (Sicoob PDF)\n');

console.log('--- Período dentro do mesmo ano ---');
igual(inferirAno('07/12', '2026-12-01', '2026-12-06'), '2026-12-07', '07/12 depois do fim do período (caso real do bug) fica em 2026');
igual(inferirAno('30/11', '2026-12-01', '2026-12-06'), '2026-11-30', '30/11 (saldo anterior) fica em 2026');
igual(inferirAno('01/12', '2026-12-01', '2026-12-06'), '2026-12-01', '01/12 dentro do período');
igual(inferirAno('06/12', '2026-12-01', '2026-12-06'), '2026-12-06', '06/12 (último dia) dentro do período');
igual(inferirAno('31/10', '2026-10-01', '2026-10-31'), '2026-10-31', 'período mensal completo');
igual(inferirAno('15/03', '2026-01-01', '2026-06-30'), '2026-03-15', 'período semestral no mesmo ano');

console.log('\n--- Período que vira o ano (regra do ano anterior preservada) ---');
igual(inferirAno('28/12', '2025-12-20', '2026-01-05'), '2025-12-28', '28/12 em 20/12/2025–05/01/2026 é 2025');
igual(inferirAno('02/01', '2025-12-20', '2026-01-05'), '2026-01-02', '02/01 em 20/12/2025–05/01/2026 é 2026');
igual(inferirAno('05/01', '2025-12-20', '2026-01-05'), '2026-01-05', '05/01 (último dia) é 2026');

console.log('\n--- Data com ano explícito ---');
igual(inferirAno('07/12/2026', '2026-12-01', '2026-12-06'), '2026-12-07', 'dd/mm/aaaa é mantida');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
