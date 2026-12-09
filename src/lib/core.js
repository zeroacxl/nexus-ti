'use strict';

import { maintenanceLogoJpegBase64 } from './maintenanceLogo.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function uid() {
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

function normCodigo(s) {
  if (s === null || s === undefined) return '';
  return String(s).trim().toUpperCase().replace(/\s+/g, '');
}

function chaveMes(ano, mes) {
  return ano + '-' + pad2(mes);
}

function parseMes(chave) {
  var p = String(chave || '').split('-');
  return { ano: parseInt(p[0], 10), mes: parseInt(p[1], 10) };
}

var MESES_NOME = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function nomeMes(chave) {
  var p = parseMes(chave);
  if (!p.ano || !p.mes || p.mes < 1 || p.mes > 12) return String(chave || '');
  var n = MESES_NOME[p.mes - 1];
  return n.charAt(0).toUpperCase() + n.slice(1) + ' de ' + p.ano;
}

function diasNoMes(ano, mes) {
  return new Date(ano, mes, 0).getDate();
}

function chaveMesDeData(d) {
  return chaveMes(d.getFullYear(), d.getMonth() + 1);
}

function partesDataRioBranco(data) {
  var parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Rio_Branco',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(data || new Date());
  var values = {};
  parts.forEach(function (part) {
    if (part.type !== 'literal') values[part.type] = part.value;
  });
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

function aplicarValidacaoAutomaticaMensal(database, data) {
  var parts = partesDataRioBranco(data || new Date());
  var currentMonth = chaveMes(parts.year, parts.month);
  var lastDay = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
  var dueMonths = Object.keys((database && database.contagens) || {}).filter(function (monthKey) {
    var count = database.contagens[monthKey];
    if (!count || count.validada) return false;
    return monthKey < currentMonth || (monthKey === currentMonth && parts.day === lastDay);
  });
  if (!dueMonths.length) return { database: database, validatedMonths: [] };

  var next = structuredClone(database);
  var validatedAt = (data || new Date()).toISOString();
  next.auditoria = Array.isArray(next.auditoria) ? next.auditoria : [];
  dueMonths.forEach(function (monthKey) {
    next.contagens[monthKey].validada = true;
    next.contagens[monthKey].validadaEm = validatedAt;
    next.contagens[monthKey].validadaAutomaticamente = true;
    next.auditoria.push({
      id: uid(),
      acao: 'CONTAGEM_VALIDADA_AUTOMATICAMENTE',
      mes: monthKey,
      dataHora: validatedAt,
    });
  });
  return { database: next, validatedMonths: dueMonths };
}

function mesAnteriorChave(chave) {
  var p = parseMes(chave);
  var d = new Date(p.ano, p.mes - 2, 1);
  return chaveMes(d.getFullYear(), d.getMonth() + 1);
}

function fmtDataHora(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return (
    pad2(d.getDate()) +
    '/' +
    pad2(d.getMonth() + 1) +
    '/' +
    d.getFullYear() +
    ' ' +
    pad2(d.getHours()) +
    ':' +
    pad2(d.getMinutes())
  );
}

function fmtData(iso) {
  if (!iso) return '';
  var value = String(iso).trim();
  var calendarDate = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (calendarDate) return calendarDate[3] + '/' + calendarDate[2] + '/' + calendarDate[1];
  var d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
}

function dataExtenso(isoData, cidade) {
  var d;
  if (!isoData) d = new Date();
  else {
    var p = String(isoData).split('-');
    d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }
  if (isNaN(d.getTime())) d = new Date();
  var txt = d.getDate() + ' de ' + MESES_NOME[d.getMonth()] + ' de ' + d.getFullYear();
  return (cidade ? cidade + ', ' : '') + txt;
}

function matchPadrao(padroes, codigo) {
  var cod = normCodigo(codigo);
  if (!cod) return null;
  var melhor = null;
  (padroes || []).forEach(function (p) {
    if (!p || p.habilitado === false) return;
    var pref = normCodigo(p.prefixo);
    if (!pref) return;
    if (cod.indexOf(pref) === 0) {
      if (!melhor || pref.length > normCodigo(melhor.prefixo).length) melhor = p;
    }
  });
  return melhor;
}

function chaveItem(item) {
  if (!item) return '';
  return normCodigo(item.serial) || normCodigo(item.patrimonio);
}

function mesReferencia(contagens, mesChaveAlvo) {
  if (!contagens) return null;
  var anterior = mesAnteriorChave(mesChaveAlvo);
  if (contagens[anterior] && (contagens[anterior].itens || []).length) return anterior;
  var candidatos = Object.keys(contagens)
    .filter(function (k) {
      return k < mesChaveAlvo && (contagens[k].itens || []).length > 0;
    })
    .sort();
  return candidatos.length ? candidatos[candidatos.length - 1] : null;
}

function compararMeses(itensRef, itensAtual) {
  var mapaAtual = {};
  (itensAtual || []).forEach(function (it) {
    var c = chaveItem(it);
    if (c) mapaAtual[c] = it;
  });
  var mapaRef = {};
  (itensRef || []).forEach(function (it) {
    var c = chaveItem(it);
    if (c) mapaRef[c] = it;
  });
  var faltantes = (itensRef || []).filter(function (it) {
    var c = chaveItem(it);
    return c && !mapaAtual[c];
  });
  var novos = (itensAtual || []).filter(function (it) {
    var c = chaveItem(it);
    return c && !mapaRef[c];
  });
  var recontados = (itensAtual || []).filter(function (it) {
    var c = chaveItem(it);
    return c && mapaRef[c];
  });
  return { faltantes: faltantes, novos: novos, recontados: recontados };
}

function agruparPorLocal(itens) {
  var mapa = {},
    ordem = [];
  (Array.isArray(itens) ? itens : []).forEach(function (it) {
    var loc = String((it && it.local) || '').trim();
    var chave = loc || 'SEM LOCAL';
    if (!mapa[chave]) {
      mapa[chave] = { local: chave, semLocal: !loc, itens: [] };
      ordem.push(chave);
    }
    mapa[chave].itens.push(it);
  });
  ordem.sort(function (a, b) {
    if (a === 'SEM LOCAL') return 1;
    if (b === 'SEM LOCAL') return -1;
    return a.localeCompare(b);
  });
  return ordem.map(function (k) {
    return mapa[k];
  });
}
function listarLocais(db) {
  var vistos = {},
    lista = [];
  function add(v) {
    var loc = String(v || '').trim();
    if (!loc) return;
    var chave = normTextoBusca(loc);
    if (!vistos[chave]) {
      vistos[chave] = true;
      lista.push(loc);
    }
  }
  (((db && db.config) || {}).locais || []).forEach(function (local) {
    add(local);
  });
  Object.keys((db && db.contagens) || {}).forEach(function (mes) {
    ((db.contagens[mes] || {}).itens || []).forEach(function (it) {
      add(it.local);
    });
  });
  ((db && db.padroes) || []).forEach(function (p) {
    add(p.local);
  });
  return lista.sort(function (a, b) {
    return a.localeCompare(b);
  });
}

function normalizarStatusEquipamento(value) {
  var normalized = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (normalized.indexOf('manuten') >= 0 || normalized === 'danificado') return 'Manutenção';
  if (normalized === 'locado' || normalized === 'ok' || normalized === 'emprestado')
    return 'Locado';
  return 'Disponível';
}

function criarItem(dados) {
  return {
    id: dados.id || uid(),
    tipo: dados.tipo || '',
    marca: dados.marca || '',
    modelo: dados.modelo || '',
    serial: dados.serial || '',
    patrimonio: dados.patrimonio || '',
    local: dados.local || '',
    responsavel: dados.responsavel || '',
    status: normalizarStatusEquipamento(dados.status),
    dataHora: dados.dataHora || new Date().toISOString(),
    origem: dados.origem || 'manual',
  };
}

function bancoVazio() {
  return {
    versao: 1,
    config: {
      orgao: '',
      setor: 'Equipe de TI',
      cidade: 'Rio Branco - AC',
      diaAlerta: 25,
      tipos: ['Desktop', 'Notebook', 'Monitor', 'Impressora', 'Nobreak'],
      statusLista: ['Manutenção', 'Locado', 'Disponível'],
      autoAddPadrao: true,
      tamPrefixo: 3,
      responsavelTI: '',
      responsaveisTI: [],
      som: true,
      ultimoMes: '',
      iniciado: false,
      localAtual: '',
    },
    padroes: [],
    contagens: {},
    termoSeq: {},
    manutencaoSeq: 1,
    manutencoes: [],
  };
}

function gerarDadosExemplo() {
  var db = bancoVazio();
  db.config.orgao = 'Secretaria Municipal de Tecnologia da Informação';
  db.config.setor = 'Equipe de TI';
  db.config.cidade = 'Rio Branco - AC';
  db.config.responsavelTI = 'Ana Souza';
  db.config.responsaveisTI = ['Ana Souza'];
  db.config.iniciado = true;

  db.padroes = [
    {
      id: uid(),
      prefixo: 'DPC',
      campo: 'Serial',
      tipo: 'Desktop',
      marca: 'Dell',
      modelo: 'OptiPlex 3080',
      local: '',
      habilitado: true,
    },
    {
      id: uid(),
      prefixo: 'DLU',
      campo: 'Serial',
      tipo: 'Monitor',
      marca: 'Dell',
      modelo: 'P2422H',
      local: '',
      habilitado: true,
    },
    {
      id: uid(),
      prefixo: 'HPJ',
      campo: 'Serial',
      tipo: 'Impressora',
      marca: 'HP',
      modelo: 'LaserJet Pro M404dn',
      local: '',
      habilitado: true,
    },
    {
      id: uid(),
      prefixo: 'SMN',
      campo: 'Serial',
      tipo: 'Nobreak',
      marca: 'SMS',
      modelo: '1200VA',
      local: '',
      habilitado: true,
    },
  ];

  var hoje = new Date();
  var mesAtual = chaveMesDeData(hoje);
  var mesAnt = mesAnteriorChave(mesAtual);
  var pA = parseMes(mesAnt),
    pC = parseMes(mesAtual);
  function dh(p, dia, hora, min) {
    return new Date(p.ano, p.mes - 1, dia, hora, min || 0).toISOString();
  }

  var base = [
    [
      'Desktop',
      'Dell',
      'OptiPlex 3080',
      'DPC1001',
      'PAT-001',
      'Secretaria',
      'Maria Santos',
      'Locado',
    ],
    [
      'Desktop',
      'Dell',
      'OptiPlex 3080',
      'DPC1002',
      'PAT-002',
      'Financeiro',
      'João Silva',
      'Locado',
    ],
    ['Desktop', 'Dell', 'OptiPlex 3080', 'DPC1003', 'PAT-003', 'Recepção', 'Ana Souza', 'Locado'],
    [
      'Desktop',
      'Dell',
      'OptiPlex 3080',
      'DPC1004',
      'PAT-004',
      'Recursos Humanos',
      'Carlos Lima',
      'Manutenção',
    ],
    ['Monitor', 'Dell', 'P2422H', 'DLU2001', 'PAT-005', 'Secretaria', 'Maria Santos', 'Locado'],
    ['Monitor', 'Dell', 'P2422H', 'DLU2002', 'PAT-006', 'Financeiro', 'João Silva', 'Locado'],
    [
      'Monitor',
      'Dell',
      'P2422H',
      'DLU2003',
      'PAT-007',
      'Laboratório de Informática',
      'Ana Souza',
      'Locado',
    ],
    [
      'Impressora',
      'HP',
      'LaserJet Pro M404dn',
      'HPJ3001',
      'PAT-008',
      'Secretaria',
      'Maria Santos',
      'Locado',
    ],
    [
      'Impressora',
      'HP',
      'LaserJet Pro M404dn',
      'HPJ3002',
      'PAT-009',
      'Contabilidade',
      'Fernanda Alves',
      'Locado',
    ],
    ['Nobreak', 'SMS', '1200VA', 'SMN4001', 'PAT-010', 'Secretaria', 'Maria Santos', 'Locado'],
    ['Nobreak', 'SMS', '1200VA', 'SMN4002', 'PAT-011', 'Financeiro', 'João Silva', 'Locado'],
    [
      'Desktop',
      'HP',
      'ProDesk 400 G7',
      'HPC5001',
      'PAT-012',
      'Laboratório de Informática',
      'Ana Souza',
      'Locado',
    ],
    ['Monitor', 'LG', '24MK430H', 'LGM6001', 'PAT-013', 'Recepção', 'Fernanda Alves', 'Locado'],
    [
      'Impressora',
      'Epson',
      'EcoTank L3250',
      'EPS7001',
      'PAT-014',
      'Recursos Humanos',
      'Carlos Lima',
      'Locado',
    ],
    [
      'Desktop',
      'Lenovo',
      'ThinkCentre M70q',
      'LNV8001',
      'PAT-015',
      'Contabilidade',
      'Fernanda Alves',
      'Locado',
    ],
    [
      'Nobreak',
      'APC',
      'Back-UPS 600VA',
      'APC9001',
      'PAT-016',
      'Laboratório de Informática',
      'Ana Souza',
      'Manutenção',
    ],
  ];
  var itensAnt = base.map(function (b, i) {
    return criarItem({
      tipo: b[0],
      marca: b[1],
      modelo: b[2],
      serial: b[3],
      patrimonio: b[4],
      local: b[5],
      responsavel: b[6],
      status: b[7],
      dataHora: dh(pA, 5 + (i % 10), 9, i * 3),
      origem: i % 3 === 0 ? 'escaneado' : 'manual',
    });
  });
  db.contagens[mesAnt] = {
    criadaEm: dh(pA, 3, 8, 0),
    validada: true,
    validadaEm: dh(pA, 27, 15, 30),
    itens: itensAnt,
  };

  var recontarIdx = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12, 13, 14];
  var itensAtual = recontarIdx.map(function (idx, i) {
    var b = base[idx];
    return criarItem({
      tipo: b[0],
      marca: b[1],
      modelo: b[2],
      serial: b[3],
      patrimonio: b[4],
      local: b[5],
      responsavel: b[6],
      status: b[7] === 'Manutenção' ? 'Locado' : b[7],
      dataHora: dh(pC, 4 + (i % 8), 10, i * 4),
      origem: 'escaneado',
    });
  });
  itensAtual.push(
    criarItem({
      tipo: 'Desktop',
      marca: 'Dell',
      modelo: 'OptiPlex 3080',
      serial: 'DPC1005',
      patrimonio: 'PAT-017',
      local: 'Secretaria',
      responsavel: 'Maria Santos',
      status: 'Locado',
      dataHora: dh(pC, 6, 11, 0),
      origem: 'escaneado',
    }),
  );
  itensAtual.push(
    criarItem({
      tipo: 'Impressora',
      marca: 'HP',
      modelo: 'LaserJet Pro M404dn',
      serial: 'HPJ3003',
      patrimonio: 'PAT-018',
      local: 'Financeiro',
      responsavel: 'João Silva',
      status: 'Locado',
      dataHora: dh(pC, 6, 11, 5),
      origem: 'escaneado',
    }),
  );
  itensAtual.push(
    criarItem({
      tipo: 'Desktop',
      marca: 'Positivo',
      modelo: 'Master N2001',
      serial: 'XYZ9001',
      patrimonio: 'PAT-019',
      local: 'Almoxarifado',
      responsavel: 'Ana Souza',
      status: 'Locado',
      dataHora: dh(pC, 7, 9, 20),
      origem: 'manual',
    }),
  );
  db.contagens[mesAtual] = {
    criadaEm: dh(pC, 2, 8, 0),
    validada: false,
    validadaEm: '',
    itens: itensAtual,
  };
  db.config.ultimoMes = mesAtual;
  return db;
}

