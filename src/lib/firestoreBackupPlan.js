import { bancoVazio } from './core.js';
import { sanitizeDatabase } from './databaseSanitizer.js';

const FIRESTORE_ID = /^(?!\.{1,2}$)(?!__.*__$)[^/]+$/u;
const BACKUP_VERSION = 1;

function isSafeFirestoreId(value) {
  return (
    typeof value === 'string' &&
    FIRESTORE_ID.test(value) &&
    new TextEncoder().encode(value).length <= 1500
  );
}
export const MAX_FIRESTORE_DOCUMENT_BYTES = 750 * 1024;
export const MAX_BACKUP_FILE_BYTES = 50 * 1024 * 1024;
export const CLOUD_COLLECTIONS = {
  config: 'nexusConfig',
  sequences: 'nexusSequences',
  patterns: 'nexusPatterns',
  counts: 'nexusCounts',
  countItems: 'nexusCountItems',
  assets: 'nexusAssets',
  terms: 'nexusTerms',
  maintenance: 'nexusMaintenance',
  audit: 'nexusAudit',
};
const CONFIG_LISTS = ['tipos', 'statusLista', 'responsaveisTI', 'locais'];
const ENTITY_LISTS = ['padroes', 'manutencoes', 'termos', 'auditoria'];

function fail(message) {
  throw Object.assign(new Error(message), { code: 'backup/invalid' });
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (!isRecord(value)) return JSON.stringify(value);
  return `{${Object.keys(value)
    .sort()
    .map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`)
    .join(',')}}`;
}

function stableHash(value) {
  const source = stableJson(value);
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < source.length; index += 1) {
    const code = source.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(36)}${(second >>> 0).toString(36)}`;
}

function ensureEntityId(item, kind, index) {
  if (!isRecord(item)) fail(`O backup contém um item inválido na seção ${kind}.`);
  if (item.id === undefined || item.id === null || item.id === '') {
    return { ...item, id: `backup_${kind}_${stableHash([kind, index, item])}` };
  }
  if (!isSafeFirestoreId(item.id)) {
    fail(`O backup contém um identificador incompatível na seção ${kind}.`);
  }
  return { ...item };
}

function validateList(value, key) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    fail(`A lista de configuração ${key} está inválida.`);
  }
}

function byteLength(value) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/** Checks backup-v1 structure while preserving its full JSON payload and optional fields. */
export function prepareCloudBackup(candidate) {
  if (!isRecord(candidate) || candidate.versao !== BACKUP_VERSION) {
    fail('Versão de backup incompatível. Esta importação requer um backup Nexus TI versão 1.');
  }
  if (
    !isRecord(candidate.config) ||
    !isRecord(candidate.contagens) ||
    !isRecord(candidate.termoSeq) ||
    !Array.isArray(candidate.padroes) ||
    !Array.isArray(candidate.manutencoes) ||
    !Array.isArray(candidate.termos) ||
    !Array.isArray(candidate.auditoria) ||
    !Number.isFinite(Number(candidate.manutencaoSeq))
  ) {
    fail('A estrutura do backup está incompleta ou inválida.');
  }
  for (const key of CONFIG_LISTS) {
    if (candidate.config[key] !== undefined) validateList(candidate.config[key], key);
  }
  for (const [key, value] of Object.entries(candidate.termoSeq)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || !Number.isFinite(Number(value))) {
      fail('A sequência de termos contém um mês ou número inválido.');
    }
  }
  for (const [month, count] of Object.entries(candidate.contagens)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !isRecord(count) || !Array.isArray(count.itens)) {
      fail('A seção de contagens contém um mês ou uma lista de itens inválida.');
    }
    if (count.validada !== undefined && typeof count.validada !== 'boolean') {
      fail('O status de validação de uma contagem está inválido.');
    }
  }

  const database = structuredClone(candidate);
  for (const key of ENTITY_LISTS) {
    database[key] = database[key].map((item, index) => ensureEntityId(item, key, index));
  }
  for (const [month, count] of Object.entries(database.contagens)) {
    count.itens = count.itens.map((item, index) =>
      ensureEntityId(item, `contagem_${month}`, index),
    );
  }
  buildFirestoreDocuments(database);

  return { versao: BACKUP_VERSION, database };
}

