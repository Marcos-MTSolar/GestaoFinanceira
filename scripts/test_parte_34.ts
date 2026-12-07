// MT Solar - Gestão Financeira
// Testes da PARTE 34: dados da empresa (CNPJ, cabeçalho de recibos, CNAEs, sócios) e FGTS no custo fixo
// Execução: npx tsx scripts/test_parte_34.ts
import {
  cnpjValido,
  formatarCnpj,
  formatarCnae,
  somenteDigitos,
  cabecalhoEmpresa,
  dadosCadastraisPadrao,
  validarDadosCadastrais,
  listarCnaes,
} from '../src/utils/dadosEmpresa';

let passou = 0; let falhou = 0;
function igual<T>(o: T, e: T, d: string) {
  if (o === e) { console.log(`  [PASSOU] ${d}`); passou++; } else { console.error(`  [FALHOU] ${d} -> esperado ${String(e)}, obtido ${String(o)}`); falhou++; }
}

console.log('🧪 PARTE 34\n');

// --- CNPJ ---
igual(cnpjValido('51.713.487/0001-90'), true, 'CNPJ da MT Solar confere (com máscara)');
igual(cnpjValido('51713487000190'), true, 'CNPJ da MT Solar confere (só dígitos)');
igual(cnpjValido('34.892.105/0001-44'), false, 'CNPJ antigo que estava fixo no código não confere');
igual(cnpjValido('51.713.487/0001-91'), false, 'dígito verificador errado é recusado');
igual(cnpjValido('11111111111111'), false, 'dígitos repetidos são recusados');
igual(cnpjValido('1234'), false, 'tamanho errado é recusado');
igual(cnpjValido(''), false, 'vazio é recusado');
igual(cnpjValido(undefined), false, 'undefined é recusado');
igual(formatarCnpj('51713487000190'), '51.713.487/0001-90', 'formata CNPJ');
igual(formatarCnpj('123'), '123', 'CNPJ incompleto volta como veio');
igual(somenteDigitos('51.713.487/0001-90'), '51713487000190', 'só dígitos');

// --- CNAE ---
igual(formatarCnae('4742300'), '47.42-3-00', 'formata CNAE principal');
igual(formatarCnae('47.42-3-00'), '47.42-3-00', 'CNAE já formatado continua igual');
igual(formatarCnae('123'), '123', 'CNAE incompleto volta como veio');

// --- Cabeçalho de recibos ---
const cab = cabecalhoEmpresa({
  razao_social: 'MT SOLUCOES EM ENERGIA, ENGENHARIA E CONSULTORIAS LTDA',
  nome_fantasia: 'MT SOLAR ENERGIA RENOVAVEL',
  cnpj: '51713487000190',
  cidade_uf: 'JABOATÃO DOS GUARARAPES - PE',
});
igual(cab.cnpj, '51.713.487/0001-90', 'cabeçalho formata o CNPJ');
igual(cab.linhaCnpjCidade, 'CNPJ: 51.713.487/0001-90 • JABOATÃO DOS GUARARAPES - PE', 'linha de CNPJ e cidade');
igual(cab.razaoSocial, 'MT SOLUCOES EM ENERGIA, ENGENHARIA E CONSULTORIAS LTDA', 'razão social em maiúsculas');
igual(cabecalhoEmpresa({ razao_social: 'abc ltda', nome_fantasia: '', cnpj: '51713487000190', cidade_uf: '' }).razaoSocial, 'ABC LTDA', 'razão social minúscula vira maiúscula');
igual(cabecalhoEmpresa({ razao_social: 'x', nome_fantasia: '', cnpj: '51713487000190', cidade_uf: '' }).linhaCnpjCidade, 'CNPJ: 51.713.487/0001-90', 'sem cidade, só o CNPJ');
igual(cab.linhaCnpjCidade.includes('Cuiab'), false, 'nada de Cuiabá no cabeçalho');

