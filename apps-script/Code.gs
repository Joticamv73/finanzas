/**
 * FINANZAS PERSONALES v2 — Backend en Google Apps Script
 * --------------------------------------------------------
 * Perfiles con PIN, permisos de lectura entre perfiles, presupuesto mensual,
 * listas de compras compartidas y avisos en Google Calendar (solo J).
 *
 * Para actualizar: pega este archivo, ejecuta `instalar` (no borra datos) y publica
 * una nueva versión en Implementar > Gestionar implementaciones.
 */

const MARCA = '[finanzas-app]';
const ADMIN_POR_DEFECTO = 'J';
const APP_URL = 'https://joticamv73.github.io/finanzas/';
const MONEDAS = ['COP', 'USD', 'THB', 'EUR'];

const HOJAS = {
  Movimientos: ['ID', 'Fecha', 'Tipo', 'Monto', 'Moneda', 'Tasa USD', 'Monto COP', 'Categoría', 'Subcategoría', 'Medio', 'Cuotas', 'Descripción', 'Etiquetas', 'Referencia', 'Creado', 'Perfil'],
  Categorias: ['Categoría', 'Subcategorías (no se usa)', 'Color', 'Presupuesto manual (no se usa)', 'Activa', 'Perfil'],
  Medios: ['Nombre', 'Tipo (Cuenta / Crédito / Efectivo)', 'Día de corte', 'Día de pago', 'Pago en el mes siguiente al corte (SI/NO)', 'Tasa mensual %', 'Activo', 'Perfil'],
  Ingresos: ['Nombre', 'Monto neto por pago (COP)', 'Días de pago (ej: 15 y 30)', 'Medio', 'Activo', 'Perfil'],
  Fijos: ['Nombre', 'Tipo de valor (Fijo / Variable)', 'Monto (COP)', 'Día de pago', 'Categoría', 'Medio', 'Avisar (SI/NO)', 'Activo', 'Perfil'],
  Cuotas: ['ID', 'Fecha compra', 'Descripción', 'Tarjeta', 'Valor total (COP)', 'Número de cuotas', 'Valor cuota', 'Mes 1ª cuota (AAAA-MM)', 'Categoría', 'Movimiento', 'Perfil'],
  Metas: ['Nombre', 'Tipo (Crédito / Ahorro / Tarjetas)', 'Valor inicial u objetivo (COP)', 'Saldo actual (COP)', 'Aporte mensual (COP)', 'Fecha objetivo', 'Activa', 'Perfil'],
  Presupuestos: ['Perfil', 'Mes (AAAA-MM)', 'Categoría', 'Monto (COP)'],
  Perfiles: ['Perfil', 'PIN', 'Puede ver (separados por coma)', 'Admin (SI/NO)', 'Monedas en Registrar', 'Notificar carrito (SI/NO)', 'Tema ntfy', 'Idioma'],
  Listas: ['Lista', 'Miembros (separados por coma)', 'Productos frecuentes (separados por coma)'],
  Carrito: ['ID', 'Lista', 'Producto', 'Cantidad', 'Agregó', 'Fecha', 'Estado', 'Compró', 'Fecha compra', 'Precio', 'Movimiento'],
  Config: ['Clave', 'Valor', 'Descripción']
};

const PALETA = ['#355C7D', '#F67280', '#6C5B7B', '#C06C84', '#F8B195'];
const CATEGORIAS_BASE = ['Vivienda', 'Servicios', 'Mercado', 'Restaurantes y domicilios', 'Transporte', 'Salud', 'Educación',
  'Entretenimiento', 'Ropa', 'Suscripciones', 'Mascotas', 'Regalos', 'Deudas', 'Otros'];
const PRODUCTOS_BASE = 'Agua saborizada, Leche, Huevos, Tomates, Pan, Arroz';
const PRODUCTOS_EN = { 'Agua saborizada': 'Flavored water', 'Leche': 'Milk', 'Huevos': 'Eggs', 'Tomates': 'Tomatoes', 'Pan': 'Bread', 'Arroz': 'Rice' };

/* =========================================================================
 * INSTALACIÓN Y MIGRACIÓN (se puede ejecutar varias veces)
 * ========================================================================= */

function instalar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());

  Object.keys(HOJAS).forEach(function (nombre) {
    let sh = ss.getSheetByName(nombre);
    if (!sh) sh = ss.insertSheet(nombre);
    const enc = HOJAS[nombre];
    // Escribe (o completa) los encabezados; agrega la columna Perfil a hojas viejas
    sh.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight('bold').setBackground('#355C7D').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  });
  const hoja1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (hoja1 && hoja1.getLastRow() === 0) ss.deleteSheet(hoja1);

  ss.getSheetByName('Ingresos').getRange('C:C').setNumberFormat('@');
  ss.getSheetByName('Cuotas').getRange('H:H').setNumberFormat('@');
  ss.getSheetByName('Presupuestos').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Perfiles').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Movimientos').getRange('B:B').setNumberFormat('yyyy-mm-dd');
  ss.getSheetByName('Movimientos').getRange('G:G').setNumberFormat('$#,##0');
  repararIngresos_(ss);

  // Perfiles
  sembrar_(ss, 'Perfiles', [
    ['J', pinNuevo_(), 'Oscar, Ceci, Mi', 'SI'],
    ['Oscar', pinNuevo_(), 'J, Ceci', 'NO'],
    ['Ceci', pinNuevo_(), 'J, Oscar', 'NO'],
    ['Mi', pinNuevo_(), 'J', 'NO']
  ]);
  const perfiles = filas_(ss, 'Perfiles').map(function (r) { return String(r[0]).trim(); });
  const admin = adminNombre_(ss);

  // Datos iniciales por perfil (solo si ese perfil aún no tiene)
  perfiles.forEach(function (p) {
    sembrarPerfil_(ss, 'Categorias', p, CATEGORIAS_BASE.map(function (c, i) { return [c, '', PALETA[i % PALETA.length], '', 'SI', p]; }));
    if (p === admin) {
      sembrarPerfil_(ss, 'Medios', p, [
        ['Bold', 'Cuenta', '', '', '', '', 'SI', p], ['Nu', 'Cuenta', '', '', '', '', 'SI', p], ['Rappi', 'Cuenta', '', '', '', '', 'SI', p],
        ['TC Cencosud', 'Crédito', 23, 10, 'SI', '', 'SI', p], ['TC Rappi', 'Crédito', 19, 31, 'NO', '', 'SI', p], ['Efectivo', 'Efectivo', '', '', '', '', 'SI', p]]);
      sembrarPerfil_(ss, 'Ingresos', p, [['Salario 1 (quincenal)', 0, '15 y 30', 'Bold', 'SI', p], ['Salario 2 (mensual)', 0, '27', 'Bold', 'SI', p]]);
      sembrarPerfil_(ss, 'Fijos', p, [
        ['Crédito vivienda', 'Fijo', 1500000, 1, 'Vivienda', 'Bold', 'SI', 'SI', p], ['Energía', 'Variable', 0, 15, 'Servicios', 'Bold', 'SI', 'SI', p],
        ['Internet', 'Variable', 0, 10, 'Servicios', 'Bold', 'SI', 'SI', p], ['Celular', 'Fijo', 0, 10, 'Servicios', 'Bold', 'SI', 'SI', p],
        ['YouTube Music', 'Fijo', 0, 1, 'Suscripciones', 'TC Rappi', 'SI', 'SI', p]]);
      sembrarPerfil_(ss, 'Metas', p, [['Pagar el apartamento', 'Crédito', 0, 0, 0, '', 'SI', p], ['Organizar las tarjetas', 'Tarjetas', 0, 0, 0, '', 'SI', p]]);
    } else {
      sembrarPerfil_(ss, 'Medios', p, [['Efectivo', 'Efectivo', '', '', '', '', 'SI', p]]);
    }
  });

  sembrar_(ss, 'Listas', [
    ['Casa', 'J, Oscar, Ceci', PRODUCTOS_BASE],
    ['J y Mi', 'J, Mi', PRODUCTOS_BASE]
  ]);

  const cfg = ss.getSheetByName('Config');
  const claves = filas_(ss, 'Config').map(function (r) { return String(r[0]).trim(); });
  const faltan = [
    ['TASA_USD', '', 'Pesos por dólar (se actualiza solo con Google Finance).'],
    ['TASA_THB', '', 'Pesos por baht (se actualiza solo con Google Finance).'],
    ['TASA_EUR', '', 'Pesos por euro (se actualiza solo con Google Finance).'],
    ['DIAS_AVISO', 3, 'Días de anticipación de los avisos de pago (solo J).'],
    ['HORA_AVISO', 9, 'Hora (0-23) de los avisos en Google Calendar.'],
    ['CALENDARIO', 'Finanzas', 'Nombre del calendario donde se crean los avisos.'],
    ['MESES_HISTORIA', 3, 'Meses que se usan para calcular promedios.']
  ].filter(function (f) { return claves.indexOf(f[0]) < 0; });
  faltan.forEach(function (f) {
    cfg.appendRow(f);
    if (f[0].indexOf('TASA_') === 0) cfg.getRange(cfg.getLastRow(), 2).setFormula('=GOOGLEFINANCE("CURRENCY:' + f[0].slice(5) + 'COP")');
  });

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'actualizarCalendario') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('actualizarCalendario').timeBased().everyDays(1).atHour(6).create();
  actualizarCalendario();

  Logger.log('Listo. Los PIN de cada perfil están en la pestaña Perfiles.');
}