function uniqueArray(current = [], incoming = []) {
  const result = [];
  const seen = new Set();
  for (const value of [...current, ...incoming]) {
    const key =
      typeof value === 'string'
        ? `s:${value.trim().toLocaleLowerCase('pt-BR')}`
        : stableJson(value);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function mergeArrayById(current, incoming) {
  const result = Array.isArray(current) ? current.map(item => structuredClone(item)) : [];
  const indexById = new Map(result.map((item, index) => [item?.id, index]).filter(([id]) => id));
  for (const item of Array.isArray(incoming) ? incoming : []) {
    const found = indexById.get(item?.id);
    if (found === undefined) {
      indexById.set(item?.id, result.length);
      result.push(structuredClone(item));
    } else {
      result[found] = mergePreferCurrent(result[found], item);
    }
  }
  return result;
}

function mergePreferCurrent(current, incoming) {
  if (Array.isArray(current) || Array.isArray(incoming)) {
    if (Array.isArray(current) && Array.isArray(incoming)) {
      const allHaveIds = [...current, ...incoming].every(item => isRecord(item) && item.id);
      return allHaveIds ? mergeArrayById(current, incoming) : uniqueArray(current, incoming);
    }
    return structuredClone(Array.isArray(current) ? current : incoming);
  }
  if (isRecord(current) || isRecord(incoming)) {
    const result = {};
    const currentObject = isRecord(current) ? current : {};
    const incomingObject = isRecord(incoming) ? incoming : {};
    for (const key of new Set([...Object.keys(incomingObject), ...Object.keys(currentObject)])) {
      if (key in currentObject && key in incomingObject) {
        result[key] = mergePreferCurrent(currentObject[key], incomingObject[key]);
      } else {
        result[key] = structuredClone(
          key in currentObject ? currentObject[key] : incomingObject[key],
        );
      }
    }
    return result;
  }
  return structuredClone(current === undefined ? incoming : current);
}

/** Cloud/current scalar fields win conflicts; lists and histories are unioned by ID/value. */
export function mergeCloudBackup(currentDatabase, backupDatabase) {
  const current = isRecord(currentDatabase) ? currentDatabase : sanitizeDatabase(bancoVazio());
  const backup = isRecord(backupDatabase) ? backupDatabase : {};
  const merged = mergePreferCurrent(current, backup);
  merged.versao = Math.max(Number(current.versao) || 1, Number(backup.versao) || 1);
  merged.config ||= {};
  for (const key of CONFIG_LISTS) {
    merged.config[key] = uniqueArray(current.config?.[key] || [], backup.config?.[key] || []);
  }
  merged.termoSeq = { ...(backup.termoSeq || {}), ...(current.termoSeq || {}) };
  for (const month of new Set([
    ...Object.keys(current.termoSeq || {}),
    ...Object.keys(backup.termoSeq || {}),
  ])) {
    merged.termoSeq[month] = Math.max(
      Number(current.termoSeq?.[month]) || 0,
      Number(backup.termoSeq?.[month]) || 0,
    );
  }
  merged.manutencaoSeq = Math.max(
    Number(current.manutencaoSeq) || 1,
    Number(backup.manutencaoSeq) || 1,
  );
  return merged;
}

function idsIn(list) {
  return new Set((Array.isArray(list) ? list : []).map(item => item?.id).filter(Boolean));
}

function boundedText(value, maximum, fallback = '') {
  return (typeof value === 'string' ? value : fallback).slice(0, maximum);
}

function countMachineItems(database) {
  return Object.values(database?.contagens || {}).reduce(
    (sum, count) => sum + (Array.isArray(count?.itens) ? count.itens.length : 0),
    0,
  );
}

export function summarizeCloudDatabase(database) {
  const config = database?.config || {};
  return {
    meses: Object.keys(database?.contagens || {}).length,
    itensContados: countMachineItems(database),
    padroes: database?.padroes?.length || 0,
    manutencoes: database?.manutencoes?.length || 0,
    termos: database?.termos?.length || 0,
    auditoria: database?.auditoria?.length || 0,
    tipos: config.tipos?.length || 0,
    statusLista: config.statusLista?.length || 0,
    responsaveisTI: config.responsaveisTI?.length || 0,
    locais: config.locais?.length || 0,
  };
}

function firestoreDocument(collectionName, id, data) {
  let safeData;
  try {
    safeData = JSON.parse(JSON.stringify(data));
  } catch {
    fail(`Um registro da coleção ${collectionName} contém um valor não compatível.`);
  }
  if (byteLength(safeData) > MAX_FIRESTORE_DOCUMENT_BYTES) {
    fail(`Um documento da coleção ${collectionName} excede o limite seguro do Firestore.`);
  }
  return { collection: collectionName, id, data: safeData };
}

function cloudDocumentId(kind, id) {
  return `${kind}_${stableHash([kind, id])}`;
}

/** Converts the complete app database into safe, independently upsertable Firestore documents. */
export function buildFirestoreDocuments(database) {
  const knownRootFields = new Set([
    'versao',
    'config',
    'contagens',
    'padroes',
    'termoSeq',
    'manutencaoSeq',
    'manutencoes',
    'termos',
    'auditoria',
  ]);
  const extras = Object.fromEntries(
    Object.entries(database).filter(([key]) => !knownRootFields.has(key)),
  );
  const writes = [
    firestoreDocument(CLOUD_COLLECTIONS.config, 'current', {
      versao: database.versao || 1,
      config: structuredClone(database.config || {}),
      extras: structuredClone(extras),
    }),
    firestoreDocument(CLOUD_COLLECTIONS.sequences, 'current', {
      termoSeq: structuredClone(database.termoSeq || {}),
      manutencaoSeq: Math.max(1, Number(database.manutencaoSeq) || 1),
    }),
  ];

  for (const pattern of database.padroes || []) {
    writes.push(
      firestoreDocument(CLOUD_COLLECTIONS.patterns, cloudDocumentId('pattern', pattern.id), {
        id: pattern.id,
        record: structuredClone(pattern),
      }),
    );
  }

  const assets = new Map();
  for (const [month, count] of Object.entries(database.contagens || {})) {
    const { itens = [], ...metadata } = count || {};
    writes.push(
      firestoreDocument(CLOUD_COLLECTIONS.counts, month, {
        month,
        record: structuredClone(metadata),
      }),
    );
    for (const item of itens) {
      writes.push(
        firestoreDocument(
          CLOUD_COLLECTIONS.countItems,
          cloudDocumentId('count', `${month}:${item.id}`),
          { month, id: item.id, record: structuredClone(item) },
        ),
      );
      const existing = assets.get(item.id);
      if (!existing) {
        assets.set(item.id, { record: item, months: new Set([month]) });
      } else {
        existing.months.add(month);
        if (
          (Date.parse(item.dataHora || '') || 0) >=
          (Date.parse(existing.record.dataHora || '') || 0)
        ) {
          existing.record = mergePreferCurrent(item, existing.record);
        }
      }
    }
  }

  for (const [id, asset] of assets) {
    writes.push(
      firestoreDocument(CLOUD_COLLECTIONS.assets, cloudDocumentId('asset', id), {
        id,
        months: [...asset.months].sort(),
        record: structuredClone(asset.record),
      }),
    );
  }

  for (const [key, collectionName] of [
    ['termos', CLOUD_COLLECTIONS.terms],
    ['manutencoes', CLOUD_COLLECTIONS.maintenance],
    ['auditoria', CLOUD_COLLECTIONS.audit],
  ]) {
    for (const record of database[key] || []) {
      writes.push(
        firestoreDocument(collectionName, cloudDocumentId(key, record.id), {
          id: record.id,
          record: structuredClone(record),
        }),
      );
    }
  }
  return writes;
}

/** Rehydrates the UI database schema from the normalized cloud collection documents. */
export function restoreCloudDatabase(collections, baseDatabase = bancoVazio()) {
  const database = structuredClone(baseDatabase);
  const docs = name => (Array.isArray(collections[name]) ? collections[name] : []);
  const config = docs(CLOUD_COLLECTIONS.config).find(item => item.id === 'current');
  const sequences = docs(CLOUD_COLLECTIONS.sequences).find(item => item.id === 'current');
  if (config?.config) database.config = { ...database.config, ...structuredClone(config.config) };
  if (isRecord(config?.extras)) Object.assign(database, structuredClone(config.extras));
  if (config?.versao !== undefined) database.versao = config.versao;
  if (sequences) {
    database.termoSeq = structuredClone(sequences.termoSeq || {});
    database.manutencaoSeq = Math.max(1, Number(sequences.manutencaoSeq) || 1);
  }

  database.padroes = docs(CLOUD_COLLECTIONS.patterns)
    .map(item => item.record)
    .filter(isRecord)
    .map(item => structuredClone(item));
  database.contagens = {};
  for (const count of docs(CLOUD_COLLECTIONS.counts)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(count.month) || !isRecord(count.record)) continue;
    database.contagens[count.month] = { ...structuredClone(count.record), itens: [] };
  }
  const countItemDocs = docs(CLOUD_COLLECTIONS.countItems);
  for (const item of countItemDocs) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(item.month) || !isRecord(item.record)) continue;
    database.contagens[item.month] ||= {
      criadaEm: new Date().toISOString(),
      validada: false,
      validadaEm: '',
      itens: [],
    };
    if (!database.contagens[item.month].itens.some(existing => existing.id === item.id)) {
      database.contagens[item.month].itens.push(structuredClone(item.record));
    }
  }
  if (!countItemDocs.length) {
    for (const asset of docs(CLOUD_COLLECTIONS.assets)) {
      if (!isRecord(asset.record) || !Array.isArray(asset.months)) continue;
      for (const month of asset.months) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
        database.contagens[month] ||= {
          criadaEm: new Date().toISOString(),
          validada: false,
          validadaEm: '',
          itens: [],
        };
        if (!database.contagens[month].itens.some(existing => existing.id === asset.id)) {
          database.contagens[month].itens.push({ ...structuredClone(asset.record), id: asset.id });
        }
      }
    }
  }
  database.termos = docs(CLOUD_COLLECTIONS.terms)
    .map(item => item.record)
    .filter(isRecord)
    .map(item => structuredClone(item));
  database.manutencoes = docs(CLOUD_COLLECTIONS.maintenance)
    .map(item => item.record)
    .filter(isRecord)
    .map(item => structuredClone(item));
  database.auditoria = docs(CLOUD_COLLECTIONS.audit)
    .map(item => item.record)
    .filter(isRecord)
    .map(item => structuredClone(item));
  return database;
}

