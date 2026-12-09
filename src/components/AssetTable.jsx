import { Component, useEffect, useMemo, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  PackageOpen,
  RotateCcw,
  RefreshCw,
  X,
} from 'lucide-react';
const normalize = value =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function safeText(value, fallback = '') {
  if (value === null || value === undefined || value === '') return fallback;
  if (['string', 'number', 'boolean'].includes(typeof value)) return String(value);
  return fallback;
}

function safeRegistration(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: 'Data indisponível', time: '--:--:--' };
  return {
    date: date.toLocaleDateString('pt-BR'),
    time: date.toLocaleTimeString('pt-BR'),
  };
}
function AssetTableContent({
  items,
  locations,
  onEdit,
  onDelete,
  onReplace,
  onBatchStatus,
  initialLocation = '',
}) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [location, setLocation] = useState(initialLocation);
  const [status, setStatus] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [batchStatus, setBatchStatus] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(true);
  useEffect(() => setLocation(initialLocation || ''), [initialLocation]);
  const safeItems = useMemo(
    () =>
      (Array.isArray(items) ? items : []).map((item, index) => ({
        ...item,
        id: safeText(item?.id, `registro-${index}`),
        tipo: safeText(item?.tipo, 'Não identificado'),
        marca: safeText(item?.marca),
        modelo: safeText(item?.modelo),
        serial: safeText(item?.serial),
        patrimonio: safeText(item?.patrimonio),
        local: safeText(item?.local),
        responsavel: safeText(item?.responsavel),
        status: safeText(item?.status, 'Disponível'),
        dataHora: safeText(item?.dataHora),
        repeticao: Number.isFinite(Number(item?.repeticao)) ? Number(item.repeticao) : 1,
        _selectionIndex: index,
        _selectionKey: `${safeText(item?.id, 'sem-id')}::${safeText(
          item?.serial || item?.patrimonio,
          'sem-codigo',
        )}::${index}`,
      })),
    [items],
  );
  useEffect(() => {
    const availableIds = new Set(safeItems.map(item => item._selectionKey));
    setSelectedIds(current => new Set([...current].filter(id => availableIds.has(id))));
  }, [safeItems]);
  const types = [...new Set(safeItems.map(i => i.tipo).filter(Boolean))].sort();
  const statuses = ['Manutenção', 'Locado', 'Disponível'];
  const filtered = useMemo(
    () =>
      safeItems.filter(i => {
        const hay = normalize(
          [
            i.tipo,
            i.marca,
            i.modelo,
            i.serial,
            i.patrimonio,
            i.local,
            i.responsavel,
            i.status,
          ].join(' '),
        );
        return (
          (!query || hay.includes(normalize(query))) &&
          (!type || i.tipo === type) &&
          (!location || (i.local || 'SEM LOCAL') === location) &&
          (!status || (i.status || 'Disponível') === status)
        );
      }),
    [safeItems, query, type, location, status],
  );
  const hasFilters = query || type || location || status;
  const clear = () => {
    setQuery('');
    setType('');
    setLocation('');
    setStatus('');
  };
  const allVisibleSelected =
    filtered.length > 0 && filtered.every(item => selectedIds.has(item._selectionKey));
  const toggleSelection = id => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleVisibleSelection = () => {
    setSelectedIds(current => {
      const next = new Set(current);
      filtered.forEach(item => {
        if (allVisibleSelected) next.delete(item._selectionKey);
        else next.add(item._selectionKey);
      });
      return next;
    });
  };
  const applySelectedStatus = () => {
    if (!batchStatus || !selectedIds.size) return;
    const selectedItems = safeItems
      .filter(item => selectedIds.has(item._selectionKey))
      .map(item => ({
        id: item.id,
        code: item.serial || item.patrimonio,
        index: item._selectionIndex,
      }));
    const saved = onBatchStatus?.(selectedItems, batchStatus);
    if (saved === false) return;
    setSelectedIds(new Set());
    setBatchStatus('');
  };
  return (
    <section className="data-card">
      <div className="card-title">
        <div>
          <h3>Planilha de ativos</h3>
          <p>
            {filtered.length} de {safeItems.length} equipamentos
          </p>
        </div>
        <button
          className={`filter-btn ${filtersOpen ? 'active' : ''}`}
          onClick={() => setFiltersOpen(x => !x)}
        >
          <SlidersHorizontal />
          {filtersOpen ? 'Ocultar filtros' : 'Filtros'}
        </button>
      </div>
      {filtersOpen && (
        <div className="filters filters-complete">
          <label className="search">
            <Search />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar serial, patrimônio, modelo, local..."
            />
            {query && (
              <button onClick={() => setQuery('')}>
                <X />
              </button>
            )}
          </label>
          <select value={type} onChange={e => setType(e.target.value)}>
            <option value="">Todos os tipos</option>
            {types.map(x => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select value={location} onChange={e => setLocation(e.target.value)}>
            <option value="">Todos os locais</option>
            {locations.map(x => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {statuses.map(x => (
              <option key={x}>{x}</option>
            ))}
          </select>
          {hasFilters && (
            <button className="clear-filters" onClick={clear}>
              <RotateCcw />
              Limpar
            </button>
          )}
        </div>
      )}
      <div className={`batch-status-bar ${selectedIds.size ? 'active' : ''}`}>
        <label>
          <input type="checkbox" checked={allVisibleSelected} onChange={toggleVisibleSelection} />
          <span>
            {selectedIds.size ? `${selectedIds.size} selecionado(s)` : 'Selecionar visíveis'}
          </span>
        </label>
        <div>
          <select
            value={batchStatus}
            onChange={event => setBatchStatus(event.target.value)}
            disabled={!selectedIds.size}
          >
            <option value="">Novo status</option>
            {statuses.map(item => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedIds.size || !batchStatus}
            onClick={applySelectedStatus}
          >
            Alterar status
          </button>
        </div>
      </div>
      <div className="filter-result">
        {hasFilters ? (
          <>
            <span>
              <i />
              {filtered.length} resultado(s) encontrado(s)
            </span>
            <button onClick={clear}>Remover filtros</button>
          </>
        ) : (
          <span>Exibindo todos os registros</span>
        )}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th className="selection-column">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleVisibleSelection}
                  title="Selecionar equipamentos visíveis"
                />
              </th>
              <th>ATIVO</th>
              <th>IDENTIFICAÇÃO</th>
              <th>LOCAL</th>
              <th>RESPONSÁVEL</th>
              <th>STATUS</th>
              <th>REGISTRADO</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map(i => (
              <tr
                key={i._selectionKey}
                className={selectedIds.has(i._selectionKey) ? 'selected-row' : ''}
              >
                <td className="selection-column">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(i._selectionKey)}
                    onChange={() => toggleSelection(i._selectionKey)}
                    aria-label={`Selecionar ${i.tipo} ${i.serial || i.patrimonio}`}
                  />
                </td>
                <td>
                  <div className="asset-cell">
                    <i>{(i.tipo || '?').slice(0, 2).toUpperCase()}</i>
                    <span>
                      <b>
                        {i.tipo || 'Equipamento'}
                        {i.historicoSubstituicoes?.length > 0 && (
                          <em title={`${i.historicoSubstituicoes.length} substituição(ões)`}>
                            <RefreshCw />
                          </em>
                        )}
                      </b>
                      <small>{[i.marca, i.modelo].filter(Boolean).join(' ') || 'Sem modelo'}</small>
                    </span>
                  </div>
                </td>
                <td>
                  <code>{i.serial || i.patrimonio || '—'}</code>
                  {i.repeticao > 1 && <span className="repeat-badge">Leitura {i.repeticao}</span>}
                </td>
                <td>
                  <span className="location-dot">
                    <i />
                    {i.local || 'SEM LOCAL'}
                  </span>
                </td>
                <td>{i.responsavel || <span className="muted">Não informado</span>}</td>
                <td>
                  <span
                    className={`status ${
                      i.status === 'Manutenção'
                        ? 'warn'
                        : i.status === 'Disponível'
                          ? 'available'
                          : 'ok'
                    }`}
                  >
                    <i />
                    {i.status || 'Disponível'}
                  </span>
                </td>
                <td>
                  <span className="registered-at">
                    <b>{safeRegistration(i.dataHora).date}</b>
                    <small>{safeRegistration(i.dataHora).time}</small>
                  </span>
                </td>
                <td>
                  <div className="row-actions">
                    <button
                      title="Substituir equipamento"
                      className="replace-action"
                      onClick={() => onReplace?.(i)}
                    >
                      <RefreshCw />
                    </button>
                    <button title="Editar" onClick={() => onEdit(i)}>
                      <Pencil />
                    </button>
                    <button title="Excluir" onClick={() => onDelete(i.id)}>
                      <Trash2 />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <div className="empty">
          <PackageOpen />
          <strong>Nenhum ativo encontrado</strong>
          <span>Remova ou ajuste os filtros.</span>
          {hasFilters && (
            <button className="ghost-small" onClick={clear}>
              Limpar filtros
            </button>
          )}
        </div>
      )}
      <div className="pagination">
        <span>Mostrando {filtered.length} registro(s)</span>
        <div>
          <button disabled>
            <ChevronLeft />
          </button>
          <button className="current">1</button>
          <button disabled>
            <ChevronRight />
          </button>
        </div>
      </div>
    </section>
  );
}

class TableErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    fetch('/api/v1/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: error.message, source: 'asset-table' }),
    }).catch(() => {});
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="data-card table-recovery">
        <PackageOpen />
        <strong>A tabela encontrou um registro inválido</strong>
        <span>Os outros recursos continuam funcionando. Recarregue para tentar novamente.</span>
        <button onClick={() => window.location.reload()}>Recarregar tabela</button>
      </section>
    );
  }
}

export default function AssetTable(props) {
  return (
    <TableErrorBoundary>
      <AssetTableContent {...props} />
    </TableErrorBoundary>
  );
}
