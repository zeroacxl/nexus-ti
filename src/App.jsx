import { cloneElement, lazy, Suspense, useMemo, useRef, useState, useEffect } from 'react';
import {
  Menu,
  Bell,
  BellRing,
  CalendarDays,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Plus,
  PackageCheck,
  Upload,
  MapPin,
  Monitor,
  Printer,
  BatteryCharging,
  Network,
  Database,
  Check,
  CheckCheck,
  Trash2,
  RotateCcw,
  Settings2,
  Smartphone,
  ChevronRight,
  Building2,
  Copy,
  Wifi,
  UserRoundCheck,
  LogOut,
  Volume2,
  X,
} from 'lucide-react';
import Sidebar from './components/Sidebar';
import ScanPanel from './components/ScanPanel';
import ScanResultPopup from './components/ScanResultPopup';
import Stats from './components/Stats';
import AssetTable from './components/AssetTable';
import Modal from './components/Modal';
import ConfirmationDialog from './components/ConfirmationDialog';
import InstallAppDialog from './components/InstallAppDialog';
import AssetForm from './components/forms/AssetForm';
import PatternForm from './components/forms/PatternForm';
import ImportModal from './components/import/ImportModal';
import ReplacementModal from './components/replacement/ReplacementModal';
const Locations = lazy(() => import('./views/LocationsView'));
const Summary = lazy(() => import('./views/SummaryView'));
const Patterns = lazy(() => import('./pages/PatternsPage'));
const History = lazy(() => import('./pages/HistoryPage'));
const Settings = lazy(() => import('./pages/SettingsPage'));
const HealthPage = lazy(() => import('./pages/HealthPage'));
const TermPage = lazy(() => import('./pages/TermPage'));
const MaintenancePage = lazy(() => import('./pages/MaintenancePage'));
const DebugPage = lazy(() => import('./pages/DebugPage'));
const TransferPage = lazy(() => import('./pages/TransferPage'));
import { loadDB, loadLocalDB, loadServerDB, saveDB, saveDBToServer } from './lib/storage';
import { loadCloudDatabase, saveCloudDatabase } from './lib/firestoreBackup.js';
import { requestApiJson } from './lib/apiClient.js';
import {
  deleteMachineFromFirestore,
  explainFirestoreInventoryError,
  saveMachineToFirestore,
} from './lib/firestoreInventory.js';
import {
  agruparPorLocal,
  listarLocais,
  matchPadrao,
  normCodigo,
  criarItem,
  normalizarStatusEquipamento,
  chaveMesDeData,
  aplicarValidacaoAutomaticaMensal,
  nomeMes,
  mesReferencia,
  compararMeses,
  gerarXlsx,
  gerarXlsxLayoutSetores,
  gerarPdfContagem,
  pdfBytes,
  uid,
  gerarDadosExemplo,
  bancoVazio,
  lerXlsx,
  parseCsv,
  extrairItensDePlanilha,
  aprenderPadroes,
} from './lib/core';
import { applyReplacement, createReplacementDraft } from './lib/replacementService';
import {
  deriveLearningPrefix,
  identifyEquipmentCode,
  sanitizeBarcode,
} from './lib/equipmentCatalog';
import useBarcodeScanner from './hooks/useBarcodeScanner';
import { debugLog } from './lib/debugLogger.js';
import { applyTransfers } from './lib/transferService.js';
import { identifyFromSavedDatabase } from './lib/databaseRecognition.js';
import { convertRepeatedScanToReplacement } from './lib/duplicateScanService.js';
import { sanitizeDatabase } from './lib/databaseSanitizer.js';
import { refreshSavedEquipmentIdentification } from './lib/catalogRefreshService.js';
import { applyBatchStatus } from './lib/batchStatusService.js';

const equipmentStatuses = ['Manutenção', 'Locado', 'Disponível'];
const NOTIFICATION_HISTORY_KEY = 'nexusTI_notificationHistory_v1';

function loadNotificationHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem(NOTIFICATION_HISTORY_KEY));
    return Array.isArray(stored) ? stored.slice(0, 100) : [];
  } catch {
    return [];
  }
}
const emptyForm = {
  tipo: 'Desktop',
  marca: '',
  modelo: '',
  serial: '',
  patrimonio: '',
  local: '',
  responsavel: '',
  status: 'Disponível',
};

function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

