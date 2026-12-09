import { useMemo, useState } from 'react';
import { Check, ExternalLink, FileDown, Plus, Search, Trash2, Wrench } from 'lucide-react';
import { gerarPdfSaidaManutencao, normCodigo, pdfBytes, uid } from '../lib/core.js';
import { storeDocument } from '../lib/storage.js';

function downloadPdf(name, bytes) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 500);
}

export default function MaintenancePage({ database, month, setDatabase, notify }) {
  const inventory = useMemo(() => {
    const seen = new Set();
    return Object.values(database.contagens || {})
      .flatMap(count => count.itens || [])
      .sort((first, second) => new Date(second.dataHora || 0) - new Date(first.dataHora || 0))
      .filter(item => {
        const key = normCodigo(item.serial || item.patrimonio) || item.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((item, index) => ({
        ...item,
        _selectionKey: `${item.id || 'sem-id'}::${normCodigo(item.serial || item.patrimonio) || 'sem-codigo'}::${index}`,
      }));
  }, [database.contagens]);
  const locations = [
    ...new Set(
      [
        database.config.localAtual,
        ...(database.config.locais || []),
        ...Object.values(database.contagens || {}).flatMap(count =>
          (count.itens || []).map(item => item.local),
        ),
      ].filter(Boolean),
    ),
  ].sort((first, second) => first.localeCompare(second, 'pt-BR'));
  const sequence = Math.max(1, Number(database.manutencaoSeq) || 1);
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    numero: `MAN-${month.replace('-', '')}-${String(sequence).padStart(3, '0')}`,
    orgao: database.config.orgao || 'PREFEITURA MUNICIPAL DE RIO BRANCO',
    secretaria: database.config.setor || '',
    divisao: 'DIVISÃO DE SUPORTE E TECNOLOGIA DA INFORMAÇÃO',
    endereco: '',
    telefone: '',
    dataSaida: today,
    dataDevolucao: '',
    setorUnidade: database.config.localAtual || '',
    observacoes: '',
    cidade: database.config.cidade || 'Rio Branco - AC',
    responsavelDevolucao: '',
    preencherCaneta: false,
  });
  const [equipment, setEquipment] = useState([]);
  const [inventoryQuery, setInventoryQuery] = useState('');
  const [inventoryLocation, setInventoryLocation] = useState(database.config.localAtual || '');
  const [inventoryType, setInventoryType] = useState('');
  const [inventoryStatus, setInventoryStatus] = useState('');
  const [selectedInventoryIds, setSelectedInventoryIds] = useState(new Set());
  const [newLocation, setNewLocation] = useState('');
  const [addingLocation, setAddingLocation] = useState(false);

  const setField = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const saveNewLocation = () => {
    const location = newLocation.trim();
    if (!location) return;
    setDatabase(current => ({
      ...current,
      config: {
        ...current.config,
        localAtual: location,
        locais: [...new Set([...(current.config.locais || []), location])].sort((first, second) =>
          first.localeCompare(second, 'pt-BR'),
        ),
      },
    }));
    setField('setorUnidade', location);
    setInventoryLocation(location);
    setNewLocation('');
    setAddingLocation(false);
  };
  const inventoryTypes = useMemo(
    () => [...new Set(inventory.map(item => item.tipo).filter(Boolean))].sort(),
    [inventory],
  );

  const filteredInventory = useMemo(() => {
    const query = inventoryQuery.trim().toLowerCase();
    return inventory.filter(item => {
      const location = item.local || 'SEM LOCAL';
      if (inventoryLocation && location !== inventoryLocation) return false;
      if (inventoryType && item.tipo !== inventoryType) return false;
      if (inventoryStatus && (item.status || 'Disponível') !== inventoryStatus) return false;
      return [item.tipo, item.marca, item.modelo, item.serial, item.patrimonio, location]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [inventory, inventoryLocation, inventoryQuery, inventoryStatus, inventoryType]);

  const allFilteredSelected =
    filteredInventory.length > 0 &&
    filteredInventory.every(item => selectedInventoryIds.has(item._selectionKey));

  const toggleInventorySelection = id => {
    const key = String(id);
    setSelectedInventoryIds(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleFilteredInventory = () => {
    setSelectedInventoryIds(current => {
      const next = new Set(current);
      filteredInventory.forEach(item => {
        const key = item._selectionKey;
        if (allFilteredSelected) next.delete(key);
        else next.add(key);
      });
      return next;
    });
  };

  const addSelectedEquipment = () => {
    const selectedItems = inventory.filter(item => selectedInventoryIds.has(item._selectionKey));
    if (!selectedItems.length) {
      notify('Selecione pelo menos uma máquina.');
      return;
    }
    const existingKeys = new Set(equipment.map(item => item.inventorySelectionKey || ''));
    const additions = selectedItems
      .filter(item => !existingKeys.has(item._selectionKey))
      .map(item => ({
        id: uid(),
        inventoryId: item.id,
        inventorySelectionKey: item._selectionKey,
        inventoryCode: normCodigo(item.serial || item.patrimonio),
        tipo: item.tipo || 'Desktop',
        marca: item.marca || '',
        modelo: item.modelo || '',
        codigo: item.serial || item.patrimonio || '',
        local: item.local || form.setorUnidade || '',
      }));
    if (!additions.length) {
      notify('As máquinas selecionadas já foram adicionadas.');
      return;
    }
    setEquipment(current => [...current, ...additions]);
    if (additions[0].local) setField('setorUnidade', additions[0].local);
    setSelectedInventoryIds(new Set());
    notify(`${additions.length} máquina(s) adicionada(s) à manutenção.`);
  };

  const removeEquipment = index => {
    setEquipment(current => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const generate = async openGovPortal => {
    if (!equipment.length) {
      notify('Adicione pelo menos um equipamento ao documento.');
      return;
    }
    const document = { ...form, itens: equipment };
    const filename = `saida-manutencao-${form.numero}.pdf`;
    const bytes = pdfBytes(gerarPdfSaidaManutencao(document, database.config));
    downloadPdf(filename, bytes);
    let storageError = '';
    try {
      await storeDocument(filename, bytes);
    } catch (error) {
      storageError = error.message;
    }
    if (openGovPortal) {
      window.open('https://assinador.iti.br/', '_blank', 'noopener,noreferrer');
    }
    const inventoryIds = new Set(equipment.map(item => item.inventoryId).filter(Boolean));
    const inventoryReferences = equipment.map(item => ({
      id: item.inventoryId,
      code: item.inventoryCode || normCodigo(item.codigo),
    }));
    setDatabase(current => {
      const next = structuredClone(current);
      next.manutencaoSeq = sequence + 1;
      next.manutencoes ||= [];
      next.manutencoes.push({
        id: uid(),
        ...document,
        itemIds: [...inventoryIds],
        criadoEm: new Date().toISOString(),
      });
      Object.values(next.contagens || {}).forEach(count => {
        count.itens = (count.itens || []).map(item => {
          const itemCode = normCodigo(item.serial || item.patrimonio);
          const selected = inventoryReferences.some(
            reference =>
              reference.id === item.id && (!reference.code || reference.code === itemCode),
          );
          return selected ? { ...item, status: 'Manutenção' } : item;
        });
      });
      return next;
    });
    setForm(current => ({
      ...current,
      numero: `MAN-${month.replace('-', '')}-${String(sequence + 1).padStart(3, '0')}`,
    }));
    notify(
      storageError
        ? `PDF baixado, mas não foi salvo no servidor: ${storageError}`
        : openGovPortal
          ? 'PDF salvo na pasta configurada. No portal GOV.BR, escolha o arquivo para assinar.'
          : 'Documento salvo na pasta configurada e equipamentos marcados para manutenção.',
    );
  };

  return (
    <div className="content standalone maintenance-page">
      <div className="hero-line">
        <div>
          <h2>Saída para manutenção</h2>
        </div>
        <div className="hero-actions">
          <button onClick={() => generate(false)}>
            <FileDown />
            Gerar documento PDF
          </button>
          <button className="primary" onClick={() => generate(true)}>
            <ExternalLink />
            Gerar e assinar no GOV.BR
          </button>
        </div>
      </div>

      <details className="maintenance-section maintenance-advanced">
        <summary>Dados institucionais do cabeçalho</summary>
        <div className="form-grid maintenance-form-grid">
          <label>
            <span>Número do documento</span>
            <input value={form.numero} onChange={event => setField('numero', event.target.value)} />
          </label>
          <label>
            <span>Data da saída</span>
            <input type="date" value={form.dataSaida} readOnly />
          </label>
          <label>
            <span>Órgão</span>
            <input value={form.orgao} onChange={event => setField('orgao', event.target.value)} />
          </label>
          <label>
            <span>Secretaria</span>
            <input
              value={form.secretaria}
              onChange={event => setField('secretaria', event.target.value)}
            />
          </label>
          <label>
            <span>Divisão</span>
            <input
              value={form.divisao}
              onChange={event => setField('divisao', event.target.value)}
            />
          </label>
          <label>
            <span>Cidade</span>
            <input value={form.cidade} onChange={event => setField('cidade', event.target.value)} />
          </label>
          <label>
            <span>Endereço</span>
            <input
              value={form.endereco}
              onChange={event => setField('endereco', event.target.value)}
            />
          </label>
          <label>
            <span>Telefone</span>
            <input
              value={form.telefone}
              onChange={event => setField('telefone', event.target.value)}
            />
          </label>
        </div>
      </details>

      <section className="maintenance-section">
        <header>
          <i>
            <Wrench />
          </i>
          <div>
            <h3>Dados da saída</h3>
          </div>
        </header>
        <div
          className="document-fill-mode"
          role="group"
          aria-label="Modo de preenchimento do documento"
        >
          <button
            type="button"
            className={!form.preencherCaneta ? 'active' : ''}
            onClick={() => setField('preencherCaneta', false)}
          >
            Preenchido pelo sistema
          </button>
          <button
            type="button"
            className={form.preencherCaneta ? 'active handwritten' : ''}
            onClick={() => setField('preencherCaneta', true)}
          >
            Preencher dados pessoais à caneta
          </button>
        </div>
        <div className="form-grid maintenance-form-grid">
          <label>
            <span>Data da devolução</span>
            <input
              type="date"
              value={form.dataDevolucao}
              onChange={event => setField('dataDevolucao', event.target.value)}
            />
          </label>
          <label className="maintenance-location-field">
            <span>Setor / Unidade</span>
            <select
              value={addingLocation ? '__new__' : form.setorUnidade}
              onChange={event => {
                if (event.target.value === '__new__') {
                  setAddingLocation(true);
                  return;
                }
                setAddingLocation(false);
                setField('setorUnidade', event.target.value);
                setInventoryLocation(event.target.value);
                setSelectedInventoryIds(new Set());
              }}
            >
              <option value="__new__">＋ NOVO LOCAL</option>
              <option value="">Selecione o setor</option>
              {locations.map(location => (
                <option key={location}>{location}</option>
              ))}
            </select>
            {addingLocation && (
              <div className="maintenance-new-location">
                <input
                  autoFocus
                  value={newLocation}
                  onChange={event => setNewLocation(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      saveNewLocation();
                    }
                  }}
                  placeholder="Nome do novo local"
                />
                <button type="button" onClick={saveNewLocation}>
                  Salvar
                </button>
              </div>
            )}
          </label>
          <label>
            <span>Responsável pela devolução</span>
            <input
              value={form.responsavelDevolucao}
              onChange={event => setField('responsavelDevolucao', event.target.value)}
            />
          </label>
          <label className="maintenance-notes">
            <span>Observações</span>
            <textarea
              value={form.observacoes}
              onChange={event => setField('observacoes', event.target.value)}
              placeholder="Condição, defeito ou acessórios enviados"
            />
          </label>
        </div>
      </section>

      <section className="maintenance-section equipment-builder">
        <header>
          <i>
            <Plus />
          </i>
          <div>
            <h3>Equipamentos para manutenção</h3>
          </div>
        </header>
        <div className="maintenance-inventory-panel">
          <div className="maintenance-inventory-filters">
            <label>
              <span>Setor</span>
              <select
                value={inventoryLocation}
                onChange={event => setInventoryLocation(event.target.value)}
              >
                <option value="">Todos os setores</option>
                {locations.map(location => (
                  <option key={location}>{location}</option>
                ))}
                {inventory.some(item => !item.local) && <option>SEM LOCAL</option>}
              </select>
            </label>
            <label>
              <span>Tipo</span>
              <select
                value={inventoryType}
                onChange={event => setInventoryType(event.target.value)}
              >
                <option value="">Todos os tipos</option>
                {inventoryTypes.map(type => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Status</span>
              <select
                value={inventoryStatus}
                onChange={event => setInventoryStatus(event.target.value)}
              >
                <option value="">Todos os status</option>
                <option>Manutenção</option>
                <option>Locado</option>
                <option>Disponível</option>
              </select>
            </label>
            <label className="maintenance-inventory-search">
              <span>Pesquisar máquina</span>
              <div>
                <Search />
                <input
                  value={inventoryQuery}
                  onChange={event => setInventoryQuery(event.target.value)}
                  placeholder="Pesquisar máquina"
                />
              </div>
            </label>
            <div className="maintenance-selection-actions">
              <strong>{filteredInventory.length} máquinas encontradas</strong>
              <button
                type="button"
                disabled={!selectedInventoryIds.size}
                onClick={addSelectedEquipment}
              >
                <Check />
                Adicionar selecionadas ({selectedInventoryIds.size})
              </button>
            </div>
          </div>
          <div className="maintenance-inventory-table-wrap">
            <table className="maintenance-inventory-table">
              <thead>
                <tr>
                  <th className="maintenance-check-column">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleFilteredInventory}
                      title="Selecionar máquinas visíveis"
                    />
                  </th>
                  <th>Setor</th>
                  <th>Tipo</th>
                  <th>Marca / Modelo</th>
                  <th>Código</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredInventory.map(item => (
                  <tr
                    key={item._selectionKey}
                    className={selectedInventoryIds.has(item._selectionKey) ? 'selected' : ''}
                  >
                    <td className="maintenance-check-column">
                      <input
                        type="checkbox"
                        checked={selectedInventoryIds.has(item._selectionKey)}
                        onChange={() => toggleInventorySelection(item._selectionKey)}
                        aria-label={`Selecionar ${item.tipo} ${item.serial || item.patrimonio}`}
                      />
                    </td>
                    <td>{item.local || 'SEM LOCAL'}</td>
                    <td>{item.tipo || 'Não identificado'}</td>
                    <td>
                      <b>{item.marca || 'Marca pendente'}</b>
                      <small>{item.modelo || 'Modelo pendente'}</small>
                    </td>
                    <td className="mono">{item.serial || item.patrimonio || '-'}</td>
                    <td>
                      <span className="maintenance-status">{item.status || 'Disponível'}</span>
                    </td>
                  </tr>
                ))}
                {!filteredInventory.length && (
                  <tr>
                    <td colSpan="6" className="maintenance-inventory-empty">
                      Nenhuma máquina encontrada neste setor.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="maintenance-equipment-list">
          {equipment.map((item, index) => (
            <article key={item.id}>
              <span>
                <b>
                  {item.tipo} • {item.marca} {item.modelo}
                </b>
                <small>
                  {item.codigo} • {item.local || 'SEM LOCAL'}
                </small>
              </span>
              <button title="Remover" onClick={() => removeEquipment(index)}>
                <Trash2 />
              </button>
            </article>
          ))}
          {!equipment.length && (
            <div className="empty">
              <Wrench />
              <strong>Nenhum equipamento adicionado</strong>
              <span>Selecione as máquinas na tabela acima.</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