var CRC_TABLE = null;
function crc32(u8) {
  if (!CRC_TABLE) {
    CRC_TABLE = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  var crc = 0xffffffff;
  for (var i = 0; i < u8.length; i++) crc = CRC_TABLE[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function strToU8(s) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
  var utf8 = unescape(encodeURIComponent(s));
  var u8 = new Uint8Array(utf8.length);
  for (var i = 0; i < utf8.length; i++) u8[i] = utf8.charCodeAt(i) & 0xff;
  return u8;
}

function zipStore(files) {
  var enc = function (s) {
    return strToU8(s);
  };
  var chunks = [],
    central = [],
    offset = 0;
  var agora = new Date();
  var dosTime =
    ((agora.getHours() << 11) | (agora.getMinutes() << 5) | Math.floor(agora.getSeconds() / 2)) &
    0xffff;
  var dosDate =
    (((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate()) &
    0xffff;
  function u16(v) {
    return [v & 0xff, (v >>> 8) & 0xff];
  }
  function u32(v) {
    return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  }
  files.forEach(function (f) {
    var name = enc(f.name),
      data = f.data,
      crc = crc32(data);
    var local = [].concat(
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(dosTime),
      u16(dosDate),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
    );
    var localU8 = new Uint8Array(local);
    chunks.push(localU8, name, data);
    var cen = [].concat(
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(dosTime),
      u16(dosDate),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
    );
    central.push(new Uint8Array(cen), name);
    offset += localU8.length + name.length + data.length;
  });
  var centralSize = 0;
  central.forEach(function (c) {
    centralSize += c.length;
  });
  var end = new Uint8Array(
    [].concat(
      u32(0x06054b50),
      u16(0),
      u16(0),
      u16(files.length),
      u16(files.length),
      u32(centralSize),
      u32(offset),
      u16(0),
    ),
  );
  var total = offset + centralSize + end.length;
  var out = new Uint8Array(total),
    pos = 0;
  chunks.concat(central, [end]).forEach(function (c) {
    out.set(c, pos);
    pos += c.length;
  });
  return out;
}

function xmlEsc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetra(n) {
  var s = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function sheetXml(rows, widths, numCols, opcoes) {
  var cols = widths
    .map(function (w, i) {
      return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
    })
    .join('');
  var body = rows
    .map(function (row, ri) {
      var cells = row
        .map(function (cell, ci) {
          var ref = colLetra(ci + 1) + (ri + 1);
          var style = ri === 0 ? 2 : 3;
          if (cell !== null && typeof cell === 'object' && 'v' in cell) {
            style = cell.s !== undefined ? cell.s : style;
            cell = cell.v;
          }
          if (typeof cell === 'number')
            return '<c r="' + ref + '" s="' + style + '"><v>' + cell + '</v></c>';
          return (
            '<c r="' +
            ref +
            '" s="' +
            style +
            '" t="inlineStr"><is><t xml:space="preserve">' +
            xmlEsc(cell) +
            '</t></is></c>'
          );
        })
        .join('');
      return '<row r="' + (ri + 1) + '">' + cells + '</row>';
    })
    .join('');
  var lastRef = colLetra(numCols) + rows.length;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection activeCell="A2" sqref="A2"/></sheetView></sheetViews>' +
    '<cols>' +
    cols +
    '</cols><sheetData>' +
    body +
    '</sheetData>' +
    (opcoes && opcoes.semAutoFiltro ? '' : '<autoFilter ref="A1:' + lastRef + '"/>') +
    '</worksheet>'
  );
}

function obterStylesXml() {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor rgb="FF1F4E79"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB6C4D4"/></left><right style="thin"><color rgb="FFB6C4D4"/></right><top style="thin"><color rgb="FFB6C4D4"/></top><bottom style="thin"><color rgb="FFB6C4D4"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
  );
}

function gerarXlsx(db, mesChave) {
  var cont = (db.contagens || {})[mesChave] || { itens: [] };
  var itens = cont.itens || [];
  var itensOrd = itens.slice().sort(function (a, b) {
    var la = (a.local || '').trim(),
      lb = (b.local || '').trim();
    if (!la && lb) return 1;
    if (la && !lb) return -1;
    return (
      la.localeCompare(lb) ||
      String(a.tipo || '').localeCompare(String(b.tipo || '')) ||
      String(a.marca || '').localeCompare(String(b.marca || '')) ||
      String(a.modelo || '').localeCompare(String(b.modelo || ''))
    );
  });
  var linhas = [
    [
      'Nº',
      'Data/Hora',
      'Tipo',
      'Marca',
      'Modelo',
      'Serial',
      'Patrimônio',
      'Local',
      'Responsável',
      'Status',
      'Origem',
    ],
  ];
  itensOrd.forEach(function (it, i) {
    linhas.push([
      i + 1,
      fmtDataHora(it.dataHora),
      it.tipo || '',
      it.marca || '',
      it.modelo || '',
      it.serial || '',
      it.patrimonio || '',
      it.local || '',
      it.responsavel || '',
      it.status || '',
      it.origem === 'escaneado' ? 'Escaneado' : it.origem === 'importado' ? 'Importado' : 'Manual',
    ]);
  });
  var ref = mesReferencia(db.contagens, mesChave);
  var resumo = [
    ['Relatório de contagem de ativos de TI'],
    ['Órgão', db.config.orgao || ''],
    ['Setor', db.config.setor || ''],
    ['Mês da contagem', nomeMes(mesChave) + ' (' + mesChave + ')'],
    [
      'Status',
      cont.validada ? 'VALIDADA em ' + fmtDataHora(cont.validadaEm) : 'Pendente de validação',
    ],
    ['Total de itens', itens.length],
    [],
    ['Quantidade por tipo'],
  ];
  var porTipo = {};
  itens.forEach(function (it) {
    porTipo[it.tipo || '—'] = (porTipo[it.tipo || '—'] || 0) + 1;
  });
  Object.keys(porTipo)
    .sort()
    .forEach(function (t) {
      resumo.push([t, porTipo[t]]);
    });
  resumo.push([], ['Quantidade por status']);
  var porStatus = {};
  itens.forEach(function (it) {
    porStatus[it.status || '—'] = (porStatus[it.status || '—'] || 0) + 1;
  });
  Object.keys(porStatus)
    .sort()
    .forEach(function (s) {
      resumo.push([s, porStatus[s]]);
    });
  var tiposResumo = ((db.config && db.config.tipos) || []).slice();
  itens.forEach(function (it) {
    if (it.tipo && tiposResumo.indexOf(it.tipo) === -1) tiposResumo.push(it.tipo);
  });
  resumo.push([], ['Quantidade por local (onde foi bipado)']);
  resumo.push(
    [
      { v: 'Local', s: 1 },
      { v: 'Total', s: 1 },
    ].concat(
      tiposResumo.map(function (t) {
        return { v: t, s: 1 };
      }),
    ),
  );
  agruparPorLocal(itens).forEach(function (g) {
    var linhaLoc = [g.local, g.itens.length];
    tiposResumo.forEach(function (t) {
      linhaLoc.push(
        g.itens.filter(function (it) {
          return it.tipo === t;
        }).length,
      );
    });
    resumo.push(linhaLoc);
  });
  if (ref) {
    var comp = compararMeses(db.contagens[ref].itens || [], itens);
    resumo.push([], ['Comparação com ' + nomeMes(ref) + ' (' + ref + ')']);
    resumo.push(['Recontados', comp.recontados.length]);
    resumo.push(['Novos neste mês', comp.novos.length]);
    resumo.push(['Faltantes (não recontados)', comp.faltantes.length]);
    if (comp.faltantes.length) {
      resumo.push(
        [],
        ['FALTANTES — Tipo', 'Marca', 'Modelo', 'Serial', 'Patrimônio', 'Local', 'Responsável'],
      );
      comp.faltantes.forEach(function (it) {
        resumo.push([
          it.tipo || '',
          it.marca || '',
          it.modelo || '',
          it.serial || '',
          it.patrimonio || '',
          it.local || '',
          it.responsavel || '',
        ]);
      });
    }
    if (comp.novos.length) {
      resumo.push(
        [],
        ['NOVOS — Tipo', 'Marca', 'Modelo', 'Serial', 'Patrimônio', 'Local', 'Responsável'],
      );
      comp.novos.forEach(function (it) {
        resumo.push([
          it.tipo || '',
          it.marca || '',
          it.modelo || '',
          it.serial || '',
          it.patrimonio || '',
          it.local || '',
          it.responsavel || '',
        ]);
      });
    }
  }
  var ct =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  var rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  var wb =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Contagem" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/></sheets></workbook>';
  var wbRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  var styles = obterStylesXml();
  return zipStore([
    { name: '[Content_Types].xml', data: strToU8(ct) },
    { name: '_rels/.rels', data: strToU8(rels) },
    { name: 'xl/workbook.xml', data: strToU8(wb) },
    { name: 'xl/_rels/workbook.xml.rels', data: strToU8(wbRels) },
    { name: 'xl/styles.xml', data: strToU8(styles) },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: strToU8(sheetXml(linhas, [6, 17, 13, 16, 22, 18, 15, 20, 20, 15, 12], 11)),
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      data: strToU8(sheetXml(resumo, [34, 18, 22, 18, 16, 20, 20], 7)),
    },
  ]);
}

function gerarXlsxLayoutSetores(db, mesChave) {
  var cont = (db.contagens || {})[mesChave] || { itens: [] };
  var itens = cont.itens || [];
  var preferidas = ['Desktop', 'Monitor', 'Nobreak', 'Impressora'];
  var tipos = preferidas.filter(function (t) {
    return (
      (db.config.tipos || []).indexOf(t) !== -1 ||
      itens.some(function (it) {
        return it.tipo === t;
      })
    );
  });
  (db.config.tipos || []).forEach(function (t) {
    if (tipos.indexOf(t) === -1) tipos.push(t);
  });
  itens.forEach(function (it) {
    if (it.tipo && tipos.indexOf(it.tipo) === -1) tipos.push(it.tipo);
  });
  if (!tipos.length) tipos = preferidas.slice();
  var porLocal = {};
  itens.forEach(function (it) {
    var loc = (it.local || '').trim() || 'SEM LOCAL';
    if (!porLocal[loc]) porLocal[loc] = [];
    porLocal[loc].push(it);
  });
  var locais = Object.keys(porLocal).sort(function (a, b) {
    if (a === 'SEM LOCAL') return 1;
    if (b === 'SEM LOCAL') return -1;
    return a.localeCompare(b);
  });
  if (!locais.length) locais = ['SEM LOCAL'];
  var blocosPorLinha = 3;
  var larguraBloco = tipos.length + 2;
  var numCols = blocosPorLinha * larguraBloco - 1;
  var larguras = [];
  for (var c = 0; c < numCols; c++) {
    var pos = c % larguraBloco;
    larguras.push(pos === 0 ? 9 : pos === larguraBloco - 1 ? 4 : 19);
  }
  function novaLinha() {
    var l = [];
    for (var i = 0; i < numCols; i++) l.push('');
    return l;
  }
  var linhas = [];
  for (var b = 0; b < locais.length; b += blocosPorLinha) {
    var banda = locais.slice(b, b + blocosPorLinha);
    var linhaTitulo = novaLinha(),
      linhaCab = novaLinha();
    var dadosBanda = banda.map(function (loc) {
      var mapa = {};
      tipos.forEach(function (t) {
        mapa[t] = (porLocal[loc] || [])
          .filter(function (it) {
            return it.tipo === t;
          })
          .map(function (it) {
            return it.serial || it.patrimonio || '';
          })
          .filter(Boolean);
      });
      return mapa;
    });
    var maxQtd = 0;
    dadosBanda.forEach(function (mapa) {
      tipos.forEach(function (t) {
        if (mapa[t].length > maxQtd) maxQtd = mapa[t].length;
      });
    });
    banda.forEach(function (loc, bi) {
      var base = bi * larguraBloco;
      linhaTitulo[base + 1] = { v: loc, s: 1 };
      tipos.forEach(function (t, ti) {
        linhaCab[base + 1 + ti] = { v: String(t).toUpperCase(), s: 2 };
      });
    });
    linhas.push(linhaTitulo, linhaCab);
    for (var k = 0; k < maxQtd; k++) {
      var linhaDado = novaLinha();
      banda.forEach(function (loc, bi) {
        var base = bi * larguraBloco;
        tipos.forEach(function (t, ti) {
          var cod = dadosBanda[bi][t][k] || '';
          linhaDado[base + 1 + ti] = { v: cod, s: 3 };
        });
      });
      linhas.push(linhaDado);
    }
    var linhaQtd = novaLinha();
    banda.forEach(function (loc, bi) {
      var base = bi * larguraBloco;
      linhaQtd[base] = { v: 'QTD', s: 1 };
      tipos.forEach(function (t, ti) {
        linhaQtd[base + 1 + ti] = { v: dadosBanda[bi][t].length, s: 1 };
      });
    });
    linhas.push(linhaQtd);
    linhas.push([]);
  }
  var ct =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  var rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  var wb =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Equipamentos" sheetId="1" r:id="rId1"/></sheets></workbook>';
  var wbRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  return zipStore([
    { name: '[Content_Types].xml', data: strToU8(ct) },
    { name: '_rels/.rels', data: strToU8(rels) },
    { name: 'xl/workbook.xml', data: strToU8(wb) },
    { name: 'xl/_rels/workbook.xml.rels', data: strToU8(wbRels) },
    { name: 'xl/styles.xml', data: strToU8(obterStylesXml()) },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: strToU8(sheetXml(linhas, larguras, numCols, { semAutoFiltro: true })),
    },
  ]);
}

var HELV_W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 191, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

function pdfSan(s) {
  s = String(s === null || s === undefined ? '' : s);
  s = s
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/…/g, '...')
    .replace(/✓/g, 'Locado')
    .replace(/✔/g, 'Locado')
    .replace(/➕/g, '+');
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c === 10 || c === 13) out += ' ';
    else if (c <= 0xff) out += s.charAt(i);
  }
  return out;
}

