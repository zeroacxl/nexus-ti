import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = filename => readFileSync(path.join(root, filename), 'utf8');

test('adicionar e editar ativo aguardam gravação Firestore antes de atualizar a lista', () => {
  const app = read('src/App.jsx');
  assert.match(app, /await saveMachineToFirestore\(item, month\)/);
  assert.match(app, /setToast\(explainFirestoreInventoryError\(error\)\)/);
  assert.ok(
    app.indexOf('await saveMachineToFirestore(item, month)') <
      app.indexOf("commit(next, editing ? 'Ativo atualizado' : 'Ativo adicionado')"),
  );
});

test('exclusão também aguarda Firestore e remove apenas o mês atual quando possível', () => {
  const app = read('src/App.jsx');
  const inventory = read('src/lib/firestoreInventory.js');
  assert.match(app, /await deleteMachineFromFirestore\(id, month\)/);
  assert.match(inventory, /mesesInventariados: remainingMonths/);
  assert.match(inventory, /transaction\.delete\(reference\)/);
});

test('persistência usa API apenas em modo local e cai para Firestore sem analisar HTML como JSON', () => {
  const app = read('src/App.jsx');
  const storage = read('src/lib/storage.js');
  const inventory = read('src/lib/firestoreInventory.js');
  assert.match(app, /!import\.meta\.env\.PROD && \(await saveDBToServer\(next\)\)/);
  assert.match(app, /if \(!savedByLegacyApi\) await saveMachineToFirestore\(item, month\)/);
  const legacyWrite = storage
    .split('export async function saveDBToServer(database)')[1]
    .split('\nexport function saveDB(database)')[0];
  assert.match(legacyWrite, /response\.headers\.get\('content-type'\)/);
  assert.doesNotMatch(legacyWrite, /response\.json\(\)/);
  assert.match(inventory, /doc\(firestore, 'maquinas', item\.id\)/);
  assert.match(inventory, /isCloudAdmin\(profile\)/);
});
