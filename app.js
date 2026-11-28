/* Finanzas personales — app del celular (funciona sin conexión) */
'use strict';

/* URL de tu aplicación web de Apps Script (la app solo pedirá el token) */
const API_URL = 'https://script.google.com/macros/s/AKfycbwl7_allx-k7RKgAax43w9VoNmsvd7bgsFNGZZxGGNznp8aPW2nOCBFPVeQ7vqBtdbZmw/exec';

/* ---------- utilidades ---------- */
const $ = (s) => document.querySelector(s);
const guardar = (k, v) => { try { localStorage.setItem('fin_' + k, JSON.stringify(v)); } catch (e) {} };
const leer = (k, d) => { try { const v = localStorage.getItem('fin_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-CO');
const money = (n) => (n < 0 ? '−$' : '$') + fmt(Math.abs(n));
const corto = (n) => { const a = Math.abs(n); const s = a >= 1e6 ? (a / 1e6).toFixed(1).replace('.', ',') + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'k' : fmt(a); return (n < 0 ? '−$' : '$') + s; };
const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (ym) => MESES[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
const sumarMes = (ym, k) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const fechaCorta = (f) => { const p = f.split('-'); return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1].slice(0, 3); };
const tinte = (c) => /^#[0-9a-f]{3,8}$/i.test(String(c).trim()) ? `background:color-mix(in srgb, ${String(c).trim()} 18%, #FFFFFF)` : '';

/* ---------- estado ---------- */
const S = {
  cfg: leer('cfg', null),           // { url, token }
  boot: leer('boot', null),         // listas de la hoja
  cola: leer('cola', []),           // movimientos por enviar
  res: leer('res', {}),             // resúmenes guardados por mes
  tab: 'registrar',
  mes: hoy().slice(0, 7),
  sincronizando: false,
  f: null
};
function nuevoForm(tipo) {
  const medios = (S.boot && S.boot.medios) || [];
  const base = medios.find((m) => m.nombre === 'Bold') || medios[0];
  return { tipo: tipo || 'Gasto', monto: '', moneda: 'COP', cat: null, sub: null, medio: base ? base.nombre : null, cuotas: 1, desc: '', tags: '', fecha: hoy(), ref: null, mas: false };
}
S.f = nuevoForm();

/* ---------- API ---------- */
async function api(action, data) {
  if (!S.cfg) throw new Error('Sin configurar');
  const r = await fetch(S.cfg.url, { method: 'POST', body: JSON.stringify({ token: S.cfg.token, action, data: data || {} }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Error');
  return j.data;
}

async function sincronizar(silencioso) {
  if (S.sincronizando || !S.cola.length || !navigator.onLine) { pintarEstado(); return; }
  S.sincronizando = true; pintarEstado();
  try {
    const lote = S.cola.slice(0, 40);
    const r = await api('sync', { movs: lote });
    const ok = new Set(r.aceptados);
    S.cola = S.cola.filter((m) => !ok.has(m.id));
    guardar('cola', S.cola);
    if (r.alertas && r.alertas.length) {
      toast(r.alertas.map((a) => `${a.cat} va en ${a.pct}% del presupuesto`).join(' · '), 4500);
    } else if (!silencioso) toast('Sincronizado');
    S.res = {}; guardar('res', S.res);
    if (S.cola.length) setTimeout(() => sincronizar(true), 300);
    else if (S.tab !== 'registrar') cargarResumen();
  } catch (e) {
    if (!silencioso) toast('No se pudo sincronizar. Queda en cola.');
  } finally {
    S.sincronizando = false; pintarEstado();
  }
}

async function cargarBoot() {
  try {
    S.boot = await api('bootstrap');
    guardar('boot', S.boot);
    if (!S.f.medio) S.f = nuevoForm(S.f.tipo);
    if (S.tab === 'registrar') render();
  } catch (e) { /* sin red: usamos lo guardado */ }
}

async function cargarResumen() {
  const mes = S.mes;
  try {
    const r = await api('resumen', { mes });
    S.res[mes] = r; guardar('res', S.res);
    if (S.mes === mes && S.tab !== 'registrar') render();
  } catch (e) {
    if (!S.res[mes] && S.tab !== 'registrar') { $('#app').innerHTML = cabMes() + `<div class="cuerpo"><p class="vacio">Sin conexión y sin datos guardados de este mes.</p></div>`; }
  }
}

/* ---------- UI general ---------- */
let tToast;
function toast(msg, ms) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(tToast); tToast = setTimeout(() => { t.hidden = true; }, ms || 2200);
}
function abrirModal(html) { const m = $('#modal'); m.innerHTML = `<div class="hoja" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; const i = m.querySelector('input'); if (i) setTimeout(() => i.focus(), 50); }
function cerrarModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function pintarEstado() {
  const el = document.getElementById('estado');
  if (!el) return;
  const n = S.cola.length;
  el.hidden = !n && navigator.onLine;
  el.textContent = !navigator.onLine ? `OFFLINE${n ? ' · ' + n : ''}` : S.sincronizando ? 'ENVIANDO…' : `${n} EN COLA`;
}

function render() {
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.tab));
  if (!S.cfg) { $('#nav').hidden = true; $('#app').innerHTML = vistaSetup(); return; }
  $('#nav').hidden = false;
  if (S.tab === 'registrar') $('#app').innerHTML = vistaRegistrar();
  else if (S.tab === 'mes') $('#app').innerHTML = vistaMes();
  else if (S.tab === 'pagos') $('#app').innerHTML = vistaPagos();
  else $('#app').innerHTML = vistaMetas();
  pintarEstado();
}

/* ---------- Configuración inicial ---------- */
function vistaSetup() {
  return `<div class="cab"><h1 class="titulo">Conectar con tu hoja</h1><span class="sub">Solo se hace una vez en este celular.</span></div>
  <form class="setup" data-form="setup">
    <label>URL de la aplicación web de Apps Script<input class="campo" name="url" type="url" required placeholder="https://script.google.com/macros/s/…/exec" value="${esc(S.cfg ? S.cfg.url : API_URL)}"></label>
    <label>Token (está en la pestaña Config de tu hoja)<input class="campo" name="token" type="text" required autocomplete="off"></label>
    <button class="cta azul" type="submit">Conectar</button>
  </form>`;
}

/* ---------- Registrar ---------- */
function mediosDe(filtro) { return ((S.boot && S.boot.medios) || []).filter(filtro || (() => true)); }
function medioEsCredito(n) { const m = mediosDe().find((x) => x.nombre === n); return m && m.tipo === 'Crédito'; }

function vistaRegistrar() {
  const f = S.f, b = S.boot || { categorias: [], medios: [], fijos: [], metas: [], atajos: [], ingresos: [] };
  const tipos = [['Gasto', 'Gasto'], ['Ingreso', 'Ingreso'], ['Fijo', 'Fijo'], ['Meta', 'Meta']];
  const montoTxt = f.monto ? (f.moneda === 'USD' ? 'US$' + f.monto.replace('.', ',') : '$' + fmt(f.monto)) : (f.moneda === 'USD' ? 'US$0' : '$0');
  const conv = f.moneda === 'USD' && f.monto ? `<span class="conv">≈ ${money(Number(f.monto) * (b.tasaUSD || 0))} COP</span>` : '';

  let selector = '';
  if (f.tipo === 'Gasto') {
    const cat = b.categorias.find((c) => c.nombre === f.cat);
    selector = `
      ${b.atajos.length ? `<div class="chips">${b.atajos.map((a, i) => `<button class="chip atajo" data-act="atajo" data-v="${i}">★ ${esc(a.cat)} · ${esc(a.medio)}</button>`).join('')}</div>` : ''}
      <p class="etq">Categoría</p>
      <div class="chips">${b.categorias.map((c) => `<button class="chip tinte ${f.cat === c.nombre ? 'on' : ''}" style="${f.cat === c.nombre ? '' : tinte(c.color)}" data-act="cat" data-v="${esc(c.nombre)}">${esc(c.nombre)}</button>`).join('')}</div>
      ${cat && cat.subs.length ? `<div class="chips">${cat.subs.map((s) => `<button class="chip ${f.sub === s ? 'on' : ''}" data-act="sub" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}`;
  } else if (f.tipo === 'Ingreso') {
    selector = `<p class="etq">Fuente</p><div class="chips">${(b.ingresos || []).map((n) => `<button class="chip ${f.cat === n ? 'on' : ''}" data-act="cat" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
  } else if (f.tipo === 'Fijo') {
    selector = `<p class="etq">Pago fijo</p><div class="chips">${b.fijos.map((x) => `<button class="chip ${f.ref === x.nombre ? 'on' : ''}" data-act="fijo" data-v="${esc(x.nombre)}">${esc(x.nombre)}${x.variable ? ' · var.' : ''}</button>`).join('')}</div>`;
  } else {
    selector = `<p class="etq">Meta</p><div class="chips">${b.metas.map((x) => `<button class="chip ${f.ref === x.nombre ? 'on' : ''}" data-act="meta" data-v="${esc(x.nombre)}">${esc(x.nombre)}</button>`).join('')}</div>
      ${f.ref && (b.metas.find((x) => x.nombre === f.ref) || {}).tipo === 'Crédito' ? '<span class="vacio">Se registra como abono a capital y baja el saldo del crédito.</span>' : ''}`;
  }

  const filtroMedio = f.tipo === 'Ingreso' || f.tipo === 'Meta' ? (m) => m.tipo !== 'Crédito' : null;
  const medios = mediosDe(filtroMedio);
  const credito = (f.tipo === 'Gasto' || f.tipo === 'Fijo') && medioEsCredito(f.medio);
  const etqMedio = f.tipo === 'Ingreso' ? 'Llegó a' : f.tipo === 'Meta' ? 'Sale de' : 'Pagado con';

  return `
  <div class="cab">
    <div class="fila">
      <div class="seg" role="tablist">${tipos.map(([v, t]) => `<button class="${f.tipo === v ? 'on' : ''}" data-act="tipo" data-v="${v}">${t}</button>`).join('')}</div>
      <button id="estado" class="estado" data-act="sync" hidden></button>
    </div>
    <div class="monto">
      <output aria-live="polite">${montoTxt}</output>
      <div class="moneda"><button class="${f.moneda === 'COP' ? 'on' : ''}" data-act="moneda" data-v="COP">COP</button><button class="${f.moneda === 'USD' ? 'on' : ''}" data-act="moneda" data-v="USD">USD</button></div>
      ${conv}
    </div>
  </div>
  <div class="cuerpo">
    ${selector}
    <p class="etq">${etqMedio}</p>
    <div class="chips">${medios.map((m) => `<button class="chip oscuro ${f.medio === m.nombre ? 'on' : ''}" data-act="medio" data-v="${esc(m.nombre)}">${esc(m.nombre)}</button>`).join('')}</div>
    ${credito ? `<div class="paso"><span class="etq">Cuotas</span><button data-act="cuotas" data-v="-1" aria-label="Menos cuotas">−</button><b>${f.cuotas}</b><button data-act="cuotas" data-v="1" aria-label="Más cuotas">+</button>${f.cuotas > 1 && f.monto ? `<span class="vacio">${money(Number(f.monto) * (f.moneda === 'USD' ? (b.tasaUSD || 0) : 1) / f.cuotas)} / mes</span>` : ''}</div>` : ''}
    <input class="texto" data-campo="desc" aria-label="Descripción" placeholder="Descripción breve (opcional)" value="${esc(f.desc)}" maxlength="120">
    ${f.mas ? `<div class="fila"><label class="etq" style="flex:1">Fecha<input class="texto" type="date" data-campo="fecha" value="${esc(f.fecha)}"></label><label class="etq" style="flex:1">Etiqueta<input class="texto" data-campo="tags" placeholder="ej. viaje Cartagena" value="${esc(f.tags)}"></label></div>` : `<button class="mas" data-act="mas">+ Fecha y etiqueta</button>`}
    <div class="teclado">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => `<button data-act="tecla" data-v="${n}">${n}</button>`).join('')}
      ${f.moneda === 'USD' ? '<button data-act="tecla" data-v=".">,</button>' : '<button data-act="tecla" data-v="000">000</button>'}
      <button data-act="tecla" data-v="0">0</button>
      <button data-act="tecla" data-v="del" aria-label="Borrar">⌫</button>
    </div>
    <button class="cta" data-act="guardar">Guardar ${f.tipo === 'Gasto' ? 'gasto' : f.tipo === 'Ingreso' ? 'ingreso' : f.tipo === 'Fijo' ? 'pago fijo' : 'aporte'} →</button>
  </div>`;
}

function validar(f) {
  if (!Number(f.monto)) return 'Escribe el valor';
  if (f.tipo === 'Gasto' && !f.cat) return 'Elige una categoría';
  if (f.tipo === 'Fijo' && !f.ref) return 'Elige el pago fijo';
  if (f.tipo === 'Meta' && !f.ref) return 'Elige la meta';
  if (!f.medio) return 'Elige el medio de pago';
  return null;
}

function encolar(mov) {
  S.cola.push(mov); guardar('cola', S.cola);
  if (navigator.onLine) sincronizar(true); else pintarEstado();
}

function guardarForm() {
  const f = S.f, err = validar(f);
  if (err) return toast(err);
  const fijo = f.tipo === 'Fijo' ? (S.boot.fijos.find((x) => x.nombre === f.ref) || {}) : {};
  const mov = {
    id: uid(), fecha: f.fecha, tipo: f.tipo, monto: Number(f.monto), moneda: f.moneda,
    tasa: f.moneda === 'USD' ? (S.boot.tasaUSD || 0) : '',
    cat: f.tipo === 'Fijo' ? (fijo.cat || '') : (f.tipo === 'Meta' ? 'Metas' : f.cat || ''),
    sub: f.sub || '', medio: f.medio, cuotas: (f.tipo === 'Gasto' || f.tipo === 'Fijo') && medioEsCredito(f.medio) ? f.cuotas : 1,
    desc: f.desc.trim(), tags: f.tags.trim(), ref: f.tipo === 'Fijo' || f.tipo === 'Meta' ? f.ref : ''
  };
  encolar(mov);
  toast(navigator.onLine ? 'Guardado' : 'Guardado sin conexión');
  const tipo = f.tipo;
  S.f = nuevoForm(tipo);
  render();
  if (tipo === 'Ingreso') sugerirMetas(mov);
}

/* Al recibir un ingreso: apartar de una vez lo de las metas */
function sugerirMetas(ingreso) {
  const r = S.res[hoy().slice(0, 7)];
  const ya = (n) => { const m = r && r.metasLista.find((x) => x.nombre === n); return m ? m.aportesMes || 0 : 0; };
  const metas = (S.boot.metas || []).map((m) => Object.assign({}, m, { falta: Math.max(0, m.aporte - ya(m.nombre)) })).filter((m) => m.falta > 0);
  if (!metas.length) return;
  abrirModal(`<h2>¿Apartar para tus metas?</h2>
    <p class="vacio">Acaba de entrar ${money(ingreso.monto * (ingreso.moneda === 'USD' ? S.boot.tasaUSD : 1))}. Esto es lo que te falta aportar este mes; ajústalo si quieres.</p>
    ${metas.map((m) => `<label class="etq">${esc(m.nombre)}<input class="campo" type="number" inputmode="numeric" data-meta="${esc(m.nombre)}" value="${Math.round(m.falta)}"></label>`).join('')}
    <button class="cta azul" data-act="apartar" data-medio="${esc(ingreso.medio)}">Apartar</button>
    <button class="mas" data-act="cerrar">Ahora no</button>`);
}

/* ---------- Mes ---------- */
function cabMes(r) {
  return `<div class="cab">
    <div class="fila"><button class="flecha" data-act="mesNav" data-v="-1" aria-label="Mes anterior">‹</button><h1 class="titulo">${nombreMes(S.mes)}</h1><button class="flecha" data-act="mesNav" data-v="1" aria-label="Mes siguiente">›</button></div>
    ${r ? `<div><span class="sub">Disponible</span><div class="grande">${money(r.disponible)}</div>
      <span class="sub">Cierre proyectado ${money(r.proyeccion)}${r.variacion !== null ? ` · gastos ${r.variacion > 0 ? '+' : '−'}${Math.abs(r.variacion)}% vs mes anterior` : ''}</span></div>
    <div class="kpis"><div><span>Ingresos</span><b>${corto(r.ingresos)}</b></div><div><span>Gastos</span><b>${corto(r.gastos)}</b></div><div><span>A metas</span><b>${corto(r.metas)}</b></div></div>` : '<span class="sub">Cargando…</span>'}
    <button id="estado" class="estado" data-act="sync" hidden></button>
  </div>`;
}

function vistaMes() {
  const r = S.res[S.mes];
  if (!r) { cargarResumen(); return cabMes(); }
  const max = Math.max(1, ...r.presupuesto.map((p) => p.pct || 0));
  const colorBarra = (p) => p.pct === null ? '#8FA9C4' : p.pct >= 100 ? 'var(--coral)' : p.pct >= 80 ? 'var(--durazno)' : 'var(--morado)';
  const coloresMedio = ['#355C7D', '#6C5B7B', '#C06C84', '#F67280', '#F8B195', '#8FA9C4'];
  return cabMes(r) + `<div class="cuerpo" style="gap:22px">
    ${r.plan.sobrante > 0 && r.mes >= r.hoy.slice(0, 7) ? `<div class="nota">Según tu plan te sobrarían <b>${money(r.plan.sobrante)}</b> este mes. Podrías abonarlos al apartamento.</div>` : ''}
    <section class="bloque">
      <h2>Presupuesto</h2>
      <div class="barra-fila"><span><b>Gasto variable</b></span><div class="barra"><i style="width:${r.plan.bolsa > 0 ? Math.min(100, r.gastoVar / r.plan.bolsa * 100) : 0}%;background:var(--azul)"></i></div><span class="der">${r.plan.bolsa > 0 ? Math.round(r.gastoVar / r.plan.bolsa * 100) + '%' : '—'}</span></div>
      <span class="vacio">${money(r.gastoVar)} de ${money(Math.max(0, r.plan.bolsa))} disponibles después de fijos, cuotas y metas.</span>
      ${r.presupuesto.map((p) => `<div class="barra-fila"><span>${esc(p.cat)}</span><div class="barra"><i style="width:${p.pct === null ? 100 : Math.min(100, p.pct)}%;background:${colorBarra(p)}"></i></div><span class="der ${p.pct >= 100 ? 'alerta' : ''}">${p.pct === null ? corto(p.gastado) : p.pct + '%'}</span></div>`).join('') || '<span class="vacio">Aún no hay gastos este mes.</span>'}
      ${r.plan.mesesConDatos === 0 ? '<span class="vacio">El presupuesto por categoría aparece cuando haya al menos un mes de historial. Puedes fijar topes en la pestaña Categorias de la hoja.</span>' : ''}
    </section>
    <section class="bloque">
      <h2>Medio de pago</h2>
      ${r.medios.length ? `<div class="apilada"><div class="col" aria-hidden="true">${r.medios.map((m, i) => `<div style="height:${Math.max(2, m.pct)}%;background:${coloresMedio[i % 6]}"></div>`).join('')}</div>
        <div class="ley">${r.medios.map((m) => `<span><b>${m.pct}%</b> ${esc(m.medio)} · ${corto(m.cop)}</span>`).join('')}</div></div>` : '<span class="vacio">Sin datos.</span>'}
    </section>
    <section class="sec lista">
      <h2 class="cab-lista">Movimientos</h2>
      ${r.movimientos.map((m) => `<div><span class="t"><b>${esc(m.desc || m.ref || m.cat || m.tipo)}</b><small>${fechaCorta(m.fecha)} · ${esc(m.tipo)}${m.cat && m.desc ? ' · ' + esc(m.cat) : ''} · ${esc(m.medio)}${m.cuotas > 1 ? ' · ' + m.cuotas + ' cuotas' : ''}</small></span>
        <span class="fila"><span class="v">${m.tipo === 'Ingreso' ? '+' : ''}${money(m.cop)}</span><button class="x" data-act="borrar" data-v="${esc(m.id)}" aria-label="Eliminar movimiento">×</button></span></div>`).join('') || '<div><span class="vacio">Sin movimientos.</span></div>'}
    </section>
  </div>`;
}

/* ---------- Pagos ---------- */
function vistaPagos() {
  const r = S.res[S.mes] && S.mes === hoy().slice(0, 7) ? S.res[S.mes] : S.res[hoy().slice(0, 7)];
  if (!r) { S.mes = hoy().slice(0, 7); cargarResumen(); return `<div class="cab"><h1 class="titulo">Pagos</h1><span class="sub">Cargando…</span><button id="estado" class="estado" data-act="sync" hidden></button></div>`; }
  const tcs = r.tarjetas;
  return `<div class="cab"><div class="fila"><h1 class="titulo">Pagos</h1><button id="estado" class="estado" data-act="sync" hidden></button></div>
      <div><span class="sub">Por pagar en tarjetas</span><div class="grande">${money(tcs.reduce((s, t) => s + t.porPagarTotal, 0))}</div></div></div>
    <div class="cuerpo" style="gap:22px">
    <section class="sec lista">
      <h2 class="cab-lista">Pagos fijos de ${MESES[Number(r.mes.slice(5, 7)) - 1]}</h2>
      ${r.fijos.map((f) => `<div><span class="t"><b>${esc(f.nombre)}</b><small>${fechaCorta(f.fecha)} · ${f.variable ? 'variable' : money(f.monto)}${f.pagado ? ' · pagado ' + money(f.valorPagado) : f.dias < 0 ? ' · vencido' : f.dias === 0 ? ' · hoy' : ' · en ' + f.dias + ' días'}</small></span>
        ${f.pagado ? '<span class="v" style="color:var(--gris)">✓</span>' : f.variable || !f.monto ? `<button class="btn borde" data-act="pagarFijo" data-v="${esc(f.nombre)}">Ingresar valor</button>` : `<button class="btn" data-act="pagarFijo" data-v="${esc(f.nombre)}">Pagar</button>`}</div>`).join('') || '<div><span class="vacio">No hay pagos fijos. Agrégalos en la pestaña Fijos de la hoja.</span></div>'}
    </section>
    ${tcs.map((t) => `<section class="sec lista">
      <h2 class="cab-lista">${esc(t.nombre)} <small class="vacio">· corte ${t.corte} · pago ${t.diaPago >= 28 ? 'fin de mes' : 'día ' + t.diaPago}${t.tasa ? ' · ' + String(t.tasa).replace('.', ',') + '% m.v.' : ''}</small></h2>
      ${t.extractos.map((e) => `<div><span class="t"><b>${e.abierto ? 'Ciclo actual' : 'Extracto ' + fechaCorta(e.corte)}${e.vencido ? '<span class="pill-vencido">VENCIDO</span>' : ''}</b><small>${e.abierto ? 'Corta el ' + fechaCorta(e.corte) + ' · ' : ''}Pagar antes del ${fechaCorta(e.pago)}</small></span><span class="v">${money(e.pendiente)}</span></div>`).join('')}
      ${t.cuotasFuturas ? `<div><span class="t"><b>Cuotas futuras</b><small>${t.cuotasPendientes} cuotas pendientes${t.interesEstimado ? ' · interés aprox. ' + money(t.interesEstimado) + '/mes' : ''}</small></span><span class="v">${money(t.cuotasFuturas)}</span></div>` : ''}
      ${!t.extractos.length && !t.cuotasFuturas ? '<div><span class="vacio">Sin saldo pendiente.</span></div>' : ''}
      <div><span class="vacio">¿Ya pagaste?</span><button class="btn" data-act="pagarTC" data-v="${esc(t.nombre)}" data-monto="${t.proximo ? t.proximo.pendiente : 0}">Registrar pago</button></div>
    </section>`).join('')}
  </div>`;
}

/* ---------- Metas ---------- */
function vistaMetas() {
  const r = S.res[hoy().slice(0, 7)];
  if (!r) { S.mes = hoy().slice(0, 7); cargarResumen(); return `<div class="cab"><h1 class="titulo">Metas</h1><span class="sub">Cargando…</span><button id="estado" class="estado" data-act="sync" hidden></button></div>`; }
  const fondos = ['#F5E4E9', '#E9E5EE', '#FDEBE2', '#FDE3E6'];
  return `<div class="cab"><div class="fila"><h1 class="titulo">Metas</h1><button id="estado" class="estado" data-act="sync" hidden></button></div>
    <span class="sub">Aportado este mes: ${money(r.metas)} de ${money(r.plan.metas)} planeados</span></div>
    <div class="cuerpo" style="gap:16px">
      <div class="metas">${r.metasLista.map((m, i) => `<div class="meta" style="background:${fondos[i % 4]}"><span class="etq" style="color:var(--tinta)">${esc(m.nombre)}</span><b>${m.pct}%</b><small>${esc(m.detalle)}</small>
        ${m.tipo !== 'Tarjetas' ? `<button class="btn mini" style="align-self:flex-start;margin-top:6px" data-act="abonar" data-v="${esc(m.nombre)}">${m.tipo === 'Crédito' ? 'Abonar a capital' : 'Aportar'}</button>` : ''}</div>`).join('')}</div>
      ${r.plan.sobrante > 0 ? `<div class="nota">Este mes te sobrarían <b>${money(r.plan.sobrante)}</b> según tu plan.</div>` : ''}
      <section class="sec lista"><h2 class="cab-lista">Plan del mes</h2>
        <div><span class="t"><b>Ingreso esperado</b></span><span class="v">${money(r.plan.ingresoBase)}</span></div>
        <div><span class="t"><b>Pagos fijos</b></span><span class="v">−${money(r.plan.fijos)}</span></div>
        <div><span class="t"><b>Cuotas de tarjetas</b></span><span class="v">−${money(r.plan.cuotas)}</span></div>
        <div><span class="t"><b>Metas</b></span><span class="v">−${money(r.plan.metas)}</span></div>
        <div><span class="t"><b>Para gasto variable</b></span><span class="v">${money(r.plan.bolsa)}</span></div>
      </section>
      ${S.boot && S.boot.hojaUrl ? `<a class="btn borde" style="text-align:center;text-decoration:none" href="${esc(S.boot.hojaUrl)}" target="_blank" rel="noopener">Editar categorías, tarjetas, fijos y metas en la hoja</a>` : ''}
      <button class="mas" data-act="desconectar">Cambiar URL o token</button>
    </div>`;
}

/* ---------- eventos ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) { if (e.target.id === 'modal') cerrarModal(); return; }
  const act = el.dataset.act, v = el.dataset.v, f = S.f;
  switch (act) {
    case 'tab': S.tab = v; if (v === 'mes' && !S.res[S.mes]) cargarResumen(); render(); window.scrollTo(0, 0); break;
    case 'tipo': S.f = nuevoForm(v); S.f.monto = f.monto; S.f.moneda = f.moneda; render(); break;
    case 'moneda': f.moneda = v; f.monto = ''; render(); break;
    case 'cat': f.cat = f.cat === v ? null : v; f.sub = null; render(); break;
    case 'sub': f.sub = f.sub === v ? null : v; render(); break;
    case 'medio': f.medio = v; if (!medioEsCredito(v)) f.cuotas = 1; render(); break;
    case 'cuotas': f.cuotas = Math.min(48, Math.max(1, f.cuotas + Number(v))); render(); break;
    case 'atajo': { const a = S.boot.atajos[Number(v)]; f.cat = a.cat; f.medio = a.medio; f.sub = null; render(); break; }
    case 'fijo': { const x = S.boot.fijos.find((y) => y.nombre === v); f.ref = v; if (x) { f.medio = x.medio || f.medio; if (!x.variable && x.monto && f.moneda === 'COP') f.monto = String(x.monto); } render(); break; }
    case 'meta': f.ref = v; render(); break;
    case 'mas': f.mas = true; render(); break;
    case 'tecla': {
      let m = f.monto;
      if (v === 'del') m = m.slice(0, -1);
      else if (v === '.') { if (!m.includes('.')) m = (m || '0') + '.'; }
      else if (m.length < 12) { if (m.includes('.') && m.split('.')[1].length >= 2) break; m = (m === '0' ? '' : m) + v; }
      f.monto = m.replace(/^0+(?=\d)/, '');
      render();
      break;
    }
    case 'guardar': guardarForm(); break;
    case 'sync': sincronizar(false); break;
    case 'mesNav': S.mes = sumarMes(S.mes, Number(v)); render(); break;
    case 'borrar': {
      abrirModal(`<h2>¿Eliminar este movimiento?</h2><p class="vacio">Se borra de la hoja. Si era un aporte a una meta, se revierte el saldo.</p>
        <button class="cta" data-act="borrarOk" data-v="${esc(v)}">Eliminar</button><button class="mas" data-act="cerrar">Cancelar</button>`);
      break;
    }
    case 'borrarOk': {
      cerrarModal();
      const enCola = S.cola.findIndex((m) => m.id === v);
      if (enCola >= 0) { S.cola.splice(enCola, 1); guardar('cola', S.cola); }
      api('eliminar', { id: v }).then(() => { toast('Eliminado'); S.res = {}; cargarResumen(); }).catch(() => toast('Necesitas conexión para eliminar'));
      break;
    }
    case 'pagarFijo': {
      const x = (S.boot.fijos || []).find((y) => y.nombre === v) || { nombre: v };
      abrirModal(`<h2>${esc(v)}</h2>
        <label class="etq">Valor pagado<input class="campo" type="number" inputmode="numeric" id="mValor" value="${!x.variable && x.monto ? x.monto : ''}" placeholder="0"></label>
        <label class="etq">Pagado con<select class="campo" id="mMedio">${mediosDe().map((m) => `<option ${m.nombre === (x.medio || 'Bold') ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
        <button class="cta azul" data-act="pagarFijoOk" data-v="${esc(v)}">Marcar como pagado</button><button class="mas" data-act="cerrar">Cancelar</button>`);
      break;
    }
    case 'pagarFijoOk': {
      const val = Number($('#mValor').value), medio = $('#mMedio').value;
      if (!val) return toast('Escribe el valor');
      const x = (S.boot.fijos || []).find((y) => y.nombre === v) || {};
      encolar({ id: uid(), fecha: hoy(), tipo: 'Fijo', monto: val, moneda: 'COP', tasa: '', cat: x.cat || '', sub: '', medio, cuotas: 1, desc: '', tags: '', ref: v });
      cerrarModal(); toast('Pago registrado'); marcarPagadoLocal(v, val); break;
    }
    case 'pagarTC': {
      abrirModal(`<h2>Pago de ${esc(v)}</h2>
        <label class="etq">Valor pagado<input class="campo" type="number" inputmode="numeric" id="mValor" value="${Number(el.dataset.monto) || ''}"></label>
        <label class="etq">Desde<select class="campo" id="mMedio">${mediosDe((m) => m.tipo !== 'Crédito').map((m) => `<option>${esc(m.nombre)}</option>`).join('')}</select></label>
        <span class="vacio">No cuenta como gasto: las compras ya se contaron cuando las hiciste.</span>
        <button class="cta azul" data-act="pagarTCOk" data-v="${esc(v)}">Registrar pago</button><button class="mas" data-act="cerrar">Cancelar</button>`);
      break;
    }
    case 'pagarTCOk': {
      const val = Number($('#mValor').value);
      if (!val) return toast('Escribe el valor');
      encolar({ id: uid(), fecha: hoy(), tipo: 'PagoTC', monto: val, moneda: 'COP', tasa: '', cat: '', sub: '', medio: $('#mMedio').value, cuotas: 1, desc: 'Pago ' + v, tags: '', ref: v });
      cerrarModal(); toast('Pago registrado'); break;
    }
    case 'abonar': S.f = nuevoForm('Meta'); S.f.ref = v; S.tab = 'registrar'; render(); window.scrollTo(0, 0); break;
    case 'apartar': {
      document.querySelectorAll('[data-meta]').forEach((i) => {
        const val = Number(i.value);
        if (val > 0) encolar({ id: uid(), fecha: hoy(), tipo: 'Meta', monto: val, moneda: 'COP', tasa: '', cat: 'Metas', sub: '', medio: el.dataset.medio || 'Bold', cuotas: 1, desc: 'Apartado al recibir ingreso', tags: '', ref: i.dataset.meta });
      });
      cerrarModal(); toast('Apartado para tus metas'); break;
    }
    case 'cerrar': cerrarModal(); break;
    case 'desconectar': S.cfg = null; guardar('cfg', null); render(); break;
  }
});

function marcarPagadoLocal(nombre, val) {
  const r = S.res[hoy().slice(0, 7)];
  if (!r) return;
  const f = r.fijos.find((x) => x.nombre === nombre);
  if (f) { f.pagado = true; f.valorPagado = val; }
  if (S.tab === 'pagos') render();
}

document.addEventListener('input', (e) => {
  const c = e.target.dataset && e.target.dataset.campo;
  if (c) S.f[c] = e.target.value;
});

document.addEventListener('submit', async (e) => {
  if (e.target.dataset.form !== 'setup') return;
  e.preventDefault();
  const fd = new FormData(e.target);
  const cfg = { url: String(fd.get('url')).trim(), token: String(fd.get('token')).trim() };
  S.cfg = cfg;
  try {
    await api('ping');
    guardar('cfg', cfg);
    toast('Conectado');
    await cargarBoot();
    S.f = nuevoForm(); S.tab = 'registrar'; render();
  } catch (err) {
    S.cfg = null;
    toast('No se pudo conectar: ' + err.message, 4000);
  }
});

window.addEventListener('online', () => { pintarEstado(); sincronizar(true); });
window.addEventListener('offline', pintarEstado);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.cfg) { sincronizar(true); cargarBoot(); } });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

render();
if (S.cfg) { cargarBoot(); sincronizar(true); }
