import { FileText, MapPin } from 'lucide-react';
import AssetTable from '../components/AssetTable';

export default function LocationsView({
  groups,
  selected,
  setSelected,
  onPdf,
  onEdit,
  onDelete,
  onReplace,
}) {
  const shown = selected ? groups.filter(g => g.local === selected) : groups;
  return (
    <>
      <div className="location-tabs">
        <button className={!selected ? 'active' : ''} onClick={() => setSelected('')}>
          Todos <b>{groups.reduce((n, g) => n + g.itens.length, 0)}</b>
        </button>
        {groups.map(g => (
          <button
            className={selected === g.local ? 'active' : ''}
            onClick={() => setSelected(g.local)}
            key={g.local}
          >
            {g.local}
            <b>{g.itens.length}</b>
          </button>
        ))}
      </div>
      {shown.map(g => (
        <section className="location-block" key={g.local}>
          <header>
            <div>
              <MapPin />
              <span>
                <b>{g.local}</b>
                <small>{g.itens.length} equipamentos</small>
              </span>
            </div>
            <button onClick={() => onPdf(g.local)}>
              <FileText />
              PDF do local
            </button>
          </header>
          <AssetTable
            items={g.itens}
            locations={[g.local]}
            onEdit={onEdit}
            onDelete={onDelete}
            onReplace={onReplace}
            initialLocation={g.local}
          />
        </section>
      ))}
    </>
  );
}
