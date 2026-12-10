'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');
const config = require('./config');
const {
  createBackup,
  databaseHealth,
  loadDatabase,
  saveDatabase,
  validateDueCounts,
} = require('./database');
const sqlite = require('./sqliteDatabase');
const { replaceEquipment } = require('./replacementService');
const { transferEquipment } = require('./transferService');
const {
  browseDirectories,
  saveDocument,
  storageStatus,
  updateStoragePath,
} = require('./storageManager');
const {
  audit,
  consumeRateLimit,
  isBlocked,
  isSameOrigin,
  isSuspiciousRequest,
  readJsonBody,
  registerViolation,
  requestIdentity,
  requestId,
  requireJson,
  securityHeaders,
  sendJson,
} = require('./security');

const equipmentCatalog = fs.existsSync(config.CATALOG_FILE)
  ? JSON.parse(fs.readFileSync(config.CATALOG_FILE, 'utf8'))
  : [];

const accessClients = new Map();
const realtimeEvents = [];
let realtimeSequence = Date.now();
let lastEmergencyBackupAt = 0;
let shutdownStarted = false;

function safeBackup(reason) {
  try {
    const file = createBackup(loadDatabase(), reason);
    if (file) console.log(`Backup ${reason} criado: ${file}`);
    return file;
  } catch (error) {
    console.error(`Falha no backup ${reason}:`, error.message);
    return null;
  }
}

function emergencyBackup() {
  const now = Date.now();
  if (now - lastEmergencyBackupAt < 5 * 60 * 1000) return;
  lastEmergencyBackupAt = now;
  safeBackup('emergencia');
}

function runAutomaticMonthlyValidation() {
  try {
    const months = validateDueCounts(new Date());
    if (months.length) console.log(`Contagem validada automaticamente: ${months.join(', ')}`);
  } catch (error) {
    console.error('Falha na validação mensal automática:', error.message);
    emergencyBackup();
  }
}

