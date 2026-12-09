import { normCodigo } from './core.js';

export function sanitizeBarcode(value) {
  return normCodigo(String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '')).slice(0, 256);
}

export function normalizedBarcode(value) {
  return sanitizeBarcode(value).replace(/[^A-Z0-9]/g, '');
}

export function deriveLearningPrefix(code) {
  const normalized = sanitizeBarcode(code);
  const alphabeticPrefix = normalized.match(/^[A-Z]{3,8}(?=\d)/)?.[0];
  return alphabeticPrefix || normalized.slice(0, Math.min(3, normalized.length));
}
