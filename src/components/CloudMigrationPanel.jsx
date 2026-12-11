import { useState } from 'react';
import {
  importCloudBackup,
  loadCloudDatabase,
  prepareCloudBackup,
  previewCloudBackup,
} from '../lib/firestoreBackup.js';
import { MAX_FIRESTORE_DATABASE_BYTES } from '../lib/firestoreBackupPlan.js';

const COUNT_LABELS = [
  ['meses', 'Meses com contagem'],
  ['itensContados', 'Itens nas contagens'],
  ['padroes', 'Padrões'],
  ['manutencoes', 'Manutenções'],
  ['termos', 'Termos'],
  ['auditoria', 'Eventos de auditoria'],
  ['tipos', 'Tipos de equipamento'],
  ['statusLista', 'Status configurados'],
  ['responsaveisTI', 'Responsáveis de TI'],
  ['locais', 'Locais'],
];

function displayCountLines(title, counts) {
  return (
    <div className="cloud-backup-count-column">
      <b>{title}</b>
      <ul>
        {COUNT_LABELS.map(([key, label]) => (
          <li key={key}>
            {label}: <strong>{Number(counts?.[key]) || 0}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function CloudMigrationPanel({ user, canImport, onImported }) {
  const [prepared, setPrepared] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  async function selectBackup(event) {
    const file = event.target.files?.[0];
    setPrepared(null);
    setPreview(null);
    setError('');
    setStatus('');
    setProgress(null);
    if (!file) return;
    if (file.size > MAX_FIRESTORE_DATABASE_BYTES) {
      setError('O backup excede o limite seguro de 750 KiB para este documento Firestore.');
      event.target.value = '';
      return;
    }

    try {
      const parsed = JSON.parse(await file.text());
      const candidate = prepareCloudBackup(parsed);
      const cloudDatabase = await loadCloudDatabase(user);
      const nextPreview = previewCloudBackup(candidate.database, cloudDatabase);
      setPrepared(candidate);
      setPreview(nextPreview);
    } catch (cause) {
      setError(
        cause instanceof SyntaxError
          ? 'O arquivo selecionado não contém JSON válido.'
          : cause?.message || 'Não foi possível validar o backup e consultar o Firestore.',
      );
    } finally {
      event.target.value = '';
    }
  }

  async function importBackup() {
    if (!canImport || !prepared || !preview || busy) return;
    const counts = preview.backup;
    const confirmed = window.confirm(
      `Importar o backup completo? Inclui ${counts.itensContados} item(ns) de contagem, ${counts.padroes} padrão(ões), ${counts.manutencoes} manutenção(ões), ${counts.termos} termo(s) e ${counts.auditoria} evento(s) de auditoria. Dados existentes serão mesclados, nunca apagados.`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError('');
    setStatus('');
    setProgress(null);
    try {
      const result = await importCloudBackup(prepared, user, setProgress);
      setStatus(
        `Importação verificada após leitura: ${result.counts.itensContados} item(ns) de contagem, ${result.counts.padroes} padrão(ões), ${result.counts.manutencoes} manutenção(ões), ${result.counts.termos} termo(s) e ${result.counts.auditoria} evento(s) de auditoria. ${result.compatibilityDocuments} documento(s) também sincronizado(s) nas coleções legadas compatíveis.`,
      );
      onImported?.(result.database);
      setPreview(null);
      setPrepared(null);
    } catch (cause) {
      setError(
        cause?.message ||
          'A importação pode ter sido aplicada parcialmente. Repita o mesmo backup; a operação é idempotente.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cloud-migration-panel" aria-labelledby="cloud-migration-title">
      <h2 id="cloud-migration-title">Importar backup JSON completo</h2>
      <p>
        Selecione o arquivo exportado pela instalação local. A prévia confere o conteúdo e o estado
        atual do Firestore; nenhuma gravação ocorre antes da confirmação explícita.
      </p>
      <div className="cloud-login-warning" role="note">
        A importação é exclusiva de administrador ativo. Conflitos são mesclados por ID, listas de
        configuração são unidas, sequências mantêm o maior valor e nenhum dado atual é apagado.
      </div>
      {!canImport && (
        <div className="cloud-login-warning" role="status">
          Envio bloqueado até a validação de uma sessão de administrador ativo.
        </div>
      )}
      <label className="cloud-backup-file-label" htmlFor="cloud-backup-file">
        Arquivo backup-nexus-ti.json
      </label>
      <input
        id="cloud-backup-file"
        type="file"
        accept="application/json,.json"
        onChange={selectBackup}
        aria-label="Selecionar backup JSON completo"
        disabled={!canImport || busy}
      />
      {preview && (
        <div className="cloud-backup-preview" role="status" aria-label="Prévia da importação">
          <b>Prévia, sem gravação</b>
          <div className="cloud-backup-count-grid">
            {displayCountLines('No arquivo', preview.backup)}
            {displayCountLines('Já existe no Firestore', preview.cloud)}
            {displayCountLines('Após a mesclagem', preview.afterMerge)}
          </div>
          <p>
            {preview.conflitosMesclados} registro(s) com ID já existente serão mesclados; os demais
            serão adicionados. As listas de configuração atuais serão preservadas e unidas.
          </p>
        </div>
      )}
      {progress && busy && (
        <p role="status">
          {progress.phase === 'compatibility'
            ? `Sincronizando coleções compatíveis: ${progress.processed} de ${progress.total} registro(s)…`
            : 'Gravando banco e preparando verificação…'}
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
        disabled={!canImport || busy || !prepared || !preview}
        onClick={importBackup}
        type="button"
      >
        {busy ? 'Importando e verificando…' : 'Confirmar importação para Firebase'}
      </button>
    </section>
  );
}
