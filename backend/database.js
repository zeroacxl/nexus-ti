'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');
const sqlite = require('./sqliteDatabase');
const { mirrorBackup, mirrorDatabase } = require('./storageManager');

function isValidDatabase(database) {
  return Boolean(
    database &&
    typeof database === 'object' &&
    database.config &&
    typeof database.config === 'object' &&
    database.contagens &&
    typeof database.contagens === 'object' &&
    Array.isArray(database.padroes || []),
  );
}

function loadJsonDatabase() {
  try {
    const database = JSON.parse(fs.readFileSync(config.DB_FILE, 'utf8'));
    return isValidDatabase(database) ? database : null;
  } catch {
    return null;
  }
}

function loadDatabase() {
  if (sqlite.sqliteAvailable()) {
    const sqliteState = sqlite.loadState();
    if (isValidDatabase(sqliteState)) return sqliteState;

    const legacyState = loadJsonDatabase();
    if (legacyState) {
      sqlite.saveState(legacyState);
      return legacyState;
    }
    return null;
  }

  return loadJsonDatabase();
}

function backupDirectory(reason) {
  const protectedReasons = new Set(['programado', 'emergencia', 'inicializacao', 'encerramento']);
  return path.join(config.BACKUP_DIR, protectedReasons.has(reason) ? 'automaticos' : 'alteracoes');
}

function backupFiles(directory = config.BACKUP_DIR) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return backupFiles(fullPath);
    return entry.isFile() && entry.name.endsWith('.json') ? [fullPath] : [];
  });
}

function pruneBackups(directory, maximum) {
  if (!fs.existsSync(directory)) return;
  const files = fs
    .readdirSync(directory)
    .filter(file => file.endsWith('.json'))
    .sort()
    .reverse();
  for (const file of files.slice(maximum)) fs.unlinkSync(path.join(directory, file));
}

function createBackup(database, reason = 'alteracao') {
  if (!isValidDatabase(database)) return null;
  const directory = backupDirectory(reason);
  fs.mkdirSync(directory, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeReason =
    String(reason)
      .replace(/[^a-z0-9-]/gi, '')
      .toLowerCase() || 'seguranca';
  const backupFile = path.join(directory, `${safeReason}-dados-${timestamp}.json`);
  const temporaryFile = `${backupFile}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryFile, JSON.stringify(database, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(temporaryFile, backupFile);
  pruneBackups(
    directory,
    directory.endsWith('automaticos') ? config.MAX_AUTOMATIC_BACKUPS : config.MAX_CHANGE_BACKUPS,
  );
  mirrorBackup(backupFile);
  return backupFile;
}

function saveJsonDatabase(database) {
  fs.mkdirSync(path.dirname(config.DB_FILE), { recursive: true });
  const temporaryFile = `${config.DB_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryFile, JSON.stringify(database, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(temporaryFile, config.DB_FILE);
}

function saveDatabase(database) {
  if (!isValidDatabase(database)) {
    throw Object.assign(new Error('Estrutura do banco inválida.'), { status: 422 });
  }

  createBackup(loadDatabase(), 'alteracao');
  if (sqlite.sqliteAvailable()) sqlite.saveState(database);
  saveJsonDatabase(database);
  mirrorDatabase();
}

function rioBrancoDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Rio_Branco',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]),
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

function validateDueCounts(date = new Date()) {
  const database = loadDatabase();
  if (!isValidDatabase(database)) return [];
  const parts = rioBrancoDateParts(date);
  const currentMonth = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
  const lastDay = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
  const dueMonths = Object.keys(database.contagens).filter(monthKey => {
    const count = database.contagens[monthKey];
    if (!count || count.validada) return false;
    return monthKey < currentMonth || (monthKey === currentMonth && parts.day === lastDay);
  });
  if (!dueMonths.length) return [];

  const validatedAt = date.toISOString();
  database.auditoria = Array.isArray(database.auditoria) ? database.auditoria : [];
  for (const monthKey of dueMonths) {
    database.contagens[monthKey].validada = true;
    database.contagens[monthKey].validadaEm = validatedAt;
    database.contagens[monthKey].validadaAutomaticamente = true;
    database.auditoria.push({
      id: `auto-${Date.now()}-${monthKey}`,
      acao: 'CONTAGEM_VALIDADA_AUTOMATICAMENTE',
      mes: monthKey,
      dataHora: validatedAt,
    });
  }
  saveDatabase(database);
  return dueMonths;
}

function databaseHealth() {
  const state = sqlite.health();
  const files = backupFiles();
  const latest = files
    .map(file => ({ file, modifiedAt: fs.statSync(file).mtime.toISOString() }))
    .sort((first, second) => second.modifiedAt.localeCompare(first.modifiedAt))[0];
  return {
    ...state,
    hasData: Boolean(loadDatabase()),
    backupCount: files.length,
    lastBackupAt: latest?.modifiedAt || null,
    scheduledBackupHours: config.BACKUP_INTERVAL_MS / 3_600_000,
  };
}

module.exports = {
  createBackup,
  databaseHealth,
  isValidDatabase,
  loadDatabase,
  saveDatabase,
  validateDueCounts,
};
