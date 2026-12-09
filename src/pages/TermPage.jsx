import { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ExternalLink,
  FileDown,
  FileSignature,
  Plus,
  Search,
  Square,
  X,
} from 'lucide-react';
import { gerarPdfTermo, pdfBytes, uid } from '../lib/core.js';
import { storeDocument } from '../lib/storage.js';

function downloadPdf(name, bytes) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 500);
}

export default function TermPage({ database, month, setDatabase, notify }) {
  const items = database.contagens?.[month]?.itens || [];
  const today = new Date().toISOString().slice(0, 10);
  const storedSequence = Number(database.termoSeq?.[month]);
  const existingSequence = Math.max(
    0,
    ...(database.termos || [])
      .filter(term => String(term.numero || '').startsWith(month.replace('-', '')))
      .map(term => Number.parseInt(String(term.numero).split('-').at(-1), 10) || 0),
  );
  const sequence = storedSequence > 0 ? storedSequence : existingSequence + 1;
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [query, setQuery] = useState('');
  const [addingTiResponsible, setAddingTiResponsible] = useState(false);
  const [newTiResponsible, setNewTiResponsible] = useState('');
  const [local, setLocal] = useState(database.config.localAtual || '');
  const [form, setForm] = useState({
    numero: `${month.replace('-', '')}-${String(sequence).padStart(3, '0')}`,
    responsavel: '',
    cpf: '',
    cargo: 'Coordenador',
    lotacao: database.config.localAtual || '',
    observacoes: '',
    cidade: database.config.cidade || '',
    dataISO: today,
    responsavelTI: database.config.responsavelTI || '',
    preencherCaneta: false,
  });

  const selectableItems = useMemo(
    () =>
      items.map((item, index) => ({
        ...item,
        _selectionKey: `${item.id || 'sem-id'}::${item.serial || item.patrimonio || 'sem-codigo'}::${index}`,
      })),
    [items],
  );

  const allItems = Object.values(database.contagens || {}).flatMap(count => count.itens || []);
  const locations = [
    ...new Set(
      [
        database.config.localAtual,
        ...(database.config.locais || []),
        ...allItems.map(item => item.local),
      ].filter(Boolean),
    ),
  ].sort((first, second) => first.localeCompare(second, 'pt-BR'));
  const tiResponsibleNames = [
    ...new Set(
      [database.config.responsavelTI, ...(database.config.responsaveisTI || [])].filter(Boolean),
    ),
  ].sort((first, second) => first.localeCompare(second, 'pt-BR'));
  const filteredItems = useMemo(() => {
    const normalizedQuery = query.toLowerCase();
    return selectableItems.filter(item => {
      const searchable = [
        item.tipo,
        item.marca,
        item.modelo,
        item.serial,
        item.patrimonio,
        item.local,
      ]
        .join(' ')
        .toLowerCase();
      return (!local || item.local === local) && (!query || searchable.includes(normalizedQuery));
    });
  }, [selectableItems, local, query]);

  const selectedItems = selectableItems.filter(item => selectedIds.has(item._selectionKey));
  const setField = (field, value) => setForm(current => ({ ...current, [field]: value }));
  const addTiResponsible = () => {
    const name = newTiResponsible.trim();
    if (!name) return;
    setDatabase(current => ({
      ...current,
      config: {
        ...current.config,
        responsavelTI: name,
        responsaveisTI: [...new Set([...(current.config.responsaveisTI || []), name])],
      },
    }));
    setField('responsavelTI', name);
    setNewTiResponsible('');
    setAddingTiResponsible(false);
    notify('Responsável de TI adicionado.');
  };
  const selectLocation = value => {
    setLocal(value);
  };
  const toggleItem = id => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleVisible = () => {
    const allSelected = filteredItems.every(item => selectedIds.has(item._selectionKey));
    setSelectedIds(current => {
      const next = new Set(current);
      filteredItems.forEach(item => {
        if (allSelected) next.delete(item._selectionKey);
        else next.add(item._selectionKey);
      });
      return next;
    });
  };

  const generateTerm = async openGovPortal => {
    if (!form.preencherCaneta && !form.responsavel.trim()) {
      notify('Informe o nome do responsável ou escolha o preenchimento à caneta.');
      return;
    }
    if (!form.preencherCaneta && form.cpf && form.cpf.length !== 11) {
      notify('Informe os 11 números do CPF.');
      return;
    }
    if (!selectedItems.length) {
      notify('Selecione pelo menos um equipamento.');
      return;
    }

    const term = {
      ...form,
      cargo: form.cargo.trim() || 'Coordenador',
      lotacao: form.lotacao.trim(),
      itens: selectedItems,
    };
    const bytes = pdfBytes(gerarPdfTermo(term, database.config));
    const filename = `termo-responsabilidade-${form.numero}.pdf`;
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

    setDatabase(current => ({
      ...current,
      termoSeq: { ...current.termoSeq, [month]: sequence + 1 },
      termos: [
        ...(current.termos || []),
        {
          id: uid(),
          numero: form.numero,
          responsavel: form.responsavel,
          cpf: form.cpf,
          cargo: form.cargo,
          lotacao: form.lotacao,
          observacoes: form.observacoes,
          responsavelTI: form.responsavelTI,
          dataISO: form.dataISO,
          itemIds: [...new Set(selectedItems.map(item => item.id).filter(Boolean))],
          criadoEm: new Date().toISOString(),
        },
      ],
    }));
    setForm(current => ({
      ...current,
      numero: `${month.replace('-', '')}-${String(sequence + 1).padStart(3, '0')}`,
    }));
    notify(
      storageError
        ? `PDF baixado, mas não foi salvo no servidor: ${storageError}`
        : openGovPortal
          ? 'PDF salvo na pasta configurada. No portal GOV.BR, escolha o arquivo para assinar.'
          : 'Termo salvo na pasta configurada e armazenado no sistema.',
    );
  };

  return (
    <div className="content standalone term-page">
      <div className="hero-line">
        <div>
          <h2>Termo de responsabilidade</h2>
          <p>Documento de guarda e uso dos equipamentos selecionados</p>
        </div>
        <div className="hero-actions">
          <button onClick={() => generateTerm(false)}>
            <FileDown /> Gerar termo PDF
          </button>
          <button className="primary" onClick={() => generateTerm(true)}>
            <ExternalLink /> Gerar e assinar no GOV.BR
          </button>
        </div>
      </div>

      <div className="term-layout">
        <section className="settings-card term-form">
          <header>
            <i>
              <FileSignature />
            </i>
            <div>
              <h3>Dados do termo</h3>
              <p>{selectedItems.length} equipamento(s) selecionado(s)</p>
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
          <div className="form-grid">
            <label>
              <span>Número do termo</span>
              <input
                value={form.numero}
                onChange={event => setField('numero', event.target.value)}
              />
            </label>
            <label>
              <span>Data da saída</span>
              <input
                type="date"
                title="Esta é a data que será impressa no campo Data da saída do documento"
                value={form.dataISO}
                onChange={event => setField('dataISO', event.target.value)}
              />
              <small>Data impressa em “Data da saída” no PDF.</small>
            </label>
            <label>
              <span>Responsável</span>
              <input
                value={form.responsavel}
                onChange={event => setField('responsavel', event.target.value)}
                placeholder="Nome do responsável pelos equipamentos"
              />
            </label>
            <label>
              <span>CPF</span>
              <input
                value={form.cpf}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={11}
                placeholder="Somente números"
                onChange={event =>
                  setField('cpf', event.target.value.replace(/\D/g, '').slice(0, 11))
                }
              />
            </label>
            <label>
              <span>Cargo</span>
              <input
                value={form.cargo}
                onChange={event => setField('cargo', event.target.value)}
                placeholder="Ex.: Coordenador, Diretor ou Gerente"
              />
            </label>
            <label>
              <span>Lotação — somente para o documento</span>
              <input
                list="term-locations"
                value={form.lotacao}
                onChange={event => setField('lotacao', event.target.value)}
                placeholder="Informe ou selecione a lotação"
              />
              <datalist id="term-locations">
                {locations.map(locationName => (
                  <option key={locationName}>{locationName}</option>
                ))}
              </datalist>
            </label>
            <label>
              <span>Cidade</span>
              <input
                value={form.cidade}
                onChange={event => setField('cidade', event.target.value)}
              />
            </label>
            <label className="term-observations">
              <span>Observações do termo</span>
              <textarea
                value={form.observacoes}
                onChange={event => setField('observacoes', event.target.value)}
                placeholder="Condições, acessórios, orientações ou outras informações do equipamento"
              />
            </label>
            <div className="ti-responsible-field">
              <span>Responsável de TI</span>
              <div>
                <select
                  value={form.responsavelTI}
                  onChange={event => setField('responsavelTI', event.target.value)}
                >
                  <option value="">Selecione o responsável de TI</option>
                  {tiResponsibleNames.map(name => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  title="Adicionar responsável de TI"
                  onClick={() => setAddingTiResponsible(true)}
                >
                  <Plus />
                </button>
              </div>
              {addingTiResponsible && (
                <div className="ti-responsible-add">
                  <input
                    autoFocus
                    value={newTiResponsible}
                    onChange={event => setNewTiResponsible(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') addTiResponsible();
                    }}
                    placeholder="Nome do novo responsável de TI"
                  />
                  <button type="button" className="confirm" onClick={addTiResponsible}>
                    <Check />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingTiResponsible(false);
                      setNewTiResponsible('');
                    }}
                  >
                    <X />
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="data-card term-assets">
          <div className="card-title">
            <div>
              <h3>Equipamentos do termo</h3>
              <p>
                {filteredItems.length} disponível(is) em {month}
              </p>
            </div>
            <button className="filter-btn active" onClick={toggleVisible}>
              <CheckSquare /> Selecionar visíveis
            </button>
          </div>
          <div className="filters term-filters">
            <label className="search">
              <Search />
              <input
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Buscar equipamento..."
              />
            </label>
            <select
              value={local}
              title="Filtrar equipamentos por setor — não altera a lotação do documento"
              aria-label="Filtrar equipamentos por setor"
              onChange={event => selectLocation(event.target.value)}
            >
              <option value="">Todos os setores — somente filtro</option>
              {locations.map(item => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
          <div className="term-item-list">
            {filteredItems.map(item => {
              const selected = selectedIds.has(item._selectionKey);
              return (
                <button
                  type="button"
                  className={selected ? 'selected' : ''}
                  onClick={() => toggleItem(item._selectionKey)}
                  key={item._selectionKey}
                >
                  {selected ? <CheckSquare /> : <Square />}
                  <span>
                    <b>
                      {item.tipo} • {item.marca} {item.modelo}
                    </b>
                    <small>
                      {item.serial || item.patrimonio} • {item.local || 'SEM LOCAL'}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
