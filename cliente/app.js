'use strict';
// ► Pega aquí tu URL y tu clave PUBLISHABLE (Project Settings › API Keys). La sb_secret_… nunca.
const SUPABASE_URL = 'https://hmfndhfokhxyfgohtxlb.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TNwHC09zD7eRznD_LxJBjQ_8Ivdwe15';

const state = { productos: [], val: {}, clientes: [], cliente: null, carrito: null,
  pedidos: [], mias: {}, vista: 'tienda', cat: 'Todos', valorando: null };

const $ = s => document.querySelector(s);
const eur = n => Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const prod = id => (state.productos || []).find(p => p.id === Number(id));
const unidades = n => `${n} unidad${n === 1 ? '' : 'es'}`;
const ICONOS = [[/mini pc/i, 'pc'], [/torre/i, 'pc-display-horizontal'], [/port[aá]til|ultrabook/i, 'laptop'], [/rat[oó]n/i, 'mouse'],
  [/teclado/i, 'keyboard'], [/monitor/i, 'display'], [/alfombrilla/i, 'square'], [/ssd/i, 'device-ssd'], [/usb/i, 'usb-drive'], [/externo/i, 'hdd']];
const icono = n => (ICONOS.find(([r]) => r.test(n)) || [0, 'box'])[1];

/* ---------- Avisos y red ---------- */
function aviso(id, texto, tipo = 'danger') {
  const box = $('#avisos');
  box.querySelector(`[data-id="${id}"]`)?.remove();
  if (!texto) return;
  const d = document.createElement('div');
  d.className = `alert alert-${tipo} alert-dismissible fade show`;
  d.dataset.id = id; d.setAttribute('role', 'alert');
  d.innerHTML = `${esc(texto)}<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Cerrar"></button>`;
  box.append(d);
}
const msg = e => (e && e.status === 400 && e.detail) ? e.detail : (e && e.message) || 'Algo ha fallado. Inténtalo de nuevo.';

async function api(path, { method = 'GET', body, prefer } = {}) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) }
    });
  } catch { throw new Error('No hay conexión con la tienda.'); }
  if (!res.ok) {
    const e = new Error(`No se ha podido conectar con la tienda (${res.status}).`);
    e.status = res.status;
    try { e.detail = (await res.json()).message; } catch { /* sin detalle */ }
    throw e;
  }
  const t = await res.text();
  try { return t ? JSON.parse(t) : null; } catch { throw new Error('La respuesta de la tienda no es válida.'); }
}

/* ---------- Carga de datos ---------- */
async function cargarCatalogo() {
  try {
    state.productos = await api('productos?select=*,categorias(nombre)&order=id');
    aviso('catalogo');
  } catch (e) { state.productos = null; aviso('catalogo', e.message); }
  await cargarValoraciones();
  renderCatalogo(); renderCarrito(); renderPedidos();
}
async function cargarValoraciones() {
  try {
    const r = await api('productos_valoracion?select=*');
    state.val = Object.fromEntries(r.map(x => [x.producto_id, x]));
    aviso('val');
  } catch (e) { state.val = {}; aviso('val', 'No se han podido cargar las valoraciones.', 'warning'); }
  renderCatalogo();
}
async function cargarClientes() {
  try {
    state.clientes = await api('clientes?select=*&order=id');
    aviso('clientes');
    if (!state.cliente && state.clientes.length) state.cliente = state.clientes[0];
  } catch (e) { state.clientes = []; aviso('clientes', 'No se han podido cargar los clientes. ' + e.message); }
  renderClientes();
  await cargarCuenta();
}
async function cargarCuenta() {
  const cl = state.cliente;
  state.carrito = null; state.pedidos = []; state.mias = {};
  renderCarrito(); renderPedidos(); renderCatalogo();
  if (!cl) return;
  await Promise.all([cargarCarrito(cl), cargarPedidos(cl)]);
}
async function cargarCarrito(cl) {
  try {
    let r = await api(`carritos?cliente_id=eq.${cl.id}&estado=eq.abierto&select=id,carrito_productos(producto_id,cantidad)&order=id&limit=1`);
    if (!r.length) r = await api('carritos', { method: 'POST', body: { cliente_id: cl.id }, prefer: 'return=representation' });
    if (state.cliente !== cl) return;
    state.carrito = { id: r[0].id, lineas: Object.fromEntries((r[0].carrito_productos || []).map(l => [l.producto_id, l.cantidad])) };
    aviso('carrito');
  } catch (e) { aviso('carrito', msg(e)); }
  renderCarrito();
}
async function cargarPedidos(cl = state.cliente) {
  try {
    const [p, m] = await Promise.all([
      api(`pedidos?cliente_id=eq.${cl.id}&select=id,fecha,total,pedido_lineas(producto_id,cantidad,precio_unitario,productos(nombre))&order=fecha.desc,id.desc`),
      api(`valoraciones?cliente_id=eq.${cl.id}&select=producto_id,puntuacion`)]);
    if (state.cliente !== cl) return;
    p.forEach(x => x.pedido_lineas.sort((a, b) => a.producto_id - b.producto_id));
    state.pedidos = p; state.mias = Object.fromEntries(m.map(v => [v.producto_id, v.puntuacion]));
    aviso('pedidos');
  } catch (e) { aviso('pedidos', 'No se han podido cargar tus pedidos. ' + msg(e)); }
  renderPedidos(); renderCatalogo();
}
const comprados = () => new Set(state.pedidos.flatMap(p => p.pedido_lineas.map(l => l.producto_id)));