function pdfEsc(s) {
  return pdfSan(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function pdfLargura(s, size) {
  s = pdfSan(s);
  var w = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 32 && c <= 126) w += HELV_W[c - 32];
    else w += 556;
  }
  return (w * size) / 1000;
}

function pdfQuebrar(s, size, maxW) {
  s = pdfSan(s);
  var palavras = s.split(/\s+/).filter(function (p) {
    return p.length;
  });
  if (!palavras.length) return [''];
  var linhas = [],
    atual = '';
  palavras.forEach(function (p) {
    var teste = atual ? atual + ' ' + p : p;
    if (pdfLargura(teste, size) <= maxW || !atual) atual = teste;
    else {
      linhas.push(atual);
      atual = p;
    }
  });
  if (atual) linhas.push(atual);
  return linhas;
}

function formatarCpfDocumento(value) {
  var digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 11) return String(value || '');
  return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
}

function pdfTruncar(s, size, maxW) {
  s = pdfSan(s);
  if (pdfLargura(s, size) <= maxW) return s;
  while (s.length && pdfLargura(s + '...', size) > maxW) s = s.slice(0, -1);
  return s + '...';
}

function base64ParaLatin1(base64) {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var clean = String(base64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  var output = '';
  for (var i = 0; i < clean.length; i += 4) {
    var a = chars.indexOf(clean.charAt(i));
    var b = chars.indexOf(clean.charAt(i + 1));
    var c = clean.charAt(i + 2) === '=' ? -1 : chars.indexOf(clean.charAt(i + 2));
    var d = clean.charAt(i + 3) === '=' ? -1 : chars.indexOf(clean.charAt(i + 3));
    output += String.fromCharCode((a << 2) | (b >> 4));
    if (c >= 0) output += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (d >= 0) output += String.fromCharCode(((c & 3) << 6) | d);
  }
  return output;
}

function PdfPagina(w, h) {
  this.w = w;
  this.h = h;
  this.ops = [];
  this.images = {};
}
PdfPagina.prototype._y = function (yTop) {
  return this.h - yTop;
};
PdfPagina.prototype.texto = function (x, yTop, s, fonte, size, cor) {
  cor = cor || '0 0 0';
  this.ops.push(
    'BT /' +
      (fonte || 'F1') +
      ' ' +
      size +
      ' Tf ' +
      cor +
      ' rg 1 0 0 1 ' +
      x.toFixed(2) +
      ' ' +
      this._y(yTop + size).toFixed(2) +
      ' Tm (' +
      pdfEsc(s) +
      ') Tj ET',
  );
  return this;
};
PdfPagina.prototype.textoDir = function (xDir, yTop, s, fonte, size, cor) {
  var x = xDir - pdfLargura(s, size);
  return this.texto(x, yTop, s, fonte, size, cor);
};
PdfPagina.prototype.textoCentro = function (cx, yTop, s, fonte, size, cor) {
  var x = cx - pdfLargura(s, size) / 2;
  return this.texto(x, yTop, s, fonte, size, cor);
};
PdfPagina.prototype.rect = function (x, yTop, w, h, corFill, corStroke) {
  if (corFill)
    this.ops.push(
      corFill +
        ' rg ' +
        x.toFixed(2) +
        ' ' +
        this._y(yTop + h).toFixed(2) +
        ' ' +
        w.toFixed(2) +
        ' ' +
        h.toFixed(2) +
        ' re f',
    );
  if (corStroke)
    this.ops.push(
      corStroke +
        ' RG 0.7 w ' +
        x.toFixed(2) +
        ' ' +
        this._y(yTop + h).toFixed(2) +
        ' ' +
        w.toFixed(2) +
        ' ' +
        h.toFixed(2) +
        ' re S',
    );
  return this;
};
PdfPagina.prototype.imagemJpeg = function (
  name,
  base64,
  pixelWidth,
  pixelHeight,
  x,
  yTop,
  width,
  height,
) {
  this.images[name] = {
    data: base64ParaLatin1(base64),
    width: pixelWidth,
    height: pixelHeight,
  };
  this.ops.push(
    'q ' +
      width.toFixed(2) +
      ' 0 0 ' +
      height.toFixed(2) +
      ' ' +
      x.toFixed(2) +
      ' ' +
      this._y(yTop + height).toFixed(2) +
      ' cm /' +
      name +
      ' Do Q',
  );
  return this;
};
PdfPagina.prototype.linha = function (x1, yTop1, x2, yTop2, cor, largura) {
  this.ops.push(
    (cor || '0 0 0') +
      ' RG ' +
      (largura || 0.7) +
      ' w ' +
      x1.toFixed(2) +
      ' ' +
      this._y(yTop1).toFixed(2) +
      ' m ' +
      x2.toFixed(2) +
      ' ' +
      this._y(yTop2).toFixed(2) +
      ' l S',
  );
  return this;
};
PdfPagina.prototype.paragrafo = function (x, yTop, s, size, maxW, leading, fonte, cor) {
  var linhas = pdfQuebrar(s, size, maxW);
  var self = this;
  linhas.forEach(function (l, i) {
    self.texto(x, yTop + i * (leading || size * 1.45), l, fonte || 'F1', size, cor);
  });
  return yTop + linhas.length * (leading || size * 1.45);
};

function montarPdf(paginas) {
  var objetos = [];
  var streams = {};
  objetos[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  var kids = paginas
    .map(function (page, index) {
      return 5 + index * 2 + ' 0 R';
    })
    .join(' ');
  objetos[2] = '<< /Type /Pages /Kids [' + kids + '] /Count ' + paginas.length + ' >>';
  objetos[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objetos[4] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  var imageObjects = {};
  var nextObject = 5 + paginas.length * 2;
  paginas.forEach(function (page) {
    Object.keys(page.images || {}).forEach(function (name) {
      var image = page.images[name];
      var identity = name + '|' + image.width + '|' + image.height + '|' + image.data.length;
      if (!imageObjects[identity]) {
        imageObjects[identity] = { id: nextObject++, image: image };
      }
      image.objectId = imageObjects[identity].id;
    });
  });

  paginas.forEach(function (page, index) {
    var pageObject = 5 + index * 2;
    var contentObject = 6 + index * 2;
    var content = page.ops.join('\n');
    var xObjects = Object.keys(page.images || {})
      .map(function (name) {
        return '/' + name + ' ' + page.images[name].objectId + ' 0 R';
      })
      .join(' ');
    objetos[pageObject] =
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
      page.w +
      ' ' +
      page.h +
      '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' +
      (xObjects ? ' /XObject << ' + xObjects + ' >>' : '') +
      ' >> /Contents ' +
      contentObject +
      ' 0 R >>';
    streams[contentObject] = {
      dictionary: '<< /Length ' + content.length + ' >>',
      data: content,
    };
  });

  Object.keys(imageObjects).forEach(function (identity) {
    var entry = imageObjects[identity];
    var image = entry.image;
    streams[entry.id] = {
      dictionary:
        '<< /Type /XObject /Subtype /Image /Width ' +
        image.width +
        ' /Height ' +
        image.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        image.data.length +
        ' >>',
      data: image.data,
    };
  });

  var total = nextObject;
  var out = '%PDF-1.4\n';
  var offsets = [];
  for (var objectNumber = 1; objectNumber < total; objectNumber++) {
    offsets[objectNumber] = out.length;
    if (streams[objectNumber]) {
      out +=
        objectNumber +
        ' 0 obj\n' +
        streams[objectNumber].dictionary +
        '\nstream\n' +
        streams[objectNumber].data +
        '\nendstream\nendobj\n';
    } else {
      out += objectNumber + ' 0 obj\n' + objetos[objectNumber] + '\nendobj\n';
    }
  }
  var xrefPosition = out.length;
  out += 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (var index = 1; index < total; index++) {
    out += String(offsets[index]).padStart(10, '0') + ' 00000 n \n';
  }
  out += 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xrefPosition + '\n%%EOF';
  return out;
}

function pdfBytes(strLatin1) {
  var u8 = new Uint8Array(strLatin1.length);
  for (var i = 0; i < strLatin1.length; i++) u8[i] = strLatin1.charCodeAt(i) & 0xff;
  return u8;
}

function gerarPdfContagem(db, mesChave, localFiltro) {
  var cont = (db.contagens || {})[mesChave] || { itens: [] };
  var todos = cont.itens || [];
  var itens = todos;
  if (localFiltro) {
    itens = todos.filter(function (it) {
      var loc = (it.local || '').trim();
      return localFiltro === 'SEM LOCAL' ? !loc : loc === localFiltro;
    });
  }
  var grupos = agruparPorLocal(itens);
  var W = 842,
    H = 595,
    M = 36,
    UTIL = W - M * 2;
  var colunas = [
    {
      t: 'Nº',
      w: 28,
      get: function (it, i) {
        return String(i + 1);
      },
    },
    {
      t: 'Tipo',
      w: 76,
      get: function (it) {
        return it.tipo || '';
      },
    },
    {
      t: 'Marca',
      w: 86,
      get: function (it) {
        return it.marca || '';
      },
    },
    {
      t: 'Modelo',
      w: 126,
      get: function (it) {
        return it.modelo || '';
      },
    },
    {
      t: 'Serial',
      w: 112,
      get: function (it) {
        return it.serial || '';
      },
    },
    {
      t: 'Patrimônio',
      w: 95,
      get: function (it) {
        return it.patrimonio || '';
      },
    },
    {
      t: 'Responsável',
      w: 118,
      get: function (it) {
        return it.responsavel || '';
      },
    },
    {
      t: 'Status',
      w: 72,
      get: function (it) {
        return it.status || '';
      },
    },
    {
      t: 'Data',
      w: 57,
      get: function (it) {
        return fmtData(it.dataHora);
      },
    },
  ];
  var paginas = [];
  var pg = null,
    y = 0,
    grupoAtual = '';
  function cabecalhoTabela(p) {
    p.rect(M, y, UTIL, 17, '0.122 0.306 0.475', null);
    var x = M;
    colunas.forEach(function (c) {
      p.texto(x + 3, y + 3, c.t, 'F2', 7.5, '1 1 1');
      x += c.w;
    });
    y += 17;
  }
  function novaPagina(primeira) {
    pg = new PdfPagina(W, H);
    paginas.push(pg);
    y = M;
    if (primeira) {
      pg.textoCentro(
        W / 2,
        y,
        db.config.orgao || 'Contagem de Ativos de TI',
        'F2',
        14,
        '0.122 0.306 0.475',
      );
      y += 20;
      pg.textoCentro(
        W / 2,
        y,
        'Relatório de Contagem - ' +
          nomeMes(mesChave) +
          (localFiltro ? ' — Local: ' + localFiltro : ''),
        'F2',
        12,
        '0 0 0',
      );
      y += 17;
      var info =
        'Setor: ' +
        (db.config.setor || '-') +
        '   |   Total de itens: ' +
        itens.length +
        (localFiltro ? '' : '   |   Locais: ' + grupos.length) +
        '   |   Gerado em: ' +
        fmtDataHora(new Date().toISOString());
      pg.textoCentro(W / 2, y, info, 'F1', 8.5, '0.35 0.35 0.35');
      y += 14;
      if (cont.validada) {
        var txtVal = 'CONTAGEM VALIDADA em ' + fmtDataHora(cont.validadaEm);
        var larg = pdfLargura(txtVal, 9) + 16;
        pg.rect(W / 2 - larg / 2, y, larg, 15, null, '0.11 0.49 0.20');
        pg.textoCentro(W / 2, y + 3, txtVal, 'F2', 9, '0.11 0.49 0.20');
        y += 21;
      } else {
        pg.textoCentro(W / 2, y, 'Situação: PENDENTE DE VALIDAÇÃO', 'F2', 9, '0.78 0.35 0.0');
        y += 19;
      }
      y += 4;
    } else {
      pg.texto(
        M,
        y,
        'Relatório de Contagem - ' + nomeMes(mesChave) + ' (continuação)',
        'F2',
        10,
        '0.122 0.306 0.475',
      );
      y += 15;
      if (grupoAtual) {
        pg.texto(M, y, 'Local: ' + grupoAtual + ' (continuação)', 'F2', 8.5, '0.35 0.35 0.35');
        y += 13;
      }
    }
    cabecalhoTabela(pg);
  }
  function resumoTipos(lista) {
    var cont2 = {};
    lista.forEach(function (it) {
      var t = it.tipo || '—';
      cont2[t] = (cont2[t] || 0) + 1;
    });
    return Object.keys(cont2)
      .sort()
      .map(function (t) {
        return t + ': ' + cont2[t];
      })
      .join('  •  ');
  }
  novaPagina(true);
  var rowH = 15.5,
    numero = 0;
  if (!itens.length) {
    pg.texto(
      M + 4,
      y + 6,
      'Nenhum item contado neste mês' + (localFiltro ? ' neste local' : '') + '.',
      'F1',
      9,
      '0.4 0.4 0.4',
    );
    y += 24;
  }
  grupos.forEach(function (grupo) {
    if (y + 17 + 17 + rowH > H - M - 14) {
      grupoAtual = '';
      novaPagina(false);
    }
    grupoAtual = grupo.local;
    pg.rect(M, y, UTIL, 16, '0.85 0.91 0.96', '0.122 0.306 0.475');
    pg.texto(
      M + 5,
      y + 3.5,
      'LOCAL: ' + grupo.local + ' — ' + grupo.itens.length + ' item(ns) bipado(s) neste local',
      'F2',
      8.5,
      '0.07 0.23 0.38',
    );
    pg.textoDir(W - M - 5, y + 3.5, resumoTipos(grupo.itens), 'F1', 7, '0.07 0.23 0.38');
    y += 16;
    cabecalhoTabela(pg);
    grupo.itens.forEach(function (it) {
      if (y + rowH > H - M - 14) {
        novaPagina(false);
      }
      numero++;
      if (numero % 2 === 0) pg.rect(M, y, UTIL, rowH, '0.945 0.965 0.985', null);
      pg.rect(M, y, UTIL, rowH, null, '0.85 0.89 0.93');
      var x = M;
      colunas.forEach(function (c) {
        pg.linha(x, y, x, y + rowH, '0.85 0.89 0.93', 0.4);
        pg.texto(x + 3, y + 4, pdfTruncar(c.get(it, numero - 1), 7.5, c.w - 6), 'F1', 7.5, '0 0 0');
        x += c.w;
      });
      y += rowH;
    });
    if (y + 15 > H - M - 14) {
      novaPagina(false);
    }
    pg.texto(
      M + 2,
      y + 2,
      'Subtotal do local ' +
        grupo.local +
        ': ' +
        grupo.itens.length +
        ' item(ns) — ' +
        resumoTipos(grupo.itens),
      'F2',
      7.5,
      '0.122 0.306 0.475',
    );
    y += 19;
  });
  if (!localFiltro && grupos.length > 1 && itens.length) {
    if (y + 15 > H - M - 14) {
      grupoAtual = '';
      novaPagina(false);
    }
    pg.texto(
      M,
      y,
      'TOTAL GERAL: ' +
        itens.length +
        ' itens em ' +
        grupos.length +
        ' locais — ' +
        resumoTipos(itens),
      'F2',
      9,
      '0 0 0',
    );
    y += 16;
  }
  grupoAtual = '';

  var ref = !localFiltro ? mesReferencia(db.contagens, mesChave) : null;
  if (ref) {
    var comp = compararMeses(db.contagens[ref].itens || [], todos);
    y += 12;
    if (y > H - M - 60) {
      novaPagina(false);
    }
    pg.texto(
      M,
      y,
      'Comparação com ' +
        nomeMes(ref) +
        ':  recontados ' +
        comp.recontados.length +
        '  |  novos ' +
        comp.novos.length +
        '  |  faltantes ' +
        comp.faltantes.length,
      'F2',
      9.5,
      '0.122 0.306 0.475',
    );
    y += 16;
    if (comp.faltantes.length) {
      pg.texto(
        M,
        y,
        'FALTANTES (contados em ' + nomeMes(ref) + ' e não recontados):',
        'F2',
        8.5,
        '0.78 0.15 0.15',
      );
      y += 13;
      comp.faltantes.forEach(function (it) {
        if (y > H - M - 20) {
          novaPagina(false);
        }
        pg.texto(
          M + 6,
          y,
          '- ' +
            [
              it.tipo,
              it.marca,
              it.modelo,
              'Serial: ' + (it.serial || '-'),
              'Patrimônio: ' + (it.patrimonio || '-'),
              'Local anterior: ' + (it.local || '-'),
              'Resp.: ' + (it.responsavel || '-'),
            ].join('  |  '),
          'F1',
          7.5,
          '0 0 0',
        );
        y += 11;
      });
      y += 5;
    }
    if (comp.novos.length) {
      if (y > H - M - 30) {
        novaPagina(false);
      }
      pg.texto(M, y, 'NOVOS neste mês:', 'F2', 8.5, '0.11 0.49 0.20');
      y += 13;
      comp.novos.forEach(function (it) {
        if (y > H - M - 20) {
          novaPagina(false);
        }
        pg.texto(
          M + 6,
          y,
          '- ' +
            [
              it.tipo,
              it.marca,
              it.modelo,
              'Serial: ' + (it.serial || '-'),
              'Patrimônio: ' + (it.patrimonio || '-'),
              'Local: ' + (it.local || '-'),
            ].join('  |  '),
          'F1',
          7.5,
          '0 0 0',
        );
        y += 11;
      });
    }
  }
  var totalPag = paginas.length;
  paginas.forEach(function (p, i) {
    p.linha(M, H - M - 2, W - M, H - M - 2, '0.8 0.85 0.9', 0.5);
    p.texto(
      M,
      H - M + 2,
      (db.config.orgao || 'Contagem de Ativos de TI') +
        ' - ' +
        nomeMes(mesChave) +
        (localFiltro ? ' - ' + localFiltro : ''),
      'F1',
      7,
      '0.45 0.45 0.45',
    );
    p.textoDir(
      W - M,
      H - M + 2,
      'Página ' + (i + 1) + ' de ' + totalPag,
      'F1',
      7,
      '0.45 0.45 0.45',
    );
  });
  return montarPdf(paginas);
}

var CLAUSULAS_TERMO = [
  '1. O(a) responsável acima identificado(a) declara ter recebido, em perfeito estado de conservação e funcionamento (salvo observação expressa neste termo), os equipamentos listados neste documento, de propriedade do órgão indicado, para uso exclusivo em serviço.',
  '2. O(a) responsável obriga-se a zelar pelos equipamentos, utilizando-os adequadamente, não podendo cedê-los, emprestá-los ou transferi-los a terceiros sem autorização prévia e expressa do setor de Tecnologia da Informação.',
  '3. Em caso de dano, extravio, furto ou roubo, o(a) responsável deverá comunicar imediatamente o setor de Tecnologia da Informação e a chefia imediata, apresentando, quando cabível, boletim de ocorrência, e responderá pelos prejuízos apurados na forma da legislação aplicável.',
  '4. Os equipamentos deverão ser devolvidos ao setor de Tecnologia da Informação quando solicitados, por ocasião de desligamento, transferência, aposentadoria ou substituição, nas mesmas condições em que foram recebidos, ressalvado o desgaste natural pelo uso.',
  '5. O setor de Tecnologia da Informação poderá, a qualquer tempo, vistoriar os equipamentos e conferir sua localização e estado de conservação.',
];

function gerarPdfTermo(termo, config) {
  config = config || {};
  return gerarPdfSaidaManutencao(
    {
      titulo: 'TERMO DE RESPONSABILIDADE',
      tipoDocumento: 'responsabilidade',
      preencherCaneta: termo.preencherCaneta === true,
      numero: termo.numero || '',
      responsavel: termo.responsavel || '',
      responsavelTI: termo.responsavelTI || config.responsavelTI || '',
      cpf: termo.cpf || '',
      cargo: termo.cargo || '',
      orgao: config.orgao || 'PREFEITURA MUNICIPAL DE RIO BRANCO',
      secretaria: config.setor || '',
      divisao: config.divisao || 'DIVISÃO DE SUPORTE E TECNOLOGIA DA INFORMAÇÃO',
      endereco: config.endereco || '',
      telefone: config.telefone || '',
      dataSaida: termo.dataISO || '',
      dataDevolucao: '',
      setorUnidade: termo.lotacao || '',
      observacoes: termo.observacoes || '',
      cidade: termo.cidade || config.cidade || 'Rio Branco - AC',
      responsavelDevolucao: termo.responsavel || '',
      itens: (termo.itens || []).map(function (item) {
        return {
          tipo: item.tipo || '',
          marca: item.marca || '',
          modelo: item.modelo || '',
          codigo: item.serial || item.patrimonio || '',
          local: item.local || termo.lotacao || '',
        };
      }),
    },
    config,
  );
}

function gerarPdfSolicitacaoManutencao(solicitacao, config) {
  config = config || {};
  var W = 595,
    H = 842,
    M = 56,
    UTIL = W - M * 2;
  var paginas = [];
  var pg = new PdfPagina(W, H);
  paginas.push(pg);
  var y = M;

  pg.textoCentro(W / 2, y, config.orgao || 'Órgão Público', 'F2', 13, '0 0 0');
  y += 18;
  pg.textoCentro(
    W / 2,
    y,
    config.setor || 'Setor de Tecnologia da Informação',
    'F1',
    10,
    '0.3 0.3 0.3',
  );
  y += 27;
  pg.textoCentro(W / 2, y, 'SOLICITAÇÃO DE MANUTENÇÃO', 'F2', 14, '0 0 0');
  y += 17;
  pg.textoCentro(
    W / 2,
    y,
    'Encaminhamento de equipamentos para diagnóstico e reparo',
    'F1',
    9.5,
    '0.3 0.3 0.3',
  );
  y += 17;
  pg.textoDir(W - M, y, 'Solicitação nº ' + (solicitacao.numero || ''), 'F2', 9, '0 0 0');
  y += 14;
  pg.linha(M, y, W - M, y, '0 0 0', 0.8);
  y += 16;

  var identification =
    'Solicitante: ' +
    (solicitacao.responsavel || 'Não informado') +
    '  |  Cargo: ' +
    (solicitacao.cargo || 'Coordenador') +
    '  |  Lotação: ' +
    (solicitacao.lotacao || 'Não informada');
  y = pg.paragrafo(M, y, identification, 9.5, UTIL, 14) + 8;
  y =
    pg.paragrafo(
      M,
      y,
      'Descrição da solicitação: ' +
        (solicitacao.motivoManutencao || 'Diagnóstico e manutenção dos equipamentos relacionados.'),
      9.5,
      UTIL,
      14,
    ) + 14;

  var cols = [
    {
      t: 'Tipo',
      w: 65,
      get: function (item) {
        return item.tipo || '';
      },
    },
    {
      t: 'Marca / Modelo',
      w: 145,
      get: function (item) {
        return ((item.marca || '') + ' ' + (item.modelo || '')).trim();
      },
    },
    {
      t: 'Código',
      w: 95,
      get: function (item) {
        return item.serial || item.patrimonio || '';
      },
    },
    {
      t: 'Local',
      w: 95,
      get: function (item) {
        return item.local || '';
      },
    },
    {
      t: 'Status',
      w: 83,
      get: function (item) {
        return item.status || 'Manutenção';
      },
    },
  ];
  function header(page) {
    page.rect(M, y, UTIL, 17, '0.15 0.15 0.15', null);
    var x = M;
    cols.forEach(function (column) {
      page.texto(x + 3, y + 4, column.t, 'F2', 7.5, '1 1 1');
      x += column.w;
    });
    y += 17;
  }
  header(pg);
  (solicitacao.itens || []).forEach(function (item, index) {
    if (y + 16 > H - M - 110) {
      pg = new PdfPagina(W, H);
      paginas.push(pg);
      y = M;
      header(pg);
    }
    if (index % 2 === 1) pg.rect(M, y, UTIL, 15, '0.95 0.95 0.95', null);
    pg.rect(M, y, UTIL, 15, null, '0.78 0.78 0.78');
    var x = M;
    cols.forEach(function (column) {
      pg.texto(x + 3, y + 4, pdfTruncar(column.get(item), 7.5, column.w - 6), 'F1', 7.5, '0 0 0');
      x += column.w;
    });
    y += 15;
  });

  y += 28;
  if (y > H - M - 100) {
    pg = new PdfPagina(W, H);
    paginas.push(pg);
    y = M + 25;
  }
  pg.texto(
    M,
    y,
    dataExtenso(solicitacao.dataISO, solicitacao.cidade || config.cidade || ''),
    'F1',
    10,
    '0 0 0',
  );
  y += 55;
  var gap = 24,
    signatureWidth = (UTIL - gap) / 2;
  pg.linha(M, y, M + signatureWidth, y, '0 0 0', 0.7);
  pg.textoCentro(M + signatureWidth / 2, y + 6, solicitacao.responsavel || '', 'F2', 8.5, '0 0 0');
  pg.textoCentro(
    M + signatureWidth / 2,
    y + 18,
    'Coordenador solicitante',
    'F1',
    7.5,
    '0.35 0.35 0.35',
  );
  pg.linha(M + signatureWidth + gap, y, W - M, y, '0 0 0', 0.7);
  pg.textoCentro(
    M + signatureWidth + gap + signatureWidth / 2,
    y + 6,
    solicitacao.responsavelTI || config.responsavelTI || '',
    'F2',
    8.5,
    '0 0 0',
  );
  pg.textoCentro(
    M + signatureWidth + gap + signatureWidth / 2,
    y + 18,
    'Responsável de TI',
    'F1',
    7.5,
    '0.35 0.35 0.35',
  );

  var total = paginas.length;
  paginas.forEach(function (page, index) {
    page.textoCentro(
      W / 2,
      H - M + 14,
      'Solicitação de Manutenção nº ' +
        (solicitacao.numero || '') +
        ' - Página ' +
        (index + 1) +
        ' de ' +
        total,
      'F1',
      7,
      '0.45 0.45 0.45',
    );
  });
  return montarPdf(paginas);
}

function gerarPdfSaidaManutencao(documento, config) {
  config = config || {};
  var W = 595,
    H = 842,
    M = 52,
    UTIL = W - M * 2;
  var paginas = [];
  var pg = new PdfPagina(W, H);
  paginas.push(pg);
  var y = 14;
  function documentHeader(page, continuation) {
    y = 14;
    page.imagemJpeg('MunicipalLogo', maintenanceLogoJpegBase64, 89, 142, W / 2 - 16, y, 32, 51);
    y = 72;
    page.textoCentro(
      W / 2,
      y,
      documento.orgao || config.orgao || 'PREFEITURA MUNICIPAL DE RIO BRANCO',
      'F2',
      12,
      '0 0 0',
    );
    y += 17;
    page.textoCentro(W / 2, y, documento.secretaria || config.setor || '', 'F2', 10, '0 0 0');
    y += 15;
    page.textoCentro(
      W / 2,
      y,
      documento.divisao || 'DIVISÃO DE SUPORTE E TECNOLOGIA DA INFORMAÇÃO',
      'F2',
      9,
      '0 0 0',
    );
    y += 18;
    page.textoCentro(
      W / 2,
      y,
      documento.titulo || 'TERMO DE RESPONSABILIDADE DE SAÍDA PARA MANUTENÇÃO',
      'F2',
      12,
      '0 0 0',
    );
    y += 18;
    page.textoDir(
      W - M,
      y,
      'Documento nº ' + (documento.numero || '') + (continuation ? ' — continuação' : ''),
      'F2',
      8,
      '0 0 0',
    );
    y += 14;
    page.linha(M, y, W - M, y, '0 0 0', 0.8);
    y += 13;
  }
  documentHeader(pg, false);

  if (documento.tipoDocumento === 'responsabilidade') {
    pg.texto(M, y, 'IDENTIFICAÇÃO DO RESPONSÁVEL', 'F2', 9.5, '0 0 0');
    y += 18;
    var identificationSecondColumn = M + 292;
    var handwritten = documento.preencherCaneta === true;
    var responsibleName = handwritten
      ? 'Nome: __________________________________________'
      : 'Nome: ' + (documento.responsavel || 'Não informado');
    var responsibleCpf = handwritten
      ? 'CPF: ____________________'
      : 'CPF: ' + (formatarCpfDocumento(documento.cpf) || 'Não informado');
    var responsibleRole = handwritten
      ? 'Cargo: _________________________________________'
      : 'Cargo: ' + (documento.cargo || 'Não informado');
    var responsibleLocation = handwritten
      ? 'Lotação: ______________________________'
      : 'Lotação: ' + (documento.setorUnidade || 'Não informada');
    pg.texto(M, y, pdfTruncar(responsibleName, 8.5, 270), 'F1', 8.5, '0 0 0');
    pg.texto(identificationSecondColumn, y, responsibleCpf, 'F1', 8.5, '0 0 0');
    y += 16;
    pg.texto(M, y, pdfTruncar(responsibleRole, 8.5, 270), 'F1', 8.5, '0 0 0');
    pg.texto(
      identificationSecondColumn,
      y,
      pdfTruncar(responsibleLocation, 8.5, 195),
      'F1',
      8.5,
      '0 0 0',
    );
    y += 22;
  } else {
    pg.texto(M, y, 'IDENTIFICAÇÃO DO TÉCNICO(A)', 'F2', 9.5, '0 0 0');
    y += 18;
    var tecnico =
      'Nome: ____________________________________    CPF: __________________    Empresa: __________________';
    y = pg.paragrafo(M, y, tecnico, 8.5, UTIL, 12) + 4;
    y = pg.paragrafo(M, y, 'Contato: ________________________________', 8.5, UTIL, 12) + 10;
  }

  var declaration =
    'Declaro, para fins de responsabilidade, que recebi nesta data os equipamentos abaixo relacionados nas condições de liberação, ficando ciente de que:';
  y = pg.paragrafo(M, y, declaration, 9.5, UTIL, 14) + 7;
  y =
    pg.paragrafo(
      M,
      y,
      '1. Em caso de dano, inutilização ou extravio do equipamento, deverei comunicar imediatamente ao setor competente;',
      9,
      UTIL,
      13,
    ) + 5;
  y =
    pg.paragrafo(
      M,
      y,
      '2. Enquanto os equipamentos estiverem em minha posse, estarei sujeito a inspeções sem prévio aviso.',
      9,
      UTIL,
      13,
    ) + 14;

  pg.texto(M, y, 'DESCRIÇÃO DOS EQUIPAMENTOS', 'F2', 9.5, '0 0 0');
  y += 15;
  var cols = [
    {
      t: 'Tipo',
      w: 110,
      get: function (item) {
        return item.tipo || '';
      },
    },
    {
      t: 'Marca',
      w: 110,
      get: function (item) {
        return item.marca || '';
      },
    },
    {
      t: 'TAG / N/S',
      w: 130,
      get: function (item) {
        return item.codigo || item.serial || item.patrimonio || '';
      },
    },
    {
      t: 'Setor / Unidade',
      w: 141,
      get: function (item) {
        return item.local || documento.setorUnidade || '';
      },
    },
  ];
  function tableHeader(page) {
    page.rect(M, y, UTIL, 17, '0.15 0.15 0.15', null);
    var x = M;
    cols.forEach(function (column) {
      page.texto(x + 3, y + 4, column.t, 'F2', 7.3, '1 1 1');
      x += column.w;
    });
    y += 17;
  }
  tableHeader(pg);
  var maintenanceItems = documento.itens || [];
  maintenanceItems.forEach(function (item, index) {
    var finalItemReserve = index === maintenanceItems.length - 1 ? 170 : 18;
    if (y + 13 > H - M - finalItemReserve) {
      pg = new PdfPagina(W, H);
      paginas.push(pg);
      documentHeader(pg, true);
      tableHeader(pg);
    }
    if (index % 2 === 1) pg.rect(M, y, UTIL, 12, '0.95 0.95 0.95', null);
    pg.rect(M, y, UTIL, 12, null, '0.76 0.76 0.76');
    var x = M;
    cols.forEach(function (column) {
      pg.texto(x + 3, y + 2.8, pdfTruncar(column.get(item), 6.7, column.w - 6), 'F1', 6.7, '0 0 0');
      x += column.w;
    });
    y += 12;
  });
  y += 15;

  pg.texto(M, y, 'Data da saída: ' + fmtData(documento.dataSaida), 'F1', 9, '0 0 0');
  pg.textoDir(
    W - M,
    y,
    'Data prevista para devolução: ' +
      (documento.dataDevolucao ? fmtData(documento.dataDevolucao) : '___/___/______'),
    'F1',
    9,
    '0 0 0',
  );
  y += 19;
  y =
    pg.paragrafo(
      M,
      y,
      documento.tipoDocumento === 'responsabilidade' && documento.preencherCaneta
        ? 'Setor/Unidade: __________________________________________'
        : 'Setor/Unidade: ' + (documento.setorUnidade || 'Não informado'),
      9,
      UTIL,
      13,
    ) + 6;
  y =
    pg.paragrafo(
      M,
      y,
      'Observações: ' + (documento.observacoes || 'Sem observações.'),
      9,
      UTIL,
      13,
    ) + 13;
  if (y > H - M - 115) {
    pg = new PdfPagina(W, H);
    paginas.push(pg);
    documentHeader(pg, true);
  }
  pg.texto(
    M,
    y,
    dataExtenso(documento.dataSaida, documento.cidade || config.cidade || ''),
    'F1',
    9.5,
    '0 0 0',
  );
  y += 52;
  // Em documentos curtos, mantenha as assinaturas próximas ao rodapé.
  // Se o conteúdo for longo, o fluxo/paginação acima continua prevalecendo.
  y = Math.max(y, H - 145);
  var gap = 28,
    width = (UTIL - gap) / 2;
  pg.linha(M, y, M + width, y, '0 0 0', 0.7);
  pg.textoCentro(
    M + width / 2,
    y + 6,
    documento.tipoDocumento === 'responsabilidade' && !documento.preencherCaneta
      ? documento.responsavelTI || ''
      : '',
    'F2',
    8,
    '0 0 0',
  );
  pg.textoCentro(
    M + width / 2,
    y + 18,
    documento.tipoDocumento === 'responsabilidade'
      ? 'Assinatura do responsável de TI'
      : 'Assinatura do técnico de retirada para manutenção',
    'F1',
    7,
    '0.3 0.3 0.3',
  );
  pg.linha(M + width + gap, y, W - M, y, '0 0 0', 0.7);
  pg.textoCentro(
    M + width + gap + width / 2,
    y + 6,
    documento.preencherCaneta ? '' : documento.responsavelDevolucao || '',
    'F2',
    8,
    '0 0 0',
  );
  pg.textoCentro(
    M + width + gap + width / 2,
    y + 18,
    documento.tipoDocumento === 'responsabilidade' && documento.preencherCaneta
      ? 'Responsável pela guarda/manuseio'
      : 'Assinatura do responsável',
    'F1',
    7,
    '0.3 0.3 0.3',
  );

  var totalPages = paginas.length;
  paginas.forEach(function (page, index) {
    page.linha(M, H - 57, W - M, H - 57, '0.72 0.72 0.72', 0.6);
    page.textoCentro(
      W / 2,
      H - 52,
      pdfTruncar(
        documento.orgao || config.orgao || 'PREFEITURA MUNICIPAL DE RIO BRANCO',
        6.5,
        UTIL,
      ),
      'F2',
      6.5,
      '0.3 0.3 0.3',
    );
    page.textoCentro(
      W / 2,
      H - 42,
      pdfTruncar(documento.secretaria || config.setor || '', 6.3, UTIL),
      'F1',
      6.3,
      '0.35 0.35 0.35',
    );
    page.textoCentro(
      W / 2,
      H - 32,
      pdfTruncar(documento.divisao || 'DIVISÃO DE SUPORTE E TECNOLOGIA DA INFORMAÇÃO', 6.3, UTIL),
      'F1',
      6.3,
      '0.35 0.35 0.35',
    );
    page.textoCentro(
      W / 2,
      H - 20,
      'Documento nº ' + (documento.numero || '') + ' - Página ' + (index + 1) + ' de ' + totalPages,
      'F1',
      7,
      '0.45 0.45 0.45',
    );
  });
  return montarPdf(paginas);
}

function sugerirPadroes(db) {
  var grupos = {};
  Object.keys(db.contagens || {}).forEach(function (mes) {
    (db.contagens[mes].itens || []).forEach(function (it) {
      ['Serial', 'Patrimônio'].forEach(function (campo) {
        var cod = normCodigo(campo === 'Serial' ? it.serial : it.patrimonio);
        if (!cod || cod.length < 3) return;
        if (!it.tipo && !it.marca) return;
        var chave = [it.tipo || '', it.marca || '', it.modelo || '', campo].join('|');
        if (!grupos[chave])
          grupos[chave] = {
            tipo: it.tipo || '',
            marca: it.marca || '',
            modelo: it.modelo || '',
            campo: campo,
            codigos: {},
          };
        grupos[chave].codigos[cod] = true;
      });
    });
  });
  var existentes = {};
  (db.padroes || []).forEach(function (p) {
    existentes[normCodigo(p.prefixo) + '|' + p.campo] = true;
  });
  var sugestoes = [];
  Object.keys(grupos).forEach(function (chave) {
    var g = grupos[chave];
    var cods = Object.keys(g.codigos);
    if (cods.length < 2) return;
    var pref = cods[0];
    for (var i = 1; i < cods.length; i++) {
      var j = 0;
      while (j < pref.length && j < cods[i].length && pref.charAt(j) === cods[i].charAt(j)) j++;
      pref = pref.slice(0, j);
    }
    pref = pref.replace(/[-_.\/]+$/, '');
    if (pref.length < 2) return;
    var chavePref = pref + '|' + g.campo;
    if (existentes[chavePref]) return;
    existentes[chavePref] = true;
    var jaCobre = (db.padroes || []).some(function (p) {
      return p.campo === g.campo && pref.indexOf(normCodigo(p.prefixo)) === 0;
    });
    sugestoes.push({
      prefixo: pref,
      campo: g.campo,
      tipo: g.tipo,
      marca: g.marca,
      modelo: g.modelo,
      qtd: cods.length,
      jaCobre: jaCobre,
    });
  });
  return sugestoes.sort(function (a, b) {
    return b.qtd - a.qtd;
  });
}

function tirarAcentos(s) {
  s = String(s === null || s === undefined ? '' : s);
  if (typeof s.normalize === 'function') {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return s;
}
function normTextoBusca(s) {
  return tirarAcentos(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function strDeU8(u8) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(u8);
  var s = '';
  for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  try {
    return decodeURIComponent(escape(s));
  } catch (e) {
    return s;
  }
}

function inflateRaw(dados) {
  var posByte = 0,
    posBit = 0;
  function bit() {
    if (posByte >= dados.length) throw new Error('Fim inesperado dos dados compactados.');
    var b = (dados[posByte] >> posBit) & 1;
    posBit++;
    if (posBit === 8) {
      posBit = 0;
      posByte++;
    }
    return b;
  }
  function bits(n) {
    var v = 0;
    for (var i = 0; i < n; i++) v |= bit() << i;
    return v;
  }
  function criarHuffman(comps) {
    var max = 0,
      i;
    for (i = 0; i < comps.length; i++) if (comps[i] > max) max = comps[i];
    var conta = new Array(max + 1).fill(0);
    for (i = 0; i < comps.length; i++) if (comps[i]) conta[comps[i]]++;
    var prox = new Array(max + 1).fill(0),
      codigo = 0;
    for (var b = 1; b <= max; b++) {
      codigo = (codigo + conta[b - 1]) << 1;
      prox[b] = codigo;
    }
    var mapa = {};
    for (i = 0; i < comps.length; i++) {
      if (comps[i]) {
        mapa[comps[i] + ':' + prox[comps[i]]++] = i;
      }
    }
    return { mapa: mapa, max: max };
  }
  function decodificar(h) {
    var codigo = 0;
    for (var len = 1; len <= h.max; len++) {
      codigo = (codigo << 1) | bit();
      var chave = len + ':' + codigo;
      if (chave in h.mapa) return h.mapa[chave];
    }
    throw new Error('Código Huffman inválido.');
  }
  var LEN_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
    163, 195, 227, 258,
  ];
  var LEN_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
  ];
  var DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
    3073, 4097, 6145, 8193, 12289, 16385, 24577,
  ];
  var DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
    13,
  ];
  var saida = [];
  var fim = false;
  while (!fim) {
    fim = bits(1) === 1;
    var tipo = bits(2);
    if (tipo === 0) {
      if (posBit !== 0) {
        posBit = 0;
        posByte++;
      }
      if (posByte + 4 > dados.length) throw new Error('Bloco inválido.');
      var tam = dados[posByte] | (dados[posByte + 1] << 8);
      posByte += 4;
      for (var j = 0; j < tam; j++) saida.push(dados[posByte++]);
    } else {
      var hLit, hDist, i2;
      if (tipo === 1) {
        var cl = [];
        for (i2 = 0; i2 < 288; i2++) cl.push(i2 < 144 ? 8 : i2 < 256 ? 9 : i2 < 280 ? 7 : 8);
        hLit = criarHuffman(cl);
        hDist = criarHuffman(new Array(32).fill(5));
      } else if (tipo === 2) {
        var hlit = bits(5) + 257,
          hdist = bits(5) + 1,
          hclen = bits(4) + 4;
        var ordem = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
        var cl2 = new Array(19).fill(0);
        for (i2 = 0; i2 < hclen; i2++) cl2[ordem[i2]] = bits(3);
        var hCL = criarHuffman(cl2);
        var todos = [];
        while (todos.length < hlit + hdist) {
          var s = decodificar(hCL);
          if (s < 16) todos.push(s);
          else if (s === 16) {
            var anterior = todos[todos.length - 1],
              rep1 = 3 + bits(2);
            for (var r1 = 0; r1 < rep1; r1++) todos.push(anterior);
          } else if (s === 17) {
            var rep2 = 3 + bits(3);
            for (var r2 = 0; r2 < rep2; r2++) todos.push(0);
          } else {
            var rep3 = 11 + bits(7);
            for (var r3 = 0; r3 < rep3; r3++) todos.push(0);
          }
        }
        hLit = criarHuffman(todos.slice(0, hlit));
        hDist = criarHuffman(todos.slice(hlit));
      } else throw new Error('Tipo de bloco inválido.');
      while (true) {
        var sim = decodificar(hLit);
        if (sim < 256) saida.push(sim);
        else if (sim === 256) break;
        else {
          var li = sim - 257;
          var comprimento = LEN_BASE[li] + bits(LEN_EXTRA[li]);
          var ds = decodificar(hDist);
          var distancia = DIST_BASE[ds] + bits(DIST_EXTRA[ds]);
          var inicio = saida.length - distancia;
          if (inicio < 0) throw new Error('Distância inválida.');
          for (var k = 0; k < comprimento; k++) saida.push(saida[inicio + k]);
        }
      }
    }
  }
  return new Uint8Array(saida);
}

function lerZipEntradas(u8) {
  var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  var fimCD = -1;
  var inicioBusca = Math.max(0, u8.length - 65558);
  for (var i = u8.length - 22; i >= inicioBusca; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      fimCD = i;
      break;
    }
  }
  if (fimCD < 0) throw new Error('Arquivo inválido: não é um .xlsx (ZIP) válido.');
  var total = dv.getUint16(fimCD + 10, true);
  var pos = dv.getUint32(fimCD + 16, true);
  var entradas = {};
  for (var e = 0; e < total; e++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    var metodo = dv.getUint16(pos + 10, true);
    var tamComp = dv.getUint32(pos + 20, true);
    var tamNome = dv.getUint16(pos + 28, true);
    var tamExtra = dv.getUint16(pos + 30, true);
    var tamComent = dv.getUint16(pos + 32, true);
    var offLocal = dv.getUint32(pos + 42, true);
    var nome = strDeU8(u8.subarray(pos + 46, pos + 46 + tamNome))
      .replace(/\\/g, '/')
      .replace(/^\.\//, '');
    var tamNomeL = dv.getUint16(offLocal + 26, true);
    var tamExtraL = dv.getUint16(offLocal + 28, true);
    var iniDados = offLocal + 30 + tamNomeL + tamExtraL;
    var comp = u8.subarray(iniDados, iniDados + tamComp);
    if (metodo === 0) entradas[nome] = new Uint8Array(comp);
    else if (metodo === 8) entradas[nome] = inflateRaw(comp);
    pos += 46 + tamNome + tamExtra + tamComent;
  }
  return entradas;
}

function xmlDesescapar(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, function (m, n) {
      return String.fromCharCode(parseInt(n, 10));
    })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, n) {
      return String.fromCharCode(parseInt(n, 16));
    })
    .replace(/&amp;/g, '&');
}
function textosT(trechoXml) {
  var partes = [];
  var re = /<t[^>]*>([\s\S]*?)<\/t>/g,
    m;
  while ((m = re.exec(trechoXml)) !== null) partes.push(xmlDesescapar(m[1]));
  return partes.join('');
}
function attrXml(attrs, nome) {
  var m = new RegExp('(?:^|\\s)' + nome.replace(':', '\\:') + '="([^"]*)"').exec(attrs);
  return m ? xmlDesescapar(m[1]) : '';
}

