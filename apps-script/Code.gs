/**
 * FINANZAS PERSONALES — Backend en Google Apps Script
 * ----------------------------------------------------
 * 1. Pega este archivo en Extensiones > Apps Script de una Google Sheet nueva.
 * 2. Ejecuta la función `instalar` una vez (y acepta los permisos).
 * 3. Implementa como "Aplicación web" (Ejecutar como: Yo · Acceso: Cualquier persona).
 * 4. Copia la URL /exec y el TOKEN (hoja Config) en la app del celular.
 *
 * Todo lo editable (categorías, medios de pago, tarjetas, fijos, ingresos, metas,
 * compras a cuotas) vive en las pestañas de la hoja. La app lee los cambios solos.
 */

const MARCA = '[finanzas-app]';

const HOJAS = {
  Movimientos: ['ID', 'Fecha', 'Tipo', 'Monto', 'Moneda', 'Tasa USD', 'Monto COP', 'Categoría', 'Subcategoría', 'Medio', 'Cuotas', 'Descripción', 'Etiquetas', 'Referencia', 'Creado'],
  Categorias: ['Categoría', 'Subcategorías (separadas por coma)', 'Color', 'Presupuesto manual (COP)', 'Activa'],
  Medios: ['Nombre', 'Tipo (Cuenta / Crédito / Efectivo)', 'Día de corte', 'Día de pago', 'Pago en el mes siguiente al corte (SI/NO)', 'Tasa mensual %', 'Activo'],
  Ingresos: ['Nombre', 'Monto neto por pago (COP)', 'Días de pago (ej: 15 y 30)', 'Medio', 'Activo'],
  Fijos: ['Nombre', 'Tipo de valor (Fijo / Variable)', 'Monto (COP)', 'Día de pago', 'Categoría', 'Medio', 'Avisar (SI/NO)', 'Activo'],
  Cuotas: ['ID', 'Fecha compra', 'Descripción', 'Tarjeta', 'Valor total (COP)', 'Número de cuotas', 'Valor cuota', 'Mes 1ª cuota (AAAA-MM)', 'Categoría', 'Movimiento'],
  Metas: ['Nombre', 'Tipo (Crédito / Ahorro / Tarjetas)', 'Valor inicial u objetivo (COP)', 'Saldo actual (COP)', 'Aporte mensual (COP)', 'Fecha objetivo', 'Activa'],
  Config: ['Clave', 'Valor', 'Descripción']
};

const PALETA = ['#355C7D', '#F67280', '#6C5B7B', '#C06C84', '#F8B195'];

/* =========================================================================
 * INSTALACIÓN
 * ========================================================================= */

