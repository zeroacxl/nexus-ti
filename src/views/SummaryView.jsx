import { Check } from 'lucide-react';
import { nomeMes } from '../lib/core';

export default function SummaryView({ items, groups, comparison, ref, valid, onValidate }) {
  return (
    <div className="summary-grid">
      <section className="summary-card wide">
        <header>
          <div>
            <h3>Distribuição por local</h3>
            <p>Visão consolidada do inventário</p>
          </div>
        </header>
        {groups.map(g => (
          <div className="progress-row" key={g.local}>
            <span>{g.local}</span>
            <div>
              <i
                style={{ width: `${items.length ? (g.itens.length / items.length) * 100 : 0}%` }}
              />
            </div>
            <b>{g.itens.length}</b>
          </div>
        ))}
      </section>
      <section className="summary-card">
        <h3>Comparação mensal</h3>
        <p>{ref ? `Referência: ${nomeMes(ref)}` : 'Sem referência anterior'}</p>
        <div className="compare">
          <span>
            <b>{comparison.recontados.length}</b>Recontados
          </span>
          <span>
            <b>{comparison.novos.length}</b>Novos
          </span>
          <span>
            <b>{comparison.faltantes.length}</b>Faltantes
          </span>
        </div>
      </section>
      <section className="summary-card validate">
        <i className={valid ? 'done' : ''}>
          <Check />
        </i>
        <h3>{valid ? 'Contagem validada' : 'Validação mensal'}</h3>
        <p>{items.length} equipamentos registrados</p>
        <button onClick={onValidate} disabled={valid}>
          {valid ? 'Validada' : 'Validar contagem'}
        </button>
      </section>
    </div>
  );
}
