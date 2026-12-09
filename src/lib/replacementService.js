import { matchPadrao, normCodigo, uid } from './core.js';

export function createReplacementDraft(item) {
  if (!item?.id) throw new Error('Equipamento inválido para substituição.');

  return {
    item,
    code: '',
    field: 'auto',
    reason: '',
  };
}

export function applyReplacement(database, month, draft) {
  const code = normCodigo(draft?.code);
  if (!code) throw new Error('Informe o novo código.');

  const nextDatabase = structuredClone(database);
  const items = nextDatabase.contagens?.[month]?.itens;
  if (!Array.isArray(items)) throw new Error('O mês selecionado não foi encontrado.');

  const itemIndex = items.findIndex(item => item.id === draft.item.id);
  if (itemIndex < 0) throw new Error('O equipamento não foi encontrado.');

  const duplicate = items.some(
    item =>
      item.id !== draft.item.id &&
      (normCodigo(item.serial) === code || normCodigo(item.patrimonio) === code),
  );
  if (duplicate) throw new Error('O novo código já existe neste mês.');

  const currentItem = items[itemIndex];
  const pattern = matchPadrao(nextDatabase.padroes, code);
  const detectedField =
    pattern?.campo === 'Patrimônio' ? 'patrimonio' : currentItem.serial ? 'serial' : 'patrimonio';
  const field = draft.field === 'auto' ? detectedField : draft.field;
  const changedAt = new Date().toISOString();

  const event = {
    id: uid(),
    em: changedAt,
    motivo: draft.reason?.trim() || 'Substituição de equipamento',
    anterior: {
      tipo: currentItem.tipo,
      marca: currentItem.marca,
      modelo: currentItem.modelo,
      serial: currentItem.serial,
      patrimonio: currentItem.patrimonio,
      status: currentItem.status,
    },
    novoCodigo: code,
    campo: field,
  };

  const updatedItem = {
    ...currentItem,
    [field]: code,
    status: currentItem.local ? 'Locado' : 'Disponível',
    dataHora: changedAt,
    origem: 'substituicao',
    historicoSubstituicoes: [...(currentItem.historicoSubstituicoes || []), event],
  };

  if (pattern) {
    updatedItem.tipo = pattern.tipo || updatedItem.tipo;
    updatedItem.marca = pattern.marca || updatedItem.marca;
    updatedItem.modelo = pattern.modelo || updatedItem.modelo;
  }

  items[itemIndex] = updatedItem;
  nextDatabase.auditoria ||= [];
  nextDatabase.auditoria.push({
    id: uid(),
    acao: 'SUBSTITUICAO',
    em: changedAt,
    itemId: currentItem.id,
    local: currentItem.local,
    detalhes: event,
  });

  return { database: nextDatabase, item: updatedItem, event, code };
}
