import { uid } from './core.js';

export function convertRepeatedScanToReplacement(database, month, result) {
  if (!result?.duplicateOfId || !result?.itemId) {
    throw new Error('Leitura repetida inválida.');
  }

  const nextDatabase = structuredClone(database);
  const items = nextDatabase.contagens?.[month]?.itens;
  if (!Array.isArray(items)) throw new Error('O mês selecionado não foi encontrado.');

  const existingItem = items.find(item => item.id === result.duplicateOfId);
  const repeatedItem = items.find(item => item.id === result.itemId);
  if (!existingItem) throw new Error('O equipamento existente não foi encontrado.');
  if (!repeatedItem) throw new Error('A leitura repetida não foi encontrada.');

  nextDatabase.contagens[month].itens = items.filter(item => item.id !== repeatedItem.id);
  nextDatabase.auditoria ||= [];
  nextDatabase.auditoria.push({
    id: uid(),
    acao: 'LEITURA_REPETIDA_CONVERTIDA_EM_SUBSTITUICAO',
    em: new Date().toISOString(),
    itemId: existingItem.id,
    codigo: result.code,
    leituraRemovidaId: repeatedItem.id,
    leituraRegistradaEm: repeatedItem.dataHora,
    local: result.location,
    repeticao: result.repetition,
  });

  return { database: nextDatabase, existingItem, repeatedItem };
}
