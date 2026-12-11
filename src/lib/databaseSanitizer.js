import { bancoVazio, chaveMesDeData, normalizarStatusEquipamento, uid } from './core.js';

function text(value, fallback = '') {
  if (value === null || value === undefined || value === '') return fallback;
  if (['string', 'number', 'boolean'].includes(typeof value)) return String(value).trim();
  if (typeof value === 'object') {
    const candidate = value.nome ?? value.name ?? value.label ?? value.value ?? value.text;
    if (['string', 'number', 'boolean'].includes(typeof candidate)) return String(candidate).trim();
  }
  return fallback;
}

function date(value, fallback = new Date().toISOString()) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
}

function stringList(value, fallback) {
  if (!Array.isArray(value)) return fallback;
  const values = value.map(item => text(item)).filter(Boolean);
  return values.length ? [...new Set(values)] : fallback;
}

function sanitizeItem(item) {
  const source = item && typeof item === 'object' ? item : {};
  return {
    ...source,
    id: text(source.id, uid()),
    tipo: text(source.tipo, 'Não identificado'),
    marca: text(source.marca),
    modelo: text(source.modelo),
    serial: text(source.serial),
    patrimonio: text(source.patrimonio),
    local: text(source.local),
    responsavel: text(source.responsavel),
    status: normalizarStatusEquipamento(source.status),
    dataHora: date(source.dataHora),
    origem: text(source.origem, 'recuperado'),
    repeticao: Math.max(1, Number.parseInt(source.repeticao, 10) || 1),
    historicoSubstituicoes: Array.isArray(source.historicoSubstituicoes)
      ? source.historicoSubstituicoes
      : [],
    historicoTransferencias: Array.isArray(source.historicoTransferencias)
      ? source.historicoTransferencias
      : [],
  };
}

function sanitizePattern(pattern) {
  const source = pattern && typeof pattern === 'object' ? pattern : {};
  return {
    ...source,
    id: text(source.id, uid()),
    prefixo: text(source.prefixo).toUpperCase(),
    campo: text(source.campo) === 'Patrimônio' ? 'Patrimônio' : 'Serial',
    tipo: text(source.tipo, 'Não identificado'),
    marca: text(source.marca),
    modelo: text(source.modelo),
    local: text(source.local),
    habilitado: source.habilitado !== false,
  };
}

export function sanitizeDatabase(candidate) {
  const base = bancoVazio();
  const source = candidate && typeof candidate === 'object' ? candidate : {};
  const sourceConfig = source.config && typeof source.config === 'object' ? source.config : {};
  const database = {
    ...base,
    ...source,
    config: {
      ...base.config,
      ...sourceConfig,
      orgao: text(sourceConfig.orgao),
      setor: text(sourceConfig.setor, base.config.setor),
      cidade: text(sourceConfig.cidade, base.config.cidade),
      responsavelTI: text(sourceConfig.responsavelTI),
      responsaveisTI: stringList(
        sourceConfig.responsaveisTI,
        text(sourceConfig.responsavelTI) ? [text(sourceConfig.responsavelTI)] : [],
      ),
      localAtual: text(sourceConfig.localAtual),
      locais: stringList(sourceConfig.locais, []),
      tipos: [
        ...new Set([
          ...base.config.tipos,
          ...stringList(sourceConfig.tipos, base.config.tipos),
          'Notebook',
        ]),
      ],
      statusLista: [
        ...new Set([
          ...base.config.statusLista,
          ...stringList(sourceConfig.statusLista, base.config.statusLista),
        ]),
      ],
      diaAlerta: Math.min(31, Math.max(1, Number.parseInt(sourceConfig.diaAlerta, 10) || 25)),
    },
    padroes: (Array.isArray(source.padroes) ? source.padroes : [])
      .map(sanitizePattern)
      .filter(pattern => pattern.prefixo),
    contagens: {},
    termos: Array.isArray(source.termos) ? source.termos : [],
    manutencoes: Array.isArray(source.manutencoes) ? source.manutencoes : [],
    manutencaoSeq: Math.max(1, Number.parseInt(source.manutencaoSeq, 10) || 1),
    auditoria: Array.isArray(source.auditoria) ? source.auditoria : [],
    termoSeq: source.termoSeq && typeof source.termoSeq === 'object' ? source.termoSeq : {},
  };

  const sourceCounts =
    source.contagens && typeof source.contagens === 'object' ? source.contagens : {};
  for (const [month, count] of Object.entries(sourceCounts)) {
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const safeCount = count && typeof count === 'object' ? count : {};
    database.contagens[month] = {
      ...safeCount,
      criadaEm: date(safeCount.criadaEm),
      validada: safeCount.validada === true,
      validadaEm: safeCount.validadaEm ? date(safeCount.validadaEm) : '',
      itens: (Array.isArray(safeCount.itens) ? safeCount.itens : []).map(sanitizeItem),
    };
  }

  const months = Object.keys(database.contagens).sort();
  const currentMonth = chaveMesDeData(new Date());
  const configuredMonth = text(sourceConfig.ultimoMes);
  database.config.ultimoMes = database.contagens[configuredMonth]
    ? configuredMonth
    : months.at(-1) || currentMonth;
  database.contagens[database.config.ultimoMes] ||= {
    criadaEm: new Date().toISOString(),
    validada: false,
    validadaEm: '',
    itens: [],
  };
  database.config.iniciado = true;

  return database;
}