function pinNuevo_() { return String(Math.floor(100000 + Math.random() * 900000)); }

function sembrar_(ss, nombre, filas) {
  const sh = ss.getSheetByName(nombre);
  if (sh.getLastRow() > 1 || !filas.length) return;
  sh.getRange(2, 1, filas.length, filas[0].length).setValues(filas);
}

function sembrarPerfil_(ss, nombre, perfil, filas) {
  const admin = adminNombre_(ss);
  const col = HOJAS[nombre].length - 1;
  const ya = filas_(ss, nombre).some(function (r) { return (String(r[col]).trim() || admin) === perfil; });
  if (ya || !filas.length) return;
  const sh = ss.getSheetByName(nombre);
  sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
}

function repararIngresos_(ss) {
  const sh = ss.getSheetByName('Ingresos');
  if (sh.getLastRow() < 2) return;
  const r = sh.getRange(2, 3, sh.getLastRow() - 1, 1);
  r.setValues(r.getValues().map(function (f) {
    return [typeof f[0] === 'number' || /\d/.test(String(f[0])) ? dias_(f[0]).join(' y ') : f[0]];
  }));
}

/* =========================================================================
 * API WEB
 * ========================================================================= */

function doGet() { return ContentService.createTextOutput('API de Finanzas personales funcionando.'); }

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'JSON inválido' }); }
  try {
    const ss = libro_();
    if (body.action === 'login') return json_({ ok: true, data: login_(ss, body.data || {}) });
    const yo = sesion_(ss, body.token);
    if (!yo) return json_({ ok: false, error: 'SESION', mensaje: 'Sesión no válida' });
    return json_({ ok: true, data: accion_(ss, yo, body.action, body.data || {}) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function libro_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function tz_() { return Session.getScriptTimeZone() || 'America/Bogota'; }
function hoyStr_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }

/* ---------- Sesión ---------- */

function perfiles_(ss) {
  return filas_(ss, 'Perfiles').map(function (r) {
    const mon = lista_(r[4]).map(function (m) { return m.toUpperCase(); }).filter(function (m) { return MONEDAS.indexOf(m) >= 0; });
    return { perfil: String(r[0]).trim(), pin: String(r[1]).trim(), ve: lista_(r[2]), admin: esSi_(r[3]),
      monedas: mon.length === 2 ? mon : ['COP', 'USD'], notificar: esSi_(r[5]), tema: String(r[6] || '').trim(), idioma: String(r[7] || 'es').trim() === 'en' ? 'en' : 'es' };
  });
}
function adminNombre_(ss) {
  const a = filas_(ss, 'Perfiles').filter(function (r) { return esSi_(r[3]); })[0];
  return a ? String(a[0]).trim() : ADMIN_POR_DEFECTO;
}
function firma_(perfil, pin) {
  const secreto = PropertiesService.getScriptProperties().getProperty('SECRET') || 'x';
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(perfil + '|' + pin, secreto)).replace(/=+$/, '');
}

function login_(ss, data) {
  const cache = CacheService.getScriptCache();
  const fallos = Number(cache.get('fallos') || 0);
  if (fallos >= 15) throw new Error('BLOQUEO');
  const pin = String(data.pin || '').trim();
  const p = perfiles_(ss).filter(function (x) { return x.pin && x.pin === pin; })[0];
  if (!p) { cache.put('fallos', String(fallos + 1), 900); throw new Error('PIN'); }
  return { token: p.perfil + '.' + firma_(p.perfil, p.pin), perfil: p.perfil, admin: p.admin };
}

function sesion_(ss, token) {
  if (!token) return null;
  const nombre = String(token).split('.')[0];
  const todos = perfiles_(ss);
  const p = todos.filter(function (x) { return x.perfil === nombre; })[0];
  if (!p || !p.pin) return null;
  if (token !== p.perfil + '.' + firma_(p.perfil, p.pin)) return null;
  const nombres = todos.map(function (x) { return x.perfil; });
  p.visibles = p.admin ? nombres.filter(function (n) { return n !== p.perfil; })
    : p.ve.filter(function (n) { return nombres.indexOf(n) >= 0 && n !== p.perfil; });
  return p;
}

function puedeVer_(yo, perfil) { return perfil === yo.perfil || yo.visibles.indexOf(perfil) >= 0; }

/* ---------- Enrutador ---------- */

function accion_(ss, yo, action, data) {
  const hoy = hoyStr_();
  switch (action) {
    case 'bootstrap': return bootstrap_(ss, yo, hoy);
    case 'sync': return sincronizar_(ss, yo, data.movs || [], hoy);
    case 'eliminar': return eliminar_(ss, yo, data.id);
    case 'resumen': {
      const perfil = data.perfil || yo.perfil;
      if (!puedeVer_(yo, perfil)) throw new Error('Sin permiso');
      const R = calcResumen(cargar_(ss, perfil), data.mes || hoy.slice(0, 7), hoy);
      R.perfil = perfil; R.soloLectura = perfil !== yo.perfil;
      return R;
    }
    case 'presupuesto_get': return presupuestoGet_(ss, yo, data.mes || hoy.slice(0, 7));
    case 'presupuesto_set': return presupuestoSet_(ss, yo, data.mes, data.items || []);
    case 'config_set': return configSet_(ss, yo, data.tipo, data.items || []);
    case 'compras_get': return comprasGet_(ss, yo);
    case 'compras_add': return comprasAdd_(ss, yo, data);
    case 'compras_qty': return comprasQty_(ss, yo, data);
    case 'compras_productos': return comprasProductos_(ss, yo, data);
    case 'compras_comprar': return comprasComprar_(ss, yo, data, hoy);
    case 'admin_set': return adminSet_(ss, yo, data);
    case 'perfil_set': return perfilSet_(ss, yo, data);
    default: throw new Error('Acción desconocida');
  }
}

/* =========================================================================
 * LECTURA
 * ========================================================================= */

function filas_(ss, nombre, colClave) {
  const sh = ss.getSheetByName(nombre);
  if (!sh || sh.getLastRow() < 2) return [];
  const k = colClave || 0;
  return sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS[nombre].length).getValues()
    .filter(function (r) { return String(r[k]).trim() !== ''; });
}

