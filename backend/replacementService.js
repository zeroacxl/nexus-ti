'use strict';

const crypto = require('crypto');

function uid() {
  return `id-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeCode(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function findPattern(patterns, code) {
  return (
    (patterns || [])
      .filter(
        pattern =>
          pattern.habilitado !== false &&
          normalizeCode(code).startsWith(normalizeCode(pattern.prefixo)),
      )
      .sort(
        (first, second) =>
          normalizeCode(second.prefixo).length - normalizeCode(first.prefixo).length,
      )[0] || null
  );
}

function replaceEquipment(database, input) {
  const items = database.contagens?.[input.month]?.itens;
  const newCode = normalizeCode(input.newCode);

  if (!Array.isArray(items)) {
    throw Object.assign(new Error('Mês de contagem inválido.'), { status: 422 });
  }
  if (!newCode) {
    throw Object.assign(new Error('O novo código é obrigatório.'), { status: 422 });
  }

  const index = items.findIndex(item => item.id === input.itemId);
  if (index < 0) {
    throw Object.assign(new Error('Equipamento não encontrado.'), { status: 404 });
  }

  const duplicate = items.some(
    (item, itemIndex) =>
      itemIndex !== index &&
      (normalizeCode(item.serial) === newCode || normalizeCode(item.patrimonio) === newCode),
  );
  if (duplicate) {
    throw Object.assign(new Error('Código já cadastrado neste mês.'), { status: 409 });
  }

  const currentItem = items[index];
  const pattern = findPattern(database.padroes, newCode);
  const automaticField =
    pattern?.campo === 'Patrimônio' ? 'patrimonio' : currentItem.serial ? 'serial' : 'patrimonio';
  const field = ['serial', 'patrimonio'].includes(input.field) ? input.field : automaticField;
  const changedAt = new Date().toISOString();

  const event = {
    id: uid(),
    em: changedAt,
    motivo: String(input.reason || 'Substituição de equipamento').slice(0, 300),
    anterior: {
      tipo: currentItem.tipo,
      marca: currentItem.marca,
      modelo: currentItem.modelo,
      serial: currentItem.serial,
      patrimonio: currentItem.patrimonio,
      status: currentItem.status,
    },
    novoCodigo: newCode,
    campo: field,
  };

  const updatedItem = {
    ...currentItem,
    [field]: newCode,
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

  items[index] = updatedItem;
  database.auditoria ||= [];
  database.auditoria.push({
    id: uid(),
    acao: 'SUBSTITUICAO',
    em: changedAt,
    itemId: currentItem.id,
    local: currentItem.local,
    detalhes: event,
  });

  return updatedItem;
}

module.exports = {
  findPattern,
  normalizeCode,
  replaceEquipment,
};
