import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareLocalMigration } from '../src/lib/firestoreMigrationPlan.js';

const baseMachine = {
  id: 'machine-001',
  tipo: 'Notebook',
  marca: 'Marca fictícia',
  modelo: 'Modelo fictício',
  serial: 'TEST-001',
  patrimonio: 'TEST-PAT-001',
  local: 'Setor de teste',
  responsavel: 'Pessoa fictícia',
  status: 'Disponível',
  dataHora: '2026-01-10T10:00:00.000Z',
};

test('prepara máquinas únicas, consolida os meses e usa o estado mais recente', () => {
  const plan = prepareLocalMigration(
    {
      contagens: {
        '2026-01': { itens: [baseMachine] },
        '2026-02': {
          itens: [{ ...baseMachine, status: 'Manutenção', dataHora: '2026-02-12T09:30:00.000Z' }],
        },
      },
      padroes: [],
      termos: [{ id: 'nao-migrar' }],
      manutencoes: [{ id: 'nao-migrar' }],
    },
    'admin-ficticio',
  );

  assert.equal(plan.machines.length, 1);
  assert.equal(plan.machines[0].data.status, 'Manutenção');
  assert.deepEqual(plan.machines[0].data.mesesInventariados, ['2026-01', '2026-02']);
  assert.equal(plan.machines[0].data.origem, 'importacao');
  assert.equal(plan.machines[0].data.criadoPor, 'admin-ficticio');
  assert.equal(plan.models.length, 0);
  assert.equal(plan.skipped.length, 0);
});

test('converte padrões locais em modelos e não leva campos fora do esquema', () => {
  const plan = prepareLocalMigration(
    {
      contagens: {},
      padroes: [
        {
          id: 'model-001',
          prefixo: 'ABC',
          campo: 'Patrimônio',
          tipo: 'Desktop',
          marca: 'Marca fictícia',
          modelo: 'Modelo fictício',
          local: 'Sala de teste',
          habilitado: true,
          qtdCodigos: 25,
        },
      ],
    },
    'admin-ficticio',
  );

  assert.equal(plan.models.length, 1);
  assert.deepEqual(Object.keys(plan.models[0].data).sort(), [
    'atualizadoPor',
    'campo',
    'criadoPor',
    'habilitado',
    'local',
    'marca',
    'modelo',
    'prefixo',
    'tipo',
  ]);
  assert.equal(plan.models[0].data.campo, 'Patrimônio');
  assert.equal(plan.models[0].data.qtdCodigos, undefined);
});

test('ignora IDs inválidos, dados fora dos limites e datas impossíveis', () => {
  const plan = prepareLocalMigration(
    {
      contagens: {
        '2026-01': {
          itens: [
            { ...baseMachine, id: '../path' },
            { ...baseMachine, id: 'too-long', local: 'L'.repeat(161) },
            { ...baseMachine, id: 'bad-date', dataHora: 'não é data' },
          ],
        },
      },
      padroes: [
        {
          id: 'model-bad',
          prefixo: 'X',
          tipo: 'Desktop',
          marca: 'M'.repeat(101),
          modelo: 'Modelo',
        },
      ],
    },
    'admin-ficticio',
  );

  assert.equal(plan.machines.length, 0);
  assert.equal(plan.models.length, 0);
  assert.equal(plan.skipped.length, 4);
});

test('rejeita sessão ou entrada inválida antes de planejar', () => {
  assert.throws(() => prepareLocalMigration({}, ''), /inválidos/);
  assert.throws(() => prepareLocalMigration(null, 'admin-ficticio'), /inválidos/);
});
