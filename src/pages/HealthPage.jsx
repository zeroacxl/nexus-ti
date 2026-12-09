import { useCallback, useEffect, useState } from 'react';
import { Activity, Database, HardDrive, RefreshCw, Server, Users } from 'lucide-react';
import { localDatabaseHealth } from '../lib/localDatabase.js';

export default function HealthPage() {
  const [state, setState] = useState({
    loading: true,
    server: null,
    metrics: null,
    local: null,
    access: null,
  });

  const refresh = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    const [serverResult, metricsResult, localResult, accessResult] = await Promise.allSettled([
      fetch('/api/v1/ready', { cache: 'no-store' }).then(response => response.json()),
      fetch('/api/v1/metrics', { cache: 'no-store' }).then(response => response.json()),
      localDatabaseHealth(),
      fetch('/api/v1/access-clients', { cache: 'no-store' }).then(response => response.json()),
    ]);
    setState({
      loading: false,
      server: serverResult.status === 'fulfilled' ? serverResult.value : { status: 'error' },
      metrics: metricsResult.status === 'fulfilled' ? metricsResult.value : null,
      local: localResult.status === 'fulfilled' ? localResult.value : { status: 'error' },
      access: accessResult.status === 'fulfilled' ? accessResult.value : null,
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const cards = [
    {
      icon: Server,
      title: 'Servidor e API',
      status: state.server?.status,
      detail: state.server?.version ? `Versão ${state.server.version}` : 'Sem resposta',
    },
    {
      icon: Database,
      title: 'Banco do servidor',
      status: state.server?.database?.status,
      detail: state.server?.database?.engine || 'Não identificado',
    },
    {
      icon: HardDrive,
      title: 'Banco local',
      status: state.local?.status,
      detail: `${state.local?.engine || 'IndexedDB'} • ${state.local?.latencyMs || 0} ms`,
    },
    {
      icon: Activity,
      title: 'Integridade',
      status: state.server?.database?.integrity === 'ok' ? 'ok' : state.server?.status,
      detail: state.server?.database?.integrity || 'Aguardando verificação',
    },
  ];

  return (
    <div className="content standalone health-page">
      <div className="hero-line">
        <div>
          <h2>Saúde do sistema</h2>
          <p>API, bancos, persistência e integridade</p>
        </div>
        <button className="primary" onClick={refresh} disabled={state.loading}>
          <RefreshCw className={state.loading ? 'spinning' : ''} /> Atualizar
        </button>
      </div>
      <div className="health-grid">
        {cards.map(card => {
          const Icon = card.icon;
          const healthy = card.status === 'ok';
          return (
            <article className={healthy ? 'healthy' : 'unhealthy'} key={card.title}>
              <i>
                <Icon />
              </i>
              <span>
                <small>{card.title}</small>
                <b>{healthy ? 'Operacional' : 'Indisponível'}</b>
                <em>{card.detail}</em>
              </span>
            </article>
          );
        })}
      </div>
      {state.access && (
        <section className="settings-card access-users-card">
          <header>
            <i>
              <Users />
            </i>
            <div>
              <h3>Usuários e acessos identificados</h3>
              <p>Acessos pela rede privada da equipe e pela rede local</p>
            </div>
          </header>
          <div className="access-users-list">
            {(state.access.clients || []).map(client => (
              <article key={`${client.accessMode}-${client.userLogin || client.ip}`}>
                <span className={client.accessMode === 'external' ? 'external' : 'local'}>
                  {client.accessMode === 'external' ? 'Externo' : 'Local'}
                </span>
                <div>
                  <b>{client.userName || client.userLogin || 'Equipe na rede local'}</b>
                  <small>{client.userLogin || client.ip}</small>
                </div>
                <div>
                  <small>Último acesso</small>
                  <b>{new Date(client.lastAccess).toLocaleString('pt-BR')}</b>
                </div>
                <div>
                  <small>Requisições</small>
                  <b>{client.requests || 0}</b>
                </div>
              </article>
            ))}
            {!state.access.clients?.length && <p>Nenhum acesso identificado nesta execução.</p>}
          </div>
        </section>
      )}
      {state.metrics && (
        <section className="settings-card health-metrics">
          <header>
            <i>
              <Activity />
            </i>
            <div>
              <h3>Métricas</h3>
              <p>Estado atual do serviço</p>
            </div>
          </header>
          <div>
            <span>
              <b>{state.metrics.items || 0}</b>Equipamentos
            </span>
            <span>
              <b>{state.metrics.locations || 0}</b>Locais
            </span>
            <span>
              <b>{state.metrics.months || 0}</b>Meses
            </span>
            <span>
              <b>{state.metrics.patterns || 0}</b>Padrões
            </span>
            <span>
              <b>{state.metrics.auditEvents || 0}</b>Auditorias
            </span>
            <span>
              <b>{Math.round((state.metrics.memoryBytes || 0) / 1048576)} MB</b>Memória
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
