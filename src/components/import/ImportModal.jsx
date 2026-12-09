import { FileSpreadsheet, MapPin } from 'lucide-react';
import Modal from '../Modal';

export default function ImportModal({ data, mode, setMode, learn, setLearn, onClose, onSave }) {
  const r = data.result,
    p = data.patterns;
  return (
    <Modal
      title="Importar planilha da equipe"
      onClose={onClose}
      onSave={onSave}
      saveLabel="Confirmar importação"
    >
      <div className="import-summary">
        <div className="import-kpis">
          <span>
            <b>{r.itens.length}</b>Equipamentos
          </span>
          <span>
            <b>{r.blocos?.length || 0}</b>Locais
          </span>
          <span>
            <b>{p.novos.length}</b>Novos padrões
          </span>
        </div>
        <p>
          <FileSpreadsheet /> {data.file}{' '}
          {r.formato === 'blocos' && <strong>• Layout em blocos reconhecido</strong>}
        </p>
        {r.blocos?.length > 0 && (
          <div className="block-list">
            {r.blocos.map((b, i) => (
              <div key={i}>
                <span>
                  <MapPin />
                  {b.local}
                </span>
                <b>
                  {Object.entries(b.contagens)
                    .filter(x => x[1])
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' • ')}
                </b>
                <em className={b.qtdConfere === false ? 'bad' : 'good'}>
                  {b.qtdConfere === false ? 'QTD diverge' : 'QTD confere'}
                </em>
              </div>
            ))}
          </div>
        )}
        {r.avisos?.length > 0 && (
          <div className="import-warnings">
            {r.avisos.map((x, i) => (
              <span key={i}>{x}</span>
            ))}
          </div>
        )}
        <div className="import-options">
          <label>
            <input type="radio" checked={mode === 'mesclar'} onChange={() => setMode('mesclar')} />{' '}
            Mesclar sem duplicar
          </label>
          <label>
            <input
              type="radio"
              checked={mode === 'substituir'}
              onChange={() => setMode('substituir')}
            />{' '}
            Substituir o mês
          </label>
          <label>
            <input type="checkbox" checked={learn} onChange={e => setLearn(e.target.checked)} />{' '}
            Aprender padrões automaticamente
          </label>
        </div>
        <div className="import-preview">
          <table>
            <thead>
              <tr>
                <th>TIPO</th>
                <th>CÓDIGO</th>
                <th>LOCAL</th>
              </tr>
            </thead>
            <tbody>
              {r.itens.slice(0, 6).map(i => (
                <tr key={i.id}>
                  <td>{i.tipo}</td>
                  <td>
                    <code>{i.serial || i.patrimonio}</code>
                  </td>
                  <td>{i.local}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