function clientIp(req) {
  return String(req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

function recordClientAccess(req) {
  const identity = requestIdentity(req);
  const ip = clientIp(req);
  const key = identity.mode === 'external' ? `tailscale:${identity.login}` : `local:${ip}`;
  const now = new Date().toISOString();
  const current = accessClients.get(key) || {
    ip,
    accessMode: identity.mode,
    userName: identity.displayName,
    userLogin: identity.login,
    provider: identity.provider,
    firstAccess: now,
    lastAccess: now,
    requests: 0,
    userAgent: '',
    lastPath: '',
  };
  current.lastAccess = now;
  current.requests += 1;
  current.userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  current.lastPath = String(req.url || '')
    .split('?')[0]
    .slice(0, 300);
  accessClients.set(key, current);
  if (accessClients.size > 200) {
    const oldest = [...accessClients.values()].sort(
      (first, second) => new Date(first.lastAccess) - new Date(second.lastAccess),
    )[0];
    if (oldest) {
      const oldestKey =
        oldest.accessMode === 'external' ? `tailscale:${oldest.userLogin}` : `local:${oldest.ip}`;
      accessClients.delete(oldestKey);
    }
  }
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function networkUrls() {
  const addresses = Object.values(os.networkInterfaces())
    .flat()
    .filter(
      item =>
        item && item.family === 'IPv4' && !item.internal && !item.address.startsWith('169.254.'),
    )
    .map(item => item.address);
  const network = [...new Set(addresses)].map(address => `http://${address}:${config.PORT}`);
  const local = `http://localhost:${config.PORT}`;
  let external = '';
  try {
    external = fs.readFileSync(path.join(config.ROOT, 'acesso-externo.txt'), 'utf8').trim();
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(external)) external = '';
  } catch {}

  return { local, rede: network, externo: external, principal: external || network[0] || local };
}

function queryAssets(database, searchParams) {
  const month = searchParams.get('month') || database.config?.ultimoMes || '';
  const query = String(searchParams.get('q') || '').toLowerCase();
  const local = searchParams.get('local') || '';
  const type = searchParams.get('type') || '';
  const status = searchParams.get('status') || '';
  const source = database.contagens?.[month]?.itens || [];

  const items = source.filter(item => {
    const searchable = Object.values(item).join(' ').toLowerCase();
    return (
      (!local || item.local === local) &&
      (!type || item.tipo === type) &&
      (!status || item.status === status) &&
      (!query || searchable.includes(query))
    );
  });

  return { month, total: items.length, items };
}

function applicationMetrics(database) {
  const months = Object.values(database.contagens || {});
  const items = months.flatMap(month => month.itens || []);
  const locations = new Set(items.map(item => item.local).filter(Boolean));

  return {
    version: config.VERSION,
    uptimeSeconds: Math.floor(process.uptime()),
    memoryBytes: process.memoryUsage().rss,
    months: months.length,
    items: items.length,
    locations: locations.size,
    patterns: (database.padroes || []).length,
    auditEvents: (database.auditoria || []).length,
    presetModels: equipmentCatalog.length,
    persistence: databaseHealth(),
  };
}

function equipmentMap(database) {
  const result = new Map();
  for (const count of Object.values(database?.contagens || {})) {
    for (const item of count.itens || []) {
      if (item?.id) result.set(String(item.id), item);
    }
  }
  return result;
}

function pushRealtimeEvent(event) {
  realtimeSequence += 1;
  realtimeEvents.push({ sequence: realtimeSequence, at: new Date().toISOString(), ...event });
  if (realtimeEvents.length > 200) realtimeEvents.splice(0, realtimeEvents.length - 200);
}

function publishEquipmentChanges(previousDatabase, nextDatabase, identity) {
  if (!previousDatabase?.config || !previousDatabase?.contagens) return;
  const previous = equipmentMap(previousDatabase);
  const added = [...equipmentMap(nextDatabase).entries()]
    .filter(([id]) => !previous.has(id))
    .map(([, item]) => item);
  if (!added.length) return;
  if (added.length > 10) {
    pushRealtimeEvent({
      type: 'EQUIPMENT_BULK_ADDED',
      count: added.length,
      actor: identity.displayName,
      actorLogin: identity.login,
    });
    return;
  }
  for (const item of added) {
    pushRealtimeEvent({
      type: 'EQUIPMENT_ADDED',
      count: 1,
      equipment: {
        id: item.id,
        code: item.serial || item.patrimonio || '',
        type: item.tipo || 'Equipamento',
        brand: item.marca || '',
        model: item.modelo || '',
        location: item.local || 'SEM LOCAL',
        status: item.status || 'Disponível',
      },
      actor: identity.displayName,
      actorLogin: identity.login,
    });
  }
}

function serveStaticFile(res, url, identifier) {
  const requested = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const relative = requested.replace(/^\/+/, '');
  let file = path.resolve(config.PUBLIC_DIR, relative);

  const outsidePublicDirectory = !file.startsWith(`${config.PUBLIC_DIR}${path.sep}`);
  const unavailable = !fs.existsSync(file) || !fs.statSync(file).isFile();
  if (outsidePublicDirectory || unavailable) file = path.join(config.PUBLIC_DIR, 'index.html');

  fs.readFile(file, (error, data) => {
    if (error) return sendJson(res, 404, { error: 'Arquivo não encontrado.' }, identifier);

    const contentType = mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      ...securityHeaders(contentType),
      'X-Request-Id': identifier,
      'Cache-Control':
        file.endsWith('index.html') ||
        file.endsWith('sw.js') ||
        file.endsWith('manifest.webmanifest')
          ? 'no-cache'
          : 'public, max-age=86400',
      'Content-Length': data.length,
    });
    res.end(data);
  });
}

