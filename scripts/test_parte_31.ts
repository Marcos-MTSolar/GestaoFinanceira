// MT Solar - Gestão Financeira
// Testes da PARTE 31: classificação de dias e hora extra (RH/contabilidade)
// Execução: npx tsx scripts/test_parte_31.ts
import { classificarDia, contarDiasDoMes, valorHoraNormal, valorHoraExtra, percentualHoraExtra } from '../src/utils/folha/horasExtras';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}
console.log('🧪 PARTE 31\n');
igual(classificarDia('2026-12-07').tipo, 'util', '07/12/2026 é segunda (dia útil)');
igual(classificarDia('2026-12-05').tipo, 'sabado', '05/12/2026 é sábado');
igual(classificarDia('2026-12-06').tipo, 'domingo', '06/12/2026 é domingo');
igual(classificarDia('2026-12-25').tipo, 'feriado', 'Natal é feriado');
igual(classificarDia('2026-12-25').feriado?.nome, 'Natal', 'nome do feriado');
igual(classificarDia('2026-12-08', [{ data: '2026-12-08', nome: 'Municipal', abrangencia: 'municipal' }]).tipo, 'feriado', 'feriado municipal cadastrado');
igual(classificarDia('2026-02-17', [{ data: '2026-02-17', nome: 'Carnaval', abrangencia: 'facultativo' }]).tipo, 'util', 'ponto facultativo não vira feriado');

const dez = contarDiasDoMes(2026, 12);
igual(dez.util, 22, 'dezembro/2026: 22 dias úteis (sem feriado)');
igual(dez.sabado, 4, '4 sábados');
igual(dez.domingo, 4, '4 domingos');
igual(dez.feriado, 1, '1 feriado (Natal, sexta)');
igual(dez.util + dez.sabado + dez.domingo + dez.feriado, 31, 'soma = 31 dias');
igual(contarDiasDoMes(2026, 11).feriado, 3, 'novembro: Finados, Proclamação (domingo) e Consciência Negra; feriado tem precedência sobre domingo');

igual(valorHoraNormal(1621, 486.3), 9.58, 'hora normal com periculosidade (2.107,30/220)');
igual(valorHoraNormal(2000, 0), 9.09, 'hora normal 2.000/220');
igual(percentualHoraExtra('util'), 50, 'HE dia útil 50%');
igual(percentualHoraExtra('domingo'), 100, 'HE domingo 100%');
igual(valorHoraExtra(10, 'util'), 15, 'HE 50% de R$ 10,00');
igual(valorHoraExtra(10, 'feriado'), 20, 'HE 100% de R$ 10,00');
console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