function lerXlsx(u8) {
  var entradas = lerZipEntradas(u8);
  function textoDe(nome) {
    return entradas[nome] ? strDeU8(entradas[nome]) : '';
  }
  var compartilhados = [];
  var xmlSS = textoDe('xl/sharedStrings.xml');
  if (xmlSS) {
    var reSi = /<si>([\s\S]*?)<\/si>/g,
      mSi;
    while ((mSi = reSi.exec(xmlSS)) !== null) compartilhados.push(textosT(mSi[1]));
  }
  var rels = {};
  var xmlRels = textoDe('xl/_rels/workbook.xml.rels');
  var reRel = /<Relationship\b([^>]*)\/>/g,
    mRel;
  while ((mRel = reRel.exec(xmlRels)) !== null) {
    var idRel = attrXml(mRel[1], 'Id'),
      alvo = attrXml(mRel[1], 'Target');
    if (idRel) rels[idRel] = alvo;
  }
  var abasInfo = [];
  var xmlWb = textoDe('xl/workbook.xml');
  var reSheet = /<sheet\b([^>]*)\/?>/g,
    mSheet;
  while ((mSheet = reSheet.exec(xmlWb)) !== null) {
    abasInfo.push({
      nome: attrXml(mSheet[1], 'name') || 'Aba ' + (abasInfo.length + 1),
      rid: attrXml(mSheet[1], 'r:id'),
    });
  }
  if (!abasInfo.length) abasInfo.push({ nome: 'Planilha', rid: '' });
  var abas = abasInfo.map(function (info, idx) {
    var caminho = rels[info.rid] || 'worksheets/sheet' + (idx + 1) + '.xml';
    caminho = caminho.replace(/^\//, '');
    if (caminho.indexOf('xl/') !== 0) caminho = 'xl/' + caminho;
    var xml = textoDe(caminho);
    var linhas = [];
    var reRow = /<row[^>]*>([\s\S]*?)<\/row>/g,
      mRow;
    while ((mRow = reRow.exec(xml)) !== null) {
      var linha = [];
      var reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
        mC;
      while ((mC = reC.exec(mRow[1])) !== null) {
        var ref = attrXml(mC[1], 'r');
        var tipoC = attrXml(mC[1], 't');
        var col = 0;
        var letras = (ref.match(/^[A-Z]+/) || ['A'])[0];
        for (var ci = 0; ci < letras.length; ci++) col = col * 26 + (letras.charCodeAt(ci) - 64);
        col = col - 1;
        var inner = mC[2] || '';
        var valor = '';
        if (tipoC === 'inlineStr') valor = textosT(inner);
        else {
          var mV = /<v>([\s\S]*?)<\/v>/.exec(inner);
          var bruto = mV ? xmlDesescapar(mV[1]) : '';
          if (tipoC === 's' && bruto !== '') valor = compartilhados[parseInt(bruto, 10)] || '';
          else valor = bruto;
        }
        while (linha.length < col) linha.push('');
        linha[col] = valor;
      }
      linhas.push(linha);
    }
    return { nome: info.nome, linhas: linhas };
  });
  return { abas: abas };
}

function parseCsv(texto) {
  texto = String(texto || '').replace(/^\uFEFF/, '');
  var primeiraLinha = texto.split(/\r\n|\n|\r/)[0] || '';
  var candidatos = [';', ',', '\t'];
  var sep = ';',
    melhorQtd = -1;
  candidatos.forEach(function (c) {
    var q = primeiraLinha.split(c).length;
    if (q > melhorQtd) {
      melhorQtd = q;
      sep = c;
    }
  });
  var linhas = [],
    linha = [],
    campo = '',
    dentroAspas = false;
  for (var i = 0; i < texto.length; i++) {
    var ch = texto.charAt(i);
    if (dentroAspas) {
      if (ch === '"') {
        if (texto.charAt(i + 1) === '"') {
          campo += '"';
          i++;
        } else dentroAspas = false;
      } else campo += ch;
    } else if (ch === '"') dentroAspas = true;
    else if (ch === sep) {
      linha.push(campo);
      campo = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto.charAt(i + 1) === '\n') i++;
      linha.push(campo);
      campo = '';
      linhas.push(linha);
      linha = [];
    } else campo += ch;
  }
  linha.push(campo);
  linhas.push(linha);
  return linhas.filter(function (l) {
    return l.some(function (c) {
      return String(c).trim() !== '';
    });
  });
}