async function handleApi(req, res, url, identifier) {
  const route = url.pathname;

  if (route === '/api/info' && req.method === 'GET') {
    sendJson(res, 200, networkUrls(), identifier);
    return true;
  }

  if (route === '/api/v1/storage' && req.method === 'GET') {
    sendJson(res, 200, storageStatus(), identifier);
    return true;
  }

  if (route === '/api/v1/storage/browse' && req.method === 'GET') {
    try {
      sendJson(res, 200, browseDirectories(url.searchParams.get('path')), identifier);
    } catch {
      throw Object.assign(new Error('Não foi possível abrir essa pasta no servidor.'), {
        status: 422,
      });
    }
    return true;
  }

  if (route === '/api/v1/storage' && req.method === 'PUT') {
    requireJson(req);
    const body = await readJsonBody(req);
    const result = updateStoragePath(body.basePath);
    audit('STORAGE_PATH_CHANGED', req, identifier, {
      nexusPath: result.nexusPath,
      copiedFiles: result.copiedFiles,
    });
    sendJson(res, 200, { ok: true, ...result }, identifier);
    return true;
  }

  if (route === '/api/v1/storage/document' && req.method === 'POST') {
    requireJson(req);
    const body = await readJsonBody(req);
    const encoded = String(body.dataBase64 || '');
    if (!encoded || encoded.length > 8_000_000 || !/^[A-Za-z0-9+/=]+$/.test(encoded)) {
      throw Object.assign(new Error('Documento inválido ou muito grande.'), { status: 422 });
    }
    const data = Buffer.from(encoded, 'base64');
    if (data.length < 5 || data.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw Object.assign(new Error('O arquivo enviado não é um PDF válido.'), { status: 422 });
    }
    const file = saveDocument(body.filename, data);
    audit('DOCUMENT_STORED', req, identifier, {
      filename: path.basename(file),
      bytes: data.length,
    });
    sendJson(res, 201, { ok: true, filename: path.basename(file), storedAt: file }, identifier);
    return true;
  }

  if (route === '/api/v1/events' && req.method === 'GET') {
    const since = Number(url.searchParams.get('since') || 0);
    const events = realtimeEvents.filter(event => event.sequence > since).slice(-50);
    sendJson(res, 200, { latest: realtimeSequence, events }, identifier);
    return true;
  }

  if (route === '/api/v1/session' && req.method === 'GET') {
    const identity = requestIdentity(req);
    audit('SESSION_IDENTIFIED', req, identifier, { provider: identity.provider });
    sendJson(res, 200, identity, identifier);
    return true;
  }

  if (route === '/api/v1/access-clients' && req.method === 'GET') {
    const currentIp = clientIp(req);
    const clients = [...accessClients.values()].sort(
      (first, second) => new Date(second.lastAccess) - new Date(first.lastAccess),
    );
    sendJson(
      res,
      200,
      { currentIp, currentIdentity: requestIdentity(req), total: clients.length, clients },
      identifier,
    );
    return true;
  }

  if (route === '/api/v1/health' && req.method === 'GET') {
    sendJson(
      res,
      200,
      {
        status: 'ok',
        version: config.VERSION,
        uptime: Math.floor(process.uptime()),
        database: databaseHealth(),
        timestamp: new Date().toISOString(),
      },
      identifier,
    );
    return true;
  }

  if (route === '/api/v1/ready' && req.method === 'GET') {
    const database = databaseHealth();
    const status = database.status === 'ok' ? 200 : 503;
    sendJson(
      res,
      status,
      {
        status: database.status,
        version: config.VERSION,
        database,
        timestamp: new Date().toISOString(),
      },
      identifier,
    );
    return true;
  }

  if ((route === '/api/db' || route === '/api/v1/db') && req.method === 'GET') {
    sendJson(res, 200, loadDatabase() || {}, identifier);
    return true;
  }

  if ((route === '/api/db' || route === '/api/v1/db') && ['POST', 'PUT'].includes(req.method)) {
    requireJson(req);
    const previousDatabase = loadDatabase();
    const database = await readJsonBody(req);
    saveDatabase(database);
    publishEquipmentChanges(previousDatabase, database, requestIdentity(req));
    audit('DB_WRITE', req, identifier, { months: Object.keys(database.contagens).length });
    sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() }, identifier);
    return true;
  }

  if (route === '/api/v1/catalog' && req.method === 'GET') {
    const manufacturer = String(url.searchParams.get('manufacturer') || '').toLowerCase();
    const type = String(url.searchParams.get('type') || '').toLowerCase();
    const items = equipmentCatalog.filter(
      item =>
        (!manufacturer || item.fabricante.toLowerCase() === manufacturer) &&
        (!type || item.tipo.toLowerCase() === type),
    );
    sendJson(res, 200, { total: items.length, items }, identifier);
    return true;
  }

  if (route === '/api/v1/assets' && req.method === 'GET') {
    sendJson(res, 200, queryAssets(loadDatabase() || {}, url.searchParams), identifier);
    return true;
  }

  if (route === '/api/v1/metrics' && req.method === 'GET') {
    sendJson(res, 200, applicationMetrics(loadDatabase() || {}), identifier);
    return true;
  }

  if (route === '/api/v1/audit' && req.method === 'GET') {
    const database = loadDatabase() || {};
    sendJson(res, 200, { events: (database.auditoria || []).slice(-500).reverse() }, identifier);
    return true;
  }

  if (route === '/api/v1/client-errors' && req.method === 'POST') {
    requireJson(req);
    const body = await readJsonBody(req);
    audit('CLIENT_ERROR', req, identifier, {
      message: String(body.message || '').slice(0, 500),
      url: String(body.url || '').slice(0, 500),
    });
    sendJson(res, 202, { ok: true }, identifier);
    return true;
  }

  if (route === '/api/v1/transfers' && req.method === 'POST') {
    requireJson(req);
    const input = await readJsonBody(req);
    const database = loadDatabase();
    if (!database) throw Object.assign(new Error('Banco ainda não criado.'), { status: 404 });

    const events = transferEquipment(database, input);
    saveDatabase(database);
    audit('ASSETS_TRANSFERRED', req, identifier, {
      month: input.month,
      destination: input.destination,
      count: events.length,
    });
    sendJson(res, 200, { ok: true, events, count: events.length, db: database }, identifier);
    return true;
  }

  if (route === '/api/v1/replacements' && req.method === 'POST') {
    requireJson(req);
    const input = await readJsonBody(req);
    const database = loadDatabase();
    if (!database) throw Object.assign(new Error('Banco ainda não criado.'), { status: 404 });

    const item = replaceEquipment(database, input);
    saveDatabase(database);
    audit('ASSET_REPLACED', req, identifier, { month: input.month, itemId: input.itemId });
    sendJson(res, 200, { ok: true, item, db: database }, identifier);
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  const identifier = requestId(req);
  recordClientAccess(req);

  try {
    if (isBlocked(req)) {
      sendJson(res, 403, { error: 'Acesso temporariamente bloqueado.' }, identifier);
      return;
    }

    if (isSuspiciousRequest(req)) {
      registerViolation(req, 'requisição suspeita');
      sendJson(res, 404, { error: 'Recurso não encontrado.' }, identifier);
      return;
    }

    if (!consumeRateLimit(req)) {
      registerViolation(req, 'limite de requisições excedido');
      sendJson(
        res,
        429,
        { error: 'Muitas requisições. Aguarde um minuto.', requestId: identifier },
        identifier,
        { 'Retry-After': '60' },
      );
      return;
    }

    if (!isSameOrigin(req)) {
      registerViolation(req, 'origem não autorizada');
      sendJson(res, 403, { error: 'Origem não autorizada.', requestId: identifier }, identifier);
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...securityHeaders(), 'X-Request-Id': identifier });
      res.end();
      return;
    }

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (await handleApi(req, res, url, identifier)) return;

    if (url.pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Endpoint não encontrado.', requestId: identifier }, identifier);
      return;
    }

    serveStaticFile(res, url, identifier);
  } catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) emergencyBackup();
    audit('API_ERROR', req, identifier, { status, message: error.message });
    sendJson(
      res,
      status,
      {
        error: status === 500 ? 'Erro interno do servidor.' : error.message,
        requestId: identifier,
      },
      identifier,
    );
  }
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;