export function previewCloudBackup(backupDatabase, cloudDatabase) {
  const mergedDatabase = mergeCloudBackup(cloudDatabase, backupDatabase);
  const sections = [
    ['padroes', backupDatabase?.padroes, cloudDatabase?.padroes],
    ['manutencoes', backupDatabase?.manutencoes, cloudDatabase?.manutencoes],
    ['termos', backupDatabase?.termos, cloudDatabase?.termos],
    ['auditoria', backupDatabase?.auditoria, cloudDatabase?.auditoria],
  ];
  let conflicts = 0;
  for (const [, incoming, current] of sections) {
    const existingIds = idsIn(current);
    conflicts += (incoming || []).filter(item => existingIds.has(item.id)).length;
  }
  for (const [month, count] of Object.entries(backupDatabase?.contagens || {})) {
    const existingIds = idsIn(cloudDatabase?.contagens?.[month]?.itens);
    conflicts += (count.itens || []).filter(item => existingIds.has(item.id)).length;
  }
  return {
    backup: summarizeCloudDatabase(backupDatabase),
    cloud: summarizeCloudDatabase(cloudDatabase),
    afterMerge: summarizeCloudDatabase(mergedDatabase),
    conflitosMesclados: conflicts,
    mergedDatabase,
  };
}

export function assertCloudAdminSession(user, currentUser, profile) {
  if (!user?.uid || user.uid !== currentUser?.uid) {
    throw Object.assign(new Error('Sessão inválida. Entre novamente como administrador.'), {
      code: 'auth/unauthenticated',
    });
  }
  if (profile?.perfil !== 'admin' || profile?.ativo !== true) {
    throw Object.assign(new Error('Somente um administrador ativo pode importar dados.'), {
      code: 'permission-denied',
    });
  }
}

