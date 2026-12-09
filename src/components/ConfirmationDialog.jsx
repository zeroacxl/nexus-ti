import { AlertTriangle, Check, HelpCircle, X } from 'lucide-react';

export default function ConfirmationDialog({ value, onClose }) {
  if (!value) return null;
  const dangerous = value.variant === 'danger';
  const Icon = dangerous ? AlertTriangle : HelpCircle;
  const confirm = () => {
    onClose();
    value.onConfirm?.();
  };
  return (
    <div
      className="confirm-backdrop"
      role="presentation"
      onMouseDown={event => event.target === event.currentTarget && onClose()}
    >
      <section
        className={`confirm-dialog ${dangerous ? 'danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <header>
          <i>
            <Icon />
          </i>
          <div>
            <small>CONFIRMAÇÃO DO NEXUS TI</small>
            <h2 id="confirm-title">{value.title || 'Confirmar operação'}</h2>
          </div>
          <button type="button" className="confirm-close" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </header>
        <div className="confirm-content">
          <p>{value.message}</p>
          {value.detail && <small>{value.detail}</small>}
        </div>
        <footer>
          <button type="button" className="confirm-cancel" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="confirm-accept" onClick={confirm}>
            <Check />
            {value.confirmLabel || 'Confirmar'}
          </button>
        </footer>
      </section>
    </div>
  );
}