function mapearColunas(linhaCabecalho) {
  var sinonimos = [
    [
      'patrimonio',
      [
        'patrimonio',
        'tombamento',
        'plaqueta',
        'codigo patrimonial',
        ' bem patrimonial',
        'ativo fixo',
        'numero do patrimonio',
        'n patrimonio',
        'patrimonial',
      ],
    ],
    [
      'serial',
      [
        'serial',
        'n de serie',
        'numero de serie',
        'numero serial',
        'serie',
        'sn',
        'service tag',
        'etiqueta',
        'codigo de barras',
        'codigo do equipamento',
      ],
    ],
    [
      'responsavel',
      [
        'responsavel',
        'usuario',
        'detentor',
        'colaborador',
        'servidor',
        'funcionario',
        'quem esta com o equipamento',
        'nome',
      ],
    ],
    [
      'tipo',
      ['tipo', 'tipo de equipamento', 'tipo do equipamento', 'categoria', 'equipamento', 'classe'],
    ],
    ['marca', ['marca', 'fabricante', 'brand']],
    ['modelo', ['modelo', 'descricao', 'configuracao']],
    [
      'local',
      [
        'local',
        'localizacao',
        'localidade',
        'sala',
        'setor',
        'lotacao',
        'unidade',
        'departamento',
        'predio',
        'andar',
      ],
    ],
    [
      'status',
      [
        'status',
        'situacao',
        'estado',
        'condicao',
        'estado de conservacao',
        'situacao do equipamento',
      ],
    ],
    [
      'dataHora',
      [
        'data',
        'data hora',
        'data da contagem',
        'data contagem',
        'data de cadastro',
        'cadastrado em',
        'atualizado em',
        'levantamento',
      ],
    ],
  ];
  var mapa = {},
    usados = {};
  (linhaCabecalho || []).forEach(function (celula, idx) {
    var h = ' ' + normTextoBusca(celula) + ' ';
    if (!h.trim()) return;
    for (var f = 0; f < sinonimos.length; f++) {
      var campo = sinonimos[f][0];
      if (usados[campo]) continue;
      var achou = sinonimos[f][1].some(function (sin) {
        var s = ' ' + normTextoBusca(sin) + ' ';
        return h === s || h.indexOf(s) !== -1;
      });
      if (achou) {
        mapa[campo] = idx;
        usados[campo] = true;
        break;
      }
    }
  });
  var encontrados = Object.keys(mapa).length;
  var temCodigo = mapa.serial !== undefined || mapa.patrimonio !== undefined;
  var temDescricao =
    mapa.tipo !== undefined || mapa.marca !== undefined || mapa.modelo !== undefined;
  if (!temCodigo || !temDescricao || encontrados < 3) return null;
  return { mapa: mapa, encontrados: encontrados };
}