function instalar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());

  Object.keys(HOJAS).forEach(function (nombre) {
    let sh = ss.getSheetByName(nombre);
    if (!sh) sh = ss.insertSheet(nombre);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]])
        .setFontWeight('bold').setBackground('#355C7D').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
    }
  });
  const hoja1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (hoja1 && hoja1.getLastRow() === 0) ss.deleteSheet(hoja1);

  // Columnas que deben ser texto (evita que Sheets convierta "15,30" en 15,3)
  ss.getSheetByName('Ingresos').getRange('C:C').setNumberFormat('@');
  ss.getSheetByName('Cuotas').getRange('H:H').setNumberFormat('@');
  repararIngresos_(ss);

  sembrar_(ss, 'Categorias', [
    ['Vivienda', 'Crédito, Administración, Mantenimiento', '', '', 'SI'],
    ['Servicios', 'Energía, Agua, Gas, Internet, Celular', '', '', 'SI'],
    ['Mercado', 'Supermercado, Tienda, Plaza', '', '', 'SI'],
    ['Restaurantes y domicilios', 'Domicilios, Restaurante, Café', '', '', 'SI'],
    ['Transporte', 'Gasolina, Uber, Parqueadero, Peajes', '', '', 'SI'],
    ['Salud', 'Medicamentos, Citas, Exámenes', '', '', 'SI'],
    ['Educación', 'Cursos, Libros', '', '', 'SI'],
    ['Entretenimiento', 'Planes, Viajes, Eventos', '', '', 'SI'],
    ['Ropa', '', '', '', 'SI'],
    ['Suscripciones', 'Música, Streaming, Software', '', '', 'SI'],
    ['Mascotas', '', '', '', 'SI'],
    ['Regalos', '', '', '', 'SI'],
    ['Deudas', 'Intereses, Cuota de manejo', '', '', 'SI'],
    ['Otros', '', '', '', 'SI']
  ].map(function (r, i) { r[2] = PALETA[i % PALETA.length]; return r; }));

  sembrar_(ss, 'Medios', [
    ['Bold', 'Cuenta', '', '', '', '', 'SI'],
    ['Nu', 'Cuenta', '', '', '', '', 'SI'],
    ['Rappi', 'Cuenta', '', '', '', '', 'SI'],
    ['TC Cencosud', 'Crédito', 23, 10, 'SI', '', 'SI'],
    ['TC Rappi', 'Crédito', 19, 31, 'NO', '', 'SI'],
    ['Efectivo', 'Efectivo', '', '', '', '', 'SI']
  ]);

  sembrar_(ss, 'Ingresos', [
    ['Salario 1 (quincenal)', 0, '15 y 30', 'Bold', 'SI'],
    ['Salario 2 (mensual)', 0, '27', 'Bold', 'SI']
  ]);

  sembrar_(ss, 'Fijos', [
    ['Crédito vivienda', 'Fijo', 1500000, 1, 'Vivienda', 'Bold', 'SI', 'SI'],
    ['Energía', 'Variable', 0, 15, 'Servicios', 'Bold', 'SI', 'SI'],
    ['Internet', 'Variable', 0, 10, 'Servicios', 'Bold', 'SI', 'SI'],
    ['Celular', 'Fijo', 0, 10, 'Servicios', 'Bold', 'SI', 'SI'],
    ['YouTube Music', 'Fijo', 0, 1, 'Suscripciones', 'TC Rappi', 'SI', 'SI']
  ]);

  sembrar_(ss, 'Metas', [
    ['Pagar el apartamento', 'Crédito', 0, 0, 0, '', 'SI'],
    ['Organizar las tarjetas', 'Tarjetas', 0, 0, 0, '', 'SI']
  ]);

  const cfg = ss.getSheetByName('Config');
  if (cfg.getLastRow() <= 1) {
    cfg.getRange(2, 1, 6, 3).setValues([
      ['TOKEN', Utilities.getUuid().replace(/-/g, '').slice(0, 20), 'Clave que pide la app la primera vez. Si la cambias, vuelve a ingresarla en el celular.'],
      ['TASA_USD', '', 'Pesos por dólar (se actualiza solo con Google Finance).'],
      ['DIAS_AVISO', 3, 'Días de anticipación de los avisos de pago.'],
      ['HORA_AVISO', 9, 'Hora (0-23) de los avisos en Google Calendar.'],
      ['CALENDARIO', 'Finanzas', 'Nombre del calendario donde se crean los avisos.'],
      ['MESES_HISTORIA', 3, 'Meses que se usan para calcular promedios y el presupuesto.']
    ]);
    cfg.getRange('B3').setFormula('=GOOGLEFINANCE("CURRENCY:USDCOP")');
  }

  // Formatos
  ss.getSheetByName('Movimientos').getRange('B:B').setNumberFormat('yyyy-mm-dd');
  ss.getSheetByName('Movimientos').getRange('D:D').setNumberFormat('#,##0.00');
  ss.getSheetByName('Movimientos').getRange('G:G').setNumberFormat('$#,##0');
  ss.getSheetByName('Cuotas').getRange('H:H').setNumberFormat('@');

  // Aviso diario en Calendar
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'actualizarCalendario') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('actualizarCalendario').timeBased().everyDays(1).atHour(6).create();
  actualizarCalendario();

  const token = cfg.getRange('B2').getValue();
  Logger.log('Listo. TOKEN para la app: ' + token);
  return token;
}

function repararIngresos_(ss) {
  const sh = ss.getSheetByName('Ingresos');
  if (sh.getLastRow() < 2) return;
  sh.getRange(1, 3).setValue(HOJAS.Ingresos[2]);
  const r = sh.getRange(2, 3, sh.getLastRow() - 1, 1);
  r.setValues(r.getValues().map(function (f) {
    return [typeof f[0] === 'number' || /\d/.test(String(f[0])) ? dias_(f[0]).join(' y ') : f[0]];
  }));
}

function sembrar_(ss, nombre, filas) {
  const sh = ss.getSheetByName(nombre);
  if (sh.getLastRow() > 1 || !filas.length) return;
  sh.getRange(2, 1, filas.length, filas[0].length).setValues(filas);
}

/* =========================================================================
 * API WEB
 * ========================================================================= */

function doGet(e) {
  if (e && e.parameter && e.parameter.action) {
    return manejar_(e.parameter.token, e.parameter.action, e.parameter);
  }
  return ContentService.createTextOutput('API de Finanzas personales funcionando.');
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'JSON inválido' }); }
  return manejar_(body.token, body.action, body.data || {});
}

function manejar_(token, action, data) {
  try {
    const ss = libro_();
    const fila = filas_(ss, 'Config').filter(function (r) { return String(r[0]).trim() === 'TOKEN'; })[0];
    const real = fila ? String(fila[1]).trim() : '';
    if (!token || !real || String(token).trim() !== real) return json_({ ok: false, error: 'Token inválido' });
    const hoy = hoyStr_();
    let res;
    switch (action) {
      case 'ping': res = { hoy: hoy }; break;
      case 'bootstrap': res = bootstrap_(cargar_(ss), hoy, ss); break;
      case 'sync': res = sincronizar_(ss, data.movs || [], hoy); break;
      case 'resumen': res = calcResumen(cargar_(ss), data.mes || hoy.slice(0, 7), hoy); break;
      case 'eliminar': res = eliminar_(ss, data.id); break;
      default: return json_({ ok: false, error: 'Acción desconocida' });
    }
    return json_({ ok: true, data: res });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function libro_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function tz_() { return Session.getScriptTimeZone() || 'America/Bogota'; }
function hoyStr_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }

/* =========================================================================
 * LECTURA DE LA HOJA → objeto plano
 * ========================================================================= */

function filas_(ss, nombre, colClave) {
  const sh = ss.getSheetByName(nombre);
  if (!sh || sh.getLastRow() < 2) return [];
  const k = colClave || 0;
  return sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS[nombre].length).getValues()
    .filter(function (r) { return String(r[k]).trim() !== ''; });
}

function fechaStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  return String(v || '').slice(0, 10);
}
function mesStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM');
  return String(v || '').slice(0, 7);
}
function si_(v) { return String(v).trim().toUpperCase() !== 'NO'; }
function esSi_(v) { return String(v).trim().toUpperCase().replace('Í', 'I') === 'SI'; }
/** Convierte a número entendiendo formato colombiano: 1.500.000 · 2,5 · $ 16.900 */
function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let t = String(v == null ? '' : v).replace(/[^0-9.,\-]/g, '');
  if (!t) return 0;
  const coma = t.indexOf(','), punto = t.indexOf('.');
  if (coma >= 0 && punto >= 0) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (coma >= 0) {
    t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if (punto >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');
  }
  const n = Number(t);
  return isFinite(n) ? n : 0;
}
function lista_(v) { return String(v || '').split(/[,;\/]/).map(function (s) { return s.trim(); }).filter(String); }
/** Días de pago: acepta "15,30", "15 y 30", "15-30" y también el 15,3 que Sheets convierte en número. */
function dias_(v) {
  if (typeof v === 'number' && v % 1 !== 0) {
    const p = String(v).split('.');
    let b = Number(p[1].length === 1 ? p[1] + '0' : p[1]);
    if (b > 31) b = Number(p[1]);
    return [Number(p[0]), b];
  }
  return String(v == null ? '' : v).split(/[^0-9]+/).filter(String).map(Number)
    .filter(function (d) { return d >= 1 && d <= 31; });
}

function cargar_(ss) {
  const cfg = {};
  filas_(ss, 'Config').forEach(function (r) { cfg[String(r[0]).trim()] = r[1]; });
  return {
    cfg: {
      tasaUSD: num_(cfg.TASA_USD) || 4000,
      diasAviso: num_(cfg.DIAS_AVISO) || 3,
      horaAviso: num_(cfg.HORA_AVISO) || 9,
      calendario: String(cfg.CALENDARIO || 'Finanzas'),
      mesesHistoria: num_(cfg.MESES_HISTORIA) || 3
    },
    movs: filas_(ss, 'Movimientos').map(function (r) {
      return { id: String(r[0]), fecha: fechaStr_(r[1]), tipo: String(r[2]), monto: num_(r[3]), moneda: String(r[4] || 'COP'),
        tasa: num_(r[5]), cop: num_(r[6]), cat: String(r[7]), sub: String(r[8]), medio: String(r[9]), cuotas: num_(r[10]) || 1,
        desc: String(r[11]), tags: String(r[12]), ref: String(r[13]) };
    }),
    cats: filas_(ss, 'Categorias').map(function (r, i) {
      return { nombre: String(r[0]).trim(), subs: lista_(r[1]), color: String(r[2] || PALETA[i % PALETA.length]),
        manual: r[3] === '' ? null : num_(r[3]), activa: si_(r[4]) };
    }),
    medios: filas_(ss, 'Medios').map(function (r) {
      const tipo = String(r[1]).toLowerCase();
      return { nombre: String(r[0]).trim(), tipo: tipo.indexOf('cr') === 0 ? 'Crédito' : (tipo.indexOf('efec') === 0 ? 'Efectivo' : 'Cuenta'),
        corte: num_(r[2]), pago: num_(r[3]), mesSiguiente: esSi_(r[4]), tasa: num_(r[5]), activo: si_(r[6]) };
    }),
    ingresos: filas_(ss, 'Ingresos').map(function (r) {
      return { nombre: String(r[0]), monto: num_(r[1]), dias: dias_(r[2]), medio: String(r[3]), activo: si_(r[4]) };
    }),
    fijos: filas_(ss, 'Fijos').map(function (r) {
      return { nombre: String(r[0]).trim(), variable: String(r[1]).toLowerCase().indexOf('var') === 0, monto: num_(r[2]),
        dia: num_(r[3]) || 1, cat: String(r[4]), medio: String(r[5]), avisar: si_(r[6]), activo: si_(r[7]) };
    }),
    cuotas: filas_(ss, 'Cuotas', 3).map(function (r) {
      const n = num_(r[5]) || 1, total = num_(r[4]);
      return { id: String(r[0]), fecha: fechaStr_(r[1]), desc: String(r[2]), tarjeta: String(r[3]).trim(), total: total, n: n,
        cuota: num_(r[6]) || Math.round(total / n), mes1: mesStr_(r[7]), cat: String(r[8] || 'Otros'), mov: String(r[9]) };
    }),
    metas: filas_(ss, 'Metas').map(function (r) {
      const t = String(r[1]).toLowerCase();
      return { nombre: String(r[0]).trim(), tipo: t.indexOf('cr') === 0 ? 'Crédito' : (t.indexOf('tar') === 0 ? 'Tarjetas' : 'Ahorro'),
        inicial: num_(r[2]), saldo: num_(r[3]), aporte: num_(r[4]), fechaObj: fechaStr_(r[5]), activa: si_(r[6]) };
    })
  };
}