export function buildCompatibilityDocuments(database, userId) {
  const machinesById = new Map();
  for (const [month, count] of Object.entries(database?.contagens || {})) {
    for (const item of count?.itens || []) {
      const id = item?.id;
      if (!isSafeFirestoreId(id)) continue;
      const existing = machinesById.get(id) || { item, months: new Set() };
      existing.months.add(month);
      const existingTime = Date.parse(existing.item?.dataHora || '') || 0;
      const itemTime = Date.parse(item?.dataHora || '') || 0;
      if (itemTime >= existingTime) existing.item = mergePreferCurrent(item, existing.item);
      machinesById.set(id, existing);
    }
  }
  const machines = [...machinesById.entries()].map(([id, value]) => {
    const source = value.item || {};
    const data = {
      tipo: boundedText(source.tipo, 60, 'Não identificado') || 'Não identificado',
      marca: boundedText(source.marca, 100),
      modelo: boundedText(source.modelo, 100),
      serial: boundedText(source.serial, 100),
      patrimonio: boundedText(source.patrimonio, 100),
      local: boundedText(source.local, 160),
      responsavel: boundedText(source.responsavel, 160),
      status: ['Manutenção', 'Locado', 'Disponível'].includes(source.status)
        ? source.status
        : 'Disponível',
      origem: 'importacao',
      dataHora: boundedText(source.dataHora, 40),
      mesesInventariados: [...value.months].sort().slice(-120),
      criadoPor: userId,
      atualizadoPor: userId,
      criadoEm: true,
      atualizadoEm: true,
    };
    if (source.repeticao !== undefined && Number.isFinite(Number(source.repeticao))) {
      data.repeticao = Math.max(1, Math.floor(Number(source.repeticao)));
    }
    if (Array.isArray(source.historicoSubstituicoes)) {
      data.historicoSubstituicoes = source.historicoSubstituicoes.slice(-200);
    }
    if (Array.isArray(source.historicoTransferencias)) {
      data.historicoTransferencias = source.historicoTransferencias.slice(-200);
    }
    return { collection: 'maquinas', id, data };
  });
  const models = (database?.padroes || []).flatMap(pattern => {
    if (!isSafeFirestoreId(pattern?.id) || !String(pattern.prefixo || '').trim()) return [];
    return [
      {
        collection: 'modelos',
        id: pattern.id,
        data: {
          prefixo: String(pattern.prefixo).slice(0, 100),
          campo: pattern.campo === 'Patrimônio' ? 'Patrimônio' : 'Serial',
          tipo: String(pattern.tipo || 'Não identificado').slice(0, 60),
          marca: String(pattern.marca || '').slice(0, 100),
          modelo: String(pattern.modelo || '').slice(0, 100),
          local: String(pattern.local || '').slice(0, 160),
          habilitado: pattern.habilitado !== false,
          criadoPor: userId,
          atualizadoPor: userId,
          criadoEm: true,
          atualizadoEm: true,
        },
      },
    ];
  });
  return [...machines, ...models];
}

