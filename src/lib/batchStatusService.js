import { normCodigo, uid } from './core.js';

const allowedStatuses = new Set(['Manutenção', 'Locado', 'Disponível']);

export function applyBatchStatus(database, month, references, status) {
  if (!allowedStatuses.has(status)) throw new Error('Status inválido.');
  const selected = (references || []).map(reference =>
    typeof reference === 'object' && reference !== null
      ? {
          id: String(reference.id ?? ''),
          code: normCodigo(reference.code),
          index: Number.isInteger(reference.index) ? reference.index : null,
        }
      : { id: String(reference), code: '', index: null },
  );
  if (!selected.length) throw new Error('Nenhum equipamento selecionado.');

  const next = structuredClone(database);
  const count = next.contagens?.[month];
  if (!count || !Array.isArray(count.itens)) throw new Error('Contagem mensal não encontrada.');

  const updatedAt = new Date().toISOString();
  let changed = 0;
  count.itens = count.itens.map((item, index) => {
    const itemId = String(item.id ?? '');
    const itemCode = normCodigo(item.serial || item.patrimonio);
    const isSelected = selected.some(reference => {
      if (reference.index !== null) {
        return (
          reference.index === index &&
          reference.id === itemId &&
          (!reference.code || reference.code === itemCode)
        );
      }
      return reference.id === itemId && (!reference.code || reference.code === itemCode);
    });
    if (!isSelected || item.status === status) return item;
    changed += 1;
    return { ...item, status, statusAtualizadoEm: updatedAt };
  });

  if (changed) {
    next.auditoria = Array.isArray(next.auditoria) ? next.auditoria : [];
    next.auditoria.push({
      id: uid(),
      acao: 'STATUS_ALTERADO_EM_LOTE',
      status,
      quantidade: changed,
      itemIds: [...new Set(selected.map(reference => reference.id).filter(Boolean))],
      itemReferences: selected,
      dataHora: updatedAt,
    });
  }

  return { database: next, changed };
}
