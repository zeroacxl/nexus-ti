import { APP_VERSION } from './appVersion.js';

const STORAGE_KEY = 'nexusTI_debug_v1';
const MAX_ENTRIES = 300;
const listeners = new Set();
const nativeConsole = {
  error: console.error.bind(console),
  warn: console.warn.bind(console),
  info: console.info.bind(console),
  log: console.log.bind(console),
};

let installed = false;
let entries = loadEntries();

function loadEntries() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved.slice(-MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

function safeDetails(value) {
  if (value === undefined) return null;
  if (value instanceof Error)
    return { name: value.name, message: value.message, stack: value.stack };
  try {
    return JSON.parse(
      JSON.stringify(value, (key, item) => {
        if (item instanceof Error)
          return { name: item.name, message: item.message, stack: item.stack };
        if (typeof item === 'bigint') return item.toString();
        return item;
      }),
    );
  } catch {
    return String(value);
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {}
}

function notify() {
  const snapshot = [...entries];
  listeners.forEach(listener => listener(snapshot));
}

export function debugLog(level, source, message, details) {
  const entry = {
    id: `debug-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    level,
    source,
    message: String(message || 'Evento sem descrição'),
    details: safeDetails(details),
  };
  entries = [...entries, entry].slice(-MAX_ENTRIES);
  persist();
  notify();
  const output =
    level === 'error'
      ? nativeConsole.error
      : level === 'warn'
        ? nativeConsole.warn
        : nativeConsole.info;
  output(`[NEXUS][${source}] ${entry.message}`, entry.details || '');
  return entry;
}

export function getDebugEntries() {
  return [...entries];
}

export function clearDebugEntries() {
  entries = [];
  persist();
  notify();
}

export function subscribeDebug(listener) {
  listeners.add(listener);
  listener([...entries]);
  return () => listeners.delete(listener);
}

export function installGlobalDebug() {
  if (installed) return;
  installed = true;

  window.addEventListener('error', event => {
    debugLog('error', 'window.error', event.message, {
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
      error: event.error,
    });
  });

  window.addEventListener('unhandledrejection', event => {
    debugLog(
      'error',
      'unhandledrejection',
      event.reason?.message || String(event.reason),
      event.reason,
    );
  });

  console.error = (...args) => {
    const first = args[0];
    entries = [
      ...entries,
      {
        id: `console-${Date.now().toString(36)}`,
        timestamp: new Date().toISOString(),
        level: 'error',
        source: 'console.error',
        message: typeof first === 'string' ? first : 'Erro registrado no console',
        details: safeDetails(args.slice(1)),
      },
    ].slice(-MAX_ENTRIES);
    persist();
    notify();
    nativeConsole.error(...args);
  };

  window.NexusDebug = {
    entries: getDebugEntries,
    clear: clearDebugEntries,
    log: debugLog,
    version: APP_VERSION,
  };

  debugLog('info', 'bootstrap', 'Console de diagnóstico iniciado', {
    userAgent: navigator.userAgent,
    url: window.location.href,
  });
}