/* =========================================================================
 * ESCRITURA
 * ========================================================================= */

function sincronizar_(ss, movs, hoy) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const D = cargar_(ss);
    const existentes = {};
    D.movs.forEach(function (m) { existentes[m.id] = true; });
    const shM = ss.getSheetByName('Movimientos');
    const shC = ss.getSheetByName('Cuotas');
    const shMe = ss.getSheetByName('Metas');
    const medios = indice_(D.medios);
    const aceptados = [], filas = [], filasCuotas = [], categorias = {};

    movs.forEach(function (m) {
      if (!m || !m.id) return;
      aceptados.push(m.id);
      if (existentes[m.id]) return; // ya estaba (reintento offline)
      existentes[m.id] = true;
      const moneda = m.moneda === 'USD' ? 'USD' : 'COP';
      const tasa = moneda === 'USD' ? (num_(m.tasa) || D.cfg.tasaUSD) : '';
      const monto = num_(m.monto);
      const cop = Math.round(moneda === 'USD' ? monto * tasa : monto);
      const cuotas = Math.max(1, Math.round(num_(m.cuotas) || 1));
      const fecha = String(m.fecha || hoy).slice(0, 10);
      const fp = fecha.split('-').map(Number);
      filas.push([m.id, new Date(fp[0], fp[1] - 1, fp[2]), m.tipo, monto, moneda, tasa, cop, m.cat || '', m.sub || '', m.medio || '', cuotas,
        m.desc || '', m.tags || '', m.ref || '', new Date()]);

      const medio = medios[m.medio];
      if ((m.tipo === 'Gasto' || m.tipo === 'Fijo') && cuotas > 1 && medio && medio.tipo === 'Crédito') {
        filasCuotas.push([m.id, fecha, m.desc || m.cat, m.medio, cop, cuotas, Math.round(cop / cuotas),
          corteDe(fecha, medio), m.cat || 'Otros', m.id]);
      }
      if (m.tipo === 'Meta' && m.ref) ajustarMeta_(shMe, m.ref, cop);
      if (m.tipo === 'Gasto' && m.cat) categorias[m.cat] = true;
    });

    if (filas.length) shM.getRange(shM.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
    if (filasCuotas.length) shC.getRange(shC.getLastRow() + 1, 1, filasCuotas.length, filasCuotas[0].length).setValues(filasCuotas);

    // Alertas de presupuesto para las categorías tocadas
    const alertas = [];
    if (Object.keys(categorias).length) {
      const R = calcResumen(cargar_(ss), hoy.slice(0, 7), hoy);
      R.presupuesto.forEach(function (p) {
        if (categorias[p.cat] && p.pct !== null && p.pct >= 80) alertas.push({ cat: p.cat, pct: p.pct });
      });
    }
    return { aceptados: aceptados, alertas: alertas };
  } finally {
    lock.releaseLock();
  }
}

function ajustarMeta_(sh, nombre, cop, signo) {
  signo = signo || 1;
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const vals = sh.getRange(2, 1, n, 4).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === nombre) {
      const tipo = String(vals[i][1]).toLowerCase();
      const saldo = num_(vals[i][3]);
      // Crédito: el abono baja el saldo. Ahorro: el aporte lo sube.
      const nuevo = tipo.indexOf('cr') === 0 ? saldo - signo * cop : saldo + signo * cop;
      sh.getRange(i + 2, 4).setValue(Math.max(0, nuevo));
      return;
    }
  }
}

function eliminar_(ss, id) {
  if (!id) throw new Error('Falta el ID');
  const sh = ss.getSheetByName('Movimientos');
  const n = sh.getLastRow() - 1;
  if (n < 1) return { eliminado: false };
  const vals = sh.getRange(2, 1, n, HOJAS.Movimientos.length).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]) === String(id)) {
      if (vals[i][2] === 'Meta' && vals[i][13]) ajustarMeta_(ss.getSheetByName('Metas'), String(vals[i][13]), num_(vals[i][6]), -1);
      sh.deleteRow(i + 2);
      const shC = ss.getSheetByName('Cuotas');
      if (shC.getLastRow() > 1) {
        const c = shC.getRange(2, 10, shC.getLastRow() - 1, 1).getValues();
        for (let j = c.length - 1; j >= 0; j--) if (String(c[j][0]) === String(id)) shC.deleteRow(j + 2);
      }
      return { eliminado: true };
    }
  }
  return { eliminado: false };
}