export default function App({
  cloudUser = null,
  cloudProfileStatus = 'loading',
  cloudProfileDiagnostic = '',
  onCloudLogout,
  canImportBackup = false,
  backupImportPanel = null,
  canManageUsers = false,
  userCreationPanel = null,
} = {}) {
  const [db, setDb] = useState(() => (cloudUser ? bancoVazio() : loadDB()));
  const [page, setPage] = useState('contagem');
  const [networkUrl, setNetworkUrl] = useState('');
  const [userSession, setUserSession] = useState(null);
  const [realtimeAlert, setRealtimeAlert] = useState(null);
  const [notifications, setNotifications] = useState(loadNotificationHistory);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [appInstalled, setAppInstalled] = useState(
    () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone,
  );
  const [confirmation, setConfirmation] = useState(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [month, setMonth] = useState(() => db.config.ultimoMes || chaveMesDeData(new Date()));
  const [tab, setTab] = useState('planilha');
  const [location, setLocation] = useState(db.config.localAtual || '');
  const [scanStatus, setScanStatus] = useState('Locado');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [patternForm, setPatternForm] = useState(null);
  const [toast, setToast] = useState('');
  const [importData, setImportData] = useState(null);
  const [importMode, setImportMode] = useState('mesclar');
  const [learn, setLearn] = useState(true);
  const [replacement, setReplacement] = useState(null);
  const [lastScan, setLastScan] = useState(null);
  const fileRef = useRef();
  const sheetRef = useRef();
  const serverReady = useRef(false);
  const realtimeCursor = useRef(0);
  const audioContext = useRef(null);

  const playRegistrationSound = () => {
    const context = audioContext.current;
    if (!context || context.state !== 'running') return;
    const start = context.currentTime;
    [660, 880, 1100].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + index * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.16, start + index * 0.11 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + index * 0.11 + 0.1);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start + index * 0.11);
      oscillator.stop(start + index * 0.11 + 0.11);
    });
  };

  const askConfirmation = options => setConfirmation(options);
  const installApplication = async () => {
    if (!installPrompt) {
      setInstallHelpOpen(true);
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setAppInstalled(true);
      setToast('Nexus TI instalado no dispositivo.');
    }
    setInstallPrompt(null);
  };

  useEffect(() => {
    const captureInstallPrompt = event => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const installed = () => {
      setAppInstalled(true);
      setInstallPrompt(null);
      setInstallHelpOpen(false);
      setToast('Aplicativo Nexus TI instalado.');
    };
    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  useEffect(() => {
    let active = true;
    serverReady.current = false;

    if (cloudUser) {
      setNetworkUrl(window.location.origin);
      setUserSession({
        mode: 'cloud',
        displayName: cloudUser.email || 'Conta Firebase',
        provider: 'Firebase',
      });
      loadCloudDatabase(cloudUser)
        .then(synchronizedDatabase => {
          if (!active) return;
          const automaticValidation = aplicarValidacaoAutomaticaMensal(
            synchronizedDatabase,
            new Date(),
          );
          setDb(automaticValidation.database);
          setMonth(current => automaticValidation.database.config.ultimoMes || current);
          setLocation(automaticValidation.database.config.localAtual || '');
          if (automaticValidation.validatedMonths.length) {
            setToast(
              `${automaticValidation.validatedMonths.length} contagem(ns) mensal(is) validada(s) automaticamente.`,
            );
          }
          serverReady.current = true;
        })
        .catch(() => {
          if (active) {
            setToast(
              'Não foi possível carregar os dados do Firestore. Verifique sua permissão e conexão.',
            );
          }
        });
      return () => {
        active = false;
        serverReady.current = false;
      };
    }

    Promise.all([loadLocalDB(), loadServerDB()]).then(([local, remote]) => {
      if (!active) return;
      const synchronizedDatabase = remote || local;
      if (synchronizedDatabase) {
        const automaticValidation = aplicarValidacaoAutomaticaMensal(
          synchronizedDatabase,
          new Date(),
        );
        setDb(automaticValidation.database);
        setMonth(current => automaticValidation.database.config.ultimoMes || current);
        if (automaticValidation.validatedMonths.length) {
          setToast(
            `${automaticValidation.validatedMonths.length} contagem(ns) mensal(is) validada(s) automaticamente.`,
          );
        }
      }
      serverReady.current = true;
      if (!remote) {
        const source = synchronizedDatabase || db;
        saveDB(aplicarValidacaoAutomaticaMensal(source, new Date()).database);
      }
    });
    requestApiJson('/api/info', { cache: 'no-store' })
      .then(info =>
        setNetworkUrl(info.externo || info.rede?.[0] || info.local || window.location.origin),
      )
      .catch(() => setNetworkUrl(window.location.origin));
    requestApiJson('/api/v1/session', { cache: 'no-store' })
      .then(setUserSession)
      .catch(() =>
        setUserSession({
          mode: 'local',
          displayName: 'Equipe na rede local',
          provider: 'Rede local',
        }),
      );
    return () => {
      active = false;
      serverReady.current = false;
    };
  }, [cloudUser?.uid]);
  useEffect(() => {
    const unlockAudio = () => {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioContext.current ||= new AudioContext();
      audioContext.current.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);
  useEffect(() => {
    if (cloudUser) return undefined;
    let stopped = false;
    let timer;
    const poll = async () => {
      try {
        const result = await requestApiJson(`/api/v1/events?since=${realtimeCursor.current}`, {
          cache: 'no-store',
        });
        realtimeCursor.current = Number(result.latest) || realtimeCursor.current;
        if (result.events?.length) {
          const latestEvent = result.events.at(-1);
          setNotifications(current => {
            const known = new Set(current.map(notification => String(notification.sequence)));
            const incoming = result.events
              .filter(event => !known.has(String(event.sequence)))
              .map(event => ({ ...event, read: false }));
            return [...incoming.reverse(), ...current].slice(0, 100);
          });
          setRealtimeAlert({ ...latestEvent, received: result.events.length });
          playRegistrationSound();
          const synchronized = await loadServerDB();
          if (synchronized) setDb(synchronized);
        }
      } catch {}
      if (!stopped) timer = setTimeout(poll, document.hidden ? 2500 : 900);
    };
    poll();
    const refreshOnVisibility = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        poll();
      }
    };
    document.addEventListener('visibilitychange', refreshOnVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshOnVisibility);
    };
  }, [cloudUser?.uid]);
  useEffect(() => {
    if (!realtimeAlert) return;
    const timer = setTimeout(() => setRealtimeAlert(null), 7000);
    return () => clearTimeout(timer);
  }, [realtimeAlert]);
  useEffect(() => {
    localStorage.setItem(NOTIFICATION_HISTORY_KEY, JSON.stringify(notifications.slice(0, 100)));
  }, [notifications]);
  useEffect(() => {
    if (!serverReady.current) return;
    if (cloudUser) {
      saveCloudDatabase(db, cloudUser).catch(() => {
        setToast('Não foi possível salvar os dados no Firestore. Tente novamente.');
      });
      return;
    }
    saveDB(db);
  }, [db, cloudUser?.uid]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const validateDueMonths = () => {
      setDb(current => {
        const result = aplicarValidacaoAutomaticaMensal(current, new Date());
        if (!result.validatedMonths.length) return current;
        queueMicrotask(() => {
          setToast(
            `${result.validatedMonths.length} contagem(ns) mensal(is) validada(s) automaticamente.`,
          );
        });
        debugLog('info', 'count.auto-validation', 'Contagem mensal validada automaticamente', {
          months: result.validatedMonths,
        });
        return result.database;
      });
    };
    validateDueMonths();
    const timer = setInterval(validateDueMonths, 15 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') validateDueMonths();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  const count = db.contagens[month] || { itens: [], validada: false };
  const items = count.itens || [];
  const locations = listarLocais(db);
  const groups = agruparPorLocal(items);
  const ref = mesReferencia(db.contagens, month);
  const comparison = compararMeses(ref ? db.contagens[ref].itens : [], items);
  const commit = (next, msg) => {
    setDb(next);
    if (msg) setToast(msg);
  };
  const ensureMonth = next => {
    next.contagens[month] ||= {
      criadaEm: new Date().toISOString(),
      validada: false,
      validadaEm: '',
      itens: [],
    };
    next.config.ultimoMes = month;
    return next;
  };
  const updateLocal = value => {
    const local = String(value || '').trim();
    setLocation(local);
    setDb(current => ({
      ...current,
      config: {
        ...current.config,
        localAtual: local,
        locais: local
          ? [...new Set([...(current.config.locais || []), local])].sort((first, second) =>
              first.localeCompare(second, 'pt-BR'),
            )
          : current.config.locais || [],
      },
    }));
  };
  const processScan = (code, source = 'leitor') => {
    const normalized = sanitizeBarcode(code);
    debugLog('info', 'scanner.received', 'Código recebido pelo leitor', {
      raw: String(code ?? ''),
      normalized,
      source,
      month,
      location: location || 'SEM LOCAL',
    });
    if (!normalized) {
      debugLog('warn', 'scanner.validation', 'Código vazio após sanitização', { source });
      return;
    }

    const currentLocation = location.trim();
    const locationLabel = currentLocation || 'SEM LOCAL';
    const duplicateMatches = items.filter(
      item => normCodigo(item.serial) === normalized || normCodigo(item.patrimonio) === normalized,
    );
    const duplicateCount = duplicateMatches.length;
    const duplicateMatch = duplicateMatches[0] || null;
    const duplicateOfId = duplicateMatch?.id || null;
    const duplicateLocation = duplicateMatch?.local || 'SEM LOCAL';
    const duplicateRegisteredAt = duplicateMatch?.dataHora || '';
    const identification =
      identifyFromSavedDatabase(normalized, db) || identifyEquipmentCode(normalized, db.padroes);
    debugLog(
      identification ? 'info' : 'warn',
      'scanner.identification',
      identification ? 'Equipamento reconhecido' : 'Equipamento não reconhecido',
      { code: normalized, identification, duplicateCount },
    );

    if (identification) {
      const registeredAt = new Date();
      const item = criarItem({
        ...identification,
        local: currentLocation,
        status: scanStatus,
        [identification.campo === 'Patrimônio' ? 'patrimonio' : 'serial']: normalized,
        dataHora: registeredAt.toISOString(),
        origem: source,
      });
      item.repeticao = duplicateCount + 1;
      item.fonteIdentificacao = identification.fonte || 'padrao-personalizado';

      const next = structuredClone(db);
      ensureMonth(next).contagens[month].itens.unshift(item);
      commit(
        next,
        `${identification.tipo} registrado em ${locationLabel}${duplicateCount ? ` • repetição ${duplicateCount + 1}` : ''}`,
      );
      setLastScan({
        id: `${item.id}-${registeredAt.getTime()}`,
        status: duplicateCount ? 'repeated' : 'success',
        code: normalized,
        description:
          `${identification.marca || ''} ${identification.modelo || identification.tipo}`.trim(),
        type: identification.tipo,
        manufacturer: identification.marca,
        model: identification.modelo,
        location: locationLabel,
        situation: scanStatus,
        repetition: duplicateCount + 1,
        itemId: item.id,
        duplicateOfId,
        duplicateLocation,
        duplicateRegisteredAt,
        registeredAt: registeredAt.toISOString(),
        time: registeredAt.toLocaleTimeString('pt-BR'),
      });
      debugLog('info', 'scanner.registered', 'Equipamento registrado', {
        itemId: item.id,
        code: normalized,
        type: item.tipo,
        manufacturer: item.marca,
        model: item.modelo,
        registeredAt: item.dataHora,
        repetition: item.repeticao,
      });
      return;
    }

    const registeredAt = new Date();
    const pendingItem = criarItem({
      tipo: 'Não identificado',
      serial: normalized,
      local: currentLocation,
      status: scanStatus,
      dataHora: registeredAt.toISOString(),
      origem: source,
    });
    pendingItem.repeticao = duplicateCount + 1;
    pendingItem.fonteIdentificacao = 'pendente';

    const next = structuredClone(db);
    ensureMonth(next).contagens[month].itens.unshift(pendingItem);
    commit(
      next,
      `Código ${normalized} registrado${duplicateCount ? ` • repetição ${duplicateCount + 1}` : ''}`,
    );
    setLastScan({
      id: `${pendingItem.id}-${registeredAt.getTime()}`,
      status: duplicateCount ? 'repeated' : 'pending',
      code: normalized,
      description: 'Pendente de identificação',
      type: 'Não identificado',
      location: locationLabel,
      situation: scanStatus,
      repetition: duplicateCount + 1,
      itemId: pendingItem.id,
      duplicateOfId,
      duplicateLocation,
      duplicateRegisteredAt,
      registeredAt: registeredAt.toISOString(),
      time: registeredAt.toLocaleTimeString('pt-BR'),
    });
    setEditing(pendingItem);
    setForm({
      ...pendingItem,
      tipo: 'Desktop',
      _unknown: true,
      _alreadyRegistered: true,
      _scanSource: source,
      _duplicateCount: duplicateCount,
    });
    debugLog('warn', 'scanner.pending', 'Código salvo com identificação pendente', {
      itemId: pendingItem.id,
      code: normalized,
      registeredAt: pendingItem.dataHora,
      repetition: pendingItem.repeticao,
    });
  };

  const scan = (code, source = 'leitor') => {
    try {
      processScan(code, source);
    } catch (error) {
      const normalized = sanitizeBarcode(code) || `LEITURA-${Date.now()}`;
      debugLog('error', 'scanner.failure', error.message || 'Falha no leitor', {
        raw: String(code ?? ''),
        normalized,
        source,
        stack: error.stack,
      });
      const registeredAt = new Date();
      const safeItem = criarItem({
        tipo: 'Não identificado',
        serial: normalized,
        local: String(location || '').trim(),
        status: scanStatus,
        dataHora: registeredAt.toISOString(),
        origem: source,
      });
      setDb(current => {
        const next = JSON.parse(JSON.stringify(current));
        next.contagens[month] ||= {
          criadaEm: registeredAt.toISOString(),
          validada: false,
          validadaEm: '',
          itens: [],
        };
        next.contagens[month].itens = [safeItem, ...(next.contagens[month].itens || [])];
        return next;
      });
      setLastScan({
        id: `${safeItem.id}-${registeredAt.getTime()}`,
        status: 'pending',
        code: normalized,
        description: 'Registrado com identificação pendente',
        type: 'Não identificado',
        location: String(location || '').trim() || 'SEM LOCAL',
        situation: scanStatus,
        repetition: 1,
        registeredAt: registeredAt.toISOString(),
        time: registeredAt.toLocaleTimeString('pt-BR'),
      });
      setToast('Leitura registrada com segurança. Complete a identificação depois.');
      fetch('/api/v1/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: error.message, source: 'barcode-scanner' }),
      }).catch(() => {});
    }
  };

  useBarcodeScanner(scan, {
    enabled: page === 'contagem' && !form && !replacement && !importData && !patternForm,
    minimumLength: 3,
    intervalLimit: 120,
  });
  const saveItem = async () => {
    if (!form?.tipo || (!form.serial && !form.patrimonio)) {
      setToast('Informe o tipo e a identificação');
      return;
    }
    const next = structuredClone(db);
    ensureMonth(next);
    const item = criarItem({
      ...form,
      id: editing?.id || undefined,
      dataHora: editing?.dataHora || undefined,
      origem: editing?.origem || form._scanSource || 'manual',
    });
    if (!editing && form._scanSource) item.repeticao = (form._duplicateCount || 0) + 1;
    if (editing) {
      next.contagens[month].itens = next.contagens[month].itens.map(x =>
        x.id === editing.id ? item : x,
      );
    } else next.contagens[month].itens.unshift(item);
    if (form._unknown && form.serial?.length >= 3)
      next.padroes.push({
        id: uid(),
        prefixo: deriveLearningPrefix(form.serial),
        campo: 'Serial',
        tipo: form.tipo,
        marca: form.marca,
        modelo: form.modelo,
        local: '',
        habilitado: true,
      });
    try {
      // Mantém a API para o modo local quando ela está ativa. Em produção ou sem API,
      // grava diretamente no Firestore, sem interpretar respostas HTML como JSON.
      const savedByLegacyApi = !cloudUser && !import.meta.env.PROD && (await saveDBToServer(next));
      if (!savedByLegacyApi) await saveMachineToFirestore(item, month);
    } catch (error) {
      setToast(explainFirestoreInventoryError(error));
      return;
    }
    updateLocal(form.local || location);
    commit(next, editing ? 'Ativo atualizado' : 'Ativo adicionado');
    if (!editing && form._scanSource) {
      setLastScan({
        id: `${item.id}-${Date.now()}`,
        status: form._duplicateCount ? 'repeated' : 'success',
        code: form.serial || form.patrimonio,
        description: `${form.marca || ''} ${form.modelo || form.tipo}`.trim(),
        type: form.tipo,
        manufacturer: form.marca,
        model: form.modelo,
        location: form.local || 'SEM LOCAL',
        situation: form.status,
        repetition: (form._duplicateCount || 0) + 1,
        registeredAt: item.dataHora,
        time: new Date(item.dataHora).toLocaleTimeString('pt-BR'),
      });
    }
    setForm(null);
    setEditing(null);
  };
  const openReplacement = item => setReplacement(createReplacementDraft(item));
  const cancelRepeatedScan = result => {
    if (!result?.itemId) {
      setLastScan(null);
      return;
    }
    const next = structuredClone(db);
    Object.values(next.contagens || {}).forEach(count => {
      count.itens = (count.itens || []).filter(item => item.id !== result.itemId);
    });
    commit(next, 'Leitura repetida cancelada. Nenhum novo registro foi adicionado.');
    if (form?.id === result.itemId) setForm(null);
    if (editing?.id === result.itemId) setEditing(null);
    setLastScan(null);
  };
  const deleteFromRepeatedScan = result => {
    if (!result?.duplicateOfId) return;
    askConfirmation({
      title: 'Excluir registro anterior?',
      message:
        'O equipamento anteriormente identificado será removido e a leitura atual será mantida.',
      detail: 'Essa alteração será registrada na auditoria do sistema.',
      confirmLabel: 'Excluir anterior',
      variant: 'danger',
      onConfirm: () => {
        const next = structuredClone(db);
        Object.values(next.contagens || {}).forEach(count => {
          count.itens = (count.itens || []).filter(item => item.id !== result.duplicateOfId);
        });
        commit(next, 'Registro anterior excluído. A leitura atual foi mantida.');
        setLastScan(null);
      },
    });
  };
  const replaceFromRepeatedScan = result => {
    try {
      const converted = convertRepeatedScanToReplacement(db, month, result);
      commit(
        converted.database,
        'Leitura repetida registrada. Informe o código do equipamento substituto.',
      );
      setLastScan(null);
      setReplacement({
        ...createReplacementDraft(converted.existingItem),
        reason: 'Substituição iniciada após leitura repetida',
      });
      debugLog(
        'info',
        'scanner.repeated-replacement',
        'Leitura repetida convertida em substituição',
        {
          existingItemId: converted.existingItem.id,
          removedReadingId: converted.repeatedItem.id,
          code: result.code,
        },
      );
    } catch (error) {
      setToast(error.message);
    }
  };
  const saveReplacement = async () => {
    const code = normCodigo(replacement?.code);
    if (!code) {
      setToast('Informe o novo código');
      return;
    }
    if (
      items.some(
        i =>
          i.id !== replacement.item.id &&
          (normCodigo(i.serial) === code || normCodigo(i.patrimonio) === code),
      )
    ) {
      setToast('O novo código já existe neste mês');
      return;
    }
    try {
      const result = await requestApiJson('/api/v1/replacements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          itemId: replacement.item.id,
          newCode: code,
          field: replacement.field || 'auto',
          reason: replacement.reason || '',
        }),
      });
      if (result.db) {
        setDb(result.db);
        setToast(`Equipamento substituído automaticamente por ${code}`);
        setReplacement(null);
        return;
      }
    } catch (error) {
      if (error.status && error.status !== 404 && error.status < 500) {
        setToast(error.message);
        return;
      }
    }
    try {
      const result = applyReplacement(db, month, replacement);
      commit(result.database, `Equipamento substituído automaticamente por ${result.code}`);
      setReplacement(null);
    } catch (error) {
      setToast(error.message);
    }
  };
  const removeItem = id => {
    const item = items.find(current => current.id === id);
    askConfirmation({
      title: 'Excluir equipamento?',
      message: `${item?.tipo || 'Equipamento'} ${item?.serial || item?.patrimonio || ''} será removido desta contagem.`,
      detail: 'Essa operação não remove locais, termos ou configurações.',
      confirmLabel: 'Excluir equipamento',
      variant: 'danger',
      onConfirm: async () => {
        const next = structuredClone(db);
        next.contagens[month].itens = items.filter(current => current.id !== id);
        try {
          const savedByLegacyApi =
            !cloudUser && !import.meta.env.PROD && (await saveDBToServer(next));
          if (!savedByLegacyApi) await deleteMachineFromFirestore(id, month);
          commit(next, 'Ativo excluído');
        } catch (error) {
          setToast(explainFirestoreInventoryError(error));
        }
      },
    });
  };
  const editItem = i => {
    setEditing(i);
    setForm({ ...i });
  };
  const updateBatchStatus = (ids, status) => {
    try {
      const result = applyBatchStatus(db, month, ids, status);
      if (!result.changed) {
        setToast('Os equipamentos selecionados já estão com este status.');
        return false;
      }
      if (!cloudUser) saveDB(result.database);
      commit(
        result.database,
        `${result.changed} equipamento(s) alterado(s) e salvos como ${status}.`,
      );
      return true;
    } catch (error) {
      setToast(error.message);
      return false;
    }
  };

  const exportXlsx = layout => {
    const bytes = layout ? gerarXlsxLayoutSetores(db, month) : gerarXlsx(db, month);
    download(
      `${layout ? 'equipamentos-por-setor' : 'contagem'}-${month}.xlsx`,
      bytes,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  };
  const exportPdf = loc =>
    download(
      `relatorio-${month}${loc ? '-' + loc : ''}.pdf`,
      pdfBytes(gerarPdfContagem(db, month, loc)),
      'application/pdf',
    );
  const savePattern = () => {
    if (!patternForm?.prefixo || !patternForm?.tipo) {
      setToast('Informe o prefixo e o tipo do equipamento.');
      return;
    }
    const next = structuredClone(db);
    const pattern = {
      ...patternForm,
      id: patternForm.id || uid(),
      prefixo: patternForm.prefixo.trim().toUpperCase(),
      habilitado: patternForm.habilitado !== false,
      campo: patternForm.campo || 'Serial',
    };
    const index = next.padroes.findIndex(item => item.id === pattern.id);
    if (index >= 0) next.padroes[index] = pattern;
    else next.padroes.push(pattern);
    commit(next, index >= 0 ? 'Padrão atualizado' : 'Padrão criado');
    setPatternForm(null);
  };
  const refreshIdentificationDatabase = () => {
    const result = refreshSavedEquipmentIdentification(db);
    commit(
      result.database,
      `${result.updated} equipamento(s) atualizado(s) entre ${result.scanned} verificados`,
    );
    debugLog('info', 'catalog.database-refresh', 'Banco reidentificado após alteração de padrões', {
      scanned: result.scanned,
      updated: result.updated,
    });
  };

  const importSpreadsheet = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const name = file.name.toLowerCase();
      let result;
      if (name.endsWith('.csv')) {
        const buffer = await file.arrayBuffer();
        let text = new TextDecoder('utf-8').decode(buffer);
        if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(buffer);
        result = extrairItensDePlanilha(parseCsv(text));
      } else result = extrairItensDePlanilha(lerXlsx(new Uint8Array(await file.arrayBuffer())));
      if (result.erro || !result.itens?.length)
        throw new Error(result.erro || 'Nenhum equipamento reconhecido.');
      setImportData({
        file: file.name,
        result,
        patterns: aprenderPadroes(result.itens, db.padroes),
      });
      setImportMode('mesclar');
      setLearn(true);
    } catch (err) {
      setToast('Erro na planilha: ' + err.message);
    } finally {
      e.target.value = '';
    }
  };
  const confirmSpreadsheet = () => {
    const next = structuredClone(db);
    ensureMonth(next);
    const incoming = importData.result.itens.map(item => ({
      ...item,
      status: normalizarStatusEquipamento(item.status),
      origem: 'importado',
    }));
    if (importMode === 'substituir') next.contagens[month].itens = incoming;
    else {
      const keys = new Set(
        next.contagens[month].itens.map(i => normCodigo(i.serial) || normCodigo(i.patrimonio)),
      );
      incoming.forEach(i => {
        const k = normCodigo(i.serial) || normCodigo(i.patrimonio);
        if (k && !keys.has(k)) {
          next.contagens[month].itens.push(i);
          keys.add(k);
        }
      });
    }
    if (learn) next.padroes.push(...importData.patterns.novos);
    commit(next, `${incoming.length} equipamentos processados`);
    setImportData(null);
  };
  const importJson = e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const parsed = JSON.parse(r.result);
        if (!parsed.config || !parsed.contagens) throw new Error('Estrutura inválida');
        const restored = sanitizeDatabase(parsed);
        setDb(restored);
        setMonth(restored.config.ultimoMes || month);
        setToast('Backup restaurado');
      } catch {
        setToast('Arquivo inválido');
      }
    };
    r.readAsText(f);
    e.target.value = '';
  };
  const transferAssets = async (itemIds, destination, reason) => {
    const payload = { month, itemIds, destination, reason };
    try {
      const result = await requestApiJson('/api/v1/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (result.db) {
        setDb(result.db);
        debugLog('info', 'transfer.completed', 'Transferência concluída pela API', {
          destination,
          count: result.count,
          itemIds,
        });
        return result.count;
      }
      if (response.status !== 404 && result.error) throw new Error(result.error);
    } catch (error) {
      if (!String(error.message).includes('JSON')) {
        debugLog('warn', 'transfer.api-fallback', 'API de transferência indisponível', {
          message: error.message,
        });
      }
    }

    const result = applyTransfers(db, month, payload);
    commit(result.database);
    debugLog('info', 'transfer.completed', 'Transferência concluída localmente', {
      destination,
      count: result.count,
      itemIds,
    });
    return result.count;
  };

  const resetSector = sector => {
    const next = structuredClone(db);
    next.config.locais = [...new Set([...(next.config.locais || []), ...listarLocais(next)])];
    let removed = 0;
    for (const count of Object.values(next.contagens || {})) {
      const before = Array.isArray(count.itens) ? count.itens : [];
      count.itens = before.filter(item => item.local !== sector);
      removed += before.length - count.itens.length;
    }
    next.auditoria ||= [];
    next.auditoria.push({
      id: uid(),
      acao: 'RESET_SETOR',
      em: new Date().toISOString(),
      setor: sector,
      quantidade: removed,
    });
    commit(next, `${removed} registro(s) removido(s) do setor ${sector}`);
  };

  const resetTermSequence = () => {
    const next = structuredClone(db);
    next.termoSeq = { ...(next.termoSeq || {}), [month]: 1 };
    next.auditoria ||= [];
    next.auditoria.push({
      id: uid(),
      acao: 'RESET_NUMERACAO_TERMOS',
      em: new Date().toISOString(),
      mes: month,
      proximoNumero: 1,
    });
    commit(next, `Próximo termo de ${month}: 001`);
  };

  const resetAll = () => {
    const next = structuredClone(db);
    const savedLocations = listarLocais(next);
    let removed = 0;
    Object.values(next.contagens || {}).forEach(count => {
      removed += (count.itens || []).length;
      count.itens = [];
    });
    next.config.locais = [...new Set([...(next.config.locais || []), ...savedLocations])].sort(
      (first, second) => first.localeCompare(second, 'pt-BR'),
    );
    next.auditoria ||= [];
    next.auditoria.push({
      id: uid(),
      acao: 'RESET_EQUIPAMENTOS',
      em: new Date().toISOString(),
      quantidade: removed,
    });
    commit(next, `${removed} equipamento(s) removido(s). Locais e documentos preservados.`);
  };

  const loadDemo = () => {
    askConfirmation({
      title: 'Carregar demonstração?',
      message: 'Os dados atuais da tela serão substituídos pelo conjunto de demonstração.',
      detail: 'Faça um backup antes se precisar preservar o estado atual.',
      confirmLabel: 'Carregar demonstração',
      onConfirm: () => {
        const demonstration = gerarDadosExemplo();
        setDb(demonstration);
        setMonth(demonstration.config.ultimoMes);
        setToast('Demonstração carregada');
      },
    });
  };
  const unreadNotifications = notifications.filter(notification => !notification.read).length;
  const title = {
    contagem: 'Contagem de ativos',
    padroes: 'Padrões inteligentes',
    termo: 'Termo de responsabilidade',
    manutencao: 'Saída para manutenção',
    transferencias: 'Transferências entre setores',
    historico: 'Histórico mensal',
    saude: 'Saúde do sistema',
    debug: 'Console de diagnóstico',
    ajustes: 'Configurações',
  }[page];
  const handleCloudDatabaseImported = database => {
    serverReady.current = true;
    setDb(database);
    setMonth(database.config.ultimoMes || chaveMesDeData(new Date()));
    setLocation(database.config.localAtual || '');
  };
  const cloudBackupPanelForSettings =
    cloudUser && canImportBackup && backupImportPanel ? (
      <Suspense fallback={<p role="status">Carregando importador de backup…</p>}>
        {cloneElement(backupImportPanel, { onImported: handleCloudDatabaseImported })}
      </Suspense>
    ) : null;
  return (
    <div className="app-shell">
      <Sidebar page={page} setPage={setPage} open={sideOpen} setOpen={setSideOpen} />
      <main>
        <header className="topbar">
          <div className="page-title">
            <button className="icon-btn menu" onClick={() => setSideOpen(true)}>
              <Menu />
            </button>
            <div>
              <small>NEXUS / INVENTÁRIO</small>
              <h1>{title}</h1>
            </div>
          </div>
          <div className="top-actions">
            {userSession && !cloudUser && (
              <div
                className={`user-session ${userSession.mode === 'external' ? 'external' : 'local'}`}
                title={
                  userSession.mode === 'external'
                    ? `Identidade confirmada pelo Tailscale: ${userSession.login}`
                    : `Acesso pela rede local: ${userSession.ip || ''}`
                }
              >
                <UserRoundCheck />
                <span>
                  <small>
                    {userSession.mode === 'external' ? 'USUÁRIO EXTERNO' : 'ACESSO LOCAL'}
                  </small>
                  <b>{userSession.displayName}</b>
                </span>
              </div>
            )}
            {networkUrl && (
              <button
                className="network-address"
                title="Copiar endereço da rede"
                onClick={() => {
                  navigator.clipboard?.writeText(networkUrl);
                  setToast('Endereço da rede copiado');
                }}
              >
                <Wifi />
                <span>
                  <small>ACESSO DA EQUIPE</small>
                  <b>{networkUrl.replace(/^https?:\/\//, '')}</b>
                </span>
                <Copy />
              </button>
            )}
            <label className="month-picker">
              <CalendarDays />
              <input
                type="month"
                value={month}
                onChange={e => {
                  setMonth(e.target.value);
                  setDb(x => ({ ...x, config: { ...x.config, ultimoMes: e.target.value } }));
                }}
              />
            </label>
            {!appInstalled && (
              <button
                className="icon-btn install-app-button"
                title="Instalar Nexus TI neste dispositivo"
                aria-label="Instalar aplicativo Nexus TI"
                onClick={() => (installPrompt ? installApplication() : setInstallHelpOpen(true))}
              >
                <Smartphone />
              </button>
            )}
            {cloudUser && (
              <button
                className="icon-btn"
                title={`Sair da conta ${cloudUser.email || ''}`}
                aria-label="Sair da conta Firebase"
                onClick={onCloudLogout}
              >
                <LogOut />
              </button>
            )}
            <button
              className={`icon-btn notification ${notificationOpen ? 'active' : ''}`}
              title="Abrir histórico de notificações"
              aria-label={`Notificações${unreadNotifications ? `, ${unreadNotifications} não lidas` : ''}`}
              aria-expanded={notificationOpen}
              onClick={() => setNotificationOpen(open => !open)}
            >
              <Bell />
              {unreadNotifications > 0 && (
                <strong>{unreadNotifications > 99 ? '99+' : unreadNotifications}</strong>
              )}
            </button>
            <div className="avatar">TI</div>
          </div>
        </header>

        {cloudUser && cloudProfileStatus !== 'active-admin' && cloudProfileDiagnostic && (
          <div
            className="cloud-admin-profile-warning"
            role={cloudProfileStatus === 'loading' ? 'status' : 'alert'}
            data-profile-status={cloudProfileStatus}
            aria-live="polite"
          >
            {cloudProfileDiagnostic}
          </div>
        )}

        {notificationOpen && (
          <aside className="notification-center" aria-label="Histórico de notificações">
            <header>
              <div>
                <small>CENTRAL DO NEXUS TI</small>
                <h2>Notificações</h2>
                <p>
                  {unreadNotifications} não lida(s) • {notifications.length} no histórico
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotificationOpen(false)}
                aria-label="Fechar notificações"
              >
                <X />
              </button>
            </header>
            {notifications.length > 0 && (
              <div className="notification-center-actions">
                <button
                  type="button"
                  disabled={!unreadNotifications}
                  onClick={() =>
                    setNotifications(current =>
                      current.map(notification => ({ ...notification, read: true })),
                    )
                  }
                >
                  <CheckCheck /> Marcar todas como lidas
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() =>
                    askConfirmation({
                      title: 'Limpar histórico de notificações?',
                      message: 'As notificações armazenadas neste dispositivo serão removidas.',
                      detail: 'Essa ação não remove equipamentos nem registros do inventário.',
                      confirmLabel: 'Limpar histórico',
                      variant: 'danger',
                      onConfirm: () => setNotifications([]),
                    })
                  }
                >
                  <Trash2 /> Limpar histórico
                </button>
              </div>
            )}
            <div className="notification-history">
              {notifications.map(notification => (
                <button
                  type="button"
                  className={notification.read ? 'read' : 'unread'}
                  key={notification.sequence}
                  onClick={() =>
                    setNotifications(current =>
                      current.map(item =>
                        item.sequence === notification.sequence ? { ...item, read: true } : item,
                      ),
                    )
                  }
                >
                  <i>
                    <PackageCheck />
                  </i>
                  <span>
                    <b>
                      {notification.type === 'EQUIPMENT_BULK_ADDED'
                        ? `${notification.count} equipamentos adicionados`
                        : 'Novo equipamento adicionado'}
                    </b>
                    {notification.equipment && (
                      <em>
                        {notification.equipment.type} •{' '}
                        {notification.equipment.code || 'Sem código'} •{' '}
                        {notification.equipment.location}
                      </em>
                    )}
                    <small>
                      {notification.actor || 'Equipe'} •{' '}
                      {new Date(notification.at).toLocaleString('pt-BR')}
                    </small>
                  </span>
                  {!notification.read && <u>Nova</u>}
                </button>
              ))}
              {!notifications.length && (
                <div className="notification-empty">
                  <Bell />
                  <b>Nenhuma notificação registrada</b>
                  <span>As novas bipagens aparecerão aqui automaticamente.</span>
                </div>
              )}
            </div>
          </aside>
        )}

        <Suspense
          fallback={
            <div className="content" role="status" aria-live="polite">
              Carregando tela…
            </div>
          }
        >
          {page === 'contagem' && (
            <div className="content">
              <ScanPanel
                local={location}
                setLocal={updateLocal}
                locais={locations}
                status={scanStatus}
                setStatus={setScanStatus}
                statuses={equipmentStatuses}
                onScan={scan}
                lastScan={lastScan}
              />
              <Stats items={items} groups={groups} comparison={comparison} />
              <div className="section-bar">
                <div className="tabs">
                  <button
                    className={tab === 'planilha' ? 'active' : ''}
                    onClick={() => setTab('planilha')}
                  >
                    Planilha
                  </button>
                  <button
                    className={tab === 'locais' ? 'active' : ''}
                    onClick={() => setTab('locais')}
                  >
                    Locais <span>{groups.length}</span>
                  </button>
                  <button
                    className={tab === 'resumo' ? 'active' : ''}
                    onClick={() => setTab('resumo')}
                  >
                    Resumo
                  </button>
                </div>
                <div className="toolbar">
                  <button
                    onClick={() => {
                      setEditing(null);
                      setForm({ ...emptyForm, local: location });
                    }}
                  >
                    <Plus />
                    Novo ativo
                  </button>
                  <div className="dropdown">
                    <button className="import-button">
                      <Upload />
                      Importar
                    </button>
                    <div>
                      <button onClick={() => sheetRef.current.click()}>
                        <FileSpreadsheet />
                        Excel ou CSV
                      </button>
                      <button onClick={() => fileRef.current.click()}>
                        <FileJson />
                        Backup JSON
                      </button>
                    </div>
                  </div>
                  <div className="dropdown">
                    <button>
                      <Download />
                      Exportar
                    </button>
                    <div>
                      <button onClick={() => exportXlsx(false)}>
                        <FileSpreadsheet />
                        Planilha Excel
                      </button>
                      <button onClick={() => exportXlsx(true)}>
                        <Building2 />
                        Excel por setor
                      </button>
                      <button onClick={() => exportPdf()}>
                        <FileText />
                        Relatório PDF
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              {tab === 'planilha' && (
                <AssetTable
                  items={items}
                  locations={groups.map(g => g.local)}
                  onEdit={editItem}
                  onDelete={removeItem}
                  onReplace={openReplacement}
                  onBatchStatus={updateBatchStatus}
                />
              )}
              {tab === 'locais' && (
                <Locations
                  groups={groups}
                  selected={selectedLocation}
                  setSelected={setSelectedLocation}
                  onPdf={exportPdf}
                  onEdit={editItem}
                  onDelete={removeItem}
                  onReplace={openReplacement}
                />
              )}
              {tab === 'resumo' && (
                <Summary
                  items={items}
                  groups={groups}
                  comparison={comparison}
                  ref={ref}
                  valid={count.validada}
                  onValidate={() => {
                    const n = structuredClone(db);
                    ensureMonth(n).contagens[month].validada = true;
                    n.contagens[month].validadaEm = new Date().toISOString();
                    commit(n, 'Contagem validada');
                  }}
                />
              )}
            </div>
          )}
          {page === 'padroes' && (
            <Patterns
              db={db}
              onAdd={() =>
                setPatternForm({ prefixo: '', tipo: 'Desktop', marca: '', modelo: '', local: '' })
              }
              onEdit={pattern => setPatternForm({ ...pattern })}
              onRefreshDatabase={refreshIdentificationDatabase}
              onRemove={id => {
                const n = structuredClone(db);
                n.padroes = n.padroes.filter(p => p.id !== id);
                commit(n, 'Padrão excluído');
              }}
            />
          )}
          {page === 'termo' && (
            <TermPage database={db} month={month} setDatabase={setDb} notify={setToast} />
          )}
          {page === 'manutencao' && (
            <MaintenancePage database={db} month={month} setDatabase={setDb} notify={setToast} />
          )}
          {page === 'transferencias' && (
            <TransferPage
              items={items}
              locations={locations}
              month={month}
              onTransfer={transferAssets}
              notify={setToast}
            />
          )}
          {page === 'saude' && <HealthPage />}
          {page === 'debug' && <DebugPage />}
          {page === 'historico' && (
            <History
              db={db}
              openMonth={m => {
                setMonth(m);
                setPage('contagem');
              }}
            />
          )}
          {page === 'ajustes' && (
            <Settings
              db={db}
              setDb={setDb}
              month={month}
              onBackup={() =>
                download('backup-nexus-ti.json', JSON.stringify(db, null, 2), 'application/json')
              }
              onImport={() => fileRef.current.click()}
              onDemo={loadDemo}
              onResetSector={resetSector}
              onResetAll={resetAll}
              onResetTermSequence={resetTermSequence}
              onConfirm={askConfirmation}
              onInstallApp={() => (installPrompt ? installApplication() : setInstallHelpOpen(true))}
              appInstalled={Boolean(appInstalled)}
              canManageUsers={Boolean(cloudUser && canManageUsers)}
              userCreationPanel={userCreationPanel}
              cloudMode={Boolean(cloudUser)}
              canImportBackup={Boolean(cloudUser && canImportBackup)}
              backupImportPanel={cloudBackupPanelForSettings}
            />
          )}
        </Suspense>
        <input ref={fileRef} hidden type="file" accept=".json" onChange={importJson} />
        <input ref={sheetRef} hidden type="file" accept=".xlsx,.csv" onChange={importSpreadsheet} />
      </main>
      {form && (
        <Modal
          title={
            editing
              ? 'Editar equipamento'
              : form._unknown
                ? 'Código não reconhecido'
                : 'Novo equipamento'
          }
          onClose={() => {
            setForm(null);
            setEditing(null);
          }}
          onSave={saveItem}
        >
          <AssetForm value={form} setValue={setForm} locations={locations} />
        </Modal>
      )}
      {replacement && (
        <ReplacementModal
          value={replacement}
          setValue={setReplacement}
          patterns={db.padroes}
          onClose={() => setReplacement(null)}
          onSave={saveReplacement}
        />
      )}
      {importData && (
        <ImportModal
          data={importData}
          mode={importMode}
          setMode={setImportMode}
          learn={learn}
          setLearn={setLearn}
          onClose={() => setImportData(null)}
          onSave={confirmSpreadsheet}
        />
      )}
      {patternForm && (
        <Modal
          title={patternForm.id ? 'Editar padrão' : 'Novo padrão'}
          onClose={() => setPatternForm(null)}
          onSave={savePattern}
          saveLabel={patternForm.id ? 'Atualizar padrão' : 'Salvar padrão'}
        >
          <PatternForm value={patternForm} setValue={setPatternForm} db={db} />
        </Modal>
      )}
      <ScanResultPopup
        result={lastScan}
        onClose={() => setLastScan(null)}
        onCancel={cancelRepeatedScan}
        onDelete={deleteFromRepeatedScan}
        onReplace={replaceFromRepeatedScan}
      />
      <ConfirmationDialog value={confirmation} onClose={() => setConfirmation(null)} />
      <InstallAppDialog
        open={installHelpOpen}
        onClose={() => setInstallHelpOpen(false)}
        canInstall={Boolean(installPrompt)}
        onInstall={installApplication}
        installed={Boolean(appInstalled)}
      />
      {realtimeAlert && (
        <aside className="realtime-alert" role="status" aria-live="assertive">
          <div className="realtime-alert-icon">
            <BellRing />
            <i />
          </div>
          <div className="realtime-alert-content">
            <small>
              <Volume2 /> ATUALIZAÇÃO EM TEMPO REAL
            </small>
            <h3>
              {realtimeAlert.type === 'EQUIPMENT_BULK_ADDED'
                ? `${realtimeAlert.count} equipamentos adicionados`
                : 'Novo equipamento adicionado'}
            </h3>
            {realtimeAlert.equipment && (
              <p>
                <b>{realtimeAlert.equipment.type}</b>
                <span>{realtimeAlert.equipment.code || 'Sem código'}</span>
                <span>{realtimeAlert.equipment.location}</span>
              </p>
            )}
            <em>
              {realtimeAlert.actor || 'Equipe'} •{' '}
              {new Date(realtimeAlert.at).toLocaleTimeString('pt-BR')}
              {realtimeAlert.received > 1 ? ` • ${realtimeAlert.received} novidades` : ''}
            </em>
          </div>
          <button type="button" onClick={() => setRealtimeAlert(null)} aria-label="Fechar aviso">
            <X />
          </button>
        </aside>
      )}
      {toast && (
        <div className="toast">
          <Check />
          {toast}
        </div>
      )}
    </div>
  );
}
