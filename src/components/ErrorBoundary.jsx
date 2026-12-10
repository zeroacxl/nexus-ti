import React from 'react';
import { AlertTriangle, DatabaseBackup, RefreshCw } from 'lucide-react';
import { sanitizeDatabase } from '../lib/databaseSanitizer.js';
import { debugLog } from '../lib/debugLogger.js';
import { requestApiJson } from '../lib/apiClient.js';

const STORAGE_KEY = 'contagemTI_v1';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, diagnostic: '', recovering: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    const diagnostic = `NX-${Date.now().toString(36).toUpperCase()}`;
    this.setState({ diagnostic });
    debugLog('error', 'react.error-boundary', error?.message || 'Erro de renderização', {
      diagnostic,
      stack: error?.stack,
      componentStack: info?.componentStack,
    });
    fetch('/api/v1/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diagnostic,
        message: error?.message || 'Erro desconhecido',
        stack: error?.stack || '',
        componentStack: info?.componentStack || '',
        url: window.location.href,
      }),
    }).catch(() => {});
  }

  recover = async () => {
    this.setState({ recovering: true });
    try {
      let source = null;
      if (!import.meta.env.PROD) {
        try {
          source = await requestApiJson('/api/v1/db', { cache: 'no-store' });
        } catch {
          // Recover from local IndexedDB/localStorage when the legacy API is offline or returns HTML.
        }
      }
      if (!source?.config) source = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      const safeDatabase = sanitizeDatabase(source);
      localStorage.setItem(`${STORAGE_KEY}_backup_${Date.now()}`, JSON.stringify(source));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safeDatabase));
      if (!import.meta.env.PROD) {
        await fetch('/api/v1/db', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(safeDatabase),
        });
      }
    } catch {}
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="error-page">
        <section>
          <i>
            <AlertTriangle />
          </i>
          <small>NEXUS TI • {this.state.diagnostic || 'DIAGNÓSTICO'}</small>
          <h1>Os dados precisam ser recuperados</h1>
          <p>
            Um registro incompatível foi encontrado. Use a recuperação automática para corrigir o
            banco sem apagar os equipamentos válidos.
          </p>
          <div className="error-actions">
            <button onClick={this.recover} disabled={this.state.recovering}>
              <DatabaseBackup /> {this.state.recovering ? 'Recuperando...' : 'Recuperar dados'}
            </button>
            <button className="secondary" onClick={() => window.location.reload()}>
              <RefreshCw /> Recarregar
            </button>
          </div>
        </section>
      </main>
    );
  }
}
