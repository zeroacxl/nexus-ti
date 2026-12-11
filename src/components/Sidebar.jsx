import {
  ArrowRightLeft,
  Boxes,
  Bug,
  FileSignature,
  HeartPulse,
  History,
  Network,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../lib/appVersion.js';

const links = [
  ['contagem', ScanLine, 'Contagem'],
  ['padroes', Network, 'Padrões'],
  ['termo', FileSignature, 'Termos'],
  ['manutencao', Wrench, 'Manutenção'],
  ['transferencias', ArrowRightLeft, 'Transferências'],
  ['historico', History, 'Histórico'],
  ['saude', HeartPulse, 'Saúde'],
  ['debug', Bug, 'Diagnóstico'],
  ['ajustes', SlidersHorizontal, 'Ajustes'],
];
export default function Sidebar({ page, setPage, open, setOpen }) {
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-mark">
          <Boxes />
        </div>
        <div>
          <strong>NEXUS TI</strong>
          <span>Inventário inteligente</span>
        </div>
        <button className="icon-btn close-side" onClick={() => setOpen(false)}>
          <X />
        </button>
      </div>
      <nav>
        {links.map(([id, Icon, label]) => (
          <button
            key={id}
            className={page === id ? 'active' : ''}
            onClick={() => {
              setPage(id);
              setOpen(false);
            }}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="side-card">
        <Sparkles />
        <strong>Workspace local</strong>
        <span>Banco central no servidor</span>
        <i>
          <b /> Online
        </i>
      </div>
      <div className="side-foot">
        Nexus Inventory <span>v{APP_VERSION}</span>
      </div>
    </aside>
  );
}