function fechaStr_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v || '').slice(0, 10); }
function mesStr_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM') : String(v || '').slice(0, 7); }
function si_(v) { return String(v).trim().toUpperCase() !== 'NO'; }
function esSi_(v) { return String(v).trim().toUpperCase().replace('Í', 'I') === 'SI'; }
function lista_(v) { return String(v || '').split(/[,;\/]/).map(function (s) { return s.trim(); }).filter(String); }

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
/** Días de pago: acepta "15,30", "15 y 30", "15-30" y el 15,3 que Sheets convierte en número. */
function dias_(v) {
  if (typeof v === 'number' && v % 1 !== 0) {
    const p = String(v).split('.');
    let b = Number(p[1].length === 1 ? p[1] + '0' : p[1]);
    if (b > 31) b = Number(p[1]);
    return [Number(p[0]), b];
  }
  return String(v == null ? '' : v).split(/[^0-9]+/).filter(String).map(Number).filter(function (d) { return d >= 1 && d <= 31; });
}

/** Carga los datos de UN perfil como objeto plano. Filas sin perfil pertenecen al administrador. */
function cargar_(ss, perfil) {
  const admin = adminNombre_(ss);
  const de = function (nombre) {
    const col = HOJAS[nombre].length - 1;
    const clave = nombre === 'Cuotas' ? 3 : 0;
    return filas_(ss, nombre, clave).filter(function (r) { return (String(r[col]).trim() || admin) === perfil; });
  };
  const cfg = {};
  filas_(ss, 'Config').forEach(function (r) { cfg[String(r[0]).trim()] = r[1]; });
  return {
    perfil: perfil,
    cfg: {
      tasaUSD: num_(cfg.TASA_USD) || 4000,
      tasas: { COP: 1, USD: num_(cfg.TASA_USD) || 4000, THB: num_(cfg.TASA_THB) || 120, EUR: num_(cfg.TASA_EUR) || 4500 }, diasAviso: num_(cfg.DIAS_AVISO) || 3, horaAviso: num_(cfg.HORA_AVISO) || 9,
      calendario: String(cfg.CALENDARIO || 'Finanzas'), mesesHistoria: num_(cfg.MESES_HISTORIA) || 3
    },
    movs: de('Movimientos').map(function (r) {
      return { id: String(r[0]), fecha: fechaStr_(r[1]), tipo: String(r[2]), monto: num_(r[3]), moneda: String(r[4] || 'COP'),
        tasa: num_(r[5]), cop: num_(r[6]), cat: String(r[7]), medio: String(r[9]), cuotas: num_(r[10]) || 1,
        desc: String(r[11]), ref: String(r[13]) };
    }),
    cats: de('Categorias').map(function (r, i) {
      return { nombre: String(r[0]).trim(), color: String(r[2] || PALETA[i % PALETA.length]), activa: si_(r[4]) };
    }),
    medios: de('Medios').map(function (r) {
      const tipo = String(r[1]).toLowerCase();
      return { nombre: String(r[0]).trim(), tipo: tipo.indexOf('cr') === 0 ? 'Crédito' : (tipo.indexOf('efec') === 0 ? 'Efectivo' : 'Cuenta'),
        corte: num_(r[2]), pago: num_(r[3]), mesSiguiente: esSi_(r[4]), tasa: num_(r[5]), activo: si_(r[6]) };
    }),
    ingresos: de('Ingresos').map(function (r) {
      return { nombre: String(r[0]), monto: num_(r[1]), dias: dias_(r[2]), medio: String(r[3]), activo: si_(r[4]) };
    }),
    fijos: de('Fijos').map(function (r) {
      return { nombre: String(r[0]).trim(), variable: String(r[1]).toLowerCase().indexOf('var') === 0, monto: num_(r[2]),
        dia: num_(r[3]) || 1, cat: String(r[4]), medio: String(r[5]), avisar: si_(r[6]), activo: si_(r[7]) };
    }),
    cuotas: de('Cuotas').map(function (r) {
      const n = num_(r[5]) || 1, total = num_(r[4]);
      return { id: String(r[0]), fecha: fechaStr_(r[1]), desc: String(r[2]), tarjeta: String(r[3]).trim(), total: total, n: n,
        cuota: num_(r[6]) || Math.round(total / n), mes1: mesStr_(r[7]), cat: String(r[8] || 'Otros'), mov: String(r[9]) };
    }),
    metas: de('Metas').map(function (r) {
      const t = String(r[1]).toLowerCase();
      return { nombre: String(r[0]).trim(), tipo: t.indexOf('cr') === 0 ? 'Crédito' : (t.indexOf('tar') === 0 ? 'Tarjetas' : 'Ahorro'),
        inicial: num_(r[2]), saldo: num_(r[3]), aporte: num_(r[4]), activa: si_(r[6]) };
    }),
    presupuestos: filas_(ss, 'Presupuestos').filter(function (r) { return String(r[0]).trim() === perfil; })
      .map(function (r) { return { mes: mesStr_(r[1]), cat: String(r[2]).trim(), monto: num_(r[3]) }; })
  };
}

