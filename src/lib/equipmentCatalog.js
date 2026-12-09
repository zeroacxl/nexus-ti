import catalog from '../../shared/equipment-catalog.json';
import { matchPadrao } from './core.js';
import { deriveLearningPrefix, normalizedBarcode, sanitizeBarcode } from './barcode.js';

export { deriveLearningPrefix, sanitizeBarcode } from './barcode.js';

export function identifyEquipmentCode(code, customPatterns = []) {
  const custom = matchPadrao(customPatterns, code);
  if (custom) return { ...custom, fonte: 'padrao-personalizado' };

  const normalized = normalizedBarcode(code);
  let bestMatch = null;
  let bestLength = 0;

  for (const item of catalog) {
    if (!item || !Array.isArray(item.aliases)) continue;
    for (const alias of item.aliases) {
      const normalizedAlias = normalizedBarcode(alias);
      if (normalizedAlias.length > bestLength && normalized.includes(normalizedAlias)) {
        bestMatch = item;
        bestLength = normalizedAlias.length;
      }
    }
  }

  if (!bestMatch) return null;
  return {
    tipo: bestMatch.tipo,
    marca: bestMatch.fabricante,
    modelo: bestMatch.modelo,
    campo: 'Serial',
    fonte: 'catalogo-predefinido',
  };
}

export function catalogManufacturers(type = '') {
  const normalizedType = type === 'Notebook' ? 'Desktop' : type;
  return [
    ...new Set(
      catalog
        .filter(item => !normalizedType || item.tipo === normalizedType)
        .map(item => item.fabricante)
        .filter(Boolean),
    ),
  ].sort((first, second) => first.localeCompare(second, 'pt-BR'));
}

export function catalogModels(type = '', manufacturer = '') {
  const normalizedType = type === 'Notebook' ? 'Desktop' : type;
  return catalog
    .filter(
      item =>
        (!normalizedType || item.tipo === normalizedType) &&
        (!manufacturer || item.fabricante === manufacturer),
    )
    .map(item => item.modelo)
    .filter(Boolean)
    .sort((first, second) => first.localeCompare(second, 'pt-BR'));
}

export function catalogSummary() {
  return {
    models: catalog.length,
    manufacturers: new Set(catalog.map(item => item.fabricante)).size,
    aliases: catalog.reduce((total, item) => total + item.aliases.length, 0),
  };
}