const scheduledBackupTimer = setInterval(() => safeBackup('programado'), config.BACKUP_INTERVAL_MS);
scheduledBackupTimer.unref();
const monthlyValidationTimer = setInterval(runAutomaticMonthlyValidation, 15 * 60 * 1000);
monthlyValidationTimer.unref();

server.listen(config.PORT, config.HOST, () => {
  safeBackup('inicializacao');
  runAutomaticMonthlyValidation();
  const urls = networkUrls();
  console.log('\n========================================================');
  console.log(` NEXUS TI — API v${config.VERSION}`);
  console.log('========================================================');
  console.log(` Local: ${urls.local}`);
  urls.rede.forEach(url => console.log(` Rede:  ${url}`));
  console.log(` API:   ${urls.principal}/api/v1/health`);
  console.log(' Banco central, backups e auditoria ativos.');
  console.log(' Mantenha esta janela aberta. CTRL+C para encerrar.\n');

  const shouldOpenBrowser = process.env.NEXUS_OPEN_BROWSER !== 'false';
  if (shouldOpenBrowser && process.platform === 'win32') exec(`start "" "${urls.principal}"`);
});

function shutdown(signal, exitCode = 0) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  console.log(`\nRecebido ${signal}. Encerrando o Nexus TI...`);
  clearInterval(scheduledBackupTimer);
  clearInterval(monthlyValidationTimer);
  safeBackup(exitCode === 0 ? 'encerramento' : 'emergencia');
  sqlite.close();
  server.close(() => process.exit(exitCode));
  setTimeout(() => process.exit(exitCode || 1), 5_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', error => {
  console.error('Erro não tratado:', error);
  emergencyBackup();
  shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', error => {
  console.error('Promessa rejeitada sem tratamento:', error);
  emergencyBackup();
  shutdown('unhandledRejection', 1);
});
server.on('error', error => {
  console.error('Falha ao iniciar:', error.message);
  emergencyBackup();
  shutdown('serverError', 1);
});
