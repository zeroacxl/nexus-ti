import { Monitor, MapPinned, CircleCheckBig, TriangleAlert, TrendingUp } from 'lucide-react';
export default function Stats({ items, groups, comparison }) {
  const ok = items.filter(x => x.status !== 'Manutenção').length;
  const cards = [
    [Monitor, 'Total de ativos', items.length, `+${comparison.novos.length} novos no mês`, 'blue'],
    [MapPinned, 'Locais mapeados', groups.length, 'Cobertura da contagem', 'violet'],
    [
      CircleCheckBig,
      'Sem manutenção',
      ok,
      items.length ? `${Math.round((ok / items.length) * 100)}% do inventário` : 'Sem itens',
      'green',
    ],
    [TriangleAlert, 'Pendências', comparison.faltantes.length, 'Não encontrados no mês', 'orange'],
  ];
  return (
    <div className="stats-grid">
      {cards.map(([Icon, label, value, note, color]) => (
        <article className={`stat ${color}`} key={label}>
          <div className="stat-top">
            <span>{label}</span>
            <i>
              <Icon />
            </i>
          </div>
          <strong>{value}</strong>
          <small>
            {color === 'blue' && <TrendingUp />}
            {note}
          </small>
        </article>
      ))}
    </div>
  );
}
