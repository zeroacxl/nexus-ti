import { uid } from './core.js';
import { identifyEquipmentCode, sanitizeBarcode } from './equipmentCatalog.js';

export function refreshSavedEquipmentIdentification(database) {
  const nextDatabase = structuredClone(database);
  let scanned = 0;
  let updated = 0;
  const changes = [];

  for (const [month, count] of Object.entries(nextDatabase.contagens || {})) {
    for (const item of count.itens || []) {
      const code = sanitizeBarcode(item.serial || item.patrimonio);
      if (!code) continue;
      scanned += 1;
      const identification = identifyEquipmentCode(code, nextDatabase.padroes || []);
      if (!identification) continue;
      const before = { tipo: item.tipo, marca: item.marca, modelo: item.modelo };
      const after = {
        tipo: identification.tipo || item.tipo,
        marca: identification.marca || item.marca,
        modelo: identification.modelo || item.modelo,
      };
      if (
        before.tipo === after.tipo &&
        before.marca === after.marca &&
        before.modelo === after.modelo
      )
        continue;
      item.tipo = after.tipo;
      item.marca = after.marca;
      item.modelo = after.modelo;
      item.fonteIdentificacao = identification.fonte || 'atualizacao-padroes';
      updated += 1;
      changes.push({ month, itemId: item.id, code, before, after });
    }
  }

  nextDatabase.auditoria ||= [];
  nextDatabase.auditoria.push({
    id: uid(),
    acao: 'ATUALIZACAO_IDENTIFICACAO_BANCO',
    em: new Date().toISOString(),
    verificados: scanned,
    atualizados: updated,
    alteracoes: changes.slice(0, 500),
  });

  return { database: nextDatabase, scanned, updated, changes };
}
