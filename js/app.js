/* Chequeo diario de carretillas - lógica de la app
   1. Carga la configuración desde Apps Script (máquinas, carretilleros, checklist)
   2. Muestra los puntos que aplican al tipo de máquina elegida
   3. Recoge respuestas, observaciones, firma y declaración
   4. Envía el chequeo a Apps Script y muestra APTA / NO APTA */
(function () {
  'use strict';

  const URL_API = (window.CONFIG && window.CONFIG.URL_API) || '';
  const $ = (id) => document.getElementById(id);

  const estado = {
    config: null,
    maquina: null,     // objeto {id, modelo, tipo}
    items: [],         // puntos que aplican a la máquina elegida
    respuestas: {},    // { P01: 'OK', ... }
    firmaPuntos: 0,    // cuántos puntos se han dibujado en la firma
    enviando: false
  };

  /* ---------- Utilidades ---------- */

  function guardarLocal(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* sin almacenamiento */ }
  }
  function leerLocal(clave) {
    try { const v = localStorage.getItem(clave); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function crear(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }
  function sinAcentos(t) {
    return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
  // Misma regla que en Apps Script: qué puntos se preguntan según el tipo de máquina
  function aplicaA(item, tipoMaquina) {
    const a = sinAcentos(item.aplica);
    const t = sinAcentos(tipoMaquina);
    if (!a || a === 'todas' || !t) return true;
    if (a === 'electrica') return t === 'electrica';
    if (a === 'termica') return t === 'diesel' || t === 'glp';
    return true;
  }

  /* ---------- Reloj de la cabecera ---------- */

  function reloj() {
    const d = new Date();
    $('fecha').textContent = d.toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
    $('hora').textContent = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }
  reloj();
  setInterval(reloj, 15000);

  /* ---------- 1. Cargar configuración ---------- */

  async function cargarConfig() {
    if (URL_API.indexOf('script.google.com') === -1) {
      errorCarga('Falta la URL de Apps Script en js/config.js');
      return;
    }
    try {
      const r = await fetch(URL_API + '?accion=config', { cache: 'no-store' });
      const datos = await r.json();
      if (!datos.ok) throw new Error(datos.error || 'respuesta no válida');
      guardarLocal('configCache', datos);
      iniciar(datos);
      $('info').classList.add('oculto');
    } catch (err) {
      const copia = leerLocal('configCache');
      if (copia) {
        iniciar(copia);
        $('info').textContent = 'Sin conexión: se muestran los últimos datos guardados. Necesitará conexión para enviar.';
      } else {
        errorCarga('No se pudo cargar la configuración. Compruebe la conexión y vuelva a abrir la app. (' + err.message + ')');
      }
    }
  }

  function errorCarga(texto) {
    $('info').classList.add('oculto');
    $('errorCarga').textContent = texto;
    $('errorCarga').classList.remove('oculto');
  }

  function iniciar(cfg) {
    estado.config = cfg;
    $('almacen').textContent = cfg.almacen || 'Carretillas';
    pintarMaquinas();
    pintarCarretilleros();
    $('formulario').classList.remove('oculto');
    prepararFirma();
  }

  /* ---------- 2. Máquinas y carretilleros ---------- */

  function pintarMaquinas() {
    const cont = $('maquinas');
    cont.innerHTML = '';
    estado.config.maquinas.forEach((m) => {
      const b = crear('button', 'maquina');
      b.type = 'button';
      b.dataset.id = m.id;
      b.appendChild(crear('strong', '', m.id));
      if (m.modelo) b.appendChild(crear('span', '', m.modelo));
      if (m.tipo) b.appendChild(crear('span', 'tipo', m.tipo));
      b.addEventListener('click', () => elegirMaquina(m));
      cont.appendChild(b);
    });
  }

  function elegirMaquina(m) {
    estado.maquina = m;
    estado.respuestas = {};
    document.querySelectorAll('.maquina').forEach((b) => b.classList.toggle('activa', b.dataset.id === m.id));
    pintarChecklist();
  }

  function pintarCarretilleros() {
    const sel = $('carretillero');
    sel.innerHTML = '';
    const vacio = crear('option', '', '— Elija su nombre —');
    vacio.value = '';
    sel.appendChild(vacio);
    estado.config.carretilleros.forEach((c) => {
      const o = crear('option', '', c.nombre);
      o.value = c.id;
      sel.appendChild(o);
    });
    const ultimo = leerLocal('ultimoCarretillero');
    if (ultimo && estado.config.carretilleros.some((c) => c.id === ultimo)) sel.value = ultimo;
  }

  /* ---------- 3. Checklist ---------- */

  function pintarChecklist() {
    const cont = $('checklist');
    cont.innerHTML = '';
    $('sinMaquina').classList.toggle('oculto', !!estado.maquina);
    if (!estado.maquina) { actualizarProgreso(); return; }

    estado.items = estado.config.checklist.filter((it) => aplicaA(it, estado.maquina.tipo));
    estado.items.forEach((it) => {
      const caja = crear('div', 'item');
      caja.dataset.id = it.id;

      const p = crear('p', 'item-texto');
      p.appendChild(crear('span', 'item-id', it.id));
      p.appendChild(document.createTextNode(it.texto));
      if (it.critico) p.appendChild(crear('span', 'critico', 'CRÍTICO'));
      caja.appendChild(p);

      const ops = crear('div', 'opciones');
      [['OK', '✔ OK'], ['DEFECTO', '✖ Defecto'], ['NA', 'N/A']].forEach(([valor, texto]) => {
        const b = crear('button', 'opcion', texto);
        b.type = 'button';
        b.dataset.valor = valor;
        b.addEventListener('click', () => responder(it.id, valor, caja));
        ops.appendChild(b);
      });
      caja.appendChild(ops);
      cont.appendChild(caja);
    });
    actualizarProgreso();
  }

  function responder(id, valor, caja) {
    estado.respuestas[id] = valor;
    caja.className = 'item respondido-' + valor;
    caja.querySelectorAll('.opcion').forEach((b) => b.classList.toggle('sel', b.dataset.valor === valor));
    actualizarProgreso();
  }

  function calcular() {
    const respondidos = estado.items.filter((it) => estado.respuestas[it.id]).length;
    const defectos = estado.items.filter((it) => estado.respuestas[it.id] === 'DEFECTO');
    const criticos = defectos.filter((it) => it.critico);
    return { respondidos, total: estado.items.length, defectos, criticos };
  }

  function actualizarProgreso() {
    const c = calcular();
    $('progreso').textContent = estado.maquina ? c.respondidos + ' / ' + c.total : '';
    $('bloqueObs').classList.toggle('requerido', c.defectos.length > 0);

    const previo = $('previo');
    if (estado.maquina && c.total > 0 && c.respondidos === c.total) {
      const apta = c.criticos.length === 0;
      previo.className = 'previo ' + (apta ? 'apta' : 'noapta');
      previo.textContent = apta
        ? 'Resultado previsto: APTA' + (c.defectos.length ? ' (con ' + c.defectos.length + ' defecto/s no crítico/s)' : '')
        : 'Resultado previsto: NO APTA. No utilice la carretilla.';
    } else {
      previo.className = 'previo oculto';
    }
  }

  /* ---------- 4. Firma con el dedo ---------- */

  let lienzo, ctx, dibujando = false, ultimo = null;

  function prepararFirma() {
    if (lienzo) return;
    lienzo = $('firma');
    ctx = lienzo.getContext('2d');
    ajustarLienzo();
    window.addEventListener('orientationchange', () => setTimeout(ajustarLienzo, 300));

    lienzo.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      lienzo.setPointerCapture(e.pointerId);
      dibujando = true;
      ultimo = posicion(e);
      punto(ultimo);
    });
    lienzo.addEventListener('pointermove', (e) => {
      if (!dibujando) return;
      e.preventDefault();
      const p = posicion(e);
      ctx.beginPath();
      ctx.moveTo(ultimo.x, ultimo.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ultimo = p;
      estado.firmaPuntos++;
    });
    const fin = () => { dibujando = false; };
    lienzo.addEventListener('pointerup', fin);
    lienzo.addEventListener('pointercancel', fin);
    $('borrarFirma').addEventListener('click', borrarFirma);
  }

  // Ajusta la resolución del lienzo a la pantalla (nítido en móviles). Borra la firma.
  function ajustarLienzo() {
    const r = lienzo.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    lienzo.width = Math.round(r.width * dpr);
    lienzo.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0B1F4A';
    ctx.fillStyle = '#0B1F4A';
    estado.firmaPuntos = 0;
    $('firmaAyuda').classList.remove('oculto');
  }

  function posicion(e) {
    const r = lienzo.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function punto(p) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.3, 0, Math.PI * 2);
    ctx.fill();
    estado.firmaPuntos++;
    $('firmaAyuda').classList.add('oculto');
  }

  function borrarFirma() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    ctx.restore();
    estado.firmaPuntos = 0;
    $('firmaAyuda').classList.remove('oculto');
  }

  // Imagen PNG pequeña con fondo blanco (para el correo y Drive)
  function firmaComoPNG() {
    const ancho = 480;
    const alto = Math.round(ancho * lienzo.height / lienzo.width);
    const tmp = document.createElement('canvas');
    tmp.width = ancho;
    tmp.height = alto;
    const t = tmp.getContext('2d');
    t.fillStyle = '#fff';
    t.fillRect(0, 0, ancho, alto);
    t.drawImage(lienzo, 0, 0, ancho, alto);
    return tmp.toDataURL('image/png');
  }

  /* ---------- 5. Validar y enviar ---------- */

  function validar() {
    const errores = [];
    const c = calcular();
    if (!estado.maquina) errores.push('Elija la máquina.');
    if (!$('carretillero').value) errores.push('Elija su nombre.');
    if (!/^\d{4}$/.test($('pin').value.trim())) errores.push('Escriba su PIN de 4 cifras.');
    if (estado.maquina && c.respondidos < c.total) errores.push('Faltan ' + (c.total - c.respondidos) + ' punto/s por revisar.');
    if (c.defectos.length > 0 && !$('observaciones').value.trim()) errores.push('Describa el defecto en Observaciones.');
    if (estado.firmaPuntos < 10) errores.push('Firme en el recuadro.');
    if (!$('declaracion').checked) errores.push('Marque la declaración.');
    return errores;
  }

  function mostrarErrores(lista) {
    const caja = $('errores');
    caja.innerHTML = '';
    if (!lista.length) { caja.classList.add('oculto'); return; }
    caja.appendChild(crear('strong', '', 'Revise lo siguiente:'));
    const ul = crear('ul');
    lista.forEach((t) => ul.appendChild(crear('li', '', t)));
    caja.appendChild(ul);
    caja.classList.remove('oculto');
    caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function enviar(e) {
    e.preventDefault();
    if (estado.enviando) return;
    const errores = validar();
    mostrarErrores(errores);
    if (errores.length) return;

    const datos = {
      maquina: estado.maquina.id,
      carretillero: $('carretillero').value,
      pin: $('pin').value.trim(),
      horometro: $('horometro').value.trim(),
      respuestas: estado.respuestas,
      observaciones: $('observaciones').value.trim(),
      firma: firmaComoPNG(),
      declaracion: $('declaracion').checked,
      horaMovil: new Date().toISOString() // solo informativo; la hora oficial la pone el servidor
    };

    estado.enviando = true;
    $('enviar').disabled = true;
    $('enviando').classList.remove('oculto');
    try {
      // text/plain evita la "petición previa" (CORS) que Apps Script no admite
      const r = await fetch(URL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(datos)
      });
      const res = await r.json();
      if (!res.ok) {
        mostrarErrores([res.error || 'Error al guardar el chequeo.']);
        if (/PIN/i.test(res.error || '')) { $('pin').value = ''; $('pin').focus(); }
        return;
      }
      guardarLocal('ultimoCarretillero', datos.carretillero);
      mostrarResultado(res);
    } catch (err) {
      mostrarErrores(['No se pudo enviar. Compruebe la conexión e inténtelo de nuevo. Los datos del formulario no se han perdido.']);
    } finally {
      estado.enviando = false;
      $('enviar').disabled = false;
      $('enviando').classList.add('oculto');
    }
  }

  function mostrarResultado(res) {
    const apta = res.resultado === 'APTA';
    $('resultadoCaja').className = 'resultado-caja ' + (apta ? 'apta' : 'noapta');
    $('resultadoTitulo').textContent = apta ? '✔ APTA' : '✖ NO APTA';
    $('resultadoTexto').textContent = apta
      ? 'Puede utilizar la carretilla ' + estado.maquina.id + '.'
      : 'NO UTILICE la carretilla ' + estado.maquina.id + '. Avise al encargado.';
    $('resultadoDetalle').textContent = 'Registro ' + res.id + ' · Defectos: ' + res.defectos + ' (críticos: ' + res.criticos + ')';
    $('formulario').classList.add('oculto');
    $('resultado').classList.remove('oculto');
    window.scrollTo(0, 0);
  }

  function nuevoChequeo() {
    estado.maquina = null;
    estado.items = [];
    estado.respuestas = {};
    document.querySelectorAll('.maquina').forEach((b) => b.classList.remove('activa'));
    pintarChecklist();
    $('pin').value = '';
    $('horometro').value = '';
    $('observaciones').value = '';
    $('declaracion').checked = false;
    mostrarErrores([]);
    $('resultado').classList.add('oculto');
    $('formulario').classList.remove('oculto');
    borrarFirma();
    window.scrollTo(0, 0);
  }

  /* ---------- Arranque ---------- */

  $('formulario').addEventListener('submit', enviar);
  $('nuevo').addEventListener('click', nuevoChequeo);
  cargarConfig();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {}));
  }
})();
