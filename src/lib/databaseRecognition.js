import { deriveLearningPrefix, sanitizeBarcode } from './barcode.js';

function identified(item) {
  return (
    item &&
    item.tipo &&
    item.tipo !== 'Não identificado' &&
    (String(item.marca || '').trim() || String(item.modelo || '').trim())
  );
}

function allSavedItems(database) {
  return Object.values(database?.contagens || {}).flatMap(count =>
    Array.isArray(count?.itens) ? count.itens : [],
  );
}

function resultFromItem(item, source, scannedCode = '') {
  const field =
    scannedCode && sanitizeBarcode(item.patrimonio) === scannedCode ? 'Patrimônio' : 'Serial';
  return {
    tipo: item.tipo,
    marca: item.marca || '',
    modelo: item.modelo || '',
    campo: field,
    fonte: source,
  };
}

export function identifyFromSavedDatabase(code, database) {
  const normalized = sanitizeBarcode(code);
  if (!normalized) return null;

  const candidates = allSavedItems(database)
    .filter(identified)
    .sort((a, b) => new Date(b.dataHora || 0) - new Date(a.dataHora || 0));

  const exact = candidates.find(
    item =>
      sanitizeBarcode(item.serial) === normalized ||
      sanitizeBarcode(item.patrimonio) === normalized,
  );
  if (exact) return resultFromItem(exact, 'banco-codigo-exato', normalized);

  const prefix = deriveLearningPrefix(normalized);
  if (!/^[A-Z]{3,8}$/.test(prefix)) return null;

  const groups = new Map();
  for (const item of candidates) {
    const savedCode = sanitizeBarcode(item.serial || item.patrimonio);
    if (!savedCode || deriveLearningPrefix(savedCode) !== prefix) continue;
    const identity = [item.tipo, item.marca || '', item.modelo || ''].join('|').toUpperCase();
    const group = groups.get(identity) || { item, codes: new Set() };
    group.codes.add(savedCode);
    groups.set(identity, group);
  }

  const reliableGroups = [...groups.values()].filter(group => group.codes.size >= 2);
  if (reliableGroups.length !== 1) return null;
  return resultFromItem(reliableGroups[0].item, 'banco-prefixo-confirmado');
}

export function savedRecognitionSummary(database) {
  const identifiedItems = allSavedItems(database).filter(identified);
  const exactCodes = new Set();
  const prefixModels = new Map();

  for (const item of identifiedItems) {
    const code = sanitizeBarcode(item.serial || item.patrimonio);
    if (!code) continue;
    exactCodes.add(code);
    const prefix = deriveLearningPrefix(code);
    if (!/^[A-Z]{3,8}$/.test(prefix)) continue;
    const identity = [item.tipo, item.marca || '', item.modelo || ''].join('|').toUpperCase();
    const key = `${prefix}|${identity}`;
    const codes = prefixModels.get(key) || new Set();
    codes.add(code);
    prefixModels.set(key, codes);
  }

  return {
    exactCodes: exactCodes.size,
    confirmedPrefixes: [...prefixModels.values()].filter(codes => codes.size >= 2).length,
  };
}