/* ---------- Pintado ---------- */
function renderClientes() {
  $('#cliente-actual').innerHTML = `<i class="bi bi-person-circle me-1"></i>${esc(state.cliente?.nombre || 'Sin clientes')}`;
  $('#clientes-menu').innerHTML = state.clientes.map(c =>
    `<li><button class="dropdown-item ${state.cliente?.id === c.id ? 'active' : ''}" data-act="cliente" data-id="${c.id}">${esc(c.nombre)}</button></li>`).join('');
}
function renderCatalogo() {
  const ps = state.productos;
  if (!ps) { $('#filtros').innerHTML = ''; $('#grid').innerHTML = ''; return; }
  const cats = ['Todos', ...new Set(ps.map(p => p.categorias?.nombre).filter(Boolean))];
  $('#filtros').innerHTML = cats.map(c => `<button class="chip ${c === state.cat ? 'on' : ''}" data-act="cat" data-v="${esc(c)}">${esc(c)}</button>`).join('');
  const lista = ps.filter(p => state.cat === 'Todos' || p.categorias?.nombre === state.cat);
  const catIdx = Object.fromEntries(cats.slice(1).map((c, i) => [c, i % 4]));
  const comp = comprados();
  $('#grid').innerHTML = lista.length ? lista.map(p => {
    const v = state.val[p.id];
    const rate = v ? `<span class="st">★</span> ${Number(v.media).toFixed(1).replace('.', ',')} <span class="sv">(${v.total})</span>` : '<span class="sv">Sin valoraciones</span>';
    const puede = comp.has(p.id);
    const etiqueta = p.stock <= 0 ? '<span class="tag">Agotado</span>' : p.stock <= 3 ? `<span class="tag low">Quedan ${p.stock}</span>` : '';
    return `<div class="col-sm-6 col-xl-4"><article class="card-p ${p.stock <= 0 ? 'off' : ''}">
            <div class="tile c${catIdx[p.categorias?.nombre] ?? 0}"><i class="bi bi-${icono(p.nombre)}"></i>${p.imagen ? `<img src="${esc(p.imagen)}" alt="${esc(p.nombre)}" loading="lazy" onerror="this.remove()">` : ''}${etiqueta}</div>
      <div class="body"><h3>${esc(p.nombre)}</h3><p class="desc">${esc(p.descripcion)}</p>
        <div class="rate"><span>${rate}</span><button class="link-val ms-auto" data-act="valorar" data-id="${p.id}" ${puede ? '' : 'disabled title="Solo puedes valorar lo que has comprado"'}>${state.mias[p.id] ? 'Cambiar nota' : 'Valorar'}</button></div>
        <div class="buy-row"><span class="price">${eur(p.precio)}</span><button class="btn btn-add" data-act="add" data-id="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>Añadir</button></div>
      </div></article></div>`;
  }).join('') : '<p class="vacio">No hay productos</p>';
}
function renderCarrito() {
  const c = state.carrito;
  const items = c ? Object.entries(c.lineas).map(([id, q]) => ({ p: prod(id), q })).filter(x => x.p) : [];
  const total = items.reduce((s, x) => s + x.q * x.p.precio, 0);
  $('#cart-count').textContent = items.reduce((s, x) => s + x.q, 0);
  $('#cart-lineas').innerHTML = items.length ? items.map(({ p, q }) => `<div class="cl"><b>${esc(p.nombre)}</b><span class="imp">${eur(q * p.precio)}</span>
    <span class="qty"><button data-act="menos" data-id="${p.id}" aria-label="Quitar una">−</button>${q}<button data-act="mas" data-id="${p.id}" aria-label="Añadir una">+</button>
    <button class="x" data-act="quitar" data-id="${p.id}" aria-label="Eliminar"><i class="bi bi-x-lg"></i></button></span></div>`).join('')
    : '<p class="vacio"><i class="bi bi-bag"></i>Tu carrito está vacío</p>';
  $('#cart-total').textContent = eur(total);
  $('#btn-comprar').disabled = !items.length;
}
const estrellas = n => '★'.repeat(n) + '☆'.repeat(5 - n);
function renderPedidos() {
  const fecha = d => new Date(d).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' });
  $('#pedidos').innerHTML = state.pedidos.length ? state.pedidos.map(p => `<article class="pedido">
    <header><div><strong>Pedido ${p.id}</strong><br><small>${fecha(p.fecha)}</small></div><span class="tot">${eur(p.total)}</span></header>
    ${p.pedido_lineas.map(l => `<div class="pl"><span>${l.cantidad} × ${esc(l.productos?.nombre)} <small class="text-secondary">(${eur(l.precio_unitario)} c/u)</small></span>
      <span>${state.mias[l.producto_id] ? `<span class="st">${estrellas(state.mias[l.producto_id])}</span> ` : ''}<button class="link-val" data-act="valorar" data-id="${l.producto_id}">${state.mias[l.producto_id] ? 'Cambiar' : 'Valorar'}</button></span></div>`).join('')}
    <footer><button class="btn-rep" data-act="repetir" data-id="${p.id}"><i class="bi bi-arrow-repeat me-1"></i>Repetir pedido</button></footer></article>`).join('')
    : `<div class="vacio"><i class="bi bi-box-seam"></i>Todavía no has hecho ningún pedido.<br><button class="chip mt-3" data-act="vista" data-v="tienda">Ir a la tienda</button></div>`;
}