/* =========================================================================
 * LÓGICA PURA (sin acceso a Google; se puede probar fuera de Apps Script)
 * ========================================================================= */

function indice_(lista) { const o = {}; lista.forEach(function (x) { o[x.nombre] = x; }); return o; }
function pad_(n) { return (n < 10 ? '0' : '') + n; }
function diasMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function sumarMeses(ym, k) {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + k;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1;
  return yy + '-' + pad_(mm);
}
function diaEn(ym, dia) {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return ym + '-' + pad_(Math.min(Math.max(1, dia), diasMes(y, m)));
}
function difDias(a, b) { // b - a en días, fechas 'yyyy-MM-dd'
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

/** Mes (AAAA-MM) del corte que incluye una compra hecha en `fecha` con la tarjeta `medio`. */
function corteDe(fecha, medio) {
  const ym = fecha.slice(0, 7);
  return fecha <= diaEn(ym, medio.corte || 31) ? ym : sumarMeses(ym, 1);
}
/** Fecha límite de pago del extracto cuyo corte cae en `corteYM`. */
function fechaPago(corteYM, medio) {
  return diaEn(sumarMeses(corteYM, medio.mesSiguiente ? 1 : 0), medio.pago || 28);
}

/** Gasto que "consume" cada mes: compras de contado por fecha y compras a cuotas por cuota. */
function consumos_(D, mes) {
  const lista = [];
  D.movs.forEach(function (m) {
    if ((m.tipo === 'Gasto' || m.tipo === 'Fijo') && m.cuotas <= 1 && m.fecha.slice(0, 7) === mes) {
      lista.push({ tipo: m.tipo, cat: m.cat, medio: m.medio, cop: m.cop, ref: m.ref });
    }
  });
  D.cuotas.forEach(function (c) {
    for (let k = 0; k < c.n; k++) {
      if (sumarMeses(c.mes1, k) === mes) lista.push({ tipo: 'Cuota', cat: c.cat, medio: c.tarjeta, cop: c.cuota, ref: c.desc });
    }
  });
  return lista;
}

function sumar_(arr, f) { return arr.reduce(function (s, x) { return s + (f ? f(x) : x); }, 0); }

/** Estado de cada tarjeta: extractos, saldo por pagar y deuda en cuotas futuras. */
function tarjetas_(D, hoy) {
  const hoyYM = hoy.slice(0, 7);
  return D.medios.filter(function (t) { return t.tipo === 'Crédito' && t.activo; }).map(function (t) {
    const ext = {}; // corteYM -> monto
    D.movs.forEach(function (m) {
      if ((m.tipo === 'Gasto' || m.tipo === 'Fijo') && m.medio === t.nombre && m.cuotas <= 1) {
        const k = corteDe(m.fecha, t); ext[k] = (ext[k] || 0) + m.cop;
      }
    });
    let cuotasFuturas = 0, cuotasPend = 0, cuotasTot = 0;
    D.cuotas.forEach(function (c) {
      if (c.tarjeta !== t.nombre) return;
      for (let k = 0; k < c.n; k++) {
        const ym = sumarMeses(c.mes1, k);
        ext[ym] = (ext[ym] || 0) + c.cuota;
        cuotasTot++;
        if (fechaPago(ym, t) >= hoy) cuotasPend++;
      }
    });
    let pagado = sumar_(D.movs.filter(function (m) { return m.tipo === 'PagoTC' && m.ref === t.nombre; }), function (m) { return m.cop; });
    const corteHoy = corteDe(hoy, t); // ciclo abierto
    const llaves = Object.keys(ext).sort();
    const extractos = [];
    llaves.forEach(function (ym) {
      const monto = ext[ym];
      if (ym > corteHoy) { cuotasFuturas += monto; return; }
      const aplicado = Math.min(pagado, monto);
      pagado -= aplicado;
      const fp = fechaPago(ym, t);
      extractos.push({ corte: diaEn(ym, t.corte), pago: fp, monto: monto, pendiente: monto - aplicado, abierto: ym === corteHoy, vencido: fp < hoy && monto - aplicado > 0 });
    });
    const pendientes = extractos.filter(function (e) { return e.pendiente > 0; });
    const cerrados = pendientes.filter(function (e) { return !e.abierto; });
    const proximo = cerrados[0] || pendientes[0] || null;
    const abierto = extractos.filter(function (e) { return e.abierto; })[0] || null;
    return {
      nombre: t.nombre, corte: t.corte, diaPago: t.pago, tasa: t.tasa,
      proximo: proximo, cicloActual: abierto ? abierto.pendiente : 0,
      porPagarTotal: sumar_(pendientes, function (e) { return e.pendiente; }) + cuotasFuturas,
      cuotasFuturas: cuotasFuturas, cuotasPendientes: cuotasPend, cuotasTotales: cuotasTot,
      interesEstimado: Math.round(cuotasFuturas * (t.tasa || 0) / 100),
      extractos: pendientes, mesHoy: hoyYM
    };
  });
}

function estadoFijos_(D, mes, hoy) {
  return D.fijos.filter(function (f) { return f.activo; }).map(function (f) {
    const pagos = D.movs.filter(function (m) { return m.tipo === 'Fijo' && m.ref === f.nombre && m.fecha.slice(0, 7) === mes; });
    const fecha = diaEn(mes, f.dia);
    return { nombre: f.nombre, variable: f.variable, monto: f.monto, avisar: f.avisar, cat: f.cat, medio: f.medio, fecha: fecha,
      dias: difDias(hoy, fecha), pagado: pagos.length > 0, valorPagado: sumar_(pagos, function (m) { return m.cop; }) };
  }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
}

/** Presupuesto (opción C): ingreso − fijos − cuotas − metas, repartido según el historial. */
function presupuesto_(D, mes) {
  const N = D.cfg.mesesHistoria;
  const meses = []; for (let k = 1; k <= N; k++) meses.push(sumarMeses(mes, -k));
  const histCat = {}, histFijo = {}, histIng = [];
  let mesesConDatos = 0;
  meses.forEach(function (ym) {
    const c = consumos_(D, ym);
    const ing = sumar_(D.movs.filter(function (m) { return m.tipo === 'Ingreso' && m.fecha.slice(0, 7) === ym; }), function (m) { return m.cop; });
    if (c.length || ing) mesesConDatos++;
    if (ing) histIng.push(ing);
    c.forEach(function (x) {
      if (x.tipo === 'Gasto') histCat[x.cat] = (histCat[x.cat] || 0) + x.cop;
      if (x.tipo === 'Fijo') { histFijo[x.ref] = histFijo[x.ref] || {}; histFijo[x.ref][ym] = (histFijo[x.ref][ym] || 0) + x.cop; }
    });
  });

  const esperado = sumar_(D.ingresos.filter(function (i) { return i.activo; }), function (i) { return i.monto * Math.max(1, i.dias.length); });
  const ingresoBase = esperado || (histIng.length ? sumar_(histIng) / histIng.length : 0);

  const estFijo = {};
  D.fijos.filter(function (f) { return f.activo; }).forEach(function (f) {
    const h = histFijo[f.nombre];
    if (f.variable && h) { const v = Object.keys(h).map(function (k) { return h[k]; }); estFijo[f.nombre] = Math.round(sumar_(v) / v.length); }
    else estFijo[f.nombre] = f.monto;
  });
  const fijosEst = sumar_(Object.keys(estFijo).map(function (k) { return estFijo[k]; }));
  const cuotasMes = sumar_(consumos_(D, mes).filter(function (x) { return x.tipo === 'Cuota'; }), function (x) { return x.cop; });
  const metasPlan = sumar_(D.metas.filter(function (m) { return m.activa && m.tipo !== 'Tarjetas'; }), function (m) { return m.aporte; });
  const bolsa = ingresoBase - fijosEst - cuotasMes - metasPlan;

  const activas = D.cats.filter(function (c) { return c.activa; });
  const manualTotal = sumar_(activas.filter(function (c) { return c.manual !== null; }), function (c) { return c.manual; });
  const resto = Math.max(0, bolsa - manualTotal);
  // Cada categoría recibe su promedio histórico (redondeado a miles de 10).
  // Si no alcanza, se reparte en proporción; si sobra, el sobrante se sugiere para metas.
  const meses_ = Math.max(1, mesesConDatos);
  const autos = activas.filter(function (c) { return c.manual === null && (histCat[c.nombre] || 0) > 0; });
  const prom = {};
  autos.forEach(function (c) { prom[c.nombre] = Math.ceil(histCat[c.nombre] / meses_ / 10000) * 10000; });
  const necesidad = sumar_(autos, function (c) { return prom[c.nombre]; });
  const factor = necesidad > resto ? resto / necesidad : 1;
  const porCat = {};
  activas.forEach(function (c) {
    if (c.manual !== null) porCat[c.nombre] = c.manual;
    else if (prom[c.nombre]) porCat[c.nombre] = Math.round(prom[c.nombre] * factor);
    else porCat[c.nombre] = null;
  });
  const sobrante = Math.max(0, Math.round(resto - necesidad * factor));
  return { ingresoBase: Math.round(ingresoBase), ingresoEsperado: esperado, fijosEst: Math.round(fijosEst), estFijo: estFijo, cuotasMes: cuotasMes,
    metasPlan: metasPlan, bolsa: Math.round(bolsa), sobrante: sobrante, porCat: porCat, mesesConDatos: mesesConDatos,
    promedioCat: Object.keys(histCat).reduce(function (o, k) { o[k] = Math.round(histCat[k] / Math.max(1, mesesConDatos)); return o; }, {}) };
}

function calcResumen(D, mes, hoy) {
  const enMes = function (m) { return m.fecha.slice(0, 7) === mes; };
  const cons = consumos_(D, mes);
  const ingresos = sumar_(D.movs.filter(function (m) { return m.tipo === 'Ingreso' && enMes(m); }), function (m) { return m.cop; });
  const metasReal = sumar_(D.movs.filter(function (m) { return m.tipo === 'Meta' && enMes(m); }), function (m) { return m.cop; });
  const gastoVar = sumar_(cons.filter(function (x) { return x.tipo === 'Gasto'; }), function (x) { return x.cop; });
  const gastoFijos = sumar_(cons.filter(function (x) { return x.tipo === 'Fijo'; }), function (x) { return x.cop; });
  const gastoCuotas = sumar_(cons.filter(function (x) { return x.tipo === 'Cuota'; }), function (x) { return x.cop; });
  const gastos = gastoVar + gastoFijos + gastoCuotas;

  const P = presupuesto_(D, mes);
  const fijos = estadoFijos_(D, mes, hoy);

  // Proyección de cierre
  const y = Number(mes.slice(0, 4)), mm = Number(mes.slice(5, 7)), dim = diasMes(y, mm);
  let proyeccion;
  if (mes < hoy.slice(0, 7)) proyeccion = ingresos - gastos - metasReal;
  else {
    const dia = mes === hoy.slice(0, 7) ? Number(hoy.slice(8, 10)) : 0;
    const varProy = dia > 0 ? gastoVar / dia * dim : 0;
    const fijosPend = sumar_(fijos.filter(function (f) { return !f.pagado; }), function (f) {
      return P.estFijo[f.nombre] || 0;
    });
    proyeccion = Math.max(ingresos, P.ingresoBase) - (varProy + gastoFijos + fijosPend + gastoCuotas) - Math.max(metasReal, P.metasPlan);
  }

  // Comparación con el mes anterior
  const prev = sumarMeses(mes, -1);
  const gastosPrev = sumar_(consumos_(D, prev), function (x) { return x.cop; });

  // Presupuesto por categoría (solo gasto variable)
  const gastadoCat = {};
  cons.forEach(function (x) { if (x.tipo === 'Gasto') gastadoCat[x.cat] = (gastadoCat[x.cat] || 0) + x.cop; });
  const presupuesto = D.cats.filter(function (c) { return c.activa; }).map(function (c) {
    const tope = P.porCat[c.nombre];
    const g = gastadoCat[c.nombre] || 0;
    return { cat: c.nombre, color: c.color, gastado: g, tope: tope, pct: tope ? Math.round(g / tope * 100) : null };
  }).filter(function (p) { return p.gastado > 0 || p.tope; })
    .sort(function (a, b) { return (b.pct || -1) - (a.pct || -1) || b.gastado - a.gastado; });

  // Por medio de pago
  const porMedio = {};
  cons.forEach(function (x) { porMedio[x.medio || 'Sin medio'] = (porMedio[x.medio || 'Sin medio'] || 0) + x.cop; });
  const medios = Object.keys(porMedio).map(function (k) {
    return { medio: k, cop: porMedio[k], pct: gastos ? Math.round(porMedio[k] / gastos * 100) : 0 };
  }).sort(function (a, b) { return b.cop - a.cop; });

  // Metas
  const tarjetas = tarjetas_(D, hoy);
  const metas = D.metas.filter(function (m) { return m.activa; }).map(function (m) {
    const aportesMes = sumar_(D.movs.filter(function (x) { return x.tipo === 'Meta' && x.ref === m.nombre && enMes(x); }), function (x) { return x.cop; });
    if (m.tipo === 'Tarjetas') {
      const tot = sumar_(tarjetas, function (t) { return t.cuotasTotales; });
      const pend = sumar_(tarjetas, function (t) { return t.cuotasPendientes; });
      return { nombre: m.nombre, tipo: m.tipo, pct: tot ? Math.round((tot - pend) / tot * 100) : 100,
        detalle: pend + ' cuotas pendientes · deuda $' + fmt_(sumar_(tarjetas, function (t) { return t.porPagarTotal; })), aportesMes: 0 };
    }
    if (m.tipo === 'Crédito') {
      const pct = m.inicial ? Math.round((m.inicial - m.saldo) / m.inicial * 100) : 0;
      return { nombre: m.nombre, tipo: m.tipo, pct: pct, saldo: m.saldo, aportesMes: aportesMes,
        detalle: 'Saldo $' + fmt_(m.saldo) + ' · abonos del mes $' + fmt_(aportesMes) };
    }
    const pctA = m.inicial ? Math.round(m.saldo / m.inicial * 100) : 0;
    return { nombre: m.nombre, tipo: m.tipo, pct: pctA, saldo: m.saldo, aportesMes: aportesMes,
      detalle: '$' + fmt_(m.saldo) + ' de $' + fmt_(m.inicial) };
  });

  const movimientos = D.movs.filter(enMes).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }).slice(0, 60)
    .map(function (m) { return { id: m.id, fecha: m.fecha, tipo: m.tipo, cop: m.cop, monto: m.monto, moneda: m.moneda, cat: m.cat, medio: m.medio, desc: m.desc, ref: m.ref, cuotas: m.cuotas }; });

  return {
    mes: mes, hoy: hoy,
    ingresos: ingresos, gastos: gastos, gastoVar: gastoVar, gastoFijos: gastoFijos, gastoCuotas: gastoCuotas, metas: metasReal,
    disponible: ingresos - gastos - metasReal, proyeccion: Math.round(proyeccion),
    gastosPrev: gastosPrev, variacion: gastosPrev ? Math.round((gastos - gastosPrev) / gastosPrev * 100) : null,
    plan: { ingresoBase: P.ingresoBase, fijos: P.fijosEst, cuotas: P.cuotasMes, metas: P.metasPlan, bolsa: P.bolsa, sobrante: P.sobrante, mesesConDatos: P.mesesConDatos },
    presupuesto: presupuesto, fijos: fijos, tarjetas: tarjetas, metasLista: metas, medios: medios, movimientos: movimientos
  };
}

