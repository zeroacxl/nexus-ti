import { uid } from './core.js';

export function applyTransfers(database, month, input) {
  const destination = String(input.destination || '').trim();
  const itemIds = new Set(Array.isArray(input.itemIds) ? input.itemIds : []);
  if (!destination) throw new Error('Selecione o setor de destino.');
  if (!itemIds.size) throw new Error('Selecione pelo menos um equipamento.');

  const nextDatabase = structuredClone(database);
  const items = nextDatabase.contagens?.[month]?.itens;
  if (!Array.isArray(items)) throw new Error('O mês selecionado não foi encontrado.');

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
      motivo: String(input.reason || 'Transferência entre setores').trim(),
    };
    item.local = destination;
    item.historicoTransferencias = [...(item.historicoTransferencias || []), event];
    events.push({ itemId: item.id, code: item.serial || item.patrimonio, ...event });
  }

  if (!events.length) throw new Error('Os equipamentos selecionados já estão no setor de destino.');
  nextDatabase.auditoria ||= [];
  nextDatabase.auditoria.push({
    id: uid(),
    acao: 'TRANSFERENCIA_SETOR',
    em: transferredAt,
    destino: destination,
    quantidade: events.length,
    detalhes: events,
  });

  return { database: nextDatabase, events, count: events.length };
}
