import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  FileJson,
  FolderOpen,
  Hash,
  RotateCcw,
  Save,
  Settings2,
  Smartphone,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import Modal from '../components/Modal.jsx';
import { requestApiJson } from '../lib/apiClient.js';

export default function SettingsPage({
  db,
  setDb,
  month,
  onBackup,
  onImport,
  onDemo,
  onResetSector,
  onResetAll,
  onResetTermSequence,
  onConfirm,
  onInstallApp,
  appInstalled,
  canManageUsers = false,
  userCreationPanel = null,
  cloudMode = false,
  canImportBackup = false,
  backupImportPanel = null,
}) {
  const [sector, setSector] = useState('');
  const [resetAllOpen, setResetAllOpen] = useState(false);
  const [saveBeforeReset, setSaveBeforeReset] = useState(true);
  const [storage, setStorage] = useState({
    configured: false,
    available: false,
    basePath: '',
    nexusPath: '',
  });
  const [storagePath, setStoragePath] = useState('');
  const [storageMessage, setStorageMessage] = useState('');
  const [storageApiUnavailable, setStorageApiUnavailable] = useState(false);
  const [browser, setBrowser] = useState(null);
  const [savingStorage, setSavingStorage] = useState(false);
  const [userCreationOpen, setUserCreationOpen] = useState(false);
  const set = (key, value) =>
    setDb(current => ({ ...current, config: { ...current.config, [key]: value } }));
  const locations = useMemo(
    () =>
      [
        ...new Set(
          [
            ...(db.config.locais || []),
            ...Object.values(db.contagens || {})
              .flatMap(count => count.itens || [])
              .map(item => item.local),
          ].filter(Boolean),
        ),
      ].sort((first, second) => first.localeCompare(second, 'pt-BR')),
    [db.config.locais, db.contagens],
  );

  useEffect(() => {
    if (cloudMode) {
      setStorageApiUnavailable(false);
      setStorageMessage('');
      return undefined;
    }
    let active = true;
    requestApiJson('/api/v1/storage', { cache: 'no-store' })
      .then(result => {
        if (!active) return;
        setStorage(result);
        setStoragePath(result.basePath || '');
        setStorageApiUnavailable(false);
      })
      .catch(() => {
        if (!active) return;
        setStorage({ configured: false, available: false, basePath: '', nexusPath: '' });
        setStorageApiUnavailable(true);
        setStorageMessage('Não foi possível consultar a pasta do servidor. Pasta indisponível.');
      });
    return () => {
      active = false;
    };
  }, [cloudMode]);

  const browseStorage = async path => {
    if (cloudMode) return;
    setStorageMessage('');
    try {
      const query = path ? `?path=${encodeURIComponent(path)}` : '';
      const result = await requestApiJson(`/api/v1/storage/browse${query}`, { cache: 'no-store' });
      setStorageApiUnavailable(false);
      setBrowser(result);
      if (result.current) setStoragePath(result.current);
    } catch (error) {
      setStorageApiUnavailable(true);
      setStorageMessage(error.message);
    }
  };

  const applyStoragePath = async () => {
    if (cloudMode) return;
    setSavingStorage(true);
    setStorageMessage('');
    try {
      const result = await requestApiJson('/api/v1/storage', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ basePath: storagePath }),
      });
      setStorage({ configured: true, available: true, ...result });
      setStorageApiUnavailable(false);
      setStoragePath(result.basePath);
      setBrowser(null);
      setStorageMessage(
        `Destino alterado. ${result.copiedFiles} arquivo(s) existente(s) copiado(s). Novos dados e documentos serão salvos em ${result.nexusPath}.`,
      );
    } catch (error) {
      setStorageApiUnavailable(true);
      setStorageMessage(error.message);
    } finally {
      setSavingStorage(false);
    }
  };

  const saveStoragePath = () => {
    if (!storagePath.trim()) return;
    const existing = Object.values(db.contagens || {}).reduce(
      (total, count) => total + (count.itens || []).length,
      0,
    );
    onConfirm({
      title: storage.configured ? 'Alterar pasta de armazenamento?' : 'Usar esta pasta?',
      message: storage.configured
        ? 'Os dados, backups e documentos atuais serão copiados para o novo destino.'
        : 'Os dados, backups e documentos atuais serão copiados para a pasta escolhida.',
      detail: `Existem ${existing} registro(s) de equipamentos. A partir da confirmação, os próximos arquivos serão salvos no novo destino.`,
      confirmLabel: storage.configured ? 'Copiar e alterar' : 'Configurar pasta',
      onConfirm: applyStoragePath,
    });
  };

  const resetSector = () => {
    if (!sector) return;
    onConfirm({
      title: `Resetar o setor ${sector}?`,
      message: 'Todos os equipamentos desse setor serão removidos de todos os meses.',
      detail: 'Locais, documentos e configurações continuarão preservados.',
      confirmLabel: 'Resetar setor',
      variant: 'danger',
      onConfirm: () => {
        onResetSector(sector);
        setSector('');
      },
    });
  };

  const resetTermSequence = () => {
    onConfirm({
      title: 'Reiniciar numeração dos termos?',
      message: `O próximo termo de ${month} voltará ao número 001.`,
      confirmLabel: 'Reiniciar em 001',
      onConfirm: onResetTermSequence,
    });
  };

  const resetAll = () => {
    if (saveBeforeReset) onBackup();
    onResetAll();
    setResetAllOpen(false);
  };

  return (
    <div className="content standalone settings-page">
      <section className="settings-card">
        <header>
          <i>
            <Settings2 />
          </i>
          <div>
            <h3>Organização</h3>
            <p>Identidade dos relatórios</p>
          </div>
        </header>
        <div className="form-grid">
          <label>
            <span>Órgão / empresa</span>
            <input value={db.config.orgao} onChange={event => set('orgao', event.target.value)} />
          </label>
          <label>
            <span>Setor responsável</span>
            <input value={db.config.setor} onChange={event => set('setor', event.target.value)} />
          </label>
          <label>
            <span>Cidade</span>
            <input value={db.config.cidade} onChange={event => set('cidade', event.target.value)} />
          </label>
          <label>
            <span>Responsável de TI</span>
            <input
              value={db.config.responsavelTI}
              onChange={event => set('responsavelTI', event.target.value)}
            />
          </label>
        </div>
      </section>

      {canManageUsers && userCreationPanel && (
        <section
          className="settings-card settings-users-card"
          aria-labelledby="settings-users-title"
        >
          <header>
            <i>
              <Users />
            </i>
            <div>
              <h3 id="settings-users-title">Usuários</h3>
              <p>Criação de contas administrativas do Nexus TI</p>
            </div>
          </header>
          <div className="settings-actions">
            <button
              className="primary"
              type="button"
              aria-expanded={userCreationOpen}
              onClick={() => setUserCreationOpen(open => !open)}
            >
              {userCreationOpen ? 'Fechar' : 'Criar usuário'}
            </button>
          </div>
          {userCreationOpen && <div className="settings-user-form">{userCreationPanel}</div>}
        </section>
      )}

      {cloudMode && canImportBackup && backupImportPanel && (
        <section className="settings-card settings-cloud-backup-card">
          <header>
            <i>
              <Database />
            </i>
            <div>
              <h3>Backup / Importação para Firebase</h3>
              <p>Importe a base completa da instalação local para o Firestore.</p>
            </div>
          </header>
          {backupImportPanel}
        </section>
      )}

      <section className="settings-card mobile-app-card">
        <header>
          <i>
            <Smartphone />
          </i>
          <div>
            <h3>Aplicativo para celular</h3>
            <p>Instale o Nexus TI diretamente pelo navegador, sem depender da Play Store</p>
          </div>
        </header>
        <div className="mobile-app-install">
          <div>
            <b>{appInstalled ? 'Aplicativo instalado' : 'Pronto para instalar'}</b>
            <span>
              {appInstalled
                ? 'Este dispositivo já está executando o Nexus TI como aplicativo.'
                : 'Na rede local, use o Nexus TI pelo navegador; a instalação como aplicativo exige um endereço HTTPS confiável.'}
            </span>
          </div>
          <button type="button" className="primary" onClick={onInstallApp}>
            <Download /> {appInstalled ? 'Ver instruções' : 'Instalar no celular'}
          </button>
        </div>
      </section>

      <section className="settings-card storage-card">
        <header>
          <i>
            <FolderOpen />
          </i>
          <div>
            <h3>Pasta de armazenamento</h3>
            <p>Destino central de dados, backups e documentos no computador servidor</p>
          </div>
        </header>
        {cloudMode ? (
          <p className="storage-cloud-notice" role="status">
            Disponível somente na instalação local. No modo cloud, os dados ficam no navegador e no
            Firestore.
          </p>
        ) : (
          <>
            <div className="storage-status">
              <b className={storage.available ? 'available' : ''}>
                {storageApiUnavailable
                  ? 'Pasta indisponível (servidor sem resposta)'
                  : storage.available
                    ? 'Pasta ativa'
                    : 'Pasta externa ainda não configurada'}
              </b>
              {storage.nexusPath && <span>Arquivos do Nexus TI: {storage.nexusPath}</span>}
            </div>
            <div className="storage-path-controls">
              <input
                value={storagePath}
                onChange={event => setStoragePath(event.target.value)}
                placeholder="Ex.: D:\Inventário ou C:\Users\Public\Documentos"
              />
              <button type="button" onClick={() => browseStorage(storagePath)}>
                <FolderOpen /> Navegar
              </button>
              <button
                type="button"
                className="primary"
                disabled={savingStorage}
                onClick={saveStoragePath}
              >
                <Save /> {savingStorage ? 'Copiando...' : 'Usar esta pasta'}
              </button>
            </div>
            {browser && (
              <div className="server-folder-browser">
                <div className="server-folder-toolbar">
                  <b>{browser.current || 'Unidades do servidor'}</b>
                  {browser.parent && (
                    <button type="button" onClick={() => browseStorage(browser.parent)}>
                      Subir uma pasta
                    </button>
                  )}
                </div>
                <div className="server-folder-list">
                  {(browser.current
                    ? browser.directories
                    : browser.roots.map(path => ({ name: path, path }))
                  ).map(directory => (
                    <button
                      type="button"
                      key={directory.path}
                      onClick={() => browseStorage(directory.path)}
                    >
                      <FolderOpen />
                      {directory.name}
                    </button>
                  ))}
                  {browser.current && browser.directories.length === 0 && (
                    <span>Nenhuma subpasta. Você pode usar a pasta atual.</span>
                  )}
                </div>
                {browser.current && (
                  <button
                    type="button"
                    className="storage-use-current"
                    onClick={() => {
                      setStoragePath(browser.current);
                      setBrowser(null);
                    }}
                  >
                    Usar pasta atual
                  </button>
                )}
              </div>
            )}
            {storageMessage && <p className="storage-message">{storageMessage}</p>}
            <small>
              Ao trocar o destino, o sistema pede confirmação, copia o conteúdo existente e passa a
              gravar os próximos registros e PDFs na subpasta “Nexus TI”.
            </small>
          </>
        )}
      </section>

      <section className="settings-card">
        <header>
          <i>
            <Database />
          </i>
          <div>
            <h3>Dados</h3>
            <p>Backup, restauração e demonstração</p>
          </div>
        </header>
        <div className="settings-actions">
          <button onClick={onBackup}>
            <Download />
            Exportar backup JSON
          </button>
          {!cloudMode && (
            <button onClick={onImport}>
              <Upload />
              Restaurar banco JSON
            </button>
          )}
          <button onClick={onDemo}>
            <RotateCcw />
            Carregar demonstração
          </button>
        </div>
      </section>

      <section className="settings-card reset-card">
        <header>
          <i>
            <RotateCcw />
          </i>
          <div>
            <h3>Reinicialização</h3>
            <p>Contagens por setor e numeração documental</p>
          </div>
        </header>
        <div className="reset-grid">
          <div>
            <b>Resetar um setor</b>
            <span>Remove os registros do setor escolhido em todos os meses.</span>
            <div className="reset-sector-controls">
              <select value={sector} onChange={event => setSector(event.target.value)}>
                <option value="">Selecione o setor</option>
                {locations.map(location => (
                  <option key={location}>{location}</option>
                ))}
              </select>
              <button disabled={!sector} onClick={resetSector}>
                <Trash2 />
                Resetar setor
              </button>
            </div>
          </div>
          <div>
            <b>Numeração dos termos</b>
            <span>O próximo documento de {month} voltará ao número 001.</span>
            <button onClick={resetTermSequence}>
              <Hash />
              Reiniciar em 001
            </button>
          </div>
        </div>
      </section>

      <section className="settings-card danger-zone">
        <header>
          <i>
            <AlertTriangle />
          </i>
          <div>
            <h3>Resetar equipamentos</h3>
            <p>Remove somente os equipamentos e preserva locais, documentos e configurações</p>
          </div>
        </header>
        <button className="danger-button" onClick={() => setResetAllOpen(true)}>
          <Trash2 />
          Resetar equipamentos
        </button>
      </section>

      {resetAllOpen && (
        <Modal
          title="Resetar todos os equipamentos?"
          onClose={() => setResetAllOpen(false)}
          onSave={resetAll}
          saveLabel="Resetar equipamentos"
        >
          <div className="database-reset-warning">
            <AlertTriangle />
            <div>
              <b>Os equipamentos serão removidos de todos os meses.</b>
              <p>
                Locais, termos, documentos, padrões, responsáveis e configurações permanecerão
                salvos.
              </p>
            </div>
          </div>
          <label className="backup-before-reset">
            <input
              type="checkbox"
              checked={saveBeforeReset}
              onChange={event => setSaveBeforeReset(event.target.checked)}
            />
            <FileJson />
            <span>
              <b>Salvar backup JSON antes de apagar</b>
              <small>
                O arquivo poderá ser importado novamente pela opção Restaurar banco JSON.
              </small>
            </span>
          </label>
        </Modal>
      )}
    </div>
  );
}
