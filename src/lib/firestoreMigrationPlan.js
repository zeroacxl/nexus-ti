import { normalizarStatusEquipamento } from './core.js';

const MAX_MONTHS_PER_MACHINE = 120;
const DOCUMENT_ID = /^[A-Za-z0-9_-]{1,128}$/;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validDate(value) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
}

function bounded(value, maximum) {
  const normalized = text(value);
  return normalized.length <= maximum ? normalized : null;
}

function isValidMachine(source) {
  return (
    bounded(source.tipo, 60) !== null &&
    text(source.tipo).length > 0 &&
    bounded(source.marca, 100) !== null &&
    bounded(source.modelo, 100) !== null &&
    bounded(source.serial, 100) !== null &&
    bounded(source.patrimonio, 100) !== null &&
    bounded(source.local, 160) !== null &&
    bounded(source.responsavel, 160) !== null
  );
}

function mapMachine(source, uid, months) {
  return {
    tipo: text(source.tipo) || 'Não identificado',
    marca: text(source.marca),
    modelo: text(source.modelo),
    serial: text(source.serial),
    patrimonio: text(source.patrimonio),
    local: text(source.local),
    responsavel: text(source.responsavel),
    status: normalizarStatusEquipamento(source.status),
    origem: 'importacao',
    dataHora: validDate(source.dataHora),
    mesesInventariados: months.slice(-MAX_MONTHS_PER_MACHINE),
    criadoPor: uid,
    atualizadoPor: uid,
  };
}

function mapModel(source, uid) {
  return {
    prefixo: text(source.prefixo).toUpperCase(),
    campo: source.campo === 'Patrimônio' ? 'Patrimônio' : 'Serial',
    tipo: text(source.tipo) || 'Não identificado',
    marca: text(source.marca),
    modelo: text(source.modelo),
    local: text(source.local),
    habilitado: source.habilitado !== false,
    criadoPor: uid,
    atualizadoPor: uid,
  };
}

function hasValidModelFields(source) {
  return (
    text(source.prefixo).length > 0 &&
    bounded(source.prefixo, 100) !== null &&
    text(source.tipo).length > 0 &&
    bounded(source.tipo, 60) !== null &&
    bounded(source.marca, 100) !== null &&
    bounded(source.modelo, 100) !== null &&
    bounded(source.local, 160) !== null
  );
}

/** Prepara apenas máquinas e padrões: não faz chamadas de rede nem inclui PDFs. */
export function prepareLocalMigration(candidate, uid) {
  if (!uid || !candidate || typeof candidate !== 'object') {
    throw new Error('Arquivo JSON ou sessão inválidos.');
  }

  const machinesById = new Map();
  const skipped = [];
  const counts =
    candidate.contagens && typeof candidate.contagens === 'object' ? candidate.contagens : {};

  for (const [month, count] of Object.entries(counts)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
    const items = Array.isArray(count?.itens) ? count.itens : [];
    for (const item of items) {
      const id = text(item?.id);
      if (!DOCUMENT_ID.test(id)) {
        skipped.push({ kind: 'machine', reason: 'Identificador ausente ou inválido.' });
        continue;
      }
      if (!isValidMachine(item)) {
        skipped.push({ kind: 'machine', id, reason: 'Campo excede o limite permitido.' });
        continue;
      }
      const dataHora = validDate(item.dataHora);
      if (!dataHora) {
        skipped.push({ kind: 'machine', id, reason: 'Data do registro inválida.' });
        continue;
      }
      const current = machinesById.get(id);
      if (current) {
        current.months.add(month);
        if (Date.parse(dataHora) > Date.parse(current.item.dataHora)) {
          current.item = { ...item, dataHora };
        }
      } else {
        machinesById.set(id, { item: { ...item, dataHora }, months: new Set([month]) });
      }
    }
  }

  const machines = [...machinesById.entries()].map(([id, entry]) => ({
    id,
    data: mapMachine(entry.item, uid, [...entry.months].sort()),
  }));

  const patterns = Array.isArray(candidate.padroes) ? candidate.padroes : [];
  const modelIds = new Set();
  const models = [];
  for (const pattern of patterns) {
    const id = text(pattern?.id);
    if (!DOCUMENT_ID.test(id) || modelIds.has(id)) {
      skipped.push({ kind: 'model', reason: 'Identificador ausente, inválido ou duplicado.' });
      continue;
    }
    if (!hasValidModelFields(pattern)) {
      skipped.push({ kind: 'model', id, reason: 'Padrão sem campos válidos.' });
      continue;
    }
    modelIds.add(id);
    models.push({ id, data: mapModel(pattern, uid) });
  }

  return { machines, models, skipped };
}
