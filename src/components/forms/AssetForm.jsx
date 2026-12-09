import { catalogManufacturers } from '../../lib/equipmentCatalog.js';

const tipos = ['Desktop', 'Notebook', 'Monitor', 'Impressora', 'Nobreak'];
const statuses = ['Manutenção', 'Locado', 'Disponível'];

export default function AssetForm({ value, setValue, locations }) {
  const set = (key, nextValue) => setValue(current => ({ ...current, [key]: nextValue }));
  const manufacturers = catalogManufacturers(value.tipo);
  if (value.marca && !manufacturers.includes(value.marca)) manufacturers.unshift(value.marca);

  return (
    <div className="form-grid">
      <label>
        <span>Tipo</span>
        <select
          value={value.tipo}
          onChange={event =>
            setValue(current => ({ ...current, tipo: event.target.value, marca: '', modelo: '' }))
          }
        >
          {tipos.map(item => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Status</span>
        <select value={value.status} onChange={event => set('status', event.target.value)}>
          {statuses.map(item => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Marca</span>
        <select value={value.marca} onChange={event => set('marca', event.target.value)}>
          <option value="">Selecione a marca</option>
          {manufacturers.map(item => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Modelo</span>
        <input
          value={value.modelo}
          onChange={event => set('modelo', event.target.value)}
          placeholder="Modelo do equipamento"
        />
      </label>
      <label>
        <span>Número de série</span>
        <input value={value.serial} onChange={event => set('serial', event.target.value)} />
      </label>
      <label>
        <span>Patrimônio</span>
        <input value={value.patrimonio} onChange={event => set('patrimonio', event.target.value)} />
      </label>
      <label>
        <span>Local</span>
        <input
          list="modal-locations"
          value={value.local}
          onChange={event => set('local', event.target.value)}
        />
        <datalist id="modal-locations">
          {locations.map(item => (
            <option key={item}>{item}</option>
          ))}
        </datalist>
      </label>
      <label>
        <span>Responsável</span>
        <input
          value={value.responsavel}
          onChange={event => set('responsavel', event.target.value)}
        />
      </label>
    </div>
  );
}
