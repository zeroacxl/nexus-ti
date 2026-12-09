import { Check, ChevronRight } from 'lucide-react';
import Modal from '../Modal';
import { matchPadrao } from '../../lib/core';

export default function ReplacementModal({ value, setValue, patterns, onClose, onSave }) {
  const item = value.item;
  const detected = value.code ? matchPadrao(patterns, value.code) : null;
  const set = (k, v) => setValue(x => ({ ...x, [k]: v }));
  return (
    <Modal
      title="Substituir equipamento"
      onClose={onClose}
      onSave={onSave}
      saveLabel="Confirmar substituição"
    >
      <div className="replacement-flow">
        <div className="replace-old">
          <small>EQUIPAMENTO ATUAL</small>
          <b>
            {item.tipo} • {item.marca} {item.modelo}
          </b>
          <code>{item.serial || item.patrimonio}</code>
          <span>
            {item.local} {item.responsavel ? `• ${item.responsavel}` : ''}
          </span>
        </div>
        <ChevronRight />
        <div className="replace-new">
          <small>NOVO EQUIPAMENTO</small>
          <label>
            <span>Novo código</span>
            <input
              autoFocus
              value={value.code || ''}
              onChange={e => set('code', e.target.value.toUpperCase())}
              placeholder="Bipe ou digite o novo código"
            />
          </label>
          {detected && (
            <div className="detected">
              <Check />
              Reconhecido:{' '}
              <b>
                {detected.tipo} • {detected.marca} {detected.modelo}
              </b>
            </div>
          )}
        </div>
      </div>
      <div className="form-grid replacement-options">
        <label>
          <span>Identificação do novo código</span>
          <select value={value.field || 'auto'} onChange={e => set('field', e.target.value)}>
            <option value="auto">Detectar automaticamente</option>
            <option value="serial">Número de série</option>
            <option value="patrimonio">Patrimônio</option>
          </select>
        </label>
        <label>
          <span>Motivo</span>
          <input
            value={value.reason || ''}
            onChange={e => set('reason', e.target.value)}
            placeholder="Ex.: defeito, troca de garantia"
          />
        </label>
      </div>
      <div className="preserved-data">
        <Check />
        <span>
          <b>Dados preservados automaticamente:</b> local, responsável e vínculo mensal. O código
          anterior ficará no histórico de auditoria.
        </span>
      </div>
    </Modal>
  );
}