/* ---------- Carrito ---------- */
async function fijar(id, cant) {
  const c = state.carrito, p = prod(id);
  if (!c || !p) return aviso('carrito', 'El carrito no está disponible ahora mismo.');
  if (cant > p.stock) { aviso('stock', `Solo quedan ${unidades(p.stock)} de ${p.nombre}.`, 'warning'); cant = p.stock; }
  else aviso('stock');
  if (cant === (c.lineas[id] || 0)) return;
  try {
    if (cant <= 0) await api(`carrito_productos?carrito_id=eq.${c.id}&producto_id=eq.${id}`, { method: 'DELETE' });
    else await api('carrito_productos?on_conflict=carrito_id,producto_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { carrito_id: c.id, producto_id: Number(id), cantidad: cant } });
    cant > 0 ? c.lineas[id] = cant : delete c.lineas[id];
    aviso('carrito');
  } catch (e) { aviso('carrito', msg(e)); }
  renderCarrito();
}
async function comprar() {
  try {
    await api('rpc/realizar_pedido', { method: 'POST', body: { p_cliente_id: state.cliente.id } });
    state.carrito.lineas = {};
    aviso('compra', '¡Pedido realizado! Lo tienes arriba en «Mis pedidos».', 'success');
    await Promise.all([cargarCatalogo(), cargarPedidos()]);
    cambiarVista('pedidos');
  } catch (e) { aviso('compra', msg(e)); await cargarCatalogo(); }
}
async function repetir(pid) {
  const ped = state.pedidos.find(p => p.id === Number(pid)), c = state.carrito;
  if (!ped || !c) return aviso('repetir', 'No se puede repetir el pedido: el carrito no está disponible.');
  try {
    const ids = ped.pedido_lineas.map(l => l.producto_id).join(',');
    const frescos = Object.fromEntries((await api(`productos?select=id,stock&id=in.(${ids})`)).map(p => [p.id, p.stock]));
    const faltan = [], filas = [], ok = [];
    for (const l of ped.pedido_lineas) {
      const actual = c.lineas[l.producto_id] || 0, nombre = l.productos?.nombre;
      const pos = Math.max(0, Math.min(l.cantidad, (frescos[l.producto_id] ?? 0) - actual));
      if (pos < l.cantidad) faltan.push(`${nombre} (faltan ${l.cantidad - pos} de ${l.cantidad})`);
      if (pos > 0) { filas.push({ carrito_id: c.id, producto_id: l.producto_id, cantidad: actual + pos }); ok.push(`${pos} × ${nombre}`); }
    }
    if (filas.length) await api('carrito_productos?on_conflict=carrito_id,producto_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: filas });
    filas.forEach(f => c.lineas[f.producto_id] = f.cantidad);
    aviso('repetir', filas.length ? `Añadido al carrito: ${ok.join(', ')}.` : '', 'success');
    aviso('faltan', faltan.length ? `Sin stock suficiente: ${faltan.join(' · ')}.` : (filas.length ? '' : 'Ningún producto de este pedido está disponible ahora.'), 'warning');
    renderCarrito();
    cargarCatalogo();
  } catch (e) { aviso('repetir', msg(e)); }
}

/* ---------- Valoraciones ---------- */
let modal;
function valorar(id) {
  const p = prod(id); if (!p) return;
  state.valorando = Number(id);
  $('#mv-titulo').textContent = p.nombre;
  $('#mv-stars').innerHTML = [1, 2, 3, 4, 5].map(n => `<button class="${n <= (state.mias[id] || 0) ? 'on' : ''}" data-act="estrella" data-n="${n}" aria-label="${n} estrellas">★</button>`).join('');
  (modal ||= new bootstrap.Modal('#modal-valorar')).show();
}
async function estrella(n) {
  const id = state.valorando;
  try {
    await api('valoraciones?on_conflict=cliente_id,producto_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: { cliente_id: state.cliente.id, producto_id: id, puntuacion: Number(n) } });
    state.mias[id] = Number(n);
    aviso('valorar', `Has valorado ${prod(id)?.nombre} con ${n} ${n == 1 ? 'estrella' : 'estrellas'}.`, 'success');
    await cargarValoraciones(); renderPedidos();
  } catch (e) { aviso('valorar', e.status === 403 || e.status === 401 && e.detail ? 'Solo puedes valorar lo que has comprado.' : msg(e)); }
  modal?.hide();
}

/* ---------- Navegación y eventos ---------- */
function cambiarVista(v) {
  state.vista = v;
  $('#vista-tienda').hidden = v !== 'tienda'; $('#vista-pedidos').hidden = v !== 'pedidos';
  document.querySelectorAll('.nav-tabs-lite button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
const acciones = {
  vista: d => cambiarVista(d.v),
  cat: d => { state.cat = d.v; renderCatalogo(); },
  cliente: d => { state.cliente = state.clientes.find(c => c.id === Number(d.id)); aviso('compra'); aviso('repetir'); aviso('faltan'); aviso('stock'); renderClientes(); return cargarCuenta(); },
  add: d => fijar(d.id, (state.carrito?.lineas[d.id] || 0) + 1),
  mas: d => fijar(d.id, (state.carrito?.lineas[d.id] || 0) + 1),
  menos: d => fijar(d.id, (state.carrito?.lineas[d.id] || 0) - 1),
  quitar: d => fijar(d.id, 0),
  comprar, repetir: d => repetir(d.id), valorar: d => valorar(d.id), estrella: d => estrella(d.n)
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  Promise.resolve().then(() => acciones[b.dataset.act]?.(b.dataset)).catch(err => aviso('global', msg(err)));
});
window.addEventListener('unhandledrejection', e => { e.preventDefault(); aviso('global', 'Algo ha fallado. Inténtalo de nuevo.'); });
window.addEventListener('error', e => { e.preventDefault(); aviso('global', 'Algo ha fallado. Inténtalo de nuevo.'); });

Promise.all([cargarCatalogo(), cargarClientes()]).catch(e => aviso('global', msg(e)));