function parseDataCelula(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v).trim())) {
    var n = parseFloat(v);
    if (n > 20000 && n < 90000) {
      var ms = Date.UTC(1899, 11, 30) + Math.round(n * 86400000);
      return new Date(ms).toISOString();
    }
  }
  var s = String(v).trim();
  var mBR = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);
  if (mBR) {
    var ano = parseInt(mBR[3], 10);
    if (ano < 100) ano += 2000;
    var d = new Date(ano, parseInt(mBR[2], 10) - 1, parseInt(mBR[1], 10), 12, 0);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  var d2 = new Date(s);
  if (!isNaN(d2.getTime()) && /\d{4}/.test(s)) return d2.toISOString();
  return '';
}

function extrairItensDePlanilha(planilha) {
  var abas = [];
  if (Array.isArray(planilha)) abas = [{ nome: 'CSV', linhas: planilha }];
  else if (planilha && planilha.abas) abas = planilha.abas;
  var emBlocos = extrairItensDeBlocos(abas);
  if (emBlocos && emBlocos.itens.length) return emBlocos;
  var melhor = null;
  abas.forEach(function (aba) {
    (aba.linhas || []).slice(0, 20).forEach(function (linha, li) {
      var mp = mapearColunas(linha);
      if (mp && (!melhor || mp.encontrados > melhor.mp.encontrados)) {
        melhor = { aba: aba.nome, linhas: aba.linhas, liCabecalho: li, mp: mp };
      }
    });
  });
  if (!melhor)
    return {
      itens: [],
      erro: 'Não reconheci as colunas. A planilha precisa ter cabeçalhos como: Tipo, Marca, Modelo, Nº de Série (ou Serial), Patrimônio, Local, Responsável, Status.',
      aba: '',
      mapa: null,
      totalLinhas: 0,
      ignoradas: 0,
    };
  var mapa = melhor.mp.mapa;
  function val(linha, campo) {
    var idx = mapa[campo];
    if (idx === undefined) return '';
    var v = linha[idx];
    return v === null || v === undefined ? '' : String(v).trim();
  }
  var itens = [],
    ignoradas = 0;
  melhor.linhas.slice(melhor.liCabecalho + 1).forEach(function (linha) {
    if (
      !linha.some(function (c) {
        return String(c || '').trim() !== '';
      })
    )
      return;
    var serial = val(linha, 'serial'),
      patrimonio = val(linha, 'patrimonio');
    if (!serial && !patrimonio) {
      ignoradas++;
      return;
    }
    var dataISO = parseDataCelula(mapa.dataHora !== undefined ? linha[mapa.dataHora] : '');
    itens.push(
      criarItem({
        tipo: val(linha, 'tipo'),
        marca: val(linha, 'marca'),
        modelo: val(linha, 'modelo'),
        serial: serial,
        patrimonio: patrimonio,
        local: val(linha, 'local'),
        responsavel: val(linha, 'responsavel'),
        status: val(linha, 'status') || 'Locado',
        dataHora: dataISO || new Date().toISOString(),
        origem: 'importado',
      }),
    );
  });
  return {
    itens: itens,
    aba: melhor.aba,
    mapa: mapa,
    totalLinhas: melhor.linhas.length,
    ignoradas: ignoradas,
    erro: itens.length
      ? ''
      : 'Encontrei o cabeçalho, mas nenhum item com serial/patrimônio nas linhas abaixo dele.',
  };
}

