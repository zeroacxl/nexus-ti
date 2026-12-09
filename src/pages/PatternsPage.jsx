import {
  BatteryCharging,
  Laptop,
  Monitor,
  Network,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { catalogSummary } from '../lib/equipmentCatalog.js';
import { savedRecognitionSummary } from '../lib/databaseRecognition.js';

const typeIcons = {
  Desktop: Monitor,
  Notebook: Laptop,
  Monitor,
  Impressora: Printer,
  Nobreak: BatteryCharging,
};

export default function PatternsPage({ db, onAdd, onEdit, onRemove, onRefreshDatabase }) {
  const preset = catalogSummary();
  const learned = savedRecognitionSummary(db);
  return (
    <div className="content standalone">
      <div className="hero-line">
        <div>
          <h2>Reconhecimento automático</h2>
          <p>{db.padroes.length} padrões cadastrados</p>
        </div>
        <div className="hero-actions">
          <button onClick={onRefreshDatabase}>
            <RefreshCw />
            Atualizar banco
          </button>
          <button className="primary" onClick={onAdd}>
            <Plus />
            Novo padrão
          </button>
        </div>
      </div>
      <section className="catalog-status">
        <Network />
        <span>
          <b>Catálogo predefinido ativo</b>
          <small>
            {preset.models} modelos • {preset.manufacturers} fabricantes • {preset.aliases}{' '}
            identificadores oficiais • {learned.exactCodes} códigos aprendidos do banco •{' '}
            {learned.confirmedPrefixes} prefixos confirmados
          </small>
        </span>
      </section>
      <div className="pattern-grid">
        {db.padroes.map(p => {
          const Icon = typeIcons[p.tipo] || Network;
          return (
            <article className="pattern-card" key={p.id}>
              <header>
                <i>
                  <Icon />
                </i>
                <code>{p.prefixo}••••</code>
                <div className="pattern-actions">
                  <button title="Editar padrão" onClick={() => onEdit(p)}>
                    <Pencil />
                  </button>
                  <button title="Excluir padrão" onClick={() => onRemove(p.id)}>
                    <Trash2 />
                  </button>
                </div>
              </header>
              <h3>{p.tipo}</h3>
              <p>
                {`${p.marca || ''} ${p.modelo || ''}`.trim() || 'Marca e modelo não informados'}
              </p>
              <span>
                <i />
                Ativo
              </span>
            </article>
          );
        })}
      </div>
    </div>
  );
}
