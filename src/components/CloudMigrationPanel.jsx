import { useState } from 'react';
import { importLocalMigration, prepareLocalMigration } from '../lib/firestoreMigration.js';

const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

export default function CloudMigrationPanel({ user, canImport }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  async function selectBackup(event) {
    const file = event.target.files?.[0];
    setPlan(null);
    setError('');
    setStatus('');
    setProgress(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setError('O backup excede o limite de 25 MB. Exporte um arquivo menor.');
      event.target.value = '';
      return;
    }

    try {
      const backup = JSON.parse(await file.text());
      const prepared = prepareLocalMigration(backup, user.uid);
      setPlan(prepared);
    } catch (cause) {
      setError(
        cause instanceof SyntaxError
          ? 'O arquivo selecionado não contém JSON válido.'
          : cause.message,
      );
    } finally {
      event.target.value = '';
    }
  }

  async function importBackup() {
    if (!canImport || !plan || busy) return;
    const count = plan.machines.length + plan.models.length;
    if (!count) {
      setError('Não há máquinas ou modelos válidos para importar.');
      return;
    }
    const confirmed = window.confirm(
      `Importar ${plan.machines.length} máquina(s) e ${plan.models.length} modelo(s)? Registros já existentes serão ignorados.`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await importLocalMigration(plan, user, setProgress);
      setStatus(
        `Importação concluída: ${result.machines} máquina(s), ${result.models} modelo(s); ${result.skippedExisting} existente(s) ignorado(s) e ${result.skippedInvalid} registro(s) inválido(s).`,
      );
    } catch (cause) {
      setError(
        cause.message || 'Não foi possível importar. Nenhum registro existente é sobrescrito.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cloud-migration-panel" aria-labelledby="cloud-migration-title">
      <h2 id="cloud-migration-title">Importar backup local</h2>
      <p>
        Selecione o arquivo Backup JSON exportado da instalação local. Somente máquinas e padrões de
        reconhecimento são preparados; termos, manutenções, configurações e PDFs não são enviados.
      </p>
      <div className="cloud-login-warning" role="note">
        Faça um backup antes. A importação é exclusiva do administrador, cria apenas documentos
        ausentes e não substitui dados que já existam no Firestore.
      </div>
      {!canImport && (
        <div className="cloud-login-warning" role="status">
          A prévia é local ao navegador. O envio fica bloqueado até validar um perfil administrador
          ativo e aprovar as regras do Firestore.
        </div>
      )}
      <input
        type="file"
        accept="application/json,.json"
        onChange={selectBackup}
        aria-label="Selecionar backup JSON local"
      />
      {plan && (
        <div className="cloud-migration-summary" role="status">
          <b>Prévia, sem envio:</b>
          <span>{plan.machines.length} máquina(s)</span>
          <span>{plan.models.length} modelo(s)</span>
          <span>{plan.skipped.length} registro(s) ignorado(s)</span>
        </div>
      )}
      {progress && busy && (
        <p role="status">
          Processados {progress.processed} de {progress.total}; {progress.imported} novo(s)
          enviado(s)…
        </p>
      )}
      {error && (
        <div className="cloud-login-error" role="alert">
          {error}
        </div>
      )}
      {status && (
        <div className="cloud-migration-success" role="status">
          {status}
        </div>
      )}
      <button
        className="cloud-login-button"
        disabled={!canImport || busy || !plan || plan.machines.length + plan.models.length === 0}
        onClick={importBackup}
        type="button"
      >
        {busy ? 'Importando…' : 'Importar somente novos registros'}
      </button>
    </section>
  );
}
