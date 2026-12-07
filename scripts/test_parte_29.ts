// MT Solar - Gestão Financeira
// Testes da PARTE 29: notas fiscais em projetos e serviços
// Execução: npx tsx scripts/test_parte_29.ts
import { resumirNotasFiscais, validarNotaFiscal } from '../src/utils/notasFiscais';
import type { NotaFiscalProjeto } from '../src/types';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}
const n = (numero: string, valor: number, tipo: NotaFiscalProjeto['tipo'] = 'servico', cancelada = false): NotaFiscalProjeto =>
  ({ id: numero, numero, valor, tipo, data_emissao: '2026-12-01', cancelada });

console.log('🧪 PARTE 29\n');
const r = resumirNotasFiscais([n('10', 6000), n('11', 4000, 'produto'), n('12', 999, 'servico', true)], 12000);
igual(r.quantidade, 2, 'cancelada não conta');
igual(r.totalEmitido, 10000, 'total emitido 10.000');
igual(r.saldoAEmitir, 2000, 'saldo a emitir 2.000');
igual(r.percentualEmitido, 83.33, 'percentual 83,33%');
igual(r.excedeContrato, false, 'não excede');
igual(r.porTipo.produto, 4000, 'produto 4.000');
igual(resumirNotasFiscais([n('1', 15000)], 12000).excedeContrato, true, 'excede o contrato');
igual(resumirNotasFiscais(undefined, 5000).totalEmitido, 0, 'sem notas');
igual(resumirNotasFiscais([n('1', 100)], 0).percentualEmitido, 0, 'sem valor contratado não divide por zero');
igual(resumirNotasFiscais([n('1', 0.1), n('2', 0.2)], 1).totalEmitido, 0.3, 'soma sem ruído de ponto flutuante');

const base = { numero: '20', valor: 100, data_emissao: '2026-12-01' };
igual(validarNotaFiscal(base, [n('10', 1)]), null, 'nota válida');
igual(validarNotaFiscal({ ...base, numero: ' ' }, []), 'Informe o número da nota fiscal.', 'número vazio');
igual(validarNotaFiscal({ ...base, valor: 0 }, []), 'Informe um valor maior que zero.', 'valor zero');
igual(validarNotaFiscal({ ...base, data_emissao: '' }, []), 'Informe a data de emissão.', 'data vazia');
igual(validarNotaFiscal({ ...base, numero: '10' }, [n('10', 1)]) !== null, true, 'número duplicado');
igual(validarNotaFiscal({ ...base, numero: '10' }, [n('10', 1, 'servico', true)]), null, 'número de nota cancelada pode repetir');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
