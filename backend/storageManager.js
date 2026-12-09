'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const config = require('./config');

const SETTINGS_FILE = path.join(config.ROOT, 'storage-config.json');
const INTERNAL_DOCUMENTS = path.join(config.ROOT, 'documentos');

function readSettings() {
  try {
    const value = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return { basePath: typeof value.basePath === 'string' ? value.basePath : '' };
  } catch {
    return { basePath: '' };
  }
}

function nexusRoot(basePath = readSettings().basePath) {
  return basePath ? path.join(path.resolve(basePath), 'Nexus TI') : '';
}

function validateBasePath(input) {
  const value = String(input || '').trim();
  if (!value || !path.isAbsolute(value)) {
    throw Object.assign(new Error('Informe um caminho absoluto no computador servidor.'), {
      status: 422,
    });
  }
  const resolved = path.resolve(value);
  if (resolved === path.parse(resolved).root) {
    throw Object.assign(new Error('Escolha uma pasta, não a raiz inteira do disco.'), {
      status: 422,
    });
  }
  fs.mkdirSync(resolved, { recursive: true });
  fs.accessSync(resolved, fs.constants.R_OK | fs.constants.W_OK);
  return resolved;
}

function copyTree(source, destination) {
  if (!source || !fs.existsSync(source)) return 0;
  const stat = fs.statSync(source);
  if (stat.isFile()) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    return 1;
  }
  let count = 0;
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    count += copyTree(path.join(source, entry.name), path.join(destination, entry.name));
  }
  return count;
}

function mirrorDatabase() {
  const root = nexusRoot();
  if (!root || !fs.existsSync(config.DB_FILE)) return null;
  const destination = path.join(root, 'dados', 'dados-nexus.json');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(config.DB_FILE, destination);
  return destination;
}

function mirrorBackup(file) {
  const root = nexusRoot();
  if (!root || !file || !fs.existsSync(file)) return null;
  const category = path.basename(path.dirname(file));
  const destination = path.join(root, 'backups', category, path.basename(file));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(file, destination);
  return destination;
}

function saveDocument(filename, data) {
  const safeName = path.basename(String(filename || '')).replace(/[^\p{L}\p{N}._ -]/gu, '_');
  if (!safeName || !safeName.toLowerCase().endsWith('.pdf')) {
    throw Object.assign(new Error('Nome de documento inválido.'), { status: 422 });
  }
  fs.mkdirSync(INTERNAL_DOCUMENTS, { recursive: true });
  const internalFile = path.join(INTERNAL_DOCUMENTS, safeName);
  fs.writeFileSync(internalFile, data, { mode: 0o600 });
  const root = nexusRoot();
  if (root) {
    const externalFile = path.join(root, 'documentos', safeName);
    fs.mkdirSync(path.dirname(externalFile), { recursive: true });
    fs.copyFileSync(internalFile, externalFile);
    return externalFile;
  }
  return internalFile;
}

function updateStoragePath(input) {
  const basePath = validateBasePath(input);
  const previousRoot = nexusRoot();
  const destinationRoot = nexusRoot(basePath);
  fs.mkdirSync(destinationRoot, { recursive: true });
  let copiedFiles = 0;
  if (previousRoot && path.resolve(previousRoot) !== path.resolve(destinationRoot)) {
    copiedFiles += copyTree(previousRoot, destinationRoot);
  }
  if (fs.existsSync(config.DB_FILE)) {
    copiedFiles += copyTree(
      config.DB_FILE,
      path.join(destinationRoot, 'dados', 'dados-nexus.json'),
    );
  }
  copiedFiles += copyTree(config.BACKUP_DIR, path.join(destinationRoot, 'backups'));
  copiedFiles += copyTree(INTERNAL_DOCUMENTS, path.join(destinationRoot, 'documentos'));
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ basePath }, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  return { basePath, nexusPath: destinationRoot, copiedFiles };
}

function storageStatus() {
  const { basePath } = readSettings();
  const root = nexusRoot(basePath);
  let available = false;
  if (root) {
    try {
      fs.mkdirSync(root, { recursive: true });
      fs.accessSync(root, fs.constants.R_OK | fs.constants.W_OK);
      available = true;
    } catch {}
  }
  return { configured: Boolean(basePath), available, basePath, nexusPath: root };
}

function listWindowsDrives() {
  const drives = [];
  for (let code = 67; code <= 90; code += 1) {
    const drive = `${String.fromCharCode(code)}:\\`;
    if (fs.existsSync(drive)) drives.push(drive);
  }
  return drives;
}

function browseDirectories(input) {
  let requested = String(input || '').trim();
  if (!requested) requested = process.platform === 'win32' ? '' : os.homedir();
  if (!requested && process.platform === 'win32') {
    return { current: '', parent: '', roots: listWindowsDrives(), directories: [] };
  }
  const current = path.resolve(requested);
  const entries = fs
    .readdirSync(current, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('$'))
    .map(entry => ({ name: entry.name, path: path.join(current, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const parent = path.dirname(current) === current ? '' : path.dirname(current);
  return {
    current,
    parent,
    roots: process.platform === 'win32' ? listWindowsDrives() : ['/'],
    directories: entries,
  };
}

module.exports = {
  browseDirectories,
  mirrorBackup,
  mirrorDatabase,
  saveDocument,
  storageStatus,
  updateStoragePath,
};
