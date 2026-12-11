'use strict';

const path = require('path');

const ROOT = path.resolve(__dirname, '..');

module.exports = Object.freeze({
  VERSION: '3.31.2',
  PORT: Number(process.env.NEXUS_PORT || 5173),
  HOST: process.env.NEXUS_HOST || '0.0.0.0',
  ROOT,
  PUBLIC_DIR: path.join(ROOT, 'dist'),
  LOCAL_APP: process.env.NEXUS_LOCAL_APP === 'true',
  CATALOG_FILE: path.join(ROOT, 'shared', 'equipment-catalog.json'),
  DB_FILE: process.env.NEXUS_DB_FILE || path.join(ROOT, 'dados-nexus.json'),
  SQLITE_FILE: process.env.NEXUS_SQLITE_FILE || path.join(ROOT, 'nexus-ti.sqlite'),
  BACKUP_DIR: process.env.NEXUS_BACKUP_DIR || path.join(ROOT, 'backups'),
  AUDIT_FILE: process.env.NEXUS_AUDIT_FILE || path.join(ROOT, 'auditoria-api.log'),
  MAX_BODY_BYTES: 5 * 1024 * 1024,
  RATE_LIMIT_PER_MINUTE: 240,
  BACKUP_INTERVAL_MS: Number(process.env.NEXUS_BACKUP_INTERVAL_MS || 24 * 60 * 60 * 1000),
  MAX_AUTOMATIC_BACKUPS: Number(process.env.NEXUS_MAX_AUTOMATIC_BACKUPS || 30),
  MAX_CHANGE_BACKUPS: Number(process.env.NEXUS_MAX_CHANGE_BACKUPS || 20),
});