/* =========================================================================
 * ESCRITURA: movimientos
 * ========================================================================= */

function conBloqueo_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function sincronizar_(ss, yo, movs, hoy) {
  return conBloqueo_(function () {
    const D = cargar_(ss, yo.perfil);
    const existentes = {};
    filas_(ss, 'Movimientos').forEach(function (r) { existentes[String(r[0])] = true; });
    const medios = indice_(D.medios);
    const aceptados = [], filas = [], filasCuotas = [], categorias = {};
    movs.forEach(function (m) {
      if (!m || !m.id) return;
      aceptados.push(m.id);
      if (existentes[m.id]) return;
      existentes[m.id] = true;
      const r = filaMovimiento_(m, yo.perfil, D.cfg.tasas, hoy);
      filas.push(r);
      const medio = medios[m.medio];
      const cuotas = r[10];
      if ((m.tipo === 'Gasto' || m.tipo === 'Fijo') && cuotas > 1 && medio && medio.tipo === 'Crédito') {
        filasCuotas.push([m.id, r[1], m.desc || m.cat, m.medio, r[6], cuotas, Math.round(r[6] / cuotas),
          corteDe(String(m.fecha || hoy).slice(0, 10), medio), m.cat || 'Otros', m.id, yo.perfil]);
      }
      if (m.tipo === 'Meta' && m.ref) ajustarMeta_(ss, yo.perfil, m.ref, r[6], 1);
      if (m.tipo === 'Gasto' && m.cat) categorias[m.cat] = true;
    });
    agregar_(ss, 'Movimientos', filas);
    agregar_(ss, 'Cuotas', filasCuotas);
    const alertas = [];
    if (Object.keys(categorias).length) {
      const R = calcResumen(cargar_(ss, yo.perfil), hoy.slice(0, 7), hoy);
      R.presupuesto.forEach(function (p) { if (categorias[p.cat] && p.pct !== null && p.pct >= 80) alertas.push({ cat: p.cat, pct: p.pct }); });
    }
    return { aceptados: aceptados, alertas: alertas };
  });
}

function filaMovimiento_(m, perfil, tasas, hoy) {
  const moneda = MONEDAS.indexOf(m.moneda) >= 0 ? m.moneda : 'COP';
  const tasa = moneda !== 'COP' ? (num_(m.tasa) || tasas[moneda]) : '';
  const monto = num_(m.monto);
  const cop = Math.round(moneda !== 'COP' ? monto * tasa : monto);
  const cuotas = Math.max(1, Math.round(num_(m.cuotas) || 1));
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(m.fecha)) ? String(m.fecha) : hoy;
  const fp = fecha.split('-').map(Number);
  return [m.id, new Date(fp[0], fp[1] - 1, fp[2]), m.tipo, monto, moneda, tasa, cop, m.cat || '', '', m.medio || '', cuotas,
    String(m.desc || '').slice(0, 200), '', m.ref || '', new Date(), perfil];
}

function agregar_(ss, nombre, filas) {
  if (!filas.length) return;
  const sh = ss.getSheetByName(nombre);
  sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
}

function ajustarMeta_(ss, perfil, nombre, cop, signo) {
  const sh = ss.getSheetByName('Metas');
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const admin = adminNombre_(ss);
  const vals = sh.getRange(2, 1, n, HOJAS.Metas.length).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === nombre && (String(vals[i][7]).trim() || admin) === perfil) {
      const credito = String(vals[i][1]).toLowerCase().indexOf('cr') === 0;
      const saldo = num_(vals[i][3]);
      sh.getRange(i + 2, 4).setValue(Math.max(0, credito ? saldo - signo * cop : saldo + signo * cop));
      return;
    }
  }
}

function eliminar_(ss, yo, id) {
  if (!id) throw new Error('Falta el ID');
  return conBloqueo_(function () {
    const sh = ss.getSheetByName('Movimientos');
    const n = sh.getLastRow() - 1;
    if (n < 1) return { eliminado: false };
    const admin = adminNombre_(ss);
    const vals = sh.getRange(2, 1, n, HOJAS.Movimientos.length).getValues();
    for (let i = vals.length - 1; i >= 0; i--) {
      if (String(vals[i][0]) !== String(id)) continue;
      if ((String(vals[i][15]).trim() || admin) !== yo.perfil) throw new Error('Sin permiso');
      if (vals[i][2] === 'Meta' && vals[i][13]) ajustarMeta_(ss, yo.perfil, String(vals[i][13]), num_(vals[i][6]), -1);
      sh.deleteRow(i + 2);
      const shC = ss.getSheetByName('Cuotas');
      if (shC.getLastRow() > 1) {
        const c = shC.getRange(2, 10, shC.getLastRow() - 1, 1).getValues();
        for (let j = c.length - 1; j >= 0; j--) if (String(c[j][0]) === String(id)) shC.deleteRow(j + 2);
      }
      return { eliminado: true };
    }
    return { eliminado: false };
  });
}

/* =========================================================================
 * CONFIGURACIÓN DESDE LA APP (cada perfil edita lo suyo)
 * ========================================================================= */

function reescribirPerfil_(ss, nombre, perfil, nuevas) {
  const sh = ss.getSheetByName(nombre);
  const ancho = HOJAS[nombre].length, col = ancho - 1;
  const admin = adminNombre_(ss);
  const actuales = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ancho).getValues() : [];
  const otras = actuales.filter(function (r) { return String(r[0]).trim() !== '' && (String(r[col]).trim() || admin) !== perfil; });
  const todas = otras.concat(nuevas);
  if (actuales.length) sh.getRange(2, 1, actuales.length, ancho).clearContent();
  if (todas.length) sh.getRange(2, 1, todas.length, ancho).setValues(todas);
}