var TIPOS_BLOCO = {
  desktop: 'Desktop',
  monitor: 'Monitor',
  nobreak: 'Nobreak',
  nobreak: 'Nobreak',
  impressora: 'Impressora',
  impressoras: 'Impressora',
  computador: 'Desktop',
  cpu: 'Desktop',
  pc: 'Desktop',
  ups: 'Nobreak',
};
function tipoDaColunaBloco(valor) {
  var n = normTextoBusca(valor);
  return TIPOS_BLOCO[n] || '';
}
function analisarCodigoCelula(texto) {
  var bruto = String(texto === null || texto === undefined ? '' : texto).trim();
  if (!bruto) return null;
  var mSN = /s\/?n\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-]{3,})/i.exec(bruto);
  if (mSN) {
    var antes = bruto.slice(0, mSN.index).replace(/[\s\-]+$/, '');
    var toksA = antes.split(/\s+/).filter(Boolean);
    return { codigo: mSN[1], marca: toksA[0] || '', modelo: toksA.slice(1).join(' ') };
  }
  var partes = bruto.split(/\s+-\s+/);
  if (partes.length > 1 && /^[A-Za-z0-9][A-Za-z0-9\-]{2,}$/.test(partes[0].trim())) {
    var desc = partes.slice(1).join(' - ').trim();
    var toks = desc.split(/\s+/).filter(Boolean);
    return { codigo: partes[0].trim(), marca: toks[0] || '', modelo: toks.slice(1).join(' ') };
  }
  if (/^[A-Za-z0-9][A-Za-z0-9\-]{2,}$/.test(bruto)) return { codigo: bruto, marca: '', modelo: '' };
  var tokens = bruto.split(/\s+/),
    codigo = '',
    melhorTam = 0;
  tokens.forEach(function (t) {
    var limpo = t.replace(/[^A-Za-z0-9\-]/g, '');
    if (limpo.length >= 5 && /\d/.test(limpo) && limpo.length > melhorTam) {
      codigo = limpo;
      melhorTam = limpo.length;
    }
  });
  if (codigo) {
    var resto = tokens.filter(function (t) {
      return t.replace(/[^A-Za-z0-9\-]/g, '') !== codigo;
    });
    return { codigo: codigo, marca: resto[0] || '', modelo: resto.slice(1).join(' ') };
  }
  return null;
}
function extrairItensDeBlocos(abas) {
  var itens = [],
    blocosInfo = [],
    avisos = [],
    ignoradas = 0;
  (abas || []).forEach(function (aba) {
    var linhas = aba.linhas || [];
    var ehCabecalho = {};
    linhas.forEach(function (linha, li) {
      var qtdTipos = 0;
      (linha || []).forEach(function (cel) {
        if (tipoDaColunaBloco(cel)) qtdTipos++;
      });
      if (qtdTipos >= 2) ehCabecalho[li] = true;
    });
    linhas.forEach(function (linha, li) {
      if (!ehCabecalho[li]) return;
      var tiposCols = [];
      (linha || []).forEach(function (cel, ci) {
        var t = tipoDaColunaBloco(cel);
        if (t) tiposCols.push({ col: ci, tipo: t });
      });
      var segmentos = [],
        segAtual = [];
      tiposCols.forEach(function (tc) {
        if (segAtual.length && tc.col - segAtual[segAtual.length - 1].col > 2) {
          segmentos.push(segAtual);
          segAtual = [];
        }
        segAtual.push(tc);
      });
      if (segAtual.length) segmentos.push(segAtual);
      segmentos.forEach(function (seg) {
        if (seg.length < 2) return;
        var inicio = seg[0].col,
          fim = seg[seg.length - 1].col;
        var local = '';
        [li - 1, li - 2].forEach(function (r) {
          if (local || r < 0 || !linhas[r]) return;
          for (var c = Math.max(0, inicio - 1); c <= fim + 1 && c < (linhas[r] || []).length; c++) {
            var v = String(linhas[r][c] || '').trim();
            if (v && !tipoDaColunaBloco(v) && normTextoBusca(v) !== 'qtd') {
              local = v;
              break;
            }
          }
        });
        if (!local) local = 'Setor não identificado';
        var bloco = { local: local, aba: aba.nome, contagens: {}, esperado: {}, qtdConfere: null };
        seg.forEach(function (s) {
          bloco.contagens[s.tipo] = 0;
        });
        for (var ri = li + 1; ri < linhas.length; ri++) {
          if (ehCabecalho[ri]) break;
          if (ehCabecalho[ri + 1]) break;
          var atual = linhas[ri] || [];
          var ehQTD = false;
          for (var cq = Math.max(0, inicio - 1); cq <= fim; cq++) {
            if (normTextoBusca(atual[cq]) === 'qtd') {
              ehQTD = true;
              break;
            }
          }
          if (ehQTD) {
            seg.forEach(function (s) {
              var n = parseInt(atual[s.col], 10);
              if (!isNaN(n)) bloco.esperado[s.tipo] = n;
            });
            break;
          }
          seg.forEach(function (s) {
            var cel = atual[s.col];
            if (cel === null || cel === undefined || String(cel).trim() === '') return;
            String(cel)
              .split(/[\n\r;]+/)
              .forEach(function (trecho) {
                if (!String(trecho).trim()) return;
                var analisado = analisarCodigoCelula(trecho);
                if (!analisado || !analisado.codigo) {
                  ignoradas++;
                  return;
                }
                itens.push(
                  criarItem({
                    tipo: s.tipo,
                    marca: analisado.marca || '',
                    modelo: analisado.modelo || '',
                    serial: analisado.codigo,
                    patrimonio: '',
                    local: local,
                    responsavel: '',
                    status: 'Locado',
                    origem: 'importado',
                  }),
                );
                bloco.contagens[s.tipo] = (bloco.contagens[s.tipo] || 0) + 1;
              });
          });
        }
        var totalBloco = Object.keys(bloco.contagens).reduce(function (acc, k) {
          return acc + bloco.contagens[k];
        }, 0);
        if (totalBloco > 0) {
          var temEsperado = Object.keys(bloco.esperado).length > 0;
          if (temEsperado) {
            bloco.qtdConfere = seg.every(function (s) {
              return (
                bloco.esperado[s.tipo] === undefined ||
                bloco.esperado[s.tipo] === (bloco.contagens[s.tipo] || 0)
              );
            });
            if (!bloco.qtdConfere) {
              seg.forEach(function (s) {
                if (
                  bloco.esperado[s.tipo] !== undefined &&
                  bloco.esperado[s.tipo] !== (bloco.contagens[s.tipo] || 0)
                ) {
                  avisos.push(
                    local +
                      ' / ' +
                      s.tipo +
                      ': a planilha diz QTD ' +
                      bloco.esperado[s.tipo] +
                      ', mas importei ' +
                      (bloco.contagens[s.tipo] || 0) +
                      ' código(s).',
                  );
                }
              });
            }
          }
          blocosInfo.push(bloco);
        }
      });
    });
  });
  if (!itens.length) return null;
  return {
    itens: itens,
    formato: 'blocos',
    blocos: blocosInfo,
    avisos: avisos,
    aba: abas[0] ? abas[0].nome : '',
    mapa: {},
    totalLinhas: itens.length,
    ignoradas: ignoradas,
    erro: '',
  };
}

