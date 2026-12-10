import { bancoVazio, chaveMesDeData } from './core.js';
import { sanitizeDatabase } from './databaseSanitizer.js';
import { loadLocalDatabase, saveLocalDatabase } from './localDatabase.js';

export const LS_KEY = 'contagemTI_v1';

export function loadDB() {
  try {
    const data = JSON.parse(localStorage.getItem(LS_KEY));
    if (data?.config && data?.contagens) return sanitizeDatabase(data);
  } catch {}

  const database = bancoVazio();
  database.config.ultimoMes = chaveMesDeData(new Date());
  database.config.iniciado = true;
  return sanitizeDatabase(database);
}

export function saveDB(database) {
  const safeDatabase = sanitizeDatabase(database);
  localStorage.setItem(LS_KEY, JSON.stringify(safeDatabase));
  saveLocalDatabase(safeDatabase).catch(() => {});
  fetch('/api/v1/db', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(safeDatabase),
  }).catch(() => {});
}

export async function loadLocalDB() {
  const database = await loadLocalDatabase();
  return database?.config && database?.contagens ? sanitizeDatabase(database) : null;
}

export async function storeDocument(filename, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < data.length; index += chunkSize) {
    binary += String.fromCharCode(...data.subarray(index, index + chunkSize));
  }
  const response = await fetch('/api/v1/storage/document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, dataBase64: btoa(binary) }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'Não foi possível salvar o documento na pasta configurada.');
  }
  return response.json();
}

export async function loadServerDB() {
  try {
    const response = await fetch('/api/v1/db', { cache: 'no-store' });
    if (!response.ok) return null;
    const database = await response.json();
    return database?.config && database?.contagens ? sanitizeDatabase(database) : null;
  } catch {
    return null;
  }
}