function configSet_(ss, yo, tipo, items) {
  const p = yo.perfil;
  const t = function (v) { return String(v == null ? '' : v).trim().slice(0, 80); };
  const sn = function (v) { return v ? 'SI' : 'NO'; };
  const mapas = {
    categorias: ['Categorias', function (x, i) { return [t(x.nombre), '', /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : PALETA[i % 5], '', sn(x.activa !== false), p]; }],
    medios: ['Medios', function (x) {
      const tipoM = ['Cuenta', 'Crédito', 'Efectivo'].indexOf(x.tipo) >= 0 ? x.tipo : 'Cuenta';
      const cr = tipoM === 'Crédito';
      return [t(x.nombre), tipoM, cr ? num_(x.corte) : '', cr ? num_(x.pago) : '', cr ? sn(x.mesSiguiente) : '', cr ? num_(x.tasa) : '', sn(x.activo !== false), p];
    }],
    fijos: ['Fijos', function (x) { return [t(x.nombre), x.variable ? 'Variable' : 'Fijo', num_(x.monto), Math.min(31, Math.max(1, num_(x.dia) || 1)), t(x.cat), t(x.medio), sn(x.avisar !== false), sn(x.activo !== false), p]; }],
    ingresos: ['Ingresos', function (x) { return [t(x.nombre), num_(x.monto), dias_(x.dias).join(' y '), t(x.medio), sn(x.activo !== false), p]; }],
    metas: ['Metas', function (x) { return [t(x.nombre), ['Crédito', 'Ahorro', 'Tarjetas'].indexOf(x.tipo) >= 0 ? x.tipo : 'Ahorro', num_(x.inicial), num_(x.saldo), num_(x.aporte), '', sn(x.activa !== false), p]; }]
  };
  const m = mapas[tipo];
  if (!m) throw new Error('Tipo desconocido');
  const filas = items.filter(function (x) { return x && t(x.nombre); }).slice(0, 100).map(m[1]);
  conBloqueo_(function () { reescribirPerfil_(ss, m[0], p, filas); });
  return { guardado: filas.length };
}

/* ---------- Presupuesto mensual ---------- */

function presupuestoMes_(D, mes) {
  const del = D.presupuestos.filter(function (x) { return x.mes === mes; });
  if (del.length) return { mes: mes, copiado: false, desde: null, items: del };
  const previos = D.presupuestos.filter(function (x) { return x.mes < mes; }).map(function (x) { return x.mes; }).sort();
  if (!previos.length) return { mes: mes, copiado: false, desde: null, items: [] };
  const desde = previos[previos.length - 1];
  return { mes: mes, copiado: true, desde: desde, items: D.presupuestos.filter(function (x) { return x.mes === desde; }) };
}

function presupuestoGet_(ss, yo, mes) {
  const D = cargar_(ss, yo.perfil);
  const P = presupuestoMes_(D, mes);
  const mapa = {};
  P.items.forEach(function (x) { mapa[x.cat] = x.monto; });
  return { mes: mes, copiado: P.copiado, desde: P.desde, plan: plan_(D, mes),
    items: D.cats.filter(function (c) { return c.activa; }).map(function (c) { return { cat: c.nombre, color: c.color, monto: mapa[c.nombre] || 0 }; }) };
}

function presupuestoSet_(ss, yo, mes, items) {
  if (!/^\d{4}-\d{2}$/.test(String(mes))) throw new Error('Mes inválido');
  return conBloqueo_(function () {
    const sh = ss.getSheetByName('Presupuestos');
    const ancho = HOJAS.Presupuestos.length;
    const actuales = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ancho).getValues() : [];
    const otras = actuales.filter(function (r) { return String(r[0]).trim() !== '' && !(String(r[0]).trim() === yo.perfil && mesStr_(r[1]) === mes); });
    const nuevas = items.filter(function (x) { return x && x.cat; }).map(function (x) { return [yo.perfil, mes, String(x.cat).slice(0, 80), Math.max(0, num_(x.monto))]; });
    const todas = otras.concat(nuevas);
    if (actuales.length) sh.getRange(2, 1, actuales.length, ancho).clearContent();
    if (todas.length) sh.getRange(2, 1, todas.length, ancho).setValues(todas);
    return { guardado: nuevas.length };
  });
}

/* =========================================================================
 * LISTAS DE COMPRAS
 * ========================================================================= */

function listas_(ss) {
  const sh = ss.getSheetByName('Listas');
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS.Listas.length).getValues()
    .map(function (r, i) { return { fila: i + 2, lista: String(r[0]).trim(), miembros: lista_(r[1]), productos: lista_(r[2]) }; })
    .filter(function (l) { return l.lista; });
}
function misListas_(ss, yo) { return listas_(ss).filter(function (l) { return l.miembros.indexOf(yo.perfil) >= 0; }); }
function exigirLista_(ss, yo, nombre) {
  const l = misListas_(ss, yo).filter(function (x) { return x.lista === nombre; })[0];
  if (!l) throw new Error('Sin permiso para esa lista');
  return l;
}

function comprasGet_(ss, yo) {
  const mias = misListas_(ss, yo);
  const nombres = mias.map(function (l) { return l.lista; });
  const items = filas_(ss, 'Carrito').filter(function (r) { return nombres.indexOf(String(r[1])) >= 0 && String(r[6]) !== 'Comprado'; })
    .map(function (r) {
      return { id: String(r[0]), lista: String(r[1]), producto: String(r[2]), cantidad: num_(r[3]) || 1, agrego: String(r[4]),
        fecha: r[5] instanceof Date ? r[5].toISOString() : String(r[5]) };
    });
  return { listas: mias.map(function (l) {
    return { lista: l.lista, miembros: l.miembros, productos: l.productos, items: items.filter(function (i) { return i.lista === l.lista; }) };
  }) };
}

function comprasAdd_(ss, yo, data) {
  const l = exigirLista_(ss, yo, data.lista);
  const producto = String(data.producto || '').trim().slice(0, 60);
  if (!producto) throw new Error('Falta el producto');
  const cant = Math.max(1, Math.round(num_(data.cantidad) || 1));
  conBloqueo_(function () {
    const sh = ss.getSheetByName('Carrito');
    const n = sh.getLastRow() - 1;
    const vals = n > 0 ? sh.getRange(2, 1, n, HOJAS.Carrito.length).getValues() : [];
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][1]) === l.lista && String(vals[i][2]).toLowerCase() === producto.toLowerCase() && String(vals[i][6]) !== 'Comprado') {
        const quienes = lista_(vals[i][4]);
        if (quienes.indexOf(yo.perfil) < 0) quienes.push(yo.perfil);
        sh.getRange(i + 2, 4, 1, 3).setValues([[num_(vals[i][3]) + cant, quienes.join(', '), new Date()]]);
        return;
      }
    }
    agregar_(ss, 'Carrito', [[Utilities.getUuid(), l.lista, producto, cant, yo.perfil, new Date(), 'Pendiente', '', '', '', '']]);
  });
  notificarCarrito_(ss, yo, l, producto, cant);
  return comprasGet_(ss, yo);
}

/** Avisa por ntfy a los demás miembros de la lista que activaron las notificaciones. */
function notificarCarrito_(ss, yo, lista, producto, cant) {
  perfiles_(ss).forEach(function (p) {
    if (p.perfil === yo.perfil || !p.notificar || !p.tema || lista.miembros.indexOf(p.perfil) < 0) return;
    const en = p.idioma === 'en';
    const cuerpo = {
      topic: p.tema, tags: ['shopping_cart'], click: APP_URL,
      title: (en ? 'Cart · ' : 'Carrito · ') + lista.lista,
      message: yo.perfil + (en ? ' added ' : ' agregó ') + (en && PRODUCTOS_EN[producto] || producto) + (cant > 1 ? ' ×' + cant : '')
    };
    try {
      UrlFetchApp.fetch('https://ntfy.sh/', { method: 'post', contentType: 'application/json', payload: JSON.stringify(cuerpo), muteHttpExceptions: true });
    } catch (err) { /* el aviso no debe impedir agregar el producto */ }
  });
}