// --- Dados cadastrais dos documentos ---
const d = dadosCadastraisPadrao();
igual(d.porte, 'ME', 'porte ME');
igual(d.data_abertura, '2023-08-07', 'abertura em 07/08/2023');
igual(d.capital_social, 100000, 'capital social R$ 100.000');
igual(d.regime_tributario, 'simples_nacional', 'regime Simples Nacional');
igual(formatarCnae(d.cnae_principal.codigo), '47.42-3-00', 'CNAE principal 47.42-3-00');
igual(d.cnaes_secundarios.length, 10, '10 CNAEs secundários');
igual(
  d.cnaes_secundarios.map((c) => formatarCnae(c.codigo)).join(' '),
  '33.21-0-00 33.29-5-99 42.21-9-02 42.21-9-03 43.21-5-00 46.69-9-99 71.12-0-00 73.19-0-02 77.39-0-99 95.21-5-00',
  'CNAEs secundários na ordem do Cartão CNPJ'
);
igual(d.socios.length, 2, 'dois sócios');
igual(d.socios.reduce((a, s) => a + s.participacao_percentual, 0), 100, 'sócios somam 100%');
igual(d.socios.filter((s) => s.administrador).map((s) => s.nome).join(','), 'Marcos Aurelio Silva do Nascimento', 'Marcos é o administrador');
igual(d.socios[1].nome, 'Tiago Henrique Pereira dos Santos', 'Tiago é sócio');
igual(validarDadosCadastrais(d).length, 0, 'dados dos documentos passam na validação');
igual(listarCnaes(d).length, 11, 'lista com 11 CNAEs');
igual(listarCnaes(d)[0].principal, true, 'principal vem primeiro');
igual(listarCnaes(d)[0].codigo, '47.42-3-00', 'código formatado na lista');
igual(d.observacoes?.includes('SEFAZ-PE'), true, 'observação lembra de atualizar a inscrição estadual');

// --- Validação ---
const base = () => JSON.parse(JSON.stringify(d)) as typeof d;
let x = base(); x.data_abertura = '07/08/2023';
igual(validarDadosCadastrais(x).some((e) => e.includes('Data de abertura')), true, 'data fora do padrão é recusada');
x = base(); x.capital_social = -1;
igual(validarDadosCadastrais(x).some((e) => e.includes('Capital')), true, 'capital negativo é recusado');
x = base(); x.capital_social = NaN;
igual(validarDadosCadastrais(x).some((e) => e.includes('Capital')), true, 'capital inválido é recusado');
x = base(); x.cnae_principal.codigo = '4742';
igual(validarDadosCadastrais(x).some((e) => e.includes('principal')), true, 'CNAE principal curto é recusado');
x = base(); x.cnaes_secundarios.push({ codigo: '12', descricao: 'x' });
igual(validarDadosCadastrais(x).some((e) => e.includes('secundário')), true, 'CNAE secundário curto é recusado');
x = base(); x.cnaes_secundarios.push({ codigo: '4742300', descricao: 'repetido' });
igual(validarDadosCadastrais(x).some((e) => e.includes('repetido')), true, 'CNAE repetido é recusado');
x = base(); x.socios[0].participacao_percentual = 60;
igual(validarDadosCadastrais(x).some((e) => e.includes('soma')), true, 'sócios que não somam 100% são recusados');
x = base(); x.socios.forEach((s) => (s.administrador = false));
igual(validarDadosCadastrais(x).some((e) => e.includes('administrador')), true, 'precisa de um administrador');
x = base(); x.socios[1].nome = '  ';
igual(validarDadosCadastrais(x).some((e) => e.includes('nome')), true, 'sócio sem nome é recusado');
x = base(); x.socios = [];
igual(validarDadosCadastrais(x).length, 0, 'sem sócios cadastrados não trava a validação');

console.log(`\nResultado: ${passou} passaram, ${falhou} falharam`);
if (falhou > 0) process.exit(1);
