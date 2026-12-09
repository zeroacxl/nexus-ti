'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

let connection;
let sqliteAvailable;

function loadDriver() {
  if (sqliteAvailable !== undefined) return sqliteAvailable;
  try {
    require('node:sqlite');
    sqliteAvailable = true;
  } catch {
    sqliteAvailable = false;
  }
  return sqliteAvailable;
}

function getConnection() {
  if (!loadDriver()) return null;
  if (connection) return connection;

  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(config.SQLITE_FILE), { recursive: true });
  connection = new DatabaseSync(config.SQLITE_FILE);
  connection.exec('PRAGMA journal_mode = WAL');
  connection.exec('PRAGMA synchronous = FULL');
  connection.exec('PRAGMA foreign_keys = ON');
  connection.exec('PRAGMA busy_timeout = 5000');
  connection.exec(`
    CREATE TABLE IF NOT EXISTS application_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    ) STRICT
  `);
  return connection;
}

function loadState() {
  const database = getConnection();
  if (!database) return null;
  const row = database.prepare('SELECT data FROM application_state WHERE id = 1').get();
  return row ? JSON.parse(row.data) : null;
}

function saveState(state) {
  const database = getConnection();
  if (!database) return false;
  const serialized = JSON.stringify(state);
  const updatedAt = new Date().toISOString();

  database.exec('BEGIN IMMEDIATE');
  try {
    database
      .prepare(
        `
        INSERT INTO application_state (id, data, revision, updated_at)
        VALUES (1, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET
          data = excluded.data,
          revision = application_state.revision + 1,
          updated_at = excluded.updated_at
      `,
      )
      .run(serialized, updatedAt);
    database.exec('COMMIT');
    return true;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function health() {
  if (!loadDriver()) {
    return { status: 'ok', engine: 'JSON atômico', integrity: 'ok', available: false };
  }

  try {
    const database = getConnection();
    const integrityRow = database.prepare('PRAGMA integrity_check').get();
    const stateRow = database
      .prepare('SELECT revision, updated_at FROM application_state WHERE id = 1')
      .get();
    const integrity = Object.values(integrityRow || {})[0] || 'unknown';
    return {
      status: integrity === 'ok' ? 'ok' : 'error',
      engine: 'SQLite',
      integrity,
      revision: stateRow?.revision || 0,
      updatedAt: stateRow?.updated_at || null,
      available: true,
    };
  } catch (error) {
    return { status: 'error', engine: 'SQLite', integrity: error.message, available: true };
  }
}

function close() {
  if (connection) connection.close();
  connection = null;
}

module.exports = {
  close,
  health,
  loadState,
  saveState,
  sqliteAvailable: loadDriver,
};
