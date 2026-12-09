import { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  MapPin,
  RefreshCw,
  Replace,
  Trash2,
  X,
} from 'lucide-react';

export default function ScanResultPopup({ result, onClose, onCancel, onDelete, onReplace }) {
  useEffect(() => {
    if (!result || result.status === 'repeated') return undefined;
    const timer = setTimeout(onClose, 6500);
    return () => clearTimeout(timer);
  }, [result?.id]);

  if (!result) return null;

  const repeated = result.status === 'repeated';
  const pending = result.status === 'pending';
  const Icon = repeated ? RefreshCw : pending ? AlertTriangle : CheckCircle2;
  const title = repeated
    ? `Código repetido • leitura ${result.repetition}`
    : pending
      ? 'Registrado para identificação'
      : 'Equipamento registrado';

  return (
    <aside className={`scan-popup ${result.status || 'success'}`} role="status">
      <header>
        <i>
          <Icon />
        </i>
        <span>
          <small>LEITOR DE CÓDIGO</small>
          <b>{title}</b>
        </span>
        <button onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="scan-popup-code">
        <code>{result.code}</code>
        <button
          title="Copiar código"
          onClick={() => navigator.clipboard?.writeText(result.code).catch(() => {})}
        >
          <Copy />
        </button>
      </div>
      <dl>
        <div>
          <dt>Tipo</dt>
          <dd>{result.type || 'Não identificado'}</dd>
        </div>
        <div>
          <dt>Fabricante</dt>
          <dd>{result.manufacturer || 'Pendente'}</dd>
        </div>
        <div>
          <dt>Modelo</dt>
          <dd>{result.model || result.description || 'Pendente'}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{result.situation || 'Disponível'}</dd>
        </div>
      </dl>
      {repeated && result.duplicateOfId && (
        <div className="scan-popup-question">
          <b>Já existe um equipamento com este código.</b>
          <span className="duplicate-location">
            <MapPin /> Registro anterior em{' '}
            <strong>{result.duplicateLocation || 'SEM LOCAL'}</strong>
            {result.duplicateRegisteredAt
              ? ` • ${new Date(result.duplicateRegisteredAt).toLocaleString('pt-BR')}`
              : ''}
          </span>
          <div>
            <button onClick={() => onCancel(result)}>Cancelar</button>
            <button className="danger" onClick={() => onDelete(result)}>
              <Trash2 /> Excluir
            </button>
            <button className="replace" onClick={() => onReplace(result)}>
              <Replace /> Substituir
            </button>
          </div>
        </div>
      )}
      <footer>
        <span>
          <MapPin />
          {result.location || 'SEM LOCAL'}
        </span>
        <span>
          <Clock3 />
          {result.time}
        </span>
      </footer>
    </aside>
  );
}
