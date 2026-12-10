import { bancoVazio, chaveMesDeData } from './core.js';
import { sanitizeDatabase } from './databaseSanitizer.js';
import { loadLocalDatabase, saveLocalDatabase } from './localDatabase.js';
import { requestApiJson } from './apiClient.js';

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

export async function saveDBToServer(database) {
  if (import.meta.env.PROD) return false;
  try {
    const response = await fetch('/api/v1/db', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizeDatabase(database)),
    });
    return response.ok && response.headers.get('content-type')?.includes('application/json');
  } catch {
    return false;
  }
}

export function saveDB(database) {
  const safeDatabase = sanitizeDatabase(database);
  localStorage.setItem(LS_KEY, JSON.stringify(safeDatabase));
  saveLocalDatabase(safeDatabase).catch(() => {});
  saveDBToServer(safeDatabase).catch(() => {});
}

export async function loadLocalDB() {
  const database = await loadLocalDatabase();
  return database?.config && database?.contagens ? sanitizeDatabase(database) : null;
}

export async function loadServerDB() {
  if (import.meta.env.PROD) return null;
  try {
    const database = await requestApiJson('/api/v1/db', { cache: 'no-store' });
    return database?.config && database?.contagens ? sanitizeDatabase(database) : null;
  } catch {
    return null;
  }
}