function prefixoComum(codigos) {
  if (!codigos.length) return '';
  var pref = codigos[0];
  for (var i = 1; i < codigos.length; i++) {
    var j = 0;
    while (j < pref.length && j < codigos[i].length && pref.charAt(j) === codigos[i].charAt(j)) j++;
    pref = pref.slice(0, j);
    if (!pref) break;
  }
  return pref.replace(/[-_.\/\s]+$/, '');
}
function aprenderPadroes(itens, padroesExistentes) {
  var grupos = {};
  (itens || []).forEach(function (it) {
    ['Serial', 'Patrimônio'].forEach(function (campo) {
      var cod = normCodigo(campo === 'Serial' ? it.serial : it.patrimonio);
      if (!cod || cod.length < 3) return;
      if (!it.marca && !it.modelo && !it.tipo) return;
      var chave = [
        normTextoBusca(it.tipo),
        normTextoBusca(it.marca),
        normTextoBusca(it.modelo),
        campo,
      ].join('|');
      if (!grupos[chave])
        grupos[chave] = {
          chaveGrupo: chave,
          tipo: it.tipo || '',
          marca: it.marca || '',
          modelo: it.modelo || '',
          local: it.local || '',
          campo: campo,
          codigos: {},
          locais: {},
        };
      grupos[chave].codigos[cod] = true;
      if (it.local) grupos[chave].locais[it.local] = (grupos[chave].locais[it.local] || 0) + 1;
    });
  });
  function refinarPrefixo(prefBruto) {
    var raiz = prefBruto.replace(/\d+$/, '').replace(/[-_.\/\s]+$/, '');
    if (raiz.length >= 2) return raiz;
    if (prefBruto.length >= 3) return prefBruto.slice(0, 3);
    return prefBruto;
  }
  var candidatos = {};
  Object.keys(grupos).forEach(function (chave) {
    var g = grupos[chave];
    var cods = Object.keys(g.codigos);
    if (cods.length < 2) return;
    var clusters = {};
    cods.forEach(function (cod) {
      var k = cod.slice(0, Math.min(3, cod.length));
      if (!clusters[k]) clusters[k] = [];
      clusters[k].push(cod);
    });
    Object.keys(clusters).forEach(function (ck) {
      var listaCod = clusters[ck];
      if (listaCod.length < 2) return;
      var prefBruto = prefixoComum(listaCod);
      if (prefBruto.length < 2) return;
      var pref = refinarPrefixo(prefBruto);
      if (pref.length < 2) return;
      var chavePref = pref + '|' + g.campo;
      if (!candidatos[chavePref]) candidatos[chavePref] = [];
      candidatos[chavePref].push({ g: g, codigos: listaCod });
    });
  });
  var existentes = padroesExistentes || [];
  var novos = [],
    conflitos = [],
    jaCobertos = 0;
  Object.keys(candidatos).forEach(function (chavePref) {
    var lista = candidatos[chavePref];
    var partes = chavePref.split('|');
    var pref = partes[0],
      campo = partes[1];
    var gruposDistintos = {};
    lista.forEach(function (e) {
      gruposDistintos[e.g.chaveGrupo] = e.g;
    });
    if (Object.keys(gruposDistintos).length > 1) {
      conflitos.push({
        prefixo: pref,
        campo: campo,
        motivo: 'O mesmo prefixo aparece para tipos/modelos diferentes na planilha.',
      });
      return;
    }
    var g = lista[0].g;
    var codigosUnicos = {};
    lista.forEach(function (e) {
      e.codigos.forEach(function (c) {
        codigosUnicos[c] = true;
      });
    });
    var localPadrao = '';
    var locaisKeys = Object.keys(g.locais);
    if (locaisKeys.length === 1) localPadrao = locaisKeys[0];
    var existenteIgual = existentes.find(function (p) {
      return normCodigo(p.prefixo) === pref && p.campo === campo;
    });
    if (existenteIgual) {
      if (
        normTextoBusca(existenteIgual.tipo) === normTextoBusca(g.tipo) &&
        normTextoBusca(existenteIgual.marca) === normTextoBusca(g.marca) &&
        normTextoBusca(existenteIgual.modelo) === normTextoBusca(g.modelo)
      )
        jaCobertos++;
      else
        conflitos.push({
          prefixo: pref,
          campo: campo,
          motivo:
            'Já existe padrão com esse prefixo para outro modelo (' +
            existenteIgual.tipo +
            ' ' +
            existenteIgual.marca +
            ' ' +
            existenteIgual.modelo +
            ').',
        });
      return;
    }
    var coberto = existentes.some(function (p) {
      return (
        p.campo === campo && p.habilitado !== false && pref.indexOf(normCodigo(p.prefixo)) === 0
      );
    });
    if (coberto) {
      jaCobertos++;
      return;
    }
    var sobrepoe = existentes.some(function (p) {
      return p.campo === campo && normCodigo(p.prefixo).indexOf(pref) === 0;
    });
    if (sobrepoe) {
      conflitos.push({
        prefixo: pref,
        campo: campo,
        motivo: 'Esse prefixo engloba um padrão já existente mais específico.',
      });
      return;
    }
    novos.push({
      id: uid(),
      prefixo: pref,
      campo: campo,
      tipo: g.tipo,
      marca: g.marca,
      modelo: g.modelo,
      local: localPadrao,
      habilitado: true,
      qtdCodigos: Object.keys(codigosUnicos).length,
    });
  });
  return {
    novos: novos,
    conflitos: conflitos,
    jaCobertos: jaCobertos,
    totalGrupos: Object.keys(candidatos).length,
  };
}

export {
  pad2,
  uid,
  normCodigo,
  chaveMes,
  parseMes,
  nomeMes,
  diasNoMes,
  chaveMesDeData,
  aplicarValidacaoAutomaticaMensal,
  mesAnteriorChave,
  fmtDataHora,
  fmtData,
  dataExtenso,
  matchPadrao,
  chaveItem,
  mesReferencia,
  compararMeses,
  criarItem,
  normalizarStatusEquipamento,
  bancoVazio,
  gerarDadosExemplo,
  gerarXlsx,
  gerarXlsxLayoutSetores,
  gerarPdfContagem,
  gerarPdfTermo,
  gerarPdfSolicitacaoManutencao,
  gerarPdfSaidaManutencao,
  pdfBytes,
  sugerirPadroes,
  CLAUSULAS_TERMO,
  tirarAcentos,
  normTextoBusca,
  agruparPorLocal,
  listarLocais,
  lerXlsx,
  parseCsv,
  extrairItensDePlanilha,
  aprenderPadroes,
};