function comprasQty_(ss, yo, data) {
  conBloqueo_(function () {
    const sh = ss.getSheetByName('Carrito');
    const n = sh.getLastRow() - 1;
    if (n < 1) return;
    const vals = sh.getRange(2, 1, n, HOJAS.Carrito.length).getValues();
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) !== String(data.id)) continue;
      exigirLista_(ss, yo, String(vals[i][1]));
      const c = Math.round(num_(data.cantidad));
      if (c <= 0) sh.deleteRow(i + 2); else sh.getRange(i + 2, 4).setValue(c);
      return;
    }
  });
  return comprasGet_(ss, yo);
}

function comprasProductos_(ss, yo, data) {
  const l = exigirLista_(ss, yo, data.lista);
  const prods = (data.productos || []).map(function (p) { return String(p).replace(/,/g, ' ').trim().slice(0, 40); }).filter(String).slice(0, 60);
  ss.getSheetByName('Listas').getRange(l.fila, 3).setValue(prods.join(', '));
  return comprasGet_(ss, yo);
}

function comprasComprar_(ss, yo, data, hoy) {
  const l = exigirLista_(ss, yo, data.lista);
  const ids = (data.ids || []).map(String);
  if (!ids.length) throw new Error('No hay productos');
  const precios = data.precios || {};
  return conBloqueo_(function () {
    const D = cargar_(ss, yo.perfil);
    const sh = ss.getSheetByName('Carrito');
    const n = sh.getLastRow() - 1;
    const vals = n > 0 ? sh.getRange(2, 1, n, HOJAS.Carrito.length).getValues() : [];
    const movId = Utilities.getUuid();
    const nombres = [];
    let total = 0;
    vals.forEach(function (r, i) {
      if (ids.indexOf(String(r[0])) < 0 || String(r[1]) !== l.lista || String(r[6]) === 'Comprado') return;
      const precio = data.modo === 'items' ? Math.max(0, num_(precios[String(r[0])])) : '';
      if (precio !== '') total += precio;
      nombres.push(r[2] + (num_(r[3]) > 1 ? ' ×' + num_(r[3]) : ''));
      sh.getRange(i + 2, 7, 1, 5).setValues([['Comprado', yo.perfil, new Date(), precio, movId]]);
    });
    if (data.modo !== 'items') total = Math.max(0, num_(data.total));
    if (total > 0) {
      const tiene = function (c) { return D.cats.some(function (x) { return x.nombre === c; }); };
      const cat = tiene(data.cat) ? data.cat : (tiene('Mercado') ? 'Mercado' : (D.cats[0] ? D.cats[0].nombre : 'Mercado'));
      const mov = { id: movId, fecha: hoy, tipo: 'Gasto', monto: total, moneda: 'COP', cat: cat, medio: data.medio || '', cuotas: 1,
        desc: ('Compra ' + l.lista + ': ' + nombres.join(', ')).slice(0, 200) };
      agregar_(ss, 'Movimientos', [filaMovimiento_(mov, yo.perfil, D.cfg.tasas, hoy)]);
    }
    return { total: total, productos: nombres.length };
  });
}

/* ---------- Preferencias del propio perfil ---------- */
function perfilSet_(ss, yo, data) {
  return conBloqueo_(function () {
    const sh = ss.getSheetByName('Perfiles');
    const ancho = HOJAS.Perfiles.length;
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, ancho).getValues();
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0]).trim() !== yo.perfil) continue;
      if (data.monedas) {
        const m = data.monedas.map(String).filter(function (x, j, a) { return MONEDAS.indexOf(x) >= 0 && a.indexOf(x) === j; });
        if (m.length !== 2) throw new Error('Elige exactamente dos monedas');
        vals[i][4] = m.join(', ');
      }
      if (data.idioma) vals[i][7] = data.idioma === 'en' ? 'en' : 'es';
      if (data.notificar !== undefined) {
        vals[i][5] = data.notificar ? 'SI' : 'NO';
        if (data.notificar && !String(vals[i][6] || '').trim()) vals[i][6] = 'fin-' + Utilities.getUuid().replace(/-/g, '').slice(0, 18);
      }
      sh.getRange(i + 2, 1, 1, ancho).setValues([vals[i]]);
      return { monedas: lista_(vals[i][4]), notificar: esSi_(vals[i][5]), tema: String(vals[i][6] || '') };
    }
    throw new Error('Perfil no encontrado');
  });
}

/* =========================================================================
 * ADMINISTRACIÓN (solo J)
 * ========================================================================= */

function adminSet_(ss, yo, data) {
  if (!yo.admin) throw new Error('Solo el administrador');
  return conBloqueo_(function () {
    const nombres = perfiles_(ss).map(function (p) { return p.perfil; });
    if (data.perfiles) {
      const sh = ss.getSheetByName('Perfiles');
      const vals = sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS.Perfiles.length).getValues();
      data.perfiles.forEach(function (p) {
        for (let i = 0; i < vals.length; i++) {
          if (String(vals[i][0]).trim() !== p.perfil) continue;
          if (p.ve) vals[i][2] = p.ve.filter(function (n) { return nombres.indexOf(n) >= 0 && n !== p.perfil; }).join(', ');
          if (p.pin) {
            const pin = String(p.pin).trim();
            if (!/^\d{4,8}$/.test(pin)) throw new Error('El PIN debe tener de 4 a 8 dígitos');
            if (vals.some(function (v, j) { return j !== i && String(v[1]).trim() === pin; })) throw new Error('Ese PIN ya lo usa otro perfil');
            vals[i][1] = pin;
          }
        }
      });
      sh.getRange(2, 1, vals.length, HOJAS.Perfiles.length).setValues(vals);
    }
    if (data.listas) {
      const sh = ss.getSheetByName('Listas');
      const previas = listas_(ss);
      const filas = data.listas.filter(function (l) { return l && String(l.lista || '').trim(); }).map(function (l) {
        const ant = previas.filter(function (x) { return x.lista === l.lista; })[0];
        const miembros = (l.miembros || []).filter(function (n) { return nombres.indexOf(n) >= 0; });
        return [String(l.lista).trim().slice(0, 40), miembros.join(', '), (ant ? ant.productos : lista_(PRODUCTOS_BASE)).join(', ')];
      });
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS.Listas.length).clearContent();
      if (filas.length) sh.getRange(2, 1, filas.length, HOJAS.Listas.length).setValues(filas);
    }
    return { ok: true };
  });
}

/* =========================================================================
 * LÓGICA PURA (sin acceso a Google; se puede probar fuera de Apps Script)
 * ========================================================================= */

