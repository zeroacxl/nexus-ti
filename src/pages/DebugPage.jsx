import { useEffect, useMemo, useState } from 'react';
import { Bug, Download, Laptop, Network, RefreshCw, Trash2 } from 'lucide-react';
import { clearDebugEntries, getDebugEntries, subscribeDebug } from '../lib/debugLogger.js';

function downloadDiagnostics(entries, access) {
  const payload = {
    exportedAt: new Date().toISOString(),
    url: window.location.href,
    userAgent: navigator.userAgent,
    accessClients: access,
    entries,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = `nexus-diagnostico-${Date.now()}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 500);
}

export default function DebugPage() {
  const [entries, setEntries] = useState(getDebugEntries);
  const [level, setLevel] = useState('');
  const [source, setSource] = useState('');
  const [access, setAccess] = useState({ currentIp: '', total: 0, clients: [], loading: true });

  const refreshAccess = async () => {
    try {
      const response = await fetch('/api/v1/access-clients', { cache: 'no-store' });
      if (!response.ok) throw new Error('Falha ao consultar acessos');
      setAccess({ ...(await response.json()), loading: false });
    } catch {
      setAccess(current => ({ ...current, loading: false, error: true }));
    }
  };

  useEffect(() => {
    const unsubscribe = subscribeDebug(setEntries);
    refreshAccess();
    const timer = setInterval(refreshAccess, 10000);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, []);

  const sources = [...new Set(entries.map(entry => entry.source))].sort();
  const filtered = useMemo(
    () =>
      entries
        .filter(entry => (!level || entry.level === level) && (!source || entry.source === source))
        .reverse(),
    [entries, level, source],
  );

  return (
    <div className="content standalone debug-page">
      <div className="hero-line">
        <div>
          <h2>Console de diagnóstico</h2>
          <p>{entries.length} evento(s) armazenado(s) neste navegador</p>
        </div>
        <div className="debug-actions">
          <button className="primary" onClick={() => downloadDiagnostics(entries, access)}>
            <Download /> Exportar JSON
          </button>
          <button
            className="danger-button"
            onClick={() => {
              clearDebugEntries();
              setEntries([]);
            }}
          >
            <Trash2 /> Limpar
          </button>
        </div>
      </div>

      <section className="access-clients-card">
        <header>
          <div>
            <Network />
            <span>
              <b>Dispositivos que acessaram o Nexus TI</b>
              <small>{access.total || 0} IP(s) identificado(s) desde que o servidor iniciou</small>
            </span>
          </div>
          <button onClick={refreshAccess}>
            <RefreshCw />
            Atualizar
          </button>
        </header>
        <div className="access-client-list">
          {(access.clients || []).map(client => {
            const current = client.ip === access.currentIp;
            return (
              <article key={client.ip} className={current ? 'current' : 'remote'}>
                <i>
                  <Laptop />
                </i>
                <span>
                  <b>{client.ip}</b>
                  <small>{current ? 'Este dispositivo' : 'Outro dispositivo da rede'}</small>
                </span>
                <span>
                  <small>Último acesso</small>
                  <b>{new Date(client.lastAccess).toLocaleString('pt-BR')}</b>
                </span>
                <span>
                  <small>Requisições</small>
                  <b>{client.requests}</b>
                </span>
                <em title={client.userAgent}>{client.userAgent || 'Navegador não informado'}</em>
              </article>
            );
          })}
          {!access.loading && !(access.clients || []).length && (
            <div className="empty">
              <Network />
              <strong>Nenhum acesso identificado</strong>
            </div>
          )}
        </div>
      </section>

      <section className="data-card">
        <div className="filters debug-filters">
          <select value={level} onChange={event => setLevel(event.target.value)}>
            <option value="">Todos os níveis</option>
            <option value="error">Erros</option>
            <option value="warn">Avisos</option>
            <option value="info">Informações</option>
          </select>
          <select value={source} onChange={event => setSource(event.target.value)}>
            <option value="">Todas as origens</option>
            {sources.map(item => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <button onClick={() => window.location.reload()}>
            <RefreshCw /> Recarregar aplicação
          </button>
        </div>
        <div className="debug-list">
          {filtered.map(entry => (
            <article className={`debug-entry ${entry.level}`} key={entry.id}>
              <header>
                <span>
                  <Bug />
                  {entry.source}
                </span>
                <em>{new Date(entry.timestamp).toLocaleString('pt-BR')}</em>
              </header>
              <strong>{entry.message}</strong>
              {entry.details !== null && <pre>{JSON.stringify(entry.details, null, 2)}</pre>}
            </article>
          ))}
          {!filtered.length && (
            <div className="empty">
              <Bug />
              <strong>Nenhum evento neste filtro</strong>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
