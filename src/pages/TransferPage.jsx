import { useMemo, useState } from 'react';
import { ArrowRightLeft, CheckSquare, MapPin, ScanBarcode, Search, Square } from 'lucide-react';
import { normCodigo } from '../lib/core.js';

export default function TransferPage({ items, locations, month, onTransfer, notify }) {
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [reason, setReason] = useState('Transferência entre setores');
  const [scanCode, setScanCode] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [processing, setProcessing] = useState(false);

  const available = useMemo(() => {
    const normalizedQuery = query.toLowerCase();
    return items.filter(item => {
      const itemLocation = item.local || 'SEM LOCAL';
      const searchable = [
        item.tipo,
        item.marca,
        item.modelo,
        item.serial,
        item.patrimonio,
        item.local,
        item.responsavel,
      ]
        .join(' ')
        .toLowerCase();
      return (
        (!origin || itemLocation === origin) && (!query || searchable.includes(normalizedQuery))
      );
    });
  }, [items, origin, query]);

  const toggleItem = id => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleVisible = () => {
    const allSelected = available.length && available.every(item => selectedIds.has(item.id));
    setSelectedIds(current => {
      const next = new Set(current);
      available.forEach(item => {
        if (allSelected) next.delete(item.id);
        else next.add(item.id);
      });
      return next;
    });
  };

  const selectByCode = event => {
    event.preventDefault();
    const code = normCodigo(scanCode);
    if (!code) return;
    const matches = items.filter(
      item => normCodigo(item.serial) === code || normCodigo(item.patrimonio) === code,
    );
    if (!matches.length) {
      notify(`Código ${code} não encontrado em ${month}.`);
      return;
    }
    setSelectedIds(current => new Set([...current, ...matches.map(item => item.id)]));
    setOrigin(matches[0].local || 'SEM LOCAL');
    setScanCode('');
    notify(
      matches.length > 1
        ? `${matches.length} registros repetidos selecionados em ${matches[0].local || 'SEM LOCAL'}.`
        : `${matches[0].tipo} localizado em ${matches[0].local || 'SEM LOCAL'}.`,
    );
  };

  const executeTransfer = async () => {
    if (!destination.trim()) {
      notify('Selecione ou digite o setor de destino.');
      return;
    }
    if (!selectedIds.size) {
      notify('Selecione pelo menos um equipamento.');
      return;
    }
    setProcessing(true);
    try {
      const count = await onTransfer([...selectedIds], destination.trim(), reason);
      setSelectedIds(new Set());
      setOrigin('');
      notify(`${count} equipamento(s) transferido(s) para ${destination.trim()}.`);
    } catch (error) {
      notify(error.message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="content standalone transfer-page">
      <div className="hero-line">
        <div>
          <h2>Transferência entre setores</h2>
          <p>Localize, selecione e mova equipamentos em lote</p>
        </div>
        <button className="primary" onClick={executeTransfer} disabled={processing}>
          <ArrowRightLeft />
          {processing ? 'Transferindo...' : `Transferir ${selectedIds.size || ''}`}
        </button>
      </div>

      <section className="transfer-workflow">
        <form className="transfer-scan" onSubmit={selectByCode}>
          <label>
            <span>
              <ScanBarcode />
              LOCALIZAR PELO CÓDIGO
            </span>
            <div>
              <ScanBarcode />
              <input
                autoFocus
                value={scanCode}
                onChange={event => setScanCode(event.target.value)}
                placeholder="Bipe o equipamento para localizar..."
              />
            </div>
          </label>
          <button>
            <Search />
            Localizar
          </button>
        </form>
        <div className="transfer-destination">
          <label>
            <span>SETOR DE DESTINO</span>
            <input
              list="transfer-locations"
              value={destination}
              onChange={event => setDestination(event.target.value)}
              placeholder="Selecione ou digite um novo setor"
            />
            <datalist id="transfer-locations">
              {locations.map(item => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </label>
          <label>
            <span>MOTIVO</span>
            <input value={reason} onChange={event => setReason(event.target.value)} />
          </label>
        </div>
      </section>

      <section className="data-card transfer-list">
        <div className="card-title">
          <div>
            <h3>Equipamentos disponíveis</h3>
            <p>
              {available.length} resultado(s) • {selectedIds.size} selecionado(s)
            </p>
          </div>
          <button className="filter-btn active" onClick={toggleVisible}>
            <CheckSquare />
            Selecionar visíveis
          </button>
        </div>
        <div className="filters transfer-filters">
          <label className="search">
            <Search />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Buscar serial, modelo, patrimônio..."
            />
          </label>
          <select value={origin} onChange={event => setOrigin(event.target.value)}>
            <option value="">Todos os setores atuais</option>
            <option value="SEM LOCAL">SEM LOCAL</option>
            {locations.map(item => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </div>
        <div className="transfer-items">
          {available.map(item => {
            const selected = selectedIds.has(item.id);
            return (
              <button
                type="button"
                className={selected ? 'selected' : ''}
                onClick={() => toggleItem(item.id)}
                key={item.id}
              >
                {selected ? <CheckSquare /> : <Square />}
                <span className="transfer-asset">
                  <b>
                    {item.tipo} • {item.marca} {item.modelo}
                  </b>
                  <small>{item.serial || item.patrimonio || 'Sem identificação'}</small>
                </span>
                <span className="transfer-current">
                  <MapPin />
                  <small>SETOR ATUAL</small>
                  <b>{item.local || 'SEM LOCAL'}</b>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
