import { X, Save } from 'lucide-react';
export default function Modal({ title, children, onClose, onSave, saveLabel = 'Salvar ativo' }) {
  return (
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <header>
          <div>
            <small>NEXUS TI</small>
            <h2>{title}</h2>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        <footer>
          <button className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" onClick={onSave}>
            <Save />
            {saveLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
