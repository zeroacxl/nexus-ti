'use strict';

const crypto = require('crypto');

function uid() {
  return `id-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function transferEquipment(database, input) {
  const destination = String(input.destination || '').trim();
  const itemIds = new Set(Array.isArray(input.itemIds) ? input.itemIds : []);
  const items = database.contagens?.[input.month]?.itens;

  if (!Array.isArray(items)) {
    throw Object.assign(new Error('Mês de contagem inválido.'), { status: 422 });
  }
  if (!destination) {
    throw Object.assign(new Error('Setor de destino obrigatório.'), { status: 422 });
  }
  if (!itemIds.size) {
    throw Object.assign(new Error('Selecione pelo menos um equipamento.'), { status: 422 });
  }

  const transferredAt = new Date().toISOString();
  const events = [];
  for (const item of items) {
    if (!itemIds.has(item.id)) continue;
    const origin = String(item.local || '').trim() || 'SEM LOCAL';
    if (origin === destination) continue;
    const event = {
      id: uid(),
      em: transferredAt,
      origem: origin,
      destino: destination,
      motivo: String(input.reason || 'Transferência entre setores')
        .trim()
        .slice(0, 300),
    };
    item.local = destination;
    item.historicoTransferencias = [...(item.historicoTransferencias || []), event];
    events.push({ itemId: item.id, code: item.serial || item.patrimonio, ...event });
  }

  if (!events.length) {
    throw Object.assign(new Error('Nenhum equipamento precisa ser transferido.'), { status: 409 });
  }

  database.auditoria ||= [];
  database.auditoria.push({
    id: uid(),
    acao: 'TRANSFERENCIA_SETOR',
    em: transferredAt,
    destino: destination,
    quantidade: events.length,
    detalhes: events,
  });
  return events;
}

module.exports = { transferEquipment };