function fmt_(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

function bootstrap_(D, hoy, ss) {
  // Atajos: combinaciones categoría + medio más usadas en 90 días
  const desde = (function () { const d = new Date(Date.UTC(+hoy.slice(0, 4), +hoy.slice(5, 7) - 1, +hoy.slice(8, 10) - 90)); return d.toISOString().slice(0, 10); })();
  const cuenta = {};
  D.movs.forEach(function (m) {
    if (m.tipo !== 'Gasto' || m.fecha < desde) return;
    const k = m.cat + '|' + m.medio;
    cuenta[k] = (cuenta[k] || 0) + 1;
  });
  const atajos = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; }).slice(0, 5)
    .map(function (k) { const p = k.split('|'); return { cat: p[0], medio: p[1] }; });
  return {
    hoy: hoy,
    tasaUSD: D.cfg.tasaUSD,
    categorias: D.cats.filter(function (c) { return c.activa; }).map(function (c) { return { nombre: c.nombre, subs: c.subs, color: c.color }; }),
    medios: D.medios.filter(function (m) { return m.activo; }).map(function (m) { return { nombre: m.nombre, tipo: m.tipo }; }),
    fijos: D.fijos.filter(function (f) { return f.activo; }).map(function (f) { return { nombre: f.nombre, variable: f.variable, monto: f.monto, cat: f.cat, medio: f.medio }; }),
    metas: D.metas.filter(function (m) { return m.activa && m.tipo !== 'Tarjetas'; }).map(function (m) { return { nombre: m.nombre, tipo: m.tipo, aporte: m.aporte }; }),
    ingresos: D.ingresos.filter(function (i) { return i.activo; }).map(function (i) { return i.nombre; }).concat(['Bono', 'Freelance', 'Otro']),
    atajos: atajos,
    hojaUrl: ss ? ss.getUrl() : ''
  };
}

