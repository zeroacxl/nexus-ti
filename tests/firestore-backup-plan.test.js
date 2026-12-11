import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCompatibilityDocuments,
  assertCloudAdminSession,
  buildFirestoreDocuments,
  CLOUD_COLLECTIONS,
  executeBatchedUpserts,
  mergeCloudBackup,
  prepareCloudBackup,
  previewCloudBackup,
  restoreCloudDatabase,
  summarizeCloudDatabase,
} from '../src/lib/firestoreBackupPlan.js';

function makeFixture() {
  const locations = Array.from({ length: 48 }, (_, index) => `Unidade fictícia ${index + 1}`);
  return {
    versao: 1,
    config: {
      orgao: 'Órgão fictício',
      setor: 'TI de demonstração',
      cidade: 'Rio Branco - AC',
      diaAlerta: 25,
      tipos: ['Desktop', 'Notebook', 'Monitor'],
      statusLista: ['Disponível', 'Manutenção', 'Locado'],
      responsavelTI: 'Responsável fictício',
      responsaveisTI: ['Responsável fictício', 'Equipe fictícia'],
      locais: locations,
      localAtual: locations[0],
      ultimoMes: '2026-11',
      autoAddPadrao: true,
      tamPrefixo: 3,
      iniciado: true,
    },
    contagens: {
      '2026-10': {
        criadaEm: '2026-10-01T10:00:00.000Z',
        validada: true,
        validadaEm: '2026-10-31T10:00:00.000Z',
        itens: [
          {
            id: 'item-outubro-001',
            tipo: 'Notebook',
            marca: 'Marca fictícia',
            modelo: 'Modelo fictício',
            serial: 'FICT-001',
            patrimonio: 'PAT-FICT-001',
            local: locations[0],
            responsavel: 'Pessoa fictícia',
            status: 'Disponível',
            dataHora: '2026-10-10T10:00:00.000Z',
            origem: 'manual',
            repeticao: 3,
            observacaoOpcional: 'Campo extra fictício',
            historicoTransferencias: [
              { id: 'evento-outubro', de: 'Setor fictício', para: locations[0] },
            ],
          },
        ],
      },
      '2026-11': {
        criadaEm: '2026-11-01T10:00:00.000Z',
        validada: false,
        validadaEm: '',
        itens: Array.from({ length: 7 }, (_, index) => ({
          id: `item-novembro-${index + 1}`,
          tipo: index % 2 ? 'Desktop' : 'Notebook',
          marca: 'Marca fictícia',
          modelo: `Modelo fictício ${index + 1}`,
          serial: `FICT-NOV-${index + 1}`,
          patrimonio: `PAT-FICT-NOV-${index + 1}`,
          local: locations[index],
          responsavel: 'Pessoa fictícia',
          status: 'Disponível',
          dataHora: `2026-11-${String(index + 1).padStart(2, '0')}T10:00:00.000Z`,
          origem: 'manual',
        })),
      },
    },
    padroes: Array.from({ length: 12 }, (_, index) => ({
      id: `padrao-ficticio-${index + 1}`,
      prefixo: `FIC${String(index + 1).padStart(2, '0')}`,
      campo: index % 2 ? 'Patrimônio' : 'Serial',
      tipo: 'Desktop',
      marca: 'Marca fictícia',
      modelo: `Modelo padrão fictício ${index + 1}`,
      local: locations[index],
      habilitado: true,
      codigoSequencial: 100 + index,
    })),
    termoSeq: { '2026-10': 4, '2026-11': 14 },
    manutencaoSeq: 5,
    manutencoes: Array.from({ length: 5 }, (_, index) => ({
      id: `manutencao-ficticia-${index + 1}`,
      numero: `MNT-2026-${index + 1}`,
      patrimonio: `PAT-MNT-${index + 1}`,
      descricao: 'Descrição de manutenção fictícia',
      status: index === 0 ? 'Em andamento' : 'Concluída',
      solicitadaEm: `2026-11-${String(index + 1).padStart(2, '0')}T10:00:00.000Z`,
      camposOpcionais: { nota: 'Informação fictícia preservada' },
    })),
    termos: Array.from({ length: 14 }, (_, index) => ({
      id: `termo-ficticio-${index + 1}`,
      numero: `TRM-2026-${index + 1}`,
      mes: '2026-11',
      responsavel: `Pessoa fictícia ${index + 1}`,
      itens: [`item-novembro-${(index % 7) + 1}`],
      emitidoEm: `2026-11-${String((index % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
      opcional: 'Campo fictício',
    })),
    auditoria: Array.from({ length: 4 }, (_, index) => ({
      id: `auditoria-ficticia-${index + 1}`,
      tipo: 'teste-ficticio',
      em: `2026-11-${String(index + 1).padStart(2, '0')}T10:00:00.000Z`,
      descricao: 'Evento de auditoria fictício',
    })),
  };
}

test('valida e resume backup fictício integral, preservando campos e histórico opcionais', () => {
  const prepared = prepareCloudBackup(makeFixture());
  const counts = summarizeCloudDatabase(prepared.database);
  assert.equal(prepared.versao, 1);
  assert.equal(prepared.database.config.locais.length, 48);
  assert.equal(counts.padroes, 12);
  assert.equal(counts.meses, 2);
  assert.equal(prepared.database.contagens['2026-11'].itens.length, 7);
  assert.equal(counts.manutencoes, 5);
  assert.equal(counts.termos, 14);
  assert.equal(counts.auditoria, 4);
  assert.equal(
    prepared.database.contagens['2026-10'].itens[0].observacaoOpcional,
    'Campo extra fictício',
  );
  assert.equal(
    prepared.database.contagens['2026-10'].itens[0].historicoTransferencias[0].id,
    'evento-outubro',
  );
  assert.equal(
    prepared.database.manutencoes[0].camposOpcionais.nota,
    'Informação fictícia preservada',
  );
});

test('exige sessão atual e perfil de administrador ativo para qualquer importação cloud', () => {
  const user = { uid: 'admin-ficticio' };
  const activeAdmin = { perfil: 'admin', ativo: true };
  assert.doesNotThrow(() => assertCloudAdminSession(user, user, activeAdmin));
  assert.throws(() => assertCloudAdminSession(user, { uid: 'outra-sessao' }, activeAdmin), {
    code: 'auth/unauthenticated',
  });
  assert.throws(() => assertCloudAdminSession(user, user, { perfil: 'usuario', ativo: true }), {
    code: 'permission-denied',
  });
  assert.throws(() => assertCloudAdminSession(user, user, { perfil: 'admin', ativo: false }), {
    code: 'permission-denied',
  });
});

test('prepara IDs ausentes deterministicamente e rejeita versão ou estrutura incompatível', () => {
  const fixture = makeFixture();
  fixture.termos[0].id = undefined;
  fixture.padroes[0].id = 'modelo.legacy-001';
  const first = prepareCloudBackup(fixture);
  const second = prepareCloudBackup(fixture);
  assert.match(first.database.termos[0].id, /^backup_termos_/);
  assert.equal(first.database.termos[0].id, second.database.termos[0].id);
  assert.equal(first.database.padroes[0].id, 'modelo.legacy-001');
  fixture.termos[1].id = 'id/inválido';
  assert.throws(() => prepareCloudBackup(fixture), /identificador incompatível/i);
  assert.throws(
    () => prepareCloudBackup({ ...fixture, versao: 2 }),
    /versão de backup incompatível/i,
  );
  assert.throws(
    () => prepareCloudBackup({ ...fixture, contagens: { invalido: {} } }),
    /contagens/i,
  );
});

test('faz merge idempotente, mantém os atuais, une listas e usa maiores sequências', () => {
  const backup = prepareCloudBackup(makeFixture()).database;
  const current = {
    ...makeFixture(),
    config: {
      ...makeFixture().config,
      locais: ['Unidade cloud fictícia', 'Unidade fictícia 1'],
      tipos: ['Servidor cloud fictício'],
    },
    padroes: [{ id: 'padrao-ficticio-1', prefixo: 'CLOUD', observacaoCloud: true }],
    contagens: {
      '2026-11': {
        validada: true,
        validadaEm: '2026-12-01T10:00:00.000Z',
        itens: [{ id: 'item-novembro-1', tipo: 'Desktop', campoCloud: 'preservado' }],
      },
    },
    termoSeq: { '2026-11': 30, '2026-12': 2 },
    manutencaoSeq: 20,
    auditoria: [{ id: 'auditoria-cloud', descricao: 'Evento atual fictício' }],
  };
  const once = mergeCloudBackup(current, backup);
  const twice = mergeCloudBackup(once, backup);
  assert.deepEqual(summarizeCloudDatabase(twice), summarizeCloudDatabase(once));
  assert.deepEqual(twice.config.locais.slice(0, 2), [
    'Unidade cloud fictícia',
    'Unidade fictícia 1',
  ]);
  assert.ok(twice.config.locais.includes('Unidade fictícia 48'));
  assert.ok(twice.config.tipos.includes('Servidor cloud fictício'));
  assert.equal(twice.termoSeq['2026-11'], 30);
  assert.equal(twice.termoSeq['2026-12'], 2);
  assert.equal(twice.manutencaoSeq, 20);
  assert.equal(twice.contagens['2026-11'].validada, true);
  assert.equal(
    twice.contagens['2026-11'].itens.find(item => item.id === 'item-novembro-1').campoCloud,
    'preservado',
  );
  assert.ok(twice.auditoria.some(item => item.id === 'auditoria-cloud'));
  assert.equal(twice.padroes.find(item => item.id === 'padrao-ficticio-1').observacaoCloud, true);
});

test('prévia discrimina backup, nuvem e resultado; compatibilidade agrega máquinas por IDs e meses', () => {
  const backup = prepareCloudBackup(makeFixture()).database;
  const preview = previewCloudBackup(backup, backup);
  assert.equal(preview.backup.itensContados, 8);
  assert.equal(preview.cloud.itensContados, 8);
  assert.equal(preview.conflitosMesclados, 8 + 12 + 5 + 14 + 4);
  const compatibility = buildCompatibilityDocuments(backup, 'admin-ficticio');
  const machine = compatibility.find(
    item => item.collection === 'maquinas' && item.id === 'item-novembro-1',
  );
  const pattern = compatibility.find(item => item.collection === 'modelos');
  assert.deepEqual(machine.data.mesesInventariados, ['2026-11']);
  assert.equal(machine.data.criadoPor, 'admin-ficticio');
  assert.equal(pattern.id, 'padrao-ficticio-1');
});

test('mapeia o banco em coleções Firestore separadas e reconstrói o schema usado pela UI', () => {
  const fixture = makeFixture();
  fixture.campoRaizOpcional = { historico: ['Campo fictício'] };
  const database = prepareCloudBackup(fixture).database;
  const writes = buildFirestoreDocuments(database);
  const byCollection = Object.groupBy(writes, write => write.collection);
  assert.equal(byCollection[CLOUD_COLLECTIONS.config].length, 1);
  assert.equal(byCollection[CLOUD_COLLECTIONS.sequences].length, 1);
  assert.equal(byCollection[CLOUD_COLLECTIONS.patterns].length, 12);
  assert.equal(byCollection[CLOUD_COLLECTIONS.counts].length, 2);
  assert.equal(byCollection[CLOUD_COLLECTIONS.countItems].length, 8);
  assert.equal(byCollection[CLOUD_COLLECTIONS.assets].length, 8);
  assert.equal(byCollection[CLOUD_COLLECTIONS.terms].length, 14);
  assert.equal(byCollection[CLOUD_COLLECTIONS.maintenance].length, 5);
  assert.equal(byCollection[CLOUD_COLLECTIONS.audit].length, 4);

  const restored = restoreCloudDatabase(
    Object.fromEntries(
      Object.entries(byCollection).map(([name, items]) => [
        name,
        items.map(item => ({ id: item.id, ...item.data })),
      ]),
    ),
  );
  assert.deepEqual(summarizeCloudDatabase(restored), summarizeCloudDatabase(database));
  assert.equal(restored.contagens['2026-11'].itens.length, 7);
  assert.equal(restored.termos[0].opcional, 'Campo fictício');
  assert.equal(restored.termoSeq['2026-11'], 14);
  assert.equal(restored.manutencaoSeq, 5);
  assert.deepEqual(restored.campoRaizOpcional, { historico: ['Campo fictício'] });
});

test('limita tamanho por documento, não pelo tamanho total do arquivo', () => {
  const database = makeFixture();
  database.termos[0].detalheExtenso = 'x'.repeat(800 * 1024);
  assert.throws(() => prepareCloudBackup(database), /excede o limite seguro/i);
});

test('divide gravações em lotes por registros e explica falha parcial sem perder progresso', async () => {
  const writes = Array.from({ length: 5 }, (_, index) => ({ id: `registro-${index}` }));
  const calls = [];
  const progress = [];
  await executeBatchedUpserts(
    writes,
    async chunk => calls.push(chunk.length),
    2,
    value => progress.push(value),
  );
  assert.deepEqual(calls, [2, 2, 1]);
  assert.equal(progress.at(-1).processed, 5);
  await assert.rejects(
    executeBatchedUpserts(
      writes,
      async () => {
        throw new Error('falha fictícia');
      },
      2,
    ),
    error =>
      error.code === 'backup/partial' &&
      error.committed === 0 &&
      /idempotente/i.test(error.message),
  );
});
