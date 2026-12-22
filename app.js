/* Finanzas personales v2 — perfiles, presupuesto, compras e inglés. Funciona sin conexión. */
'use strict';

/* URL de tu aplicación web de Apps Script */
const API_URL = 'https://script.google.com/macros/s/AKfycbwl7_allx-k7RKgAax43w9VoNmsvd7bgsFNGZZxGGNznp8aPW2nOCBFPVeQ7vqBtdbZmw/exec';

/* ---------- utilidades ---------- */
const $ = (s) => document.querySelector(s);
const guardar = (k, v) => { try { localStorage.setItem('fin2_' + k, JSON.stringify(v)); } catch (e) {} };
const leer = (k, d) => { try { const v = localStorage.getItem('fin2_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const sumarMes = (ym, k) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const SIMBOLO = { COP: '$', USD: 'US$', THB: '฿', EUR: '€' };
const PALETA = ['#355C7D', '#F67280', '#6C5B7B', '#C06C84', '#F8B195'];
const tinte = (c) => /^#[0-9a-f]{3,8}$/i.test(String(c).trim()) ? `background:color-mix(in srgb, ${String(c).trim()} 18%, #FFFFFF)` : '';

/* ---------- estado ---------- */
const S = {
  lang: leer('lang', (navigator.language || 'es').toLowerCase().startsWith('en') ? 'en' : 'es'),
  ses: leer('ses', null),          // { token, perfil, admin }
  boot: leer('boot', null),
  cola: leer('cola', []),
  res: leer('res', {}),            // resúmenes por "perfil|mes"
  compras: leer('compras', null),
  tab: 'registrar', vista: null,   // vista: ajustes | editor | presupuesto | comprar
  mes: hoy().slice(0, 7), ver: null,
  pin: '', sincronizando: false, f: null,
  listaSel: leer('listaSel', null), marcados: {},
  edit: null, pres: null, comp: null, admin: null, diaSel: null, monedasSel: []
};

/* ---------- idioma ---------- */
const t = (k, vars) => { let s = (TXT[S.lang] && TXT[S.lang][k]) || TXT.es[k] || k; if (vars) Object.keys(vars).forEach((v) => { s = s.replace('{' + v + '}', vars[v]); }); return s; };
const tn = (nombre) => (S.lang === 'en' && NOMBRES_EN[nombre]) ? NOMBRES_EN[nombre] : nombre;
const loc = () => (S.lang === 'en' ? 'en-US' : 'es-CO');
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString(loc());
const money = (n) => (n < 0 ? '−$' : '$') + fmt(Math.abs(n));
const corto = (n) => { const a = Math.abs(n); const dec = S.lang === 'en' ? '.' : ','; const s = a >= 1e6 ? (a / 1e6).toFixed(1).replace('.', dec) + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'k' : fmt(a); return (n < 0 ? '−$' : '$') + s; };
const nombreMes = (ym) => MESES_TXT[S.lang][Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
const fechaCorta = (f) => { const p = String(f).slice(0, 10).split('-'); const m = MESES_TXT[S.lang][Number(p[1]) - 1].slice(0, 3); return S.lang === 'en' ? m + ' ' + Number(p[2]) : Number(p[2]) + ' ' + m; };
const fechaLocal = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const cuando = (iso) => {
  const d = new Date(iso); if (isNaN(d)) return '';
  const h = d.toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' });
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  const ds = fechaLocal(d);
  if (ds === hoy()) return t('hoy') + ' ' + h;
  if (ds === fechaLocal(ayer)) return (S.lang === 'en' ? 'yesterday ' : 'ayer ') + h;
  return fechaCorta(ds);
};

const activos = (k) => ((S.boot && S.boot[k]) || []).filter((x) => x.activo !== false && x.activa !== false);
const misMonedas = () => (S.boot && S.boot.monedas && S.boot.monedas.length === 2 ? S.boot.monedas : ['COP', 'USD']);
const tasaDe = (m) => (m === 'COP' ? 1 : ((S.boot && S.boot.tasas && S.boot.tasas[m]) || (m === 'USD' && S.boot && S.boot.tasaUSD) || 0));
function nuevoForm(tipo) {
  const medios = activos('medios');
  const base = medios.find((m) => m.nombre === 'Bold') || medios.find((m) => m.tipo !== 'Crédito') || medios[0];
  return { tipo: tipo || 'Gasto', monto: '', moneda: misMonedas()[0], cat: null, medio: base ? base.nombre : null, cuotas: 1, desc: '', fecha: hoy(), ref: null };
}
S.f = nuevoForm();

/* ---------- API ---------- */
async function api(action, data) {
  const body = { action, data: data || {} };
  if (S.ses) body.token = S.ses.token;
  const r = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) {
    if (j.error === 'SESION') cerrarSesion(true);
    const e = new Error(j.error || 'Error'); e.codigo = j.error; throw e;
  }
  return j.data;
}

async function sincronizar(silencioso) {
  if (S.sincronizando || !S.cola.length || !navigator.onLine || !S.ses) { pintarEstado(); return; }
  S.sincronizando = true; pintarEstado();
  try {
    const r = await api('sync', { movs: S.cola.slice(0, 40) });
    const ok = new Set(r.aceptados);
    S.cola = S.cola.filter((m) => !ok.has(m.id)); guardar('cola', S.cola);
    if (r.alertas && r.alertas.length) toast(r.alertas.map((a) => `${tn(a.cat)} ${t('vaEn')} ${a.pct}% ${t('delPresupuesto')}`).join(' · '), 4500);
    else if (!silencioso) toast(t('sincronizado'));
    limpiarResumenesPropios();
    if (S.cola.length) setTimeout(() => sincronizar(true), 300);
    else if (S.tab !== 'registrar' && !S.vista) cargarResumen();
  } catch (e) {
    if (!silencioso) toast(t('colaFallo'));
  } finally { S.sincronizando = false; pintarEstado(); }
}
function limpiarResumenesPropios() {
  if (!S.ses) return;
  Object.keys(S.res).forEach((k) => { if (k.startsWith(S.ses.perfil + '|')) delete S.res[k]; });
  guardar('res', S.res);
}

async function cargarBoot() {
  try {
    S.boot = await api('bootstrap'); guardar('boot', S.boot);
    if (!S.f.medio) S.f = nuevoForm(S.f.tipo);
    if (S.ver && !(S.boot.visibles || []).includes(S.ver)) S.ver = null;
    if (S.tab === 'registrar' && !S.vista) render();
  } catch (e) { /* sin red: usamos lo guardado */ }
}

const perfilVista = () => S.ver || (S.ses && S.ses.perfil);
const claveRes = (mes) => perfilVista() + '|' + (mes || S.mes);
async function cargarResumen() {
  const mes = S.mes, perfil = perfilVista(), k = claveRes(mes);
  try {
    const r = await api('resumen', { mes, perfil });
    S.res[k] = r; guardar('res', S.res);
    if (claveRes() === k && !S.vista && ['mes', 'pagos', 'metas'].includes(S.tab)) render();
  } catch (e) {
    if (!S.res[k] && !S.vista && ['mes', 'pagos', 'metas'].includes(S.tab)) $('#app').innerHTML = cabecera(t(S.tab)) + `<div class="cuerpo"><p class="vacio">${t('sinConexionMes')}</p></div>`;
  }
}

async function cargarCompras() {
  try { S.compras = await api('compras_get'); guardar('compras', S.compras); if (S.tab === 'compras' && !S.vista) render(); }
  catch (e) { if (S.tab === 'compras' && !S.compras) toast(t('necesitaConexion')); }
}

/* ---------- UI general ---------- */
let tToast;
function toast(msg, ms) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => { el.hidden = true; }, ms || 2200); }
function abrirModal(html) { const m = $('#modal'); m.innerHTML = `<div class="hoja" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; const i = m.querySelector('input,textarea'); if (i) setTimeout(() => i.focus(), 50); }
function cerrarModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function pintarEstado() {
  const el = document.getElementById('estado'); if (!el) return;
  const n = S.cola.length;
  el.hidden = !n && navigator.onLine;
  el.textContent = !navigator.onLine ? `${t('offline')}${n ? ' · ' + n : ''}` : S.sincronizando ? t('enviando') : `${n} ${t('enCola')}`;
}
const engrane = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg>';
const langToggle = (claro) => `<span class="moneda${claro ? ' claro' : ''}"><button class="${S.lang === 'es' ? 'on' : ''}" data-act="lang" data-v="es">${claro ? 'Español' : 'ES'}</button><button class="${S.lang === 'en' ? 'on' : ''}" data-act="lang" data-v="en">${claro ? 'English' : 'EN'}</button></span>`;
function barraSuperior() {
  const p = S.ses.perfil;
  return `<div class="fila">
    <span class="perfil-chip"><span class="avatar">${esc(p[0])}</span>${esc(p)}</span>
    <span class="fila" style="gap:8px"><button id="estado" class="estado" data-act="sync" hidden></button>${langToggle(false)}
      <button class="icono" data-act="ajustes" aria-label="${t('ajustes')}">${engrane}</button></span>
  </div>`;
}
function selectorPerfil() {
  const vis = (S.boot && S.boot.visibles) || [];
  if (!vis.length) return '';
  const actual = perfilVista();
  return `<div class="perfiles">${[S.ses.perfil].concat(vis).map((p) => `<button class="${p === actual ? 'on' : ''}" data-act="ver" data-v="${esc(p)}">${p === S.ses.perfil ? t('mio') : esc(p)}</button>`).join('')}</div>`;
}
function cabecera(titulo, extra) { return `<div class="cab">${barraSuperior()}${titulo ? `<h1 class="titulo">${esc(titulo)}</h1>` : ''}${extra || ''}</div>`; }
const soloLectura = () => perfilVista() !== S.ses.perfil;

function render() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll('#nav button').forEach((b) => { b.classList.toggle('on', b.dataset.v === S.tab); b.textContent = t(b.dataset.v); });
  if (!S.ses) { $('#nav').hidden = true; $('#app').innerHTML = vistaLogin(); return; }
  $('#nav').hidden = !!S.vista;
  const v = S.vista ? { ajustes: vistaAjustes, editor: vistaEditor, presupuesto: vistaPresupuesto, comprar: vistaComprar }[S.vista]
    : { registrar: vistaRegistrar, mes: vistaMes, pagos: vistaPagos, metas: vistaMetas, compras: vistaCompras }[S.tab];
  $('#app').innerHTML = v();
  pintarEstado();
}

/* ---------- Ingreso con PIN ---------- */
function vistaLogin() {
  const dots = [0, 1, 2, 3, 4, 5].map((i) => `<span class="dot ${i < S.pin.length ? 'on' : ''}"></span>`).join('');
  return `<div class="cab" style="padding:28px 20px 32px">
    <div class="fila" style="justify-content:flex-end">${langToggle(false)}</div>
    <h1 class="grande" style="font-size:30px">${t('hola')}</h1><span class="sub" style="font-size:14px;line-height:1.45">${t('pinIntro')}</span></div>
  <div class="cuerpo" style="gap:24px;padding-top:28px">
    <div class="dots" aria-label="PIN">${dots}</div>
    ${teclado('pin', false)}
    <button class="cta" data-act="login" ${S.pin.length < 4 ? 'disabled' : ''}>${t('entrar')}</button>
    <p class="vacio" style="text-align:center">${t('sinPin')}</p>
  </div>`;
}
function teclado(ctx, decimales) {
  const ks = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const izq = ctx === 'pin' ? '<span></span>' : decimales ? `<button data-act="tecla" data-ctx="${ctx}" data-v=".">${S.lang === 'en' ? '.' : ','}</button>` : `<button data-act="tecla" data-ctx="${ctx}" data-v="000">000</button>`;
  return `<div class="teclado">${ks.map((n) => `<button data-act="tecla" data-ctx="${ctx}" data-v="${n}">${n}</button>`).join('')}${izq}<button data-act="tecla" data-ctx="${ctx}" data-v="0">0</button><button data-act="tecla" data-ctx="${ctx}" data-v="del" aria-label="⌫">⌫</button></div>`;
}
function teclear(actual, v, decimales, max) {
  let m = actual;
  if (v === 'del') return m.slice(0, -1);
  if (v === '.') return decimales && !m.includes('.') ? (m || '0') + '.' : m;
  if (m.length >= (max || 12)) return m;
  if (m.includes('.') && m.split('.')[1].length >= 2) return m;
  m = (m === '0' ? '' : m) + v;
  return max ? m.slice(0, max) : m.replace(/^0+(?=\d)/, '');
}

/* ---------- Registrar ---------- */
const medioEsCredito = (n) => { const m = activos('medios').find((x) => x.nombre === n); return !!m && m.tipo === 'Crédito'; };
const atajosValidos = () => ((S.boot && S.boot.atajos) || []).filter((a) => activos('categorias').some((c) => c.nombre === a.cat) && activos('medios').some((m) => m.nombre === a.medio));
function vistaRegistrar() {
  const f = S.f, b = S.boot || {};
  const sep = S.lang === 'en' ? '.' : ',';
  if (!misMonedas().includes(f.moneda)) f.moneda = misMonedas()[0];
  const sim = SIMBOLO[f.moneda] || '$';
  const montoTxt = !f.monto ? sim + '0'
    : f.moneda !== 'COP' ? sim + (f.monto.includes('.') ? Number(f.monto.split('.')[0]).toLocaleString(loc()) + sep + f.monto.split('.')[1] : Number(f.monto).toLocaleString(loc())) : '$' + fmt(f.monto);
  const conv = f.moneda !== 'COP' && f.monto ? `<span class="conv">≈ ${money(Number(f.monto) * tasaDe(f.moneda))} COP</span>` : '';
  let selector = '';
  if (f.tipo === 'Gasto') {
    const atajos = atajosValidos();
    selector = `${atajos.length ? `<div class="chips">${atajos.map((a, i) => `<button class="chip atajo" data-act="atajo" data-v="${i}">★ ${esc(tn(a.cat))} · ${esc(tn(a.medio))}</button>`).join('')}</div>` : ''}
      <p class="etq">${t('categoria')}</p>
      <div class="chips">${activos('categorias').map((c) => `<button class="chip tinte ${f.cat === c.nombre ? 'on' : ''}" style="${f.cat === c.nombre ? '' : tinte(c.color)}" data-act="cat" data-v="${esc(c.nombre)}">${esc(tn(c.nombre))}</button>`).join('')}</div>`;
  } else if (f.tipo === 'Ingreso') {
    const fuentes = activos('ingresos').map((i) => i.nombre).concat(['Bono', 'Freelance', 'Otro']);
    selector = `<p class="etq">${t('fuente')}</p><div class="chips">${fuentes.map((n) => `<button class="chip ${f.cat === n ? 'on' : ''}" data-act="cat" data-v="${esc(n)}">${esc(tn(n))}</button>`).join('')}</div>`;
  } else if (f.tipo === 'Fijo') {
    selector = `<p class="etq">${t('pagoFijo')}</p><div class="chips">${activos('fijos').map((x) => `<button class="chip ${f.ref === x.nombre ? 'on' : ''}" data-act="fijo" data-v="${esc(x.nombre)}">${esc(tn(x.nombre))}</button>`).join('')}</div>`;
  } else {
    const metas = activos('metas').filter((m) => m.tipo !== 'Tarjetas');
    const sel = metas.find((x) => x.nombre === f.ref);
    selector = `<p class="etq">${t('meta')}</p><div class="chips">${metas.map((x) => `<button class="chip ${f.ref === x.nombre ? 'on' : ''}" data-act="meta" data-v="${esc(x.nombre)}">${esc(tn(x.nombre))}</button>`).join('')}</div>
      ${sel && sel.tipo === 'Crédito' ? `<span class="vacio">${t('abonoCapital')}</span>` : ''}`;
  }
  const medios = activos('medios').filter((m) => (f.tipo === 'Ingreso' || f.tipo === 'Meta') ? m.tipo !== 'Crédito' : true);
  const credito = (f.tipo === 'Gasto' || f.tipo === 'Fijo') && medioEsCredito(f.medio);
  const etqMedio = f.tipo === 'Ingreso' ? t('llegoA') : f.tipo === 'Meta' ? t('saleDe') : t('pagadoCon');
  const btn = { Gasto: 'guardarGasto', Ingreso: 'guardarIngreso', Fijo: 'guardarFijo', Meta: 'guardarMeta' }[f.tipo];
  return `<div class="cab">${barraSuperior()}
    <div class="seg">${['Gasto', 'Ingreso', 'Fijo'].map((v) => `<button class="${f.tipo === v ? 'on' : ''}" data-act="tipo" data-v="${v}">${t(v)}</button>`).join('')}</div>
    <div class="monto"><output aria-live="polite">${montoTxt}</output>
      <div class="moneda">${misMonedas().map((m) => `<button class="${f.moneda === m ? 'on' : ''}" data-act="moneda" data-v="${m}">${m}</button>`).join('')}</div>${conv}</div>
  </div>
  <div class="cuerpo">
    ${selector}
    <p class="etq">${etqMedio}</p>
    <div class="chips">${medios.map((m) => `<button class="chip oscuro ${f.medio === m.nombre ? 'on' : ''}" data-act="medio" data-v="${esc(m.nombre)}">${esc(tn(m.nombre))}</button>`).join('')}</div>
    ${credito ? `<div class="paso"><span class="etq">${t('cuotas')}</span><button data-act="cuotas" data-v="-1" aria-label="−">−</button><b>${f.cuotas}</b><button data-act="cuotas" data-v="1" aria-label="+">+</button>${f.cuotas > 1 && f.monto ? `<span class="vacio">${money(Number(f.monto) * tasaDe(f.moneda) / f.cuotas)} ${t('porMes')}</span>` : ''}</div>` : ''}
    <input class="texto" data-campo="desc" aria-label="${t('descripcion')}" placeholder="${t('descripcion')}" value="${esc(f.desc)}" maxlength="120">
    <label class="fila etq">${t('fecha')}<input class="campo-fecha" type="date" data-campo="fecha" value="${esc(f.fecha)}" max="${hoy()}"></label>
    ${teclado('monto', f.moneda !== 'COP')}
    <button class="cta" data-act="guardar">${t(btn)}</button>
  </div>`;
}

function validar(f) {
  if (!Number(f.monto)) return t('errValor');
  if (f.tipo === 'Gasto' && !f.cat) return t('errCat');
  if (f.tipo === 'Fijo' && !f.ref) return t('errFijo');
  if (f.tipo === 'Meta' && !f.ref) return t('errMeta');
  if (!f.medio) return t('errMedio');
  return null;
}
function encolar(mov) { S.cola.push(mov); guardar('cola', S.cola); if (navigator.onLine) sincronizar(true); else pintarEstado(); }
function guardarForm() {
  const f = S.f, err = validar(f);
  if (err) return toast(err);
  const fijo = f.tipo === 'Fijo' ? (activos('fijos').find((x) => x.nombre === f.ref) || {}) : {};
  const mov = {
    id: uid(), fecha: f.fecha || hoy(), tipo: f.tipo, monto: Number(f.monto), moneda: f.moneda, tasa: f.moneda !== 'COP' ? tasaDe(f.moneda) : '',
    cat: f.tipo === 'Fijo' ? (fijo.cat || '') : (f.tipo === 'Meta' ? 'Metas' : f.cat || ''), medio: f.medio,
    cuotas: (f.tipo === 'Gasto' || f.tipo === 'Fijo') && medioEsCredito(f.medio) ? f.cuotas : 1, desc: f.desc.trim(), ref: f.tipo === 'Fijo' || f.tipo === 'Meta' ? f.ref : ''
  };
  encolar(mov);
  toast(navigator.onLine ? t('guardado') : t('guardadoOffline'));
  const tipo = f.tipo; S.f = nuevoForm(tipo); render();
}
function sugerirMetas(ingreso) {
  const r = S.res[S.ses.perfil + '|' + hoy().slice(0, 7)];
  const ya = (n) => { const m = r && r.metasLista.find((x) => x.nombre === n); return m ? m.aportesMes || 0 : 0; };
  const metas = activos('metas').filter((m) => m.tipo !== 'Tarjetas').map((m) => Object.assign({}, m, { falta: Math.max(0, m.aporte - ya(m.nombre)) })).filter((m) => m.falta > 0);
  if (!metas.length) return;
  abrirModal(`<h2>${t('apartarTitulo')}</h2><p class="vacio">${t('apartarTexto', { v: money(ingreso.monto * (ingreso.moneda === 'USD' ? S.boot.tasaUSD : 1)) })}</p>
    ${metas.map((m) => `<label class="etq">${esc(tn(m.nombre))}<input class="campo" type="text" inputmode="numeric" data-meta="${esc(m.nombre)}" value="${Math.round(m.falta)}"></label>`).join('')}
    <button class="cta azul" data-act="apartar" data-medio="${esc(ingreso.medio)}">${t('apartar')}</button><button class="mas" data-act="cerrar">${t('ahoraNo')}</button>`);
}

/* ---------- Mes ---------- */
function cabMes(r) {
  return `<div class="cab">${barraSuperior()}${selectorPerfil()}
    <div class="fila"><button class="flecha" data-act="mesNav" data-v="-1" aria-label="‹">‹</button><h1 class="titulo">${nombreMes(S.mes)}</h1><button class="flecha" data-act="mesNav" data-v="1" aria-label="›">›</button></div>
    ${r ? `<div><span class="sub">${t('disponible')}${soloLectura() ? ' · ' + t('soloLectura') : ''}</span><div class="grande">${money(r.disponible)}</div>
      ${r.variacion !== null ? `<span class="sub">${t('gastos')} ${r.variacion > 0 ? '+' : '−'}${Math.abs(r.variacion)}% ${t('vsMesAnterior')}</span>` : ''}</div>
    <div class="kpis"><div><span>${t('ingresos')}</span><b>${corto(r.ingresos)}</b></div><div><span>${t('gastos')}</span><b>${corto(r.gastos)}</b></div><div><span>${t('promDiario')}</span><b>${corto(promedioDiario(r))}</b></div></div>` : `<span class="sub">${t('cargando')}</span>`}
  </div>`;
}
function vistaMes() {
  const r = S.res[claveRes()];
  if (!r) { cargarResumen(); return cabMes(); }
  const ro = soloLectura();
  const colorBarra = (p) => p.pct === null ? '#8FA9C4' : p.pct >= 100 ? 'var(--coral)' : p.pct >= 80 ? 'var(--durazno)' : 'var(--morado)';
  const coloresMedio = ['#355C7D', '#6C5B7B', '#C06C84', '#F67280', '#F8B195', '#8FA9C4'];
  const barras = r.presupuesto.map((p) => `<span class="barra-fila"><span>${esc(tn(p.cat))}</span><span class="barra"><i style="width:${p.pct === null ? 100 : Math.min(100, p.pct)}%;background:${colorBarra(p)}"></i></span><span class="der ${p.pct >= 100 ? 'alerta' : ''}">${p.pct === null ? corto(p.gastado) : p.pct + '%'}</span></span>`).join('');
  return cabMes(r) + `<div class="cuerpo" style="gap:22px">
    <section class="bloque">
      <div class="fila"><h2>${t('presupuesto')}</h2>${ro ? '' : `<button class="enlace" data-act="presupuesto">${t('editar')}</button>`}</div>
      ${ro ? (barras || `<span class="vacio">${t('sinGastos')}</span>`) : `<button class="bloque-boton" data-act="presupuesto">${barras || `<span class="vacio">${t('sinPresupuesto')}</span>`}</button>`}
    </section>
    ${seccionDiario(r)}
    <section class="bloque"><h2>${t('medioPago')}</h2>
      ${r.medios.length ? `<div class="apilada"><div class="col" aria-hidden="true">${r.medios.map((m, i) => `<div style="height:${Math.max(2, m.pct)}%;background:${coloresMedio[i % 6]}"></div>`).join('')}</div>
        <div class="ley">${r.medios.map((m) => `<span><b>${m.pct}%</b> ${esc(tn(m.medio))} · ${corto(m.cop)}</span>`).join('')}</div></div>` : `<span class="vacio">${t('sinDatos')}</span>`}
    </section>
    <section class="sec lista"><h2 class="cab-lista">${t('movimientos')}</h2>
      ${r.movimientos.map((m) => `<div><span class="t"><b>${esc(m.desc || tn(m.ref) || tn(m.cat) || t(m.tipo))}</b><small>${fechaCorta(m.fecha)} · ${t(m.tipo)}${m.cat && m.desc ? ' · ' + esc(tn(m.cat)) : ''} · ${esc(tn(m.medio))}${m.cuotas > 1 ? ' · ' + m.cuotas + ' ' + t('cuotas').toLowerCase() : ''}</small></span>
        <span class="fila"><span class="v">${m.tipo === 'Ingreso' ? '+' : ''}${money(m.cop)}</span>${ro ? '' : `<button class="x" data-act="borrar" data-v="${esc(m.id)}" aria-label="${t('eliminar')}">×</button>`}</span></div>`).join('') || `<div><span class="vacio">${t('sinMovimientos')}</span></div>`}
    </section>
  </div>`;
}

/* ---------- Gasto diario ---------- */
const promedioDiario = (r) => { const d = r.diario || []; return d.length ? d.reduce((s, x) => s + x.cop, 0) / d.length : 0; };
function seccionDiario(r) {
  const d = r.diario || [];
  if (!d.length) return '';
  const max = Math.max(1, ...d.map((x) => x.cop));
  const total = d.reduce((s, x) => s + x.cop, 0);
  const top = d.reduce((a, x) => (x.cop > a.cop ? x : a), d[0]);
  const dim = new Date(Number(r.mes.slice(0, 4)), Number(r.mes.slice(5, 7)), 0).getDate();
  const W = 350, H = 150, base = 128, alto = 110, paso = W / dim, ancho = Math.max(3, paso - 2);
  const sel = d.find((x) => x.fecha === S.diaSel) || (top.cop ? top : null);
  const barras = d.map((x, i) => {
    const h = x.cop ? Math.max(3, x.cop / max * alto) : 0, xi = i * paso + 1, yi = base - h, rr = Math.min(4, ancho / 2, h);
    const on = sel && x.fecha === sel.fecha;
    const forma = h ? `<path d="M${xi},${base} V${yi + rr} Q${xi},${yi} ${xi + rr},${yi} H${xi + ancho - rr} Q${xi + ancho},${yi} ${xi + ancho},${yi + rr} V${base} Z" fill="${on ? '#F67280' : '#355C7D'}"></path>` : '';
    return `<g class="dia-bar" data-act="dia" data-v="${x.fecha}"><rect x="${i * paso}" y="0" width="${paso}" height="${base}" fill="transparent"></rect>${forma}<title>${fechaCorta(x.fecha)} · ${money(x.cop)}</title></g>`;
  }).join('');
  const ticks = [1, 8, 15, 22, dim].map((n) => `<text x="${(n - 1) * paso + paso / 2}" y="${H - 4}" text-anchor="middle">${n}</text>`).join('');
  const lista = d.filter((x) => x.cop).slice().reverse();
  return `<section class="bloque">
    <h2>${t('gastoDiario')}</h2>
    <div class="dia-resumen"><span>${t('totalDias', { n: d.length })}<b>${money(total)}</b></span><span>${t('promDiario')}<b>${money(promedioDiario(r))}</b></span></div>
    <div class="dia-sel" aria-live="polite">${sel ? `<b>${fechaCorta(sel.fecha)}</b> · ${money(sel.cop)}${sel.n ? ' · ' + t('nMovs', { n: sel.n }) : ''}` : t('sinGastos')}</div>
    <svg class="dia-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('gastoDiario')}"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#D9DEE4"></line>${barras}${ticks}</svg>
    <div class="sec lista dia-lista">${lista.map((x) => `<button class="${sel && x.fecha === sel.fecha ? 'on' : ''}" data-act="dia" data-v="${x.fecha}"><span class="t"><b>${fechaCorta(x.fecha)}</b><small>${t('nMovs', { n: x.n })}</small></span><span class="v">${money(x.cop)}</span></button>`).join('') || `<div><span class="vacio">${t('sinGastos')}</span></div>`}</div>
  </section>`;
}

/* ---------- Editor de presupuesto ---------- */
async function abrirPresupuesto() {
  if (!navigator.onLine) return toast(t('necesitaConexion'));
  S.vista = 'presupuesto'; S.pres = null; render(); window.scrollTo(0, 0);
  try { S.pres = await api('presupuesto_get', { mes: S.mes }); render(); } catch (e) { S.vista = null; render(); toast(t('necesitaConexion')); }
}
const leerNumero = (s) => Number(String(s).replace(/[^0-9]/g, '')) || 0;
function vistaPresupuesto() {
  const P = S.pres;
  const cab = `<div class="cab"><div class="fila" style="justify-content:flex-start;gap:8px"><button class="flecha" data-act="volver" aria-label="‹">‹</button><h1 class="titulo" style="text-transform:none">${t('editorPres', { m: nombreMes(S.mes) })}</h1></div>
    ${P ? `<span class="sub">${P.copiado ? t('copiadoDe', { m: nombreMes(P.desde) }) : t('nuevoPres')}</span>` : `<span class="sub">${t('cargando')}</span>`}</div>`;
  if (!P) return cab;
  const total = P.items.reduce((s, x) => s + (Number(x.monto) || 0), 0);
  return cab + `<div class="cuerpo" style="gap:0">
    ${P.items.map((x, i) => `<label class="pres-fila"><span class="punto" style="background:${esc(x.color)}"></span><span>${esc(tn(x.cat))}</span><input class="campo num" inputmode="numeric" data-pres="${i}" value="${x.monto ? fmt(x.monto) : ''}" placeholder="$0"></label>`).join('')}
    <div class="totales"><div class="fila"><span>${t('totalPres')}</span><b id="presTotal">${money(total)}</b></div>
      <div class="fila gris"><span>${t('dispPlan')}</span><span>${money(P.plan.bolsa)}</span></div>
      <div class="fila gris"><span>${t('sinAsignar')}</span><span id="presResto">${money(P.plan.bolsa - total)}</span></div></div>
    <button class="cta azul" data-act="presGuardar">${t('guardarPres')}</button>
  </div>`;
}

/* ---------- Pagos ---------- */
function vistaPagos() {
  S.mes = hoy().slice(0, 7);
  const r = S.res[claveRes()];
  if (!r) { cargarResumen(); return cabecera(t('pagos'), selectorPerfil() + `<span class="sub">${t('cargando')}</span>`); }
  const ro = soloLectura();
  const tcs = r.tarjetas;
  return cabecera(t('pagos'), selectorPerfil() + `<div><span class="sub">${t('porPagarTarjetas')}${ro ? ' · ' + t('soloLectura') : ''}</span><div class="grande">${money(tcs.reduce((s, x) => s + x.porPagarTotal, 0))}</div></div>`) +
  `<div class="cuerpo" style="gap:22px">
    <section class="sec lista"><h2 class="cab-lista">${t('pagosFijosDe', { m: MESES_TXT[S.lang][Number(r.mes.slice(5, 7)) - 1] })}</h2>
      ${r.fijos.map((f) => `<div><span class="t"><b>${esc(tn(f.nombre))}</b><small>${fechaCorta(f.fecha)} · ${f.variable ? t('variable') : money(f.monto)}${f.pagado ? ' · ' + t('pagado') + ' ' + money(f.valorPagado) : f.dias < 0 ? ' · ' + t('vencido') : f.dias === 0 ? ' · ' + t('hoy') : ' · ' + t('enDias', { n: f.dias })}</small></span>
        ${f.pagado ? '<span class="v" style="color:var(--gris)">✓</span>' : ro ? '' : f.variable || !f.monto ? `<button class="btn borde" data-act="pagarFijo" data-v="${esc(f.nombre)}">${t('ingresarValor')}</button>` : `<button class="btn" data-act="pagarFijo" data-v="${esc(f.nombre)}">${t('pagar')}</button>`}</div>`).join('') || `<div><span class="vacio">${t('sinFijos')}</span></div>`}
    </section>
    ${tcs.map((x) => `<section class="sec lista">
      <h2 class="cab-lista">${esc(tn(x.nombre))} <small class="vacio">· ${t('corte')} ${x.corte} · ${x.diaPago >= 28 ? t('finDeMes') : t('pagoDia', { d: x.diaPago })}${x.tasa ? ' · ' + String(x.tasa).replace('.', S.lang === 'en' ? '.' : ',') + t('mv') : ''}</small></h2>
      ${x.extractos.map((e) => `<div><span class="t"><b>${e.abierto ? t('cicloActual') : t('extracto', { f: fechaCorta(e.corte) })}${e.vencido ? `<span class="pill-vencido">${t('VENCIDO')}</span>` : ''}</b><small>${e.abierto ? t('cortaEl', { f: fechaCorta(e.corte) }) : ''}${t('pagarAntes', { f: fechaCorta(e.pago) })}</small></span><span class="v">${money(e.pendiente)}</span></div>`).join('')}
      ${x.cuotasFuturas ? `<div><span class="t"><b>${t('cuotasFuturas')}</b><small>${t('cuotasPendientes', { n: x.cuotasPendientes })}${x.interesEstimado ? t('interesAprox', { v: money(x.interesEstimado) }) : ''}</small></span><span class="v">${money(x.cuotasFuturas)}</span></div>` : ''}
      ${!x.extractos.length && !x.cuotasFuturas ? `<div><span class="vacio">${t('sinSaldo')}</span></div>` : ''}
      ${ro ? '' : `<div><span class="vacio">${t('yaPagaste')}</span><button class="btn" data-act="pagarTC" data-v="${esc(x.nombre)}" data-monto="${x.proximo ? x.proximo.pendiente : 0}">${t('registrarPago')}</button></div>`}
    </section>`).join('')}
  </div>`;
}

/* ---------- Metas ---------- */
function vistaMetas() {
  S.mes = hoy().slice(0, 7);
  const r = S.res[claveRes()];
  if (!r) { cargarResumen(); return cabecera(t('metas'), selectorPerfil() + `<span class="sub">${t('cargando')}</span>`); }
  const ro = soloLectura();
  const fondos = ['#F5E4E9', '#E9E5EE', '#FDEBE2', '#FDE3E6'];
  const detalle = (m) => m.tipo === 'Tarjetas' ? t('cuotasDeuda', { n: m.cuotasPendientes, v: money(m.deuda) })
    : m.tipo === 'Crédito' ? t('saldo', { v: money(m.saldo) }) + ' · ' + t('abonosMes', { v: money(m.aportesMes) }) : t('deDe', { a: money(m.saldo), b: money(m.inicial) });
  return cabecera(t('metas'), selectorPerfil() + `<span class="sub">${t('aportadoMes', { a: money(r.metas), p: money(r.plan.metas) })}${ro ? ' · ' + t('soloLectura') : ''}</span>`) +
  `<div class="cuerpo" style="gap:16px">
    <div class="metas">${r.metasLista.map((m, i) => `<div class="meta" style="background:${fondos[i % 4]}"><span class="etq" style="color:var(--tinta)">${esc(tn(m.nombre))}</span><b>${m.pct}%</b><small>${esc(detalle(m))}</small>
      ${m.tipo !== 'Tarjetas' && !ro ? `<button class="btn mini" style="align-self:flex-start;margin-top:6px" data-act="abonar" data-v="${esc(m.nombre)}">${m.tipo === 'Crédito' ? t('abonarCapital') : t('aportar')}</button>` : ''}</div>`).join('')}</div>
    <section class="sec lista"><h2 class="cab-lista">${t('planMes')}</h2>
      <div><span class="t"><b>${t('ingresoEsperado')}</b></span><span class="v">${money(r.plan.ingresoBase)}</span></div>
      <div><span class="t"><b>${t('pagosFijos')}</b></span><span class="v">−${money(r.plan.fijos)}</span></div>
      <div><span class="t"><b>${t('cuotasTarjetas')}</b></span><span class="v">−${money(r.plan.cuotas)}</span></div>
      <div><span class="t"><b>${t('metas')}</b></span><span class="v">−${money(r.plan.metas)}</span></div>
      <div><span class="t"><b>${t('paraGasto')}</b></span><span class="v">${money(r.plan.bolsa)}</span></div>
    </section>
  </div>`;
}

/* ---------- Compras ---------- */
function listaActual() {
  const ls = (S.compras && S.compras.listas) || [];
  return ls.find((l) => l.lista === S.listaSel) || ls[0] || null;
}
function vistaCompras() {
  if (!S.compras) { cargarCompras(); return cabecera(t('listaFamiliar'), `<span class="sub">${t('cargando')}</span>`); }
  const L = listaActual();
  if (!L) return cabecera(t('listaFamiliar')) + `<div class="cuerpo"><p class="vacio">${t('sinListas')}</p></div>`;
  const ls = S.compras.listas;
  const marcados = L.items.filter((i) => S.marcados[i.id]);
  return cabecera('', `${ls.length > 1 ? `<div class="perfiles">${ls.map((l) => `<button class="${l.lista === L.lista ? 'on' : ''}" data-act="listaSel" data-v="${esc(l.lista)}">${esc(tn(l.lista))}</button>`).join('')}</div>` : ''}
      <div><h1 class="grande" style="font-size:24px">${esc(tn(L.lista))}</h1><span class="sub">${t('compartidaCon', { m: esc(L.miembros.join(', ')) })}</span></div>`) +
  `<div class="cuerpo" style="gap:14px">
    <div class="fila"><span class="etq">${t('frecuentes')}</span><button class="enlace" data-act="editFrecuentes">${t('editar')}</button></div>
    <div class="chips envolver">${L.productos.map((p, i) => `<button class="chip tinte" style="${tinte(PALETA[(i + 4) % 5])}" data-act="addProd" data-v="${esc(p)}">+ ${esc(tn(p))}</button>`).join('')}</div>
    <form class="fila" data-form="addOtro" style="gap:8px"><input class="campo" name="p" placeholder="${t('otroProducto')}" maxlength="60" autocomplete="off"><button class="btn" type="submit" style="padding:12px 16px">${t('agregar')}</button></form>
    <section class="sec">
      <div class="fila cab-lista"><h2>${t('carrito', { n: L.items.length })}</h2><span class="vacio">${marcados.length ? t('marcados', { n: marcados.length }) : ''}</span></div>
      ${L.items.map((i) => `<div class="item">
        <button class="check ${S.marcados[i.id] ? 'on' : ''}" data-act="marcar" data-v="${esc(i.id)}" aria-label="${esc(i.producto)}" aria-pressed="${S.marcados[i.id] ? 'true' : 'false'}">${S.marcados[i.id] ? '✓' : ''}</button>
        <span class="t"><b>${esc(tn(i.producto))}</b><small>${esc(i.agrego)} · ${cuando(i.fecha)}</small></span>
        <span class="paso"><button data-act="qty" data-v="${esc(i.id)}" data-d="-1" aria-label="−">−</button><b>${i.cantidad}</b><button data-act="qty" data-v="${esc(i.id)}" data-d="1" aria-label="+">+</button></span>
      </div>`).join('') || `<div class="item"><span class="vacio">${t('carritoVacio')}</span></div>`}
    </section>
    ${L.items.length ? `<div class="dos"><button class="btn borde grande-btn" data-act="comprar" data-v="marcados" ${marcados.length ? '' : 'disabled'}>${t('comprarMarcados', { n: marcados.length })}</button><button class="cta" data-act="comprar" data-v="todo">${t('comprarTodo')}</button></div>` : ''}
  </div>`;
}

function catCompra() {
  const cats = activos('categorias');
  return cats.some((c) => c.nombre === 'Mercado') ? 'Mercado' : ((cats[0] || {}).nombre || 'Mercado');
}
function vistaComprar() {
  const C = S.comp;
  const medios = activos('medios');
  const cat = catCompra();
  const total = C.modo === 'items' ? C.items.reduce((s, i) => s + (Number(C.precios[i.id]) || 0), 0) : Number(C.total) || 0;
  const it = C.items[C.idx];
  const cuerpo = C.modo === 'items' ? `
    <div class="progreso" aria-hidden="true">${C.items.map((_, k) => `<span class="${k <= C.idx ? 'on' : ''}"></span>`).join('')}</div>
    <div class="tarjeta-prod"><span class="etq">${t('productoNdeM', { n: C.idx + 1, m: C.items.length })}</span><span class="nombre">${esc(tn(it.producto))} × ${it.cantidad}</span><small>${t('agrego', { p: esc(it.agrego) })} · ${cuando(it.fecha)}</small>
      <output class="precio">${money(Number(C.precios[it.id]) || 0)}</output></div>
    ${teclado('precio', false)}
    <div class="dos"><button class="btn borde grande-btn" data-act="prodNav" data-v="-1" ${C.idx === 0 ? 'disabled' : ''}>${t('anterior')}</button><button class="btn grande-btn" data-act="prodNav" data-v="1" ${C.idx >= C.items.length - 1 ? 'disabled' : ''}>${t('siguiente')}</button></div>`
    : `<div class="tarjeta-prod"><span class="etq">${t('totalCompra')}</span><output class="precio">${money(total)}</output><small>${C.items.map((i) => esc(tn(i.producto)) + (i.cantidad > 1 ? ' ×' + i.cantidad : '')).join(', ')}</small></div>
    ${teclado('total', false)}`;
  return `<div class="cab"><div class="fila" style="justify-content:flex-start;gap:8px"><button class="flecha" data-act="volver" aria-label="‹">‹</button><h1 class="titulo" style="text-transform:none">${t('registrarCompra')}</h1></div>
    <div class="seg"><button class="${C.modo === 'items' ? 'on' : ''}" data-act="modoCompra" data-v="items">${t('unoPorUno')}</button><button class="${C.modo === 'total' ? 'on' : ''}" data-act="modoCompra" data-v="total">${t('valorTotal')}</button></div></div>
  <div class="cuerpo" style="gap:14px">${cuerpo}
    <p class="etq">${t('pagadoCon')}</p>
    <div class="chips">${medios.map((m) => `<button class="chip oscuro ${C.medio === m.nombre ? 'on' : ''}" data-act="medioCompra" data-v="${esc(m.nombre)}">${esc(tn(m.nombre))}</button>`).join('')}</div>
    <div class="fila totales-linea"><span class="vacio">${C.modo === 'items' ? t('totalHastaAhora') : t('totalCompra')}</span><b class="v">${money(total)}</b></div>
    <button class="cta" data-act="compraGuardar" ${total > 0 ? '' : 'disabled'}>${t('guardarCompra', { c: tn(cat) })}</button>
    <button class="mas" data-act="compraSinPrecio">${t('marcarSinPrecio')}</button>
  </div>`;
}

/* ---------- Ajustes ---------- */
const CAMPOS = {
  categorias: [['nombre', 'text'], ['color', 'color'], ['activa', 'bool', null, null, 'activo']],
  medios: [['nombre', 'text'], ['tipo', 'sel', ['Cuenta', 'Crédito', 'Efectivo']], ['corte', 'num', null, 'credito', 'diaCorte'], ['pago', 'num', null, 'credito', 'diaPago'], ['mesSiguiente', 'bool', null, 'credito'], ['tasa', 'dec', null, 'credito'], ['activo', 'bool']],
  fijos: [['nombre', 'text'], ['variable', 'bool', null, null, 'valorVariable'], ['monto', 'num'], ['dia', 'num'], ['cat', 'selCat', null, null, 'categoria'], ['medio', 'selMedio', null, null, 'pagadoCon'], ['avisar', 'bool', null, 'admin'], ['activo', 'bool']],
  ingresos: [['nombre', 'text'], ['monto', 'num'], ['dias', 'text', null, null, 'diasPago'], ['medio', 'selCuenta', null, null, 'llegoA'], ['activo', 'bool']],
  metas: [['nombre', 'text'], ['tipo', 'sel', ['Crédito', 'Ahorro', 'Tarjetas']], ['inicial', 'num'], ['saldo', 'num', null, null, 'saldoActual'], ['aporte', 'num', null, null, 'aporteMensual'], ['activa', 'bool', null, null, 'activo']]
};
const NUEVO = {
  categorias: () => ({ nombre: '', color: PALETA[0], activa: true }), medios: () => ({ nombre: '', tipo: 'Cuenta', corte: '', pago: '', mesSiguiente: false, tasa: '', activo: true }),
  fijos: () => ({ nombre: '', variable: false, monto: '', dia: 1, cat: '', medio: '', avisar: true, activo: true }), ingresos: () => ({ nombre: '', monto: '', dias: '', medio: '', activo: true }),
  metas: () => ({ nombre: '', tipo: 'Ahorro', inicial: '', saldo: '', aporte: '', activa: true })
};
const TITULO_TIPO = { categorias: 'categorias', medios: 'medios', fijos: 'fijos', ingresos: 'ingresosCfg', metas: 'metasCfg' };

function vistaAjustes() {
  const b = S.boot || {};
  const fila = (tipo, sub) => `<button class="fila-aj" data-act="editor" data-v="${tipo}"><span class="t"><b>${t(TITULO_TIPO[tipo])}</b><small>${esc(sub)}</small></span><span aria-hidden="true">›</span></button>`;
  let admin = '';
  if (b.admin && S.admin) {
    const A = S.admin, nombres = A.perfiles.map((p) => p.perfil);
    admin = `<section class="sec"><div class="cab-lista"><h2>${t('perfilesPermisos')}</h2><small class="vacio">${t('soloJ')}</small></div>
      <div class="matriz" style="grid-template-columns:72px repeat(${nombres.length},minmax(0,1fr))"><span></span>${nombres.map((n) => `<span class="col">${esc(n)}</span>`).join('')}
        ${A.perfiles.filter((p) => !p.admin).map((p) => `<span class="fil">${t('ve', { p: esc(p.perfil) })}</span>${nombres.map((n) => n === p.perfil ? '<span class="col gris">—</span>' : `<span class="col"><button class="switch ${p.ve.includes(n) ? 'on' : ''}" role="switch" aria-checked="${p.ve.includes(n)}" aria-label="${esc(p.perfil)} → ${esc(n)}" data-act="permiso" data-p="${esc(p.perfil)}" data-v="${esc(n)}"><i></i></button></span>`).join('')}`).join('')}
      </div>
      <div class="cuerpo" style="padding-top:0;gap:8px">
        ${A.perfiles.map((p) => `<div class="fila"><span>${t('pinDe', { p: esc(p.perfil) })}</span><button class="btn borde mini" data-act="cambiarPin" data-v="${esc(p.perfil)}">${t('cambiarPin')}</button></div>`).join('')}
        <button class="btn" data-act="guardarPermisos">${t('guardarPermisos')}</button>
      </div></section>
    <section class="sec"><div class="cab-lista"><h2>${t('listasCompras')}</h2></div>
      <div class="cuerpo" style="gap:14px;padding-top:12px">
        ${A.listas.map((l, i) => `<div class="lista-admin"><div class="fila"><input class="campo" data-lista="${i}" value="${esc(l.lista)}" aria-label="${t('nombreLista')}" placeholder="${t('nombreLista')}" maxlength="40"><button class="x" data-act="quitarLista" data-v="${i}" aria-label="${t('quitarLista')}">×</button></div>
          <div class="chips envolver">${nombres.map((n) => `<button class="chip ${l.miembros.includes(n) ? 'on' : ''}" data-act="miembro" data-v="${i}" data-p="${esc(n)}">${esc(n)}</button>`).join('')}</div></div>`).join('')}
        <button class="mas" data-act="nuevaLista">${t('nuevaLista')}</button>
        <button class="btn" data-act="guardarListas">${t('guardarListas')}</button>
      </div></section>
    ${b.hojaUrl ? `<a class="btn borde" style="text-align:center;text-decoration:none" href="${esc(b.hojaUrl)}" target="_blank" rel="noopener">${t('abrirHoja')}</a>` : ''}`;
  }
  return `<div class="cab"><div class="fila" style="justify-content:flex-start;gap:8px"><button class="flecha" data-act="volver" aria-label="‹">‹</button><h1 class="titulo" style="text-transform:none">${t('ajustes')}</h1></div>
    <div class="fila" style="justify-content:flex-start;gap:12px"><span class="avatar grande-av">${esc(S.ses.perfil[0])}</span><span class="t"><b style="font-size:16px">${esc(S.ses.perfil)}</b>${b.admin ? `<small class="sub">${t('administrador')}</small>` : ''}</span></div></div>
  <div class="cuerpo" style="gap:20px">
    <div class="fila"><b>${t('idioma')}</b>${langToggle(true)}</div>
    <section class="sec lista-aj"><h2 class="cab-lista">${t('miConfig')}</h2>
      ${fila('categorias', t('activas', { n: activos('categorias').length }))}
      ${fila('medios', activos('medios').map((m) => tn(m.nombre)).join(', '))}
      ${fila('fijos', activos('fijos').map((m) => tn(m.nombre)).join(', '))}
      ${fila('ingresos', activos('ingresos').map((m) => tn(m.nombre)).join(', '))}
    </section>
    <section class="sec"><div class="cab-lista"><h2>${t('monedasReg')}</h2><small class="vacio">${t('monedasTexto')}</small></div>
      <div class="cuerpo" style="padding-top:12px"><div class="chips envolver">${(b.monedasDisponibles || ['COP', 'USD', 'THB', 'EUR']).map((m) => `<button class="chip ${S.monedasSel.includes(m) ? 'on' : ''}" data-act="monedaCfg" data-v="${m}">${SIMBOLO[m]} ${m} · ${t('mon_' + m)}</button>`).join('')}</div></div></section>
    <section class="sec"><div class="cab-lista fila"><span><h2>${t('notifCarrito')}</h2><small class="vacio">${t('notifTexto')}</small></span>
      <button class="switch ${b.notificar ? 'on' : ''}" role="switch" aria-checked="${!!b.notificar}" aria-label="${t('notifCarrito')}" data-act="notif"><i></i></button></div>
      ${b.notificar && b.tema ? `<div class="cuerpo" style="gap:10px;padding-top:12px">
        <p class="vacio" style="margin:0">${t('notifPaso1')}</p>
        <div class="dos"><a class="btn borde grande-btn" style="text-align:center;text-decoration:none" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a><a class="btn borde grande-btn" style="text-align:center;text-decoration:none" href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a></div>
        <p class="vacio" style="margin:0">${t('notifPaso2')}</p>
        <div class="fila"><code class="tema">${esc(b.tema)}</code><button class="btn mini" data-act="copiarTema" data-v="${esc(b.tema)}">${t('copiar')}</button></div>
        <a class="btn" style="text-align:center;text-decoration:none" href="https://ntfy.sh/${esc(b.tema)}" target="_blank" rel="noopener">${t('abrirNtfy')}</a>
      </div>` : ''}</section>
    ${admin}
    <button class="mas" style="color:var(--alerta)" data-act="salir">${t('cerrarSesion')}</button>
  </div>`;
}

function vistaEditor() {
  const E = S.edit, campos = CAMPOS[E.tipo];
  const cats = activos('categorias').map((c) => c.nombre), medios = activos('medios').map((m) => m.nombre), cuentas = activos('medios').filter((m) => m.tipo !== 'Crédito').map((m) => m.nombre);
  const campo = (x, i, [k, tipo, ops, cond, etq]) => {
    if (cond === 'credito' && x.tipo !== 'Crédito') return '';
    if (cond === 'admin' && !(S.boot && S.boot.admin)) return '';
    const lab = t(etq || k), d = `data-ei="${i}" data-ef="${k}"`;
    if (tipo === 'bool') return `<label class="chk"><input type="checkbox" ${d} ${x[k] ? 'checked' : ''}> ${lab}</label>`;
    if (tipo === 'color') return `<div class="etq">${lab}<div class="fila" style="justify-content:flex-start;gap:8px;margin-top:6px">${PALETA.map((c) => `<button class="color ${x.color === c ? 'on' : ''}" style="background:${c}" data-act="color" data-v="${i}" data-c="${c}" aria-label="${c}"></button>`).join('')}</div></div>`;
    const opciones = tipo === 'sel' ? ops : tipo === 'selCat' ? cats : tipo === 'selMedio' ? medios : tipo === 'selCuenta' ? cuentas : null;
    if (opciones) return `<label class="etq">${lab}<select class="campo" ${d}>${(tipo === 'sel' ? opciones : [''].concat(opciones)).map((o) => `<option value="${esc(o)}" ${String(x[k]) === o ? 'selected' : ''}>${o ? esc(tipo === 'sel' ? t(o) : tn(o)) : '—'}</option>`).join('')}</select></label>`;
    const val = (x[k] === 0 || x[k] === null || x[k] === undefined) && tipo !== 'text' ? '' : x[k];
    return `<label class="etq">${lab}<input class="campo" ${d} ${tipo === 'num' ? 'inputmode="numeric"' : tipo === 'dec' ? 'inputmode="decimal"' : ''} value="${esc(val)}" maxlength="80"></label>`;
  };
  return `<div class="cab"><div class="fila" style="justify-content:flex-start;gap:8px"><button class="flecha" data-act="volverAjustes" aria-label="‹">‹</button><h1 class="titulo" style="text-transform:none">${t(TITULO_TIPO[E.tipo])}</h1></div></div>
  <div class="cuerpo" style="gap:12px">
    ${E.items.map((x, i) => `<div class="tarjeta-edit">${campos.map((c) => campo(x, i, c)).join('')}<button class="mas" style="color:var(--alerta)" data-act="quitarItem" data-v="${i}">${t('quitar')}</button></div>`).join('')}
    <button class="btn borde" data-act="agregarItem">${t('agregarItem')}</button>
    <button class="cta azul" data-act="guardarEditor">${t('guardar')}</button>
  </div>`;
}

/* ---------- Sesión ---------- */
function cerrarSesion(vencida) {
  ['ses', 'boot', 'cola', 'res', 'compras', 'listaSel'].forEach((k) => localStorage.removeItem('fin2_' + k));
  S.ses = null; S.boot = null; S.res = {}; S.compras = null; S.cola = []; S.vista = null; S.ver = null; S.pin = ''; S.tab = 'registrar'; S.admin = null;
  cerrarModal(); render();
  if (vencida) toast(t('sesionVencida'), 3500);
}
async function hacerLogin() {
  if (S.pin.length < 4 || S.entrando) return;
  S.entrando = true;
  try {
    const r = await api('login', { pin: S.pin });
    S.ses = r; guardar('ses', r); S.pin = '';
    await cargarBoot(); S.f = nuevoForm(); S.tab = 'registrar'; render();
  } catch (e) {
    S.pin = ''; render();
    toast(e.codigo === 'BLOQUEO' ? t('bloqueo') : e.codigo === 'PIN' ? t('pinMal') : t('necesitaConexion'), 3000);
  } finally { S.entrando = false; }
}
function cargarAdmin() {
  const b = S.boot;
  if (!b || !b.admin) { S.admin = null; return; }
  S.admin = { perfiles: (b.adminPerfiles || []).map((p) => ({ perfil: p.perfil, ve: p.ve.slice(), admin: p.admin })), listas: (b.adminListas || []).map((l) => ({ lista: l.lista, miembros: l.miembros.slice() })) };
}
const errorTexto = (err) => err.message === 'Failed to fetch' ? t('necesitaConexion') : err.message === 'Sin permiso' ? t('sinPermiso') : t('errorGuardar', { e: err.message });

/* ---------- eventos ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) { if (e.target.id === 'modal') cerrarModal(); return; }
  if (el.disabled) return;
  const act = el.dataset.act, v = el.dataset.v, f = S.f;
  switch (act) {
    case 'lang': S.lang = v; guardar('lang', v); render(); if (S.ses && S.boot && S.boot.notificar) api('perfil_set', { idioma: v }).catch(() => {}); break;
    case 'login': hacerLogin(); break;
    case 'tab': S.tab = v; S.vista = null; if (v === 'compras') cargarCompras(); render(); window.scrollTo(0, 0); break;
    case 'ajustes': S.vista = 'ajustes'; S.monedasSel = misMonedas().slice(); cargarAdmin(); render(); window.scrollTo(0, 0); cargarBoot().then(() => { cargarAdmin(); if (S.vista === 'ajustes') render(); }); break;
    case 'volver': S.vista = null; render(); break;
    case 'volverAjustes': S.vista = 'ajustes'; render(); break;
    case 'ver': S.ver = v === S.ses.perfil ? null : v; render(); break;
    case 'tipo': S.f = Object.assign(nuevoForm(v), { monto: f.monto, moneda: f.moneda, fecha: f.fecha }); render(); break;
    case 'moneda': f.moneda = v; f.monto = ''; render(); break;
    case 'cat': f.cat = f.cat === v ? null : v; render(); break;
    case 'medio': f.medio = v; if (!medioEsCredito(v)) f.cuotas = 1; render(); break;
    case 'cuotas': f.cuotas = Math.min(48, Math.max(1, f.cuotas + Number(v))); render(); break;
    case 'atajo': { const a = atajosValidos()[Number(v)]; if (a) { f.cat = a.cat; f.medio = a.medio; } render(); break; }
    case 'fijo': { const x = activos('fijos').find((y) => y.nombre === v); f.ref = v; if (x) { if (activos('medios').some((m) => m.nombre === x.medio)) f.medio = x.medio; if (!x.variable && x.monto && f.moneda === 'COP') f.monto = String(x.monto); } render(); break; }
    case 'meta': f.ref = v; render(); break;
    case 'tecla': {
      const ctx = el.dataset.ctx;
      if (ctx === 'pin') { S.pin = teclear(S.pin, v, false, 8); render(); if (S.pin.length === 6) hacerLogin(); }
      else if (ctx === 'monto') { f.monto = teclear(f.monto, v, f.moneda !== 'COP'); render(); }
      else if (ctx === 'precio') { const it = S.comp.items[S.comp.idx]; S.comp.precios[it.id] = teclear(String(S.comp.precios[it.id] || ''), v, false); render(); }
      else if (ctx === 'total') { S.comp.total = teclear(String(S.comp.total || ''), v, false); render(); }
      break;
    }
    case 'guardar': guardarForm(); break;
    case 'sync': sincronizar(false); break;
    case 'mesNav': S.mes = sumarMes(S.mes, Number(v)); S.diaSel = null; render(); break;
    case 'dia': S.diaSel = v; render(); break;
    case 'presupuesto': if (!soloLectura()) abrirPresupuesto(); break;
    case 'presGuardar':
      try { await api('presupuesto_set', { mes: S.mes, items: S.pres.items.map((x) => ({ cat: x.cat, monto: x.monto })) }); toast(t('presGuardado')); delete S.res[claveRes()]; S.vista = null; render(); }
      catch (err) { toast(errorTexto(err)); }
      break;
    case 'borrar':
      abrirModal(`<h2>${t('eliminarTitulo')}</h2><p class="vacio">${t('eliminarTexto')}</p><button class="cta" data-act="borrarOk" data-v="${esc(v)}">${t('eliminar')}</button><button class="mas" data-act="cerrar">${t('cancelar')}</button>`);
      break;
    case 'borrarOk': {
      cerrarModal();
      const i = S.cola.findIndex((m) => m.id === v); if (i >= 0) { S.cola.splice(i, 1); guardar('cola', S.cola); }
      try { await api('eliminar', { id: v }); toast(t('eliminado')); limpiarResumenesPropios(); cargarResumen(); } catch (err) { toast(errorTexto(err)); }
      break;
    }
    case 'pagarFijo': {
      const x = activos('fijos').find((y) => y.nombre === v) || { nombre: v };
      abrirModal(`<h2>${esc(tn(v))}</h2><label class="etq">${t('valorPagado')}<input class="campo" type="text" inputmode="numeric" id="mValor" value="${!x.variable && x.monto ? x.monto : ''}"></label>
        <label class="etq">${t('pagadoCon')}<select class="campo" id="mMedio">${activos('medios').map((m) => `<option value="${esc(m.nombre)}" ${m.nombre === x.medio ? 'selected' : ''}>${esc(tn(m.nombre))}</option>`).join('')}</select></label>
        <button class="cta azul" data-act="pagarFijoOk" data-v="${esc(v)}">${t('marcarPagado')}</button><button class="mas" data-act="cerrar">${t('cancelar')}</button>`);
      break;
    }
    case 'pagarFijoOk': {
      const val = leerNumero($('#mValor').value); if (!val) return toast(t('errValor'));
      const x = activos('fijos').find((y) => y.nombre === v) || {};
      encolar({ id: uid(), fecha: hoy(), tipo: 'Fijo', monto: val, moneda: 'COP', tasa: '', cat: x.cat || '', medio: $('#mMedio').value, cuotas: 1, desc: '', ref: v });
      cerrarModal(); toast(t('pagoRegistrado'));
      const r = S.res[S.ses.perfil + '|' + hoy().slice(0, 7)]; if (r) { const fx = r.fijos.find((z) => z.nombre === v); if (fx) { fx.pagado = true; fx.valorPagado = val; } render(); }
      break;
    }
    case 'pagarTC':
      abrirModal(`<h2>${t('pagoDe', { t: esc(tn(v)) })}</h2><label class="etq">${t('valorPagado')}<input class="campo" type="text" inputmode="numeric" id="mValor" value="${Number(el.dataset.monto) || ''}"></label>
        <label class="etq">${t('desde')}<select class="campo" id="mMedio">${activos('medios').filter((m) => m.tipo !== 'Crédito').map((m) => `<option value="${esc(m.nombre)}">${esc(tn(m.nombre))}</option>`).join('')}</select></label>
        <span class="vacio">${t('noEsGasto')}</span><button class="cta azul" data-act="pagarTCOk" data-v="${esc(v)}">${t('registrarPago')}</button><button class="mas" data-act="cerrar">${t('cancelar')}</button>`);
      break;
    case 'pagarTCOk': {
      const val = leerNumero($('#mValor').value); if (!val) return toast(t('errValor'));
      encolar({ id: uid(), fecha: hoy(), tipo: 'PagoTC', monto: val, moneda: 'COP', tasa: '', cat: '', medio: $('#mMedio').value, cuotas: 1, desc: t('pagoDe', { t: v }), ref: v });
      cerrarModal(); toast(t('pagoRegistrado')); break;
    }
    case 'abonar': S.f = nuevoForm('Meta'); S.f.ref = v; S.tab = 'registrar'; S.vista = null; render(); window.scrollTo(0, 0); break;
    case 'apartar':
      document.querySelectorAll('[data-meta]').forEach((i) => { const val = leerNumero(i.value); if (val > 0) encolar({ id: uid(), fecha: hoy(), tipo: 'Meta', monto: val, moneda: 'COP', tasa: '', cat: 'Metas', medio: el.dataset.medio || '', cuotas: 1, desc: '', ref: i.dataset.meta }); });
      cerrarModal(); toast(t('apartado')); break;
    case 'cerrar': cerrarModal(); break;
    case 'salir': cerrarSesion(false); break;

    /* compras */
    case 'listaSel': S.listaSel = v; guardar('listaSel', v); S.marcados = {}; render(); break;
    case 'addProd': {
      const L = listaActual(); if (!L) break;
      try { S.compras = await api('compras_add', { lista: L.lista, producto: v, cantidad: 1 }); guardar('compras', S.compras); toast(t('agregado') + ': ' + tn(v)); render(); } catch (err) { toast(errorTexto(err)); }
      break;
    }
    case 'marcar': S.marcados[v] = !S.marcados[v]; render(); break;
    case 'qty': {
      const L = listaActual(), it = L && L.items.find((i) => i.id === v); if (!it) break;
      const nueva = it.cantidad + Number(el.dataset.d);
      if (nueva <= 0) { L.items = L.items.filter((i) => i.id !== v); delete S.marcados[v]; } else it.cantidad = nueva;
      render();
      try { S.compras = await api('compras_qty', { id: v, cantidad: nueva }); guardar('compras', S.compras); render(); } catch (err) { toast(errorTexto(err)); cargarCompras(); }
      break;
    }
    case 'editFrecuentes': {
      const L = listaActual(); if (!L) break;
      abrirModal(`<h2>${t('editarFrecuentes')} · ${esc(tn(L.lista))}</h2><label class="etq">${t('unoPorLinea')}<textarea class="campo" id="mProd" rows="8">${esc(L.productos.join('\n'))}</textarea></label>
        <button class="cta azul" data-act="frecuentesOk">${t('guardar')}</button><button class="mas" data-act="cerrar">${t('cancelar')}</button>`);
      break;
    }
    case 'frecuentesOk': {
      const L = listaActual(); const prods = $('#mProd').value.split('\n').map((s) => s.trim()).filter(Boolean);
      try { S.compras = await api('compras_productos', { lista: L.lista, productos: prods }); guardar('compras', S.compras); cerrarModal(); toast(t('cambiosGuardados')); render(); } catch (err) { toast(errorTexto(err)); }
      break;
    }
    case 'comprar': {
      const L = listaActual(); const items = v === 'todo' ? L.items.slice() : L.items.filter((i) => S.marcados[i.id]);
      if (!items.length) break;
      const base = activos('medios').find((m) => m.nombre === 'Bold') || activos('medios')[0];
      S.comp = { lista: L.lista, items, modo: 'items', idx: 0, precios: {}, total: '', medio: base ? base.nombre : '' };
      S.vista = 'comprar'; render(); window.scrollTo(0, 0); break;
    }
    case 'modoCompra': S.comp.modo = v; render(); break;
    case 'prodNav': S.comp.idx = Math.min(S.comp.items.length - 1, Math.max(0, S.comp.idx + Number(v))); render(); break;
    case 'medioCompra': S.comp.medio = v; render(); break;
    case 'compraGuardar': case 'compraSinPrecio': {
      const C = S.comp; const sinPrecio = act === 'compraSinPrecio';
      if (!sinPrecio && !C.medio) return toast(t('errMedio'));
      try {
        await api('compras_comprar', { lista: C.lista, ids: C.items.map((i) => i.id), modo: sinPrecio ? 'total' : C.modo, precios: C.precios, total: sinPrecio ? 0 : Number(C.total) || 0, medio: C.medio, cat: catCompra() });
        toast(t('compraGuardada')); S.marcados = {}; S.vista = null; S.comp = null; limpiarResumenesPropios(); await cargarCompras(); render();
      } catch (err) { toast(errorTexto(err)); }
      break;
    }

    /* ajustes */
    case 'editor': {
      const fuente = { categorias: S.boot.categorias, medios: S.boot.medios, fijos: S.boot.fijos, ingresos: S.boot.ingresos, metas: S.boot.metas }[v] || [];
      S.edit = { tipo: v, items: JSON.parse(JSON.stringify(fuente)) };
      S.vista = 'editor'; render(); window.scrollTo(0, 0); break;
    }
    case 'color': S.edit.items[Number(v)].color = el.dataset.c; render(); break;
    case 'agregarItem': S.edit.items.push(NUEVO[S.edit.tipo]()); render(); window.scrollTo(0, document.body.scrollHeight); break;
    case 'quitarItem': S.edit.items.splice(Number(v), 1); render(); break;
    case 'guardarEditor':
      try { await api('config_set', { tipo: S.edit.tipo, items: S.edit.items }); toast(t('cambiosGuardados')); await cargarBoot(); S.res = {}; guardar('res', {}); S.f = nuevoForm(S.f.tipo); S.vista = 'ajustes'; render(); }
      catch (err) { toast(errorTexto(err)); }
      break;
    case 'monedaCfg': {
      let sel = S.monedasSel.includes(v) ? S.monedasSel.filter((m) => m !== v) : S.monedasSel.concat(v);
      if (sel.length > 2) sel = sel.slice(-2);
      S.monedasSel = sel; render();
      if (sel.length === 2) {
        try { const r = await api('perfil_set', { monedas: sel }); S.boot.monedas = r.monedas; guardar('boot', S.boot); S.f.moneda = r.monedas[0]; S.f.monto = ''; toast(t('cambiosGuardados')); }
        catch (err) { toast(errorTexto(err)); }
      }
      break;
    }
    case 'notif':
      try { const r = await api('perfil_set', { notificar: !S.boot.notificar, idioma: S.lang }); S.boot.notificar = r.notificar; S.boot.tema = r.tema; guardar('boot', S.boot); render(); }
      catch (err) { toast(errorTexto(err)); }
      break;
    case 'copiarTema':
      try { await navigator.clipboard.writeText(v); toast(t('copiado')); } catch (err) { toast(v, 5000); }
      break;
    case 'permiso': {
      const p = S.admin.perfiles.find((x) => x.perfil === el.dataset.p);
      p.ve = p.ve.includes(v) ? p.ve.filter((n) => n !== v) : p.ve.concat(v); render(); break;
    }
    case 'guardarPermisos':
      try { await api('admin_set', { perfiles: S.admin.perfiles.map((p) => ({ perfil: p.perfil, ve: p.ve })) }); toast(t('permisosGuardados')); cargarBoot(); }
      catch (err) { toast(errorTexto(err)); }
      break;
    case 'cambiarPin':
      abrirModal(`<h2>${t('pinDe', { p: esc(v) })}</h2><label class="etq">${t('nuevoPin')}<input class="campo" id="mPin" inputmode="numeric" maxlength="8" autocomplete="off"></label>
        <button class="cta azul" data-act="pinOk" data-v="${esc(v)}">${t('guardar')}</button><button class="mas" data-act="cerrar">${t('cancelar')}</button>`);
      break;
    case 'pinOk': {
      const pin = $('#mPin').value.trim();
      try {
        await api('admin_set', { perfiles: [{ perfil: v, pin }] }); cerrarModal(); toast(t('pinCambiado'));
        if (v === S.ses.perfil) { const r = await api('login', { pin }); S.ses = r; guardar('ses', r); }
      } catch (err) { toast(errorTexto(err), 3500); }
      break;
    }
    case 'miembro': {
      const l = S.admin.listas[Number(v)], p = el.dataset.p;
      l.miembros = l.miembros.includes(p) ? l.miembros.filter((n) => n !== p) : l.miembros.concat(p); render(); break;
    }
    case 'nuevaLista': S.admin.listas.push({ lista: '', miembros: [S.ses.perfil] }); render(); break;
    case 'quitarLista': S.admin.listas.splice(Number(v), 1); render(); break;
    case 'guardarListas':
      try { await api('admin_set', { listas: S.admin.listas }); toast(t('listasGuardadas')); await cargarBoot(); cargarAdmin(); S.compras = null; render(); }
      catch (err) { toast(errorTexto(err)); }
      break;
  }
});

document.addEventListener('input', (e) => {
  const d = e.target.dataset || {};
  if (d.campo) S.f[d.campo] = e.target.value;
  if (d.pres !== undefined) {
    S.pres.items[Number(d.pres)].monto = leerNumero(e.target.value);
    const total = S.pres.items.reduce((s, y) => s + (Number(y.monto) || 0), 0);
    const a = $('#presTotal'), b = $('#presResto'); if (a) a.textContent = money(total); if (b) b.textContent = money(S.pres.plan.bolsa - total);
  }
  if (d.lista !== undefined) S.admin.listas[Number(d.lista)].lista = e.target.value;
  if (d.ei !== undefined) S.edit.items[Number(d.ei)][d.ef] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
});
document.addEventListener('change', (e) => {
  const d = e.target.dataset || {};
  if (d.ei !== undefined) { S.edit.items[Number(d.ei)][d.ef] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (d.ef === 'tipo') render(); }
  if (d.pres !== undefined && e.target.value) e.target.value = fmt(leerNumero(e.target.value));
});
document.addEventListener('submit', async (e) => {
  if (e.target.dataset.form !== 'addOtro') return;
  e.preventDefault();
  const p = String(new FormData(e.target).get('p') || '').trim(); const L = listaActual();
  if (!p || !L) return;
  try { S.compras = await api('compras_add', { lista: L.lista, producto: p, cantidad: 1 }); guardar('compras', S.compras); toast(t('agregado') + ': ' + p); render(); } catch (err) { toast(errorTexto(err)); }
});

window.addEventListener('online', () => { pintarEstado(); sincronizar(true); });
window.addEventListener('offline', pintarEstado);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.ses) return;
  sincronizar(true); cargarBoot();
  if (S.tab === 'compras' && !S.vista) cargarCompras();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

render();
if (S.ses) { cargarBoot(); sincronizar(true); }