/* =========================================================================
 * AVISOS EN GOOGLE CALENDAR (se ejecuta todos los días a las 6 a. m.)
 * ========================================================================= */

function actualizarCalendario() {
  const ss = libro_();
  const D = cargar_(ss);
  const hoy = hoyStr_();
  const nombreCal = D.cfg.calendario;
  const cal = CalendarApp.getCalendarsByName(nombreCal)[0] || CalendarApp.createCalendar(nombreCal, { color: CalendarApp.Color.BLUE });

  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const fin = new Date(ini.getTime() + 45 * 86400000);
  cal.getEvents(ini, fin).forEach(function (ev) {
    if (String(ev.getDescription()).indexOf(MARCA) >= 0) ev.deleteEvent();
  });

  const avisos = [];
  const mesHoy = hoy.slice(0, 7);
  [mesHoy, sumarMeses(mesHoy, 1)].forEach(function (mes) {
    estadoFijos_(D, mes, hoy).forEach(function (f) {
      if (!f.avisar || f.pagado || f.dias < 0 || f.dias > 40) return;
      avisos.push({ fecha: f.fecha, titulo: 'Pagar ' + f.nombre + (f.variable ? ' (valor variable)' : (f.monto ? ' · $' + fmt_(f.monto) : '')) });
    });
  });
  tarjetas_(D, hoy).forEach(function (t) {
    t.extractos.forEach(function (e) {
      const dias = difDias(hoy, e.pago);
      if (e.abierto && e.corte >= hoy) return; // el extracto aún no ha cortado
      if (dias < 0 || dias > 40) return;
      avisos.push({ fecha: e.pago, titulo: 'Pagar ' + t.nombre + ' · $' + fmt_(e.pendiente) });
    });
  });

  avisos.forEach(function (a) {
    const p = a.fecha.split('-').map(Number);
    const inicio = new Date(p[0], p[1] - 1, p[2], D.cfg.horaAviso, 0, 0);
    const ev = cal.createEvent(a.titulo, inicio, new Date(inicio.getTime() + 30 * 60000), { description: 'Aviso automático ' + MARCA });
    ev.removeAllReminders();
    ev.addPopupReminder(Math.min(40320, D.cfg.diasAviso * 1440));
    ev.addPopupReminder(0);
  });
  return avisos.length;
}
