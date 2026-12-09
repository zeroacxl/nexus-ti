import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleDot, Clock3, MapPin, ScanBarcode, Zap } from 'lucide-react';
const CameraScanner = lazy(() => import('./CameraScanner.jsx'));

export default function ScanPanel({
  local,
  setLocal,
  locais,
  status,
  setStatus,
  statuses,
  onScan,
  lastScan,
}) {
  const [code, setCode] = useState('');
  const [newLocationMode, setNewLocationMode] = useState(false);
  const [newLocation, setNewLocation] = useState('');
  const input = useRef();
  const locationInput = useRef();

  useEffect(() => {
    if (newLocationMode) locationInput.current?.focus();
  }, [newLocationMode]);

  const submit = event => {
    event?.preventDefault();
    const value = code.trim();
    if (!value) return;
    onScan(value, 'campo-leitura');
    setCode('');
    input.current?.focus();
  };

  const handleKeyDown = event => {
    if (event.key === 'Tab' && code.trim()) submit(event);
  };

  const chooseLocation = event => {
    const value = event.target.value;
    if (value === '__new__') {
      setNewLocationMode(true);
      setNewLocation('');
      return;
    }
    setNewLocationMode(false);
    setNewLocation('');
    setLocal(value);
  };

  const saveNewLocation = () => {
    const value = newLocation.trim();
    if (!value) return;
    setLocal(value);
    setNewLocationMode(false);
    setNewLocation('');
    input.current?.focus();
  };

  return (
    <section className="scan-panel">
      <div className="scan-heading">
        <div className="scan-icon">
          <ScanBarcode />
        </div>
        <div>
          <small>LEITURA RÁPIDA</small>
          <h2>Pronto para bipar</h2>
        </div>
        <span className="pulse">
          <i /> Scanner ativo
        </span>
      </div>
      <form className="scan-form" onSubmit={submit}>
        <label className={`field local-field ${newLocationMode ? 'adding-location' : ''}`}>
          <span>
            <MapPin />
            LOCAL ATUAL
          </span>
          <div>
            <select value={newLocationMode ? '__new__' : local} onChange={chooseLocation}>
              <option value="__new__">＋ NOVO LOCAL</option>
              <option value="">SEM LOCAL</option>
              {locais.map(item => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
          {newLocationMode && (
            <div className="new-location-row">
              <input
                ref={locationInput}
                value={newLocation}
                onChange={event => setNewLocation(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    saveNewLocation();
                  }
                  if (event.key === 'Escape') setNewLocationMode(false);
                }}
                placeholder="Digite o novo local"
              />
              <button type="button" onClick={saveNewLocation}>
                Adicionar
              </button>
            </div>
          )}
        </label>
        <label className="field status-field">
          <span>
            <CircleDot />
            STATUS
          </span>
          <div>
            <select value={status} onChange={event => setStatus(event.target.value)}>
              {statuses.map(item => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
        </label>
        <label className="field code-field">
          <span>
            <Zap />
            CÓDIGO DO EQUIPAMENTO
          </span>
          <div>
            <ScanBarcode />
            <input
              id="scan-code-input"
              ref={input}
              autoFocus={!newLocationMode}
              value={code}
              onChange={event => setCode(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Bipe ou digite o código..."
              autoComplete="off"
            />
          </div>
        </label>
        <Suspense
          fallback={
            <button type="button" className="camera-scan-button" disabled>
              Câmera
            </button>
          }
        >
          <CameraScanner onDetected={onScan} />
        </Suspense>
        <button className="scan-button">
          <ScanBarcode />
          Registrar
        </button>
      </form>
      {lastScan && (
        <div className="scan-last-result">
          <CheckCircle2 />
          <span>
            <small>ÚLTIMO REGISTRO</small>
            <b>
              {lastScan.code} • {lastScan.description}
            </b>
          </span>
          <em>
            <Clock3 />
            {lastScan.time}
          </em>
        </div>
      )}
    </section>
  );
}
