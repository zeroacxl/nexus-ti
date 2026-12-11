import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const candidateRules = readFileSync(path.join(root, 'firestore.regras-em-teste.rules'), 'utf8');
const testProjectId = 'demo-nexus-ti';
const seededAt = Timestamp.fromDate(new Date('2026-01-01T00:00:00.000Z'));
let environment;

function machineData(uid, overrides = {}) {
  return {
    tipo: 'Desktop',
    marca: 'Marca de teste',
    modelo: 'Modelo de teste',
    serial: 'DEMO-SERIAL-001',
    patrimonio: 'DEMO-PAT-001',
    local: 'Sala de teste',
    responsavel: 'Usuário fictício',
    status: 'Disponível',
    origem: 'manual',
    dataHora: '2026-01-01T00:00:00.000Z',
    mesesInventariados: ['2026-01'],
    criadoPor: uid,
    criadoEm: serverTimestamp(),
    atualizadoPor: uid,
    atualizadoEm: serverTimestamp(),
    ...overrides,
  };
}

function modelData(uid, overrides = {}) {
  return {
    tipo: 'Desktop',
    marca: 'Marca de teste',
    modelo: 'Modelo de teste',
    prefixo: 'DEMO',
    campo: 'Serial',
    local: '',
    habilitado: true,
    criadoPor: uid,
    criadoEm: serverTimestamp(),
    atualizadoPor: uid,
    atualizadoEm: serverTimestamp(),
    ...overrides,
  };
}

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: testProjectId,
    firestore: { rules: candidateRules, host: '127.0.0.1', port: 8080 },
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, 'perfis/admin-teste'), {
        nome: 'Administrador fictício',
        perfil: 'admin',
        ativo: true,
      }),
      setDoc(doc(db, 'perfis/usuario-teste'), {
        nome: 'Usuário fictício',
        perfil: 'usuario',
        ativo: true,
      }),
      setDoc(doc(db, 'perfis/inativo-teste'), {
        nome: 'Conta fictícia inativa',
        perfil: 'usuario',
        ativo: false,
      }),
      setDoc(doc(db, 'maquinas/maquina-demo'), {
        tipo: 'Notebook',
        marca: 'Equipamento fictício',
        modelo: 'Modelo demo',
        serial: 'DEMO-ONLY-001',
        patrimonio: 'DEMO-ONLY-PAT-001',
        local: 'Local de teste',
        responsavel: 'Pessoa fictícia',
        status: 'Disponível',
        origem: 'manual',
        dataHora: '2026-01-01T00:00:00.000Z',
        mesesInventariados: ['2026-01'],
        criadoPor: 'usuario-teste',
        criadoEm: seededAt,
        atualizadoPor: 'usuario-teste',
        atualizadoEm: seededAt,
      }),
      setDoc(doc(db, 'modelos/modelo-demo'), {
        tipo: 'Notebook',
        marca: 'Marca fictícia',
        modelo: 'Modelo demo',
        prefixo: 'DEMO',
        campo: 'Serial',
        local: '',
        habilitado: true,
        criadoPor: 'admin-teste',
        criadoEm: seededAt,
        atualizadoPor: 'admin-teste',
        atualizadoEm: seededAt,
      }),
    ]);
  });
});

after(async () => {
  await environment?.cleanup();
});

test('nega operações anônimas e para perfis ausentes ou inativos', async () => {
  const anonymous = environment.unauthenticatedContext().firestore();
  const inactive = environment.authenticatedContext('inativo-teste').firestore();
  const unknown = environment.authenticatedContext('sem-perfil').firestore();

  await assertFails(getDoc(doc(anonymous, 'maquinas/maquina-demo')));
  await assertFails(getDoc(doc(inactive, 'maquinas/maquina-demo')));
  await assertFails(getDoc(doc(unknown, 'maquinas/maquina-demo')));
  await assertFails(setDoc(doc(unknown, 'maquinas/nao-autorizada'), machineData('sem-perfil')));
});

test('usuário ativo lê inventário, mas não lista nem altera perfis', async () => {
  const user = environment.authenticatedContext('usuario-teste').firestore();
  await assertSucceeds(getDoc(doc(user, 'perfis/usuario-teste')));
  await assertFails(getDoc(doc(user, 'perfis/admin-teste')));
  await assertSucceeds(getDoc(doc(user, 'maquinas/maquina-demo')));
  await assertSucceeds(getDoc(doc(user, 'modelos/modelo-demo')));
  await assertFails(getDocs(collection(user, 'perfis')));
  await assertFails(updateDoc(doc(user, 'perfis/usuario-teste'), { perfil: 'admin' }));
  await assertFails(
    setDoc(doc(user, 'perfis/novo-usuario'), {
      nome: 'Tentativa de elevação',
      perfil: 'admin',
      ativo: true,
    }),
  );
});

test('usuário ativo cria e atualiza máquina válida sem alterar autoria original', async () => {
  const user = environment.authenticatedContext('usuario-teste').firestore();
  const newMachine = doc(user, 'maquinas/maquina-criada-no-emulador');
  await assertSucceeds(setDoc(newMachine, machineData('usuario-teste')));
  await assertSucceeds(
    updateDoc(newMachine, {
      status: 'Manutenção',
      atualizadoPor: 'usuario-teste',
      atualizadoEm: serverTimestamp(),
    }),
  );
  await assertFails(
    updateDoc(newMachine, {
      criadoPor: 'admin-teste',
      atualizadoPor: 'usuario-teste',
      atualizadoEm: serverTimestamp(),
    }),
  );
  await assertFails(deleteDoc(newMachine));
});

