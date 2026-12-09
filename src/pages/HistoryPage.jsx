import { CalendarDays, ChevronRight } from 'lucide-react';
import { agruparPorLocal, nomeMes } from '../lib/core';

export default function HistoryPage({ db, openMonth }) {
  return (
    <div className="content standalone">
      <div className="hero-line">
        <div>
          <h2>Linha do tempo</h2>
          <p>{Object.keys(db.contagens).length} competências</p>
        </div>
      </div>
      <div className="history-list">
        {Object.keys(db.contagens)
          .sort()
          .reverse()
          .map(m => {
            const c = db.contagens[m];
            return (
              <button key={m} onClick={() => openMonth(m)}>
                <i>
                  <CalendarDays />
                </i>
                <span>
                  <b>{nomeMes(m)}</b>
                  <small>
                    {(c.itens || []).length} ativos • {agruparPorLocal(c.itens).length} locais
                  </small>
                </span>
                <em className={c.validada ? 'done' : ''}>
                  {c.validada ? 'Validada' : 'Em aberto'}
                </em>
                <ChevronRight />
              </button>
            );
          })}
      </div>
    </div>
  );
}