export async function executeBatchedUpserts(
  writes,
  commitBatch,
  chunkSize = 400,
  onProgress = () => {},
) {
  const maxEstimatedBytes = 6 * 1024 * 1024;
  let committed = 0;
  let offset = 0;
  while (offset < writes.length) {
    const chunk = [];
    let estimatedBytes = 0;
    while (offset < writes.length && chunk.length < chunkSize) {
      const write = writes[offset];
      const size = new TextEncoder().encode(JSON.stringify(write)).length + 1024;
      if (size > MAX_FIRESTORE_DOCUMENT_BYTES + 4096) {
        throw new Error('Um registro excede o limite seguro para gravação no Firestore.');
      }
      if (chunk.length && estimatedBytes + size > maxEstimatedBytes) break;
      chunk.push(write);
      estimatedBytes += size;
      offset += 1;
    }
    try {
      await commitBatch(chunk);
    } catch (cause) {
      throw Object.assign(
        new Error(
          `Importação parcialmente aplicada (${committed} de ${writes.length} registros). Repita o mesmo backup; a operação é idempotente.`,
        ),
        { code: 'backup/partial', cause, committed },
      );
    }
    committed += chunk.length;
    onProgress({ processed: committed, total: writes.length });
  }
  return { processed: committed, total: writes.length };
}