function indice_(lista) { const o = {}; lista.forEach(function (x) { o[x.nombre] = x; }); return o; }
function pad_(n) { return (n < 10 ? '0' : '') + n; }
function diasMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function sumarMeses(ym, k) {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + k;
  return (y + Math.floor(m / 12)) + '-' + pad_(((m % 12) + 12) % 12 + 1);
}
function diaEn(ym, dia) { return ym + '-' + pad_(Math.min(Math.max(1, dia), diasMes(Number(ym.slice(0, 4)), Number(ym.slice(5, 7))))); }
function difDias(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}
/** Mes (AAAA-MM) del corte que incluye una compra hecha en `fecha` con la tarjeta `medio`. */
function corteDe(fecha, medio) { const ym = fecha.slice(0, 7); return fecha <= diaEn(ym, medio.corte || 31) ? ym : sumarMeses(ym, 1); }
/** Fecha límite de pago del extracto cuyo corte cae en `corteYM`. */
function fechaPago(corteYM, medio) { return diaEn(sumarMeses(corteYM, medio.mesSiguiente ? 1 : 0), medio.pago || 28); }
function sumar_(arr, f) { return arr.reduce(function (s, x) { return s + (f ? f(x) : x); }, 0); }
function fmt_(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

/** Gasto que "consume" cada mes: compras de contado por fecha y compras a cuotas por cuota. */
function consumos_(D, mes) {
  const lista = [];
  D.movs.forEach(function (m) {
    if ((m.tipo === 'Gasto' || m.tipo === 'Fijo') && m.cuotas <= 1 && m.fecha.slice(0, 7) === mes) lista.push({ tipo: m.tipo, cat: m.cat, medio: m.medio, cop: m.cop, ref: m.ref });
  });
  D.cuotas.forEach(function (c) {
    for (let k = 0; k < c.n; k++) if (sumarMeses(c.mes1, k) === mes) lista.push({ tipo: 'Cuota', cat: c.cat, medio: c.tarjeta, cop: c.cuota, ref: c.desc });
  });
  return lista;
}

/** Estado de cada tarjeta: extractos, saldo por pagar y deuda en cuotas futuras. */
function tarjetas_(D, hoy) {
  return D.medios.filter(function (t) { return t.tipo === 'Crédito' && t.activo; }).map(function (t) {
    const ext = {};
    D.movs.forEach(function (m) {
      if ((m.tipo === 'Gasto' || m.tipo === 'Fijo') && m.medio === t.nombre && m.cuotas <= 1) { const k = corteDe(m.fecha, t); ext[k] = (ext[k] || 0) + m.cop; }
    });
    let cuotasFuturas = 0, cuotasPend = 0, cuotasTot = 0;
    D.cuotas.forEach(function (c) {
      if (c.tarjeta !== t.nombre) return;
      for (let k = 0; k < c.n; k++) {
        const ym = sumarMeses(c.mes1, k);
        ext[ym] = (ext[ym] || 0) + c.cuota; cuotasTot++;
        if (fechaPago(ym, t) >= hoy) cuotasPend++;
      }
    });
    let pagado = sumar_(D.movs.filter(function (m) { return m.tipo === 'PagoTC' && m.ref === t.nombre; }), function (m) { return m.cop; });
    const corteHoy = corteDe(hoy, t);
    const extractos = [];
    Object.keys(ext).sort().forEach(function (ym) {
      const monto = ext[ym];
      if (ym > corteHoy) { cuotasFuturas += monto; return; }
      const aplicado = Math.min(pagado, monto); pagado -= aplicado;
      const fp = fechaPago(ym, t);
      extractos.push({ corte: diaEn(ym, t.corte), pago: fp, monto: monto, pendiente: monto - aplicado, abierto: ym === corteHoy, vencido: fp < hoy && monto - aplicado > 0 });
    });
    const pendientes = extractos.filter(function (e) { return e.pendiente > 0; });
    const cerrados = pendientes.filter(function (e) { return !e.abierto; });
    return {
      nombre: t.nombre, corte: t.corte, diaPago: t.pago, tasa: t.tasa,
      proximo: cerrados[0] || pendientes[0] || null,
      porPagarTotal: sumar_(pendientes, function (e) { return e.pendiente; }) + cuotasFuturas,
      cuotasFuturas: cuotasFuturas, cuotasPendientes: cuotasPend, cuotasTotales: cuotasTot,
      interesEstimado: Math.round(cuotasFuturas * (t.tasa || 0) / 100), extractos: pendientes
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

/** Plan del mes: ingreso esperado − fijos − cuotas − metas. */
function plan_(D, mes) {
  const N = D.cfg.mesesHistoria;
  const histIng = [], histFijo = {};
  for (let k = 1; k <= N; k++) {
    const ym = sumarMeses(mes, -k);
    const ing = sumar_(D.movs.filter(function (m) { return m.tipo === 'Ingreso' && m.fecha.slice(0, 7) === ym; }), function (m) { return m.cop; });
    if (ing) histIng.push(ing);
    consumos_(D, ym).forEach(function (x) {
      if (x.tipo === 'Fijo') { histFijo[x.ref] = histFijo[x.ref] || {}; histFijo[x.ref][ym] = (histFijo[x.ref][ym] || 0) + x.cop; }
    });
  }
  const esperado = sumar_(D.ingresos.filter(function (i) { return i.activo; }), function (i) { return i.monto * Math.max(1, i.dias.length); });
  const ingresoBase = esperado || (histIng.length ? sumar_(histIng) / histIng.length : 0);
  const estFijo = {};
  D.fijos.filter(function (f) { return f.activo; }).forEach(function (f) {
    const h = histFijo[f.nombre];
    if (f.variable && h) { const v = Object.keys(h).map(function (k) { return h[k]; }); estFijo[f.nombre] = Math.round(sumar_(v) / v.length); }
    else estFijo[f.nombre] = f.monto;
  });
  const fijos = sumar_(Object.keys(estFijo).map(function (k) { return estFijo[k]; }));
  const cuotas = sumar_(consumos_(D, mes).filter(function (x) { return x.tipo === 'Cuota'; }), function (x) { return x.cop; });
  const metas = sumar_(D.metas.filter(function (m) { return m.activa && m.tipo !== 'Tarjetas'; }), function (m) { return m.aporte; });
  return { ingresoBase: Math.round(ingresoBase), fijos: Math.round(fijos), cuotas: cuotas, metas: metas, bolsa: Math.round(ingresoBase - fijos - cuotas - metas) };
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
  const gastosPrev = sumar_(consumos_(D, sumarMeses(mes, -1)), function (x) { return x.cop; });

  // Presupuesto: el que el usuario guardó para el mes (o el último anterior, copiado). Sin cálculo automático.
  const P = presupuestoMes_(D, mes);
  const tope = {};
  P.items.forEach(function (x) { tope[x.cat] = x.monto; });
  const gastadoCat = {};
  cons.forEach(function (x) { if (x.tipo === 'Gasto') gastadoCat[x.cat] = (gastadoCat[x.cat] || 0) + x.cop; });
  const presupuesto = D.cats.filter(function (c) { return c.activa; }).map(function (c) {
    const t = tope[c.nombre] || 0, g = gastadoCat[c.nombre] || 0;
    return { cat: c.nombre, color: c.color, gastado: g, tope: t || null, pct: t ? Math.round(g / t * 100) : null };
  }).filter(function (p) { return p.gastado > 0 || p.tope; })
    .sort(function (a, b) { return (b.pct === null ? -1 : b.pct) - (a.pct === null ? -1 : a.pct) || b.gastado - a.gastado; });

  const porMedio = {};
  cons.forEach(function (x) { const k = x.medio || '—'; porMedio[k] = (porMedio[k] || 0) + x.cop; });
  const medios = Object.keys(porMedio).map(function (k) { return { medio: k, cop: porMedio[k], pct: gastos ? Math.round(porMedio[k] / gastos * 100) : 0 }; })
    .sort(function (a, b) { return b.cop - a.cop; });

  const tarjetas = tarjetas_(D, hoy);
  const metas = D.metas.filter(function (m) { return m.activa; }).map(function (m) {
    const aportesMes = sumar_(D.movs.filter(function (x) { return x.tipo === 'Meta' && x.ref === m.nombre && enMes(x); }), function (x) { return x.cop; });
    if (m.tipo === 'Tarjetas') {
      const tot = sumar_(tarjetas, function (t) { return t.cuotasTotales; }), pend = sumar_(tarjetas, function (t) { return t.cuotasPendientes; });
      return { nombre: m.nombre, tipo: m.tipo, pct: tot ? Math.round((tot - pend) / tot * 100) : 100, cuotasPendientes: pend,
        deuda: sumar_(tarjetas, function (t) { return t.porPagarTotal; }), aportesMes: 0 };
    }
    if (m.tipo === 'Crédito') return { nombre: m.nombre, tipo: m.tipo, pct: m.inicial ? Math.round((m.inicial - m.saldo) / m.inicial * 100) : 0, saldo: m.saldo, inicial: m.inicial, aportesMes: aportesMes };
    return { nombre: m.nombre, tipo: m.tipo, pct: m.inicial ? Math.round(m.saldo / m.inicial * 100) : 0, saldo: m.saldo, inicial: m.inicial, aportesMes: aportesMes };
  });

  // Gasto diario: lo que se pagó cada día (gastos y fijos por su valor completo, sin cuotas de compras anteriores)
  const y = Number(mes.slice(0, 4)), mm = Number(mes.slice(5, 7));
  const ultimo = mes < hoy.slice(0, 7) ? diasMes(y, mm) : mes === hoy.slice(0, 7) ? Number(hoy.slice(8, 10)) : 0;
  const diario = [];
  for (let d = 1; d <= ultimo; d++) diario.push({ fecha: mes + '-' + pad_(d), cop: 0, n: 0 });
  D.movs.forEach(function (m) {
    if ((m.tipo !== 'Gasto' && m.tipo !== 'Fijo') || !enMes(m)) return;
    const x = diario[Number(m.fecha.slice(8, 10)) - 1];
    if (x) { x.cop += m.cop; x.n++; }
  });

  const movimientos = D.movs.filter(enMes).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }).slice(0, 80)
    .map(function (m) { return { id: m.id, fecha: m.fecha, tipo: m.tipo, cop: m.cop, cat: m.cat, medio: m.medio, desc: m.desc, ref: m.ref, cuotas: m.cuotas }; });

  return {
    mes: mes, hoy: hoy, ingresos: ingresos, gastos: gastos, gastoVar: gastoVar, gastoFijos: gastoFijos, gastoCuotas: gastoCuotas,
    metas: metasReal, disponible: ingresos - gastos - metasReal,
    gastosPrev: gastosPrev, variacion: gastosPrev ? Math.round((gastos - gastosPrev) / gastosPrev * 100) : null,
    plan: plan_(D, mes), presupuesto: presupuesto, diario: diario, presupuestoCopiado: P.copiado,
    fijos: estadoFijos_(D, mes, hoy), tarjetas: tarjetas, metasLista: metas, medios: medios, movimientos: movimientos
  };
}

function bootstrap_(ss, yo, hoy) {
  const D = cargar_(ss, yo.perfil);
  const desde = new Date(Date.UTC(+hoy.slice(0, 4), +hoy.slice(5, 7) - 1, +hoy.slice(8, 10) - 90)).toISOString().slice(0, 10);
  const cuenta = {};
  D.movs.forEach(function (m) { if (m.tipo === 'Gasto' && m.fecha >= desde) { const k = m.cat + '|' + m.medio; cuenta[k] = (cuenta[k] || 0) + 1; } });
  const atajos = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; }).slice(0, 5)
    .map(function (k) { const p = k.split('|'); return { cat: p[0], medio: p[1] }; });
  const r = {
    perfil: yo.perfil, admin: yo.admin, visibles: yo.visibles, hoy: hoy, tasaUSD: D.cfg.tasaUSD, tasas: D.cfg.tasas,
    monedas: yo.monedas, notificar: yo.notificar, tema: yo.tema, monedasDisponibles: MONEDAS,
    categorias: D.cats, medios: D.medios, fijos: D.fijos,
    ingresos: D.ingresos.map(function (i) { return { nombre: i.nombre, monto: i.monto, dias: i.dias.join(' y '), medio: i.medio, activo: i.activo }; }),
    metas: D.metas, atajos: atajos,
    listas: misListas_(ss, yo).map(function (l) { return { lista: l.lista, miembros: l.miembros }; })
  };
  if (yo.admin) {
    r.hojaUrl = ss.getUrl();
    r.adminPerfiles = perfiles_(ss).map(function (p) { return { perfil: p.perfil, ve: p.ve, admin: p.admin }; });
    r.adminListas = listas_(ss).map(function (l) { return { lista: l.lista, miembros: l.miembros }; });
  }
  return r;
}

/* =========================================================================
 * AVISOS EN GOOGLE CALENDAR (solo el perfil administrador)
 * ========================================================================= */

function actualizarCalendario() {
  const ss = libro_();
  const D = cargar_(ss, adminNombre_(ss));
  const hoy = hoyStr_();
  const cal = CalendarApp.getCalendarsByName(D.cfg.calendario)[0] || CalendarApp.createCalendar(D.cfg.calendario, { color: CalendarApp.Color.BLUE });
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const fin = new Date(ini.getTime() + 45 * 86400000);
  cal.getEvents(ini, fin).forEach(function (ev) { if (String(ev.getDescription()).indexOf(MARCA) >= 0) ev.deleteEvent(); });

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
      if (e.abierto || dias < 0 || dias > 40) return;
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
