import { useEffect, useMemo } from 'react';
import {
  catalogManufacturers,
  catalogModels,
  identifyEquipmentCode,
} from '../../lib/equipmentCatalog.js';
import { normCodigo } from '../../lib/core.js';

const types = ['Desktop', 'Notebook', 'Monitor', 'Impressora', 'Nobreak'];
const knownPrefixes = {
  '600-122': { tipo: 'Nobreak', marca: 'APC', modelo: 'Back-UPS 600VA' },
  '700-232': { tipo: 'Nobreak', marca: 'TS Shara', modelo: 'Nobreak 700VA' },
  '1200-638': { tipo: 'Nobreak', marca: 'APC', modelo: 'Back-UPS 1200VA' },
};

export default function PatternForm({ value, setValue, db }) {
  const set = (key, nextValue) => setValue(current => ({ ...current, [key]: nextValue }));
  const manufacturers = useMemo(() => {
    const values = catalogManufacturers(value.tipo);
    if (value.marca && !values.includes(value.marca)) values.unshift(value.marca);
    return values;
  }, [value.tipo, value.marca]);
  const models = useMemo(() => {
    const values = catalogModels(value.tipo, value.marca);
    if (value.modelo && !values.includes(value.modelo)) values.unshift(value.modelo);
    return values;
  }, [value.tipo, value.marca, value.modelo]);

  useEffect(() => {
    const prefix = normCodigo(value.prefixo);
    if (!prefix || (value.marca && value.modelo)) return;
    const researched = identifyEquipmentCode(prefix, []);
    const known = knownPrefixes[prefix];
    if (researched || known) {
      const match = researched
        ? {
            tipo: researched.tipo,
            marca: researched.marca,
            modelo: researched.modelo,
          }
        : known;
      setValue(current => ({ ...current, ...match }));
      return;
    }

    const matches = Object.values(db?.contagens || {})
      .flatMap(count => count.itens || [])
      .filter(item => {
        const code = normCodigo(item.serial || item.patrimonio);
        return code.startsWith(prefix) && item.tipo && (item.marca || item.modelo);
      });
    const groups = new Map();
    matches.forEach(item => {
      const key = [item.tipo, item.marca || '', item.modelo || ''].join('|');
      groups.set(key, (groups.get(key) || 0) + 1);
    });
    const best = [...groups.entries()].sort((first, second) => second[1] - first[1])[0];
    if (!best) return;
    const [tipo, marca, modelo] = best[0].split('|');
    setValue(current => ({ ...current, tipo, marca, modelo }));
  }, [value.prefixo]);

  return (
    <div className="form-grid">
      <label>
        <span>Início do código</span>
        <input
          className="mono"
          value={value.prefixo}
          onChange={event =>
            setValue(current => ({
              ...current,
              prefixo: event.target.value.toUpperCase(),
              marca: '',
              modelo: '',
            }))
          }
          placeholder="Ex.: 122, BRJ, XBJZ"
        />
        <small>Todo código iniciado por este valor usará a identificação escolhida.</small>
      </label>
      <label>
        <span>Tipo</span>
        <select
          value={value.tipo}
          onChange={event =>
            setValue(current => ({
              ...current,
              tipo: event.target.value,
              marca: '',
              modelo: '',
            }))
          }
        >
          {types.map(item => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Marca</span>
        <select
          value={value.marca}
          onChange={event =>
            setValue(current => ({
              ...current,
              marca: event.target.value,
              modelo: '',
            }))
          }
        >
          <option value="">Selecione a marca</option>
          {manufacturers.map(item => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Modelo</span>
        <select value={value.modelo} onChange={event => set('modelo', event.target.value)}>
          <option value="">Selecione o modelo</option>
          {models.map(item => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