test('rejeita campos extras, enumeração inválida e perfis sem permissão', async () => {
  const user = environment.authenticatedContext('usuario-teste').firestore();
  const invalidStatus = doc(user, 'maquinas/status-invalido');
  const extraField = doc(user, 'maquinas/campo-extra');

  await assertFails(
    setDoc(invalidStatus, machineData('usuario-teste', { status: 'Acesso irrestrito' })),
  );
  await assertFails(
    setDoc(extraField, machineData('usuario-teste', { campoExtra: 'valor-ficticio' })),
  );
  await assertFails(
    setDoc(
      doc(user, 'maquinas/importacao-nao-autorizada'),
      machineData('usuario-teste', { origem: 'importacao' }),
    ),
  );
  await assertFails(setDoc(doc(user, 'modelos/modelo-nao-autorizado'), modelData('usuario-teste')));
});

test('administrador gerencia perfis, modelos e remoção de máquinas', async () => {
  const admin = environment.authenticatedContext('admin-teste').firestore();
  await assertSucceeds(getDocs(collection(admin, 'perfis')));
  await assertSucceeds(
    setDoc(doc(admin, 'perfis/novo-usuario'), {
      nome: 'Novo usuário fictício',
      perfil: 'usuario',
      ativo: true,
    }),
  );
  await assertSucceeds(
    setDoc(doc(admin, 'perfis/novo-admin-com-login'), {
      nome: 'Douglas Monteiro',
      usuario: 'douglas.monteiro',
      emailInterno: 'douglas.monteiro@nexusti.local',
      perfil: 'admin',
      ativo: true,
    }),
  );
  await assertFails(
    setDoc(doc(admin, 'perfis/login-inconsistente'), {
      nome: 'Login inconsistente',
      usuario: 'Douglas Monteiro',
      emailInterno: 'douglas.monteiro@nexusti.local',
      perfil: 'admin',
      ativo: true,
    }),
  );
  await assertFails(
    setDoc(doc(admin, 'perfis/admin-teste'), {
      nome: 'Tentativa de autoedição',
      perfil: 'usuario',
      ativo: true,
    }),
  );
  await assertSucceeds(
    setDoc(doc(admin, 'modelos/modelo-criado-no-emulador'), modelData('admin-teste')),
  );
  await assertSucceeds(
    updateDoc(doc(admin, 'maquinas/maquina-demo'), {
      status: 'Locado',
      atualizadoPor: 'admin-teste',
      atualizadoEm: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    setDoc(
      doc(admin, 'maquinas/maquina-importada'),
      machineData('admin-teste', {
        origem: 'importacao',
        repeticao: 2,
        historicoSubstituicoes: [{ id: 'evento-teste', motivo: 'motivo fictício' }],
        historicoTransferencias: [{ id: 'transferencia-teste', destino: 'Sala fictícia' }],
      }),
    ),
  );
  await assertSucceeds(deleteDoc(doc(admin, 'maquinas/maquina-demo')));
});

test('coleções normalizadas do Nexus são graváveis somente por admin ativo', async () => {
  const anonymous = environment.unauthenticatedContext().firestore();
  const inactive = environment.authenticatedContext('inativo-teste').firestore();
  const user = environment.authenticatedContext('usuario-teste').firestore();
  const admin = environment.authenticatedContext('admin-teste').firestore();

  await assertSucceeds(
    setDoc(doc(admin, 'nexusData/current'), {
      versao: 2,
      schema: 'nexus-normalized-v1',
      updatedBy: 'admin-teste',
      updatedAt: serverTimestamp(),
    }),
  );
  const fixtures = [
    ['nexusConfig/current', { config: {} }],
    ['nexusSequences/current', { termoSeq: {}, manutencaoSeq: 1 }],
    ['nexusPatterns/pattern-demo', { id: 'pattern-demo', record: { id: 'pattern-demo' } }],
    ['nexusCounts/2026-11', { month: '2026-11', record: { validada: false } }],
    [
      'nexusCountItems/count-demo',
      { id: 'item-demo', month: '2026-11', record: { id: 'item-demo' } },
    ],
    [
      'nexusAssets/asset-demo',
      { id: 'item-demo', months: ['2026-11'], record: { id: 'item-demo' } },
    ],
    ['nexusTerms/term-demo', { id: 'term-demo', record: { id: 'term-demo' } }],
    [
      'nexusMaintenance/maintenance-demo',
      { id: 'maintenance-demo', record: { id: 'maintenance-demo' } },
    ],
    ['nexusAudit/audit-demo', { id: 'audit-demo', record: { id: 'audit-demo' } }],
  ];

  for (const [path, fields] of fixtures) {
    const [, collectionName] = path.match(/^([^/]+)/) || [];
    const adminDocument = doc(admin, path);
    await assertSucceeds(
      setDoc(adminDocument, {
        ...fields,
        updatedBy: 'admin-teste',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(getDoc(adminDocument));
    await assertFails(getDoc(doc(anonymous, path)));
    await assertFails(
      setDoc(doc(anonymous, path), {
        ...fields,
        updatedBy: 'anonimo',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(inactive, path)));
    await assertFails(getDoc(doc(user, path)));
    await assertFails(
      setDoc(doc(user, path), {
        ...fields,
        updatedBy: 'usuario-teste',
        updatedAt: serverTimestamp(),
      }),
    );
    if (['nexusConfig', 'nexusSequences'].includes(collectionName)) {
      await assertFails(deleteDoc(adminDocument));
    } else {
      await assertSucceeds(deleteDoc(adminDocument));
    }
  }
  await assertFails(getDocs(collection(admin, 'nexusData')));
});

test('nega coleções fora do esquema autorizado', async () => {
  const admin = environment.authenticatedContext('admin-teste').firestore();
  await assertFails(setDoc(doc(admin, 'outra-colecao/documento'), { teste: true }));
});
