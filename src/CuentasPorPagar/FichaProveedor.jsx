import React, { useState, useEffect } from 'react';
import { calcularDesgloseDocumento } from './utils';
import './FichaProveedor.css';

const TIPO_DOC_CONFIG = {
  'Factura':          { icon: '📄', color: '#3b82f6', label: 'Factura',          sumDeuda: true  },
  'Nota de Entrega':  { icon: '📦', color: '#8b5cf6', label: 'Nota de Entrega',  sumDeuda: true  },
  'Nota de Débito':   { icon: '📈', color: '#f59e0b', label: 'Nota de Débito',   sumDeuda: true  },
  'Nota de Crédito':  { icon: '📉', color: '#10b981', label: 'Nota de Crédito',  sumDeuda: false },
  'Pago':             { icon: '💰', color: '#06b6d4', label: 'Pago',             sumDeuda: false },
};

const TASA_IVA_CONFIG = {
  '16': { label: 'IVA 16%', color: '#f59e0b', icon: '🔶' },
  '8':  { label: 'IVA 8%',  color: '#8b5cf6', icon: '🔷' },
  '0':  { label: 'Exento',  color: '#6b7280', icon: '⚪' },
  'Manual': { label: 'Manual', color: '#ec4899', icon: '📝' }
};

const FichaProveedor = ({ 
  proveedor, 
  semanas, 
  semanaAbiertaInicial,
  onClose, 
  onSave,
  puedeEditar = true,
  puedeEliminar = false,
  onDescargarReporte,
  actualizarNombreProveedor
}) => {
  const [datosDetalle, setDatosDetalle] = useState({
    rif: proveedor.rif || '',
    encargado: proveedor.encargado || '',
    registroDiario: proveedor.registroDiario || {}
  });

  const initDate = new Date();
  const todayStr = `${initDate.getFullYear()}-${String(initDate.getMonth() + 1).padStart(2, '0')}-${String(initDate.getDate()).padStart(2, '0')}`;
  const [fechaActiva, setFechaActiva] = useState(todayStr);
  const [tabActivo, setTabActivo] = useState('diario'); // 'diario' o 'historial'
  const [mesHistorial, setMesHistorial] = useState(new Date().getMonth() + 1); // 1-12
  const [mostrandoRenombrar, setMostrandoRenombrar] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState(proveedor.nombre);

  const esDocumentoResta = (tipo) => tipo === 'Nota de Crédito' || tipo === 'Pago';

  // Utils
  const obtenerSemanaKeyDeFecha = (fechaStr) => {
    const f = new Date(fechaStr + 'T00:00:00');
    for (let s of semanas) {
      const [d1, m1, a1] = s.inicio.split('/').map(Number);
      const [d2, m2, a2] = s.fin.split('/').map(Number);
      const fInicio = new Date(a1, m1 - 1, d1);
      const fFin = new Date(a2, m2 - 1, d2);
      fFin.setHours(23, 59, 59);
      if (f >= fInicio && f <= fFin) {
        return s.key;
      }
    }
    return null; 
  };

  const recalcularCamposDerivados = (registroDia) => {
    const montoNum = parseFloat(registroDia.monto) || 0;
    const tasa = registroDia.tasaIva || '16';

    if (tasa === '16') {
      registroDia.iva16 = (montoNum * 0.16).toFixed(2);
      registroDia.iva8 = '0';
    } else if (tasa === '8') {
      registroDia.iva16 = '0';
      registroDia.iva8 = (montoNum * 0.08).toFixed(2);
    } else if (tasa === 'Manual') {
      registroDia.iva16 = '0';
      registroDia.iva8 = '0';
    } else {
      registroDia.iva16 = '0';
      registroDia.iva8 = '0';
    }

    if (registroDia.aplicaRetencionMunicipal === false) {
      registroDia.retencion = '0';
    } else {
      registroDia.retencion = (Math.abs(montoNum) * 0.0125).toFixed(2);
    }

    const montoIva = parseFloat(tasa === '16' ? registroDia.iva16 : (tasa === '8' ? registroDia.iva8 : (tasa === 'Manual' ? registroDia.ivaManual : '0'))) || 0;
    const pctRetencionIva = registroDia.porcentajeRetencionIva || '75';
    if (tasa === '0' || registroDia.aplicaRetencionIva === false) {
      registroDia.retencionIva = '0';
    } else {
      registroDia.retencionIva = (Math.abs(montoIva) * (parseFloat(pctRetencionIva) / 100)).toFixed(2);
    }

    const pctIslr = Math.max(
      0,
      registroDia.porcentajeRetencionIslr === 'Manual'
        ? (parseFloat(registroDia.porcentajeRetencionIslrManual) || 0)
        : (parseFloat(registroDia.porcentajeRetencionIslr || '2') || 0)
    );
    if (registroDia.aplicaRetencionIslr !== true) {
      registroDia.retencionIslr = '0';
    } else {
      registroDia.retencionIslr = (Math.abs(montoNum) * (pctIslr / 100)).toFixed(2);
    }
    return registroDia;
  };

  const getDocumentosDia = (fecha) => {
    const semanaKey = obtenerSemanaKeyDeFecha(fecha);
    if (!semanaKey) return [];
    const data = datosDetalle.registroDiario[semanaKey]?.[fecha];
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return [{ id: 'legacy-' + fecha, ...data }];
  };

  const calcularTotalRegistro = (dData) => {
    return calcularDesgloseDocumento(dData).totalDocumentoNeto;
  };

  // Acciones
  const crearDocumento = (tipoDoc) => {
    const semanaKey = obtenerSemanaKeyDeFecha(fechaActiva);
    if (!semanaKey) return alert("Fecha fuera de rango. Seleccione una fecha válida en las semanas configuradas.");

    const esResta = tipoDoc === 'Pago' || tipoDoc === 'Nota de Crédito';
    const newDoc = {
      id: Date.now().toString(),
      tipoDocumento: tipoDoc,
      fechaOperacion: fechaActiva,
      monto: '',
      pagado: '',
      ivaManual: '',
      tasaIva: tipoDoc === 'Pago' ? '0' : '16', // Por defecto los pagos son exentos
      porcentajeRetencionIva: '75',
      porcentajeRetencionIslr: '2',
      porcentajeRetencionIslrManual: '',
      aplicaRetencionMunicipal: esResta ? false : true,
      aplicaRetencionIva: esResta ? false : true,
      aplicaRetencionIslr: false
    };
    recalcularCamposDerivados(newDoc);

    setDatosDetalle(prev => {
      // Copia profunda de los niveles anidados para evitar mutación del estado anterior
      const nuevoRegistro = { ...prev.registroDiario };
      nuevoRegistro[semanaKey] = { ...(nuevoRegistro[semanaKey] || {}) };

      let arr = nuevoRegistro[semanaKey][fechaActiva];
      if (!arr) arr = [];
      else if (!Array.isArray(arr)) arr = [{ id: 'legacy-' + fechaActiva, ...arr }];
      else arr = [...arr]; // Copia del array para no mutar el original

      arr.unshift(newDoc); // Agregamos al inicio del array copiado
      nuevoRegistro[semanaKey][fechaActiva] = arr;

      return { ...prev, registroDiario: nuevoRegistro };
    });
  };

  const eliminarDocumento = (docId) => {
    if(!window.confirm('¿Seguro que desea eliminar este documento? Esta acción es irreversible tras guardar.')) return;
    const semanaKey = obtenerSemanaKeyDeFecha(fechaActiva);

    setDatosDetalle(prev => {
      const nuevoRegistro = { ...prev.registroDiario };
      nuevoRegistro[semanaKey] = { ...(nuevoRegistro[semanaKey] || {}) };

      let arr = nuevoRegistro[semanaKey][fechaActiva];
      if (!Array.isArray(arr)) arr = [{ id: 'legacy-' + fechaActiva, ...arr }];

      nuevoRegistro[semanaKey][fechaActiva] = arr.filter(d => (d.id || 'legacy-'+fechaActiva) !== docId);
      return { ...prev, registroDiario: nuevoRegistro };
    });
  };

  const manejarCambioDoc = (docId, campo, valor) => {
    const semanaKey = obtenerSemanaKeyDeFecha(fechaActiva);

    setDatosDetalle(prev => {
      const nuevoRegistro = { ...prev.registroDiario };
      nuevoRegistro[semanaKey] = { ...(nuevoRegistro[semanaKey] || {}) };

      let arr = nuevoRegistro[semanaKey][fechaActiva];
      if (!Array.isArray(arr)) arr = [{ id: 'legacy-' + fechaActiva, ...arr }];

      const newArr = arr.map(doc => {
        const currId = doc.id || 'legacy-'+fechaActiva;
        if (currId === docId) {
          const updated = { ...doc };
          let nuevoValor = valor;

          if (campo === 'tipoDocumento') {
            const esResta = esDocumentoResta(valor);
            if (updated.monto) {
              const valAbs = Math.abs(parseFloat(updated.monto) || 0);
              updated.monto = (esResta ? -valAbs : valAbs).toString();
            }
          }

          if (campo === 'monto') {
            const tipo = updated.tipoDocumento || 'Factura';
            const esResta = esDocumentoResta(tipo);
            if (valor !== '') {
              const valAbs = Math.abs(parseFloat(valor) || 0);
              const signVal = esResta ? -valAbs : valAbs;
              nuevoValor = isNaN(signVal) ? valor : signVal.toString();
            }
          }

          updated[campo] = nuevoValor;
          return recalcularCamposDerivados(updated);
        }
        return doc;
      });

      nuevoRegistro[semanaKey][fechaActiva] = newArr;
      return { ...prev, registroDiario: nuevoRegistro };
    });
  };

  const cambiarDia = (dias) => {
    const f = new Date(fechaActiva + 'T00:00:00');
    f.setDate(f.getDate() + dias);
    setFechaActiva(`${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`);
  };

  // Historial y Totales Generales
  const getTodosLosDocumentos = () => {
    const allDocs = [];
    Object.values(datosDetalle.registroDiario).forEach(semana => {
      Object.entries(semana).forEach(([diaKey, diaData]) => {
         const arr = Array.isArray(diaData) ? diaData : [{ id: 'legacy-'+diaKey, ...diaData }];
         arr.forEach(doc => {
            if ((parseFloat(doc.monto) || 0) !== 0 || (parseFloat(doc.pagado) || 0) !== 0) {
              allDocs.push({ ...doc, diaKey });
            }
         });
      });
    });
    return allDocs.sort((a,b) => b.diaKey.localeCompare(a.diaKey));
  };

  const docsMes = getTodosLosDocumentos().filter(d => {
    const [y, m] = d.diaKey.split('-');
    return parseInt(m) === mesHistorial;
  });

  const totalesGenerales = getTodosLosDocumentos().reduce((acc, doc) => {
    const { sign, totalDocumentoNeto } = calcularDesgloseDocumento(doc);
    let neto = totalDocumentoNeto * sign;
    let pagado = parseFloat(doc.pagado) || 0;
    
    if (doc.tipoDocumento === 'Pago') {
      pagado = Math.abs(neto);
      neto = 0;
    }

    acc.deuda += neto;
    acc.pagado += pagado;
    return acc;
  }, { deuda: 0, pagado: 0 });

  const docsHoy = getDocumentosDia(fechaActiva);
  const totalesHoy = docsHoy.reduce((acc, doc) => {
    const base = parseFloat(doc.monto) || 0;
    const sign = base < 0 ? -1 : 1;
    let neto = calcularTotalRegistro(doc) * sign;
    
    if (doc.tipoDocumento === 'Pago') {
      neto = 0;
    }

    acc.neto += neto;
    if (sign > 0 && neto !== 0) acc.sumas += neto;
    else if (sign < 0 && neto !== 0) acc.restas += Math.abs(neto);
    return acc;
  }, { neto: 0, sumas: 0, restas: 0 });

  return (
    <div className="ficha-overlay">
      <div className="ficha-full-card">
        <header className="ficha-header">
          <div className="header-info">
            <span className="subtitle">Gestión de Cuentas por Pagar</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', position: 'relative' }}>
              <h1>Ficha de Proveedor: {proveedor.nombre}</h1>
              {puedeEditar && actualizarNombreProveedor && (
                <button 
                  onClick={() => setMostrandoRenombrar(true)}
                  title="Renombrar proveedor"
                  className="btn-renombrar-ficha"
                  style={{ 
                    background: 'rgba(59, 130, 246, 0.15)', 
                    border: '1px solid rgba(59, 130, 246, 0.4)', 
                    color: '#60a5fa',
                    cursor: 'pointer', 
                    padding: '8px', 
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.3s ease',
                    boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(59, 130, 246, 0.3)';
                    e.currentTarget.style.transform = 'scale(1.05)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(59, 130, 246, 0.15)';
                    e.currentTarget.style.transform = 'scale(1)';
                  }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                </button>
              )}
              {mostrandoRenombrar && (
                <div style={{
                  position: 'absolute',
                  top: '100%',
                  left: '0',
                  marginTop: '10px',
                  background: 'linear-gradient(145deg, rgba(30, 41, 59, 0.95), rgba(15, 23, 42, 0.98))',
                  backdropFilter: 'blur(20px)',
                  padding: '20px',
                  borderRadius: '16px',
                  boxShadow: '0 20px 40px rgba(0,0,0,0.4), inset 0 1px 1px rgba(255,255,255,0.1)',
                  border: '1px solid rgba(96, 165, 250, 0.3)',
                  zIndex: 50,
                  width: '320px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}>
                  <h4 style={{ margin: 0, color: '#fff', fontSize: '1.1rem', fontWeight: 600 }}>Renombrar Proveedor</h4>
                  <input
                    type="text"
                    value={nuevoNombre}
                    onChange={(e) => setNuevoNombre(e.target.value)}
                    autoFocus
                    placeholder="Nuevo nombre..."
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      background: 'rgba(0, 0, 0, 0.3)',
                      color: '#fff',
                      fontSize: '0.95rem',
                      outline: 'none',
                      transition: 'all 0.2s'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = '#3b82f6';
                      e.target.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'rgba(255, 255, 255, 0.2)';
                      e.target.style.backgroundColor = 'rgba(0, 0, 0, 0.3)';
                    }}
                  />
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
                    <button 
                      onClick={() => {
                        setMostrandoRenombrar(false);
                        setNuevoNombre(proveedor.nombre);
                      }}
                      style={{
                        padding: '8px 16px',
                        background: 'transparent',
                        border: '1px solid rgba(255,255,255,0.15)',
                        color: '#94a3b8',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontWeight: 500,
                        transition: 'all 0.2s'
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.background = 'rgba(239, 68, 68, 0.1)';
                        e.target.style.color = '#ef4444';
                        e.target.style.borderColor = 'rgba(239, 68, 68, 0.4)';
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.background = 'transparent';
                        e.target.style.color = '#94a3b8';
                        e.target.style.borderColor = 'rgba(255,255,255,0.15)';
                      }}
                    >
                      Cancelar
                    </button>
                    <button 
                      onClick={() => {
                        if(nuevoNombre.trim() !== '') {
                          actualizarNombreProveedor(proveedor.id, nuevoNombre);
                        }
                        setMostrandoRenombrar(false);
                      }}
                      style={{
                        padding: '8px 16px',
                        background: 'linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)',
                        border: 'none',
                        color: '#fff',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontWeight: 500,
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                        transition: 'all 0.2s'
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.transform = 'translateY(-2px)';
                        e.target.style.boxShadow = '0 10px 15px -3px rgba(59, 130, 246, 0.4)';
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.transform = 'none';
                        e.target.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1)';
                      }}
                    >
                      Guardar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
            <button className="btn-close-full" onClick={onClose}>
              ✕ <span>Cerrar</span>
            </button>
            <button className="btn btn-descargar-individual" onClick={onDescargarReporte} style={{ fontSize: '0.8rem', padding: '4px 8px', borderRadius: '4px' }}>
              📥 Descargar Estado de Cuenta
            </button>
          </div>
        </header>

        <main className="ficha-content new-layout">
          <aside className="ficha-sidebar">
            <section className="info-general-panel">
              <h3>Datos Fiscales</h3>
              <div className="input-field-full">
                <label>RIF / Identificación</label>
                <input type="text" value={datosDetalle.rif} onChange={(e) => setDatosDetalle({...datosDetalle, rif: e.target.value})} placeholder="J-00000000-0" disabled={!puedeEditar} />
              </div>
              <div className="input-field-full">
                <label>Persona Encargada</label>
                <input type="text" value={datosDetalle.encargado} onChange={(e) => setDatosDetalle({...datosDetalle, encargado: e.target.value})} placeholder="Nombre de contacto" disabled={!puedeEditar} />
              </div>
            </section>

            <div className="resumen-proveedor-card">
              <h3>Saldo Global del Proveedor</h3>
              <div className="total-display">
                <div className="resumen-row">
                  <span>Deuda Bruta:</span>
                  <span className="val">${totalesGenerales.deuda.toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                </div>
                <div className="resumen-row">
                  <span>Pagado:</span>
                  <span className="val green">${totalesGenerales.pagado.toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                </div>
                <div className="resumen-row total">
                  <span>{totalesGenerales.pagado > totalesGenerales.deuda ? 'Saldo a favor:' : 'Saldo deudor:'}</span>
                  <span className={`val highlight ${totalesGenerales.pagado > totalesGenerales.deuda ? 'a-favor' : ''}`}>
                    ${Math.abs(totalesGenerales.deuda - totalesGenerales.pagado).toLocaleString(undefined, {minimumFractionDigits: 2})}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          <section className="ficha-main-area">
            {/* ─── Pestañas Principales ─── */}
            <div className="tabs-container">
              <button className={`tab-btn ${tabActivo === 'diario' ? 'active' : ''}`} onClick={() => setTabActivo('diario')}>
                Registro Diario
              </button>
              <button className={`tab-btn ${tabActivo === 'historial' ? 'active' : ''}`} onClick={() => setTabActivo('historial')}>
                Historial Mensual
              </button>
            </div>

            {tabActivo === 'diario' && (
              <div className="tab-content diario-view">
                {/* Selector de Fecha Central */}
                <div className="date-navigator">
                  <button onClick={() => cambiarDia(-1)} className="nav-btn">◀ Anterior</button>
                  <div className="date-picker-wrapper">
                    <label>Fecha Activa</label>
                    <input type="date" value={fechaActiva} onChange={(e) => setFechaActiva(e.target.value)} className="date-main-input" />
                  </div>
                  <button onClick={() => cambiarDia(1)} className="nav-btn">Siguiente ▶</button>
                </div>

                {/* Menú de Operaciones Maestras */}
                {puedeEditar && (
                  <div className="operations-menu-card">
                    <h3>Registrar Operación en el Día</h3>
                    <div className="operations-buttons">
                      {Object.entries(TIPO_DOC_CONFIG).map(([key, cfg]) => (
                        <button key={key} className="op-btn" style={{ '--op-color': cfg.color }} onClick={() => crearDocumento(key)}>
                          <span className="op-icon">{cfg.icon}</span>
                          <span className="op-label">{cfg.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Resumen del Día Actual */}
                <div className="day-summary-card">
                  <h3>Balance del Día: {fechaActiva.split('-').reverse().join('/')}</h3>
                  <div className="day-stats">
                    <div className="stat suma"><span>Suma Deuda:</span> <strong>+${totalesHoy.sumas.toLocaleString(undefined, {minimumFractionDigits: 2})}</strong></div>
                    <div className="stat resta"><span>Resta Deuda:</span> <strong>-${totalesHoy.restas.toLocaleString(undefined, {minimumFractionDigits: 2})}</strong></div>
                    <div className={`stat total ${totalesHoy.neto < 0 ? 'neg' : 'pos'}`}>
                      <span>Neto Diario:</span>
                      <strong>{totalesHoy.neto > 0 ? '+' : ''}${totalesHoy.neto.toLocaleString(undefined, {minimumFractionDigits: 2})}</strong>
                    </div>
                  </div>
                </div>

                {/* Lista de Documentos del Día */}
                <div className="documents-list">
                  {docsHoy.length === 0 ? (
                    <div className="empty-day-state">
                      <span className="empty-icon">📭</span>
                      <p>No hay operaciones registradas para esta fecha.</p>
                      <span>Usa los botones de arriba para crear una factura, pago o nota.</span>
                    </div>
                  ) : (
                    docsHoy.map((dData, index) => {
                      const docId = dData.id || 'legacy-'+fechaActiva;
                      const tipoDoc = dData.tipoDocumento || 'Factura';
                      const tipoCfg = TIPO_DOC_CONFIG[tipoDoc] || TIPO_DOC_CONFIG['Factura'];
                      const esResta = esDocumentoResta(tipoDoc);
                      const tasaActual = dData.tasaIva || '16';
                      const tasaCfg = TASA_IVA_CONFIG[tasaActual] || TASA_IVA_CONFIG['16'];

                      return (
                        <div key={docId} className="document-card" style={{ '--doc-accent': tipoCfg.color }}>
                          <div className="document-card-header">
                            <div className="doc-title">
                              <span className="doc-icon">{tipoCfg.icon}</span>
                              <h4>{tipoDoc}</h4>
                              <span className={`doc-effect ${esResta ? 'resta' : 'suma'}`}>{esResta ? 'Resta Deuda' : 'Suma Deuda'}</span>
                            </div>
                            {puedeEliminar && (
                              <button className="btn-delete-doc" onClick={() => eliminarDocumento(docId)}>🗑️ Eliminar</button>
                            )}
                          </div>

                          <div className="document-card-body">
                            <div className={`form-grid-${tipoDoc === 'Pago' ? '2' : '3'}`}>
                              <div className="f-field">
                                <label>{tipoDoc === 'Pago' ? 'Banco' : 'Número de Control'}</label>
                                <input type="text" value={dData.numeroFactura || ''} onChange={(e) => manejarCambioDoc(docId, 'numeroFactura', e.target.value)} placeholder={tipoDoc === 'Pago' ? 'Efectivo, Transferencia...' : '0001'} disabled={!puedeEditar} />
                              </div>
                              <div className="f-field">
                                <label>Monto Base {esResta && '(Se aplicará negativo)'}</label>
                                <div className="input-with-sign">
                                  <span className={`sign-indicator ${esResta ? 'negative' : 'positive'}`}>{esResta ? '−' : '+'}</span>
                                  <input 
                                    type="number" 
                                    value={dData.monto ? Math.abs(parseFloat(dData.monto)).toString() : ''} 
                                    onChange={(e) => manejarCambioDoc(docId, 'monto', e.target.value)} 
                                    placeholder="0.00" 
                                    className={esResta ? 'input-resta' : ''}
                                    disabled={!puedeEditar}
                                  />
                                </div>
                              </div>
                              {tipoDoc !== 'Pago' && (
                                <div className="f-field">
                                  <label>Pagado</label>
                                  <input type="number" value={dData.pagado || ''} onChange={(e) => manejarCambioDoc(docId, 'pagado', e.target.value)} placeholder="0.00" disabled={!puedeEditar} />
                                </div>
                              )}
                            </div>

                            {tipoDoc !== 'Pago' && (
                              <div className="form-grid-2">
                                {/* ─── Selector de IVA ─── */}
                                <div className="f-field iva-field">
                                  <label>Tasa de IVA</label>
                                  <div className="iva-selector">
                                    {Object.entries(TASA_IVA_CONFIG).map(([key, cfg]) => (
                                      <button
                                        key={key}
                                        type="button"
                                        disabled={!puedeEditar}
                                        className={`iva-option ${tasaActual === key ? 'selected' : ''}`}
                                        style={{ '--iva-color': cfg.color }}
                                        onClick={() => manejarCambioDoc(docId, 'tasaIva', key)}
                                      >
                                        <span className="iva-icon">{cfg.icon}</span>
                                        <span className="iva-label">{cfg.label}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {tasaActual === 'Manual' ? (
                                  <div className="f-field">
                                    <label>Monto IVA Manual</label>
                                    <div className="input-with-sign">
                                      <input
                                        type="number"
                                        value={dData.ivaManual || ''}
                                        onChange={(e) => manejarCambioDoc(docId, 'ivaManual', e.target.value)}
                                        placeholder="0.00"
                                        disabled={!puedeEditar}
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="f-field calc">
                                    <label>Monto IVA (Auto-calculado)</label>
                                    <div className="iva-result" style={{ '--iva-result-color': tasaCfg.color }}>
                                      <span className="iva-result-icon">{tasaCfg.icon}</span>
                                      <span className="iva-result-value">
                                        {tasaActual === '16' ? `$${dData.iva16 || '0.00'}` : (tasaActual === '8' ? `$${dData.iva8 || '0.00'}` : '$0.00')}
                                      </span>
                                      <span className="iva-result-label">{tasaCfg.label}</span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {tipoDoc !== 'Pago' && (
                              <div className={`form-grid-${tasaActual !== '0' ? '3' : '2'}`}>
                                {/* ─── Ret. Municipal auto-calculada (1.25%) ─── */}
                                <div className="f-field calc">
                                  <label>
                                    Ret. Municipal (1,25%)
                                    <label className="toggle-switch-small">
                                      <input 
                                        type="checkbox" 
                                        checked={dData.aplicaRetencionMunicipal !== false} 
                                        onChange={(e) => manejarCambioDoc(docId, 'aplicaRetencionMunicipal', e.target.checked)}
                                        disabled={!puedeEditar}
                                      />
                                      <span className="slider-small round"></span>
                                    </label>
                                  </label>
                                  <div className={`auto-calc-display ret-municipal ${dData.aplicaRetencionMunicipal === false ? 'disabled' : ''}`}>
                                    <span className="auto-calc-icon">🏛️</span>
                                    <span className="auto-calc-value">${parseFloat(dData.retencion || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                    <span className="auto-calc-label">{dData.aplicaRetencionMunicipal === false ? 'Desactivado' : 'Auto'}</span>
                                  </div>
                                </div>

                                {/* ─── Retención de IVA ─── */}
                                {tasaActual !== '0' && (
                                  <div className="f-field calc retencion-iva-field">
                                    <label>
                                      Retención de IVA
                                      <label className="toggle-switch-small">
                                        <input 
                                          type="checkbox" 
                                          checked={dData.aplicaRetencionIva !== false} 
                                          onChange={(e) => manejarCambioDoc(docId, 'aplicaRetencionIva', e.target.checked)}
                                          disabled={!puedeEditar}
                                        />
                                        <span className="slider-small round"></span>
                                      </label>
                                    </label>
                                    <div className={`retencion-iva-container ${dData.aplicaRetencionIva === false ? 'disabled' : ''}`}>
                                      <div className="retencion-pct-selector">
                                        <button
                                          type="button"
                                          disabled={!puedeEditar || dData.aplicaRetencionIva === false}
                                          className={`pct-option ${(dData.porcentajeRetencionIva || '75') === '75' ? 'selected' : ''}`}
                                          onClick={() => manejarCambioDoc(docId, 'porcentajeRetencionIva', '75')}
                                        >
                                          75%
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!puedeEditar || dData.aplicaRetencionIva === false}
                                          className={`pct-option ${(dData.porcentajeRetencionIva || '75') === '100' ? 'selected' : ''}`}
                                          onClick={() => manejarCambioDoc(docId, 'porcentajeRetencionIva', '100')}
                                        >
                                          100%
                                        </button>
                                      </div>
                                      <div className="auto-calc-display ret-iva">
                                        <span className="auto-calc-icon">🧾</span>
                                        <span className="auto-calc-value">${parseFloat(dData.retencionIva || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                        <span className="auto-calc-label">{dData.aplicaRetencionIva === false ? 'Desactivado' : `${dData.porcentajeRetencionIva || '75'}% del IVA`}</span>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* ─── Retención ISLR ─── */}
                                {(() => {
                                  const aplicaIslr = dData.aplicaRetencionIslr === true;
                                  const pctIslrActual = dData.porcentajeRetencionIslr || '2';
                                  const etiquetaIslr = !aplicaIslr
                                    ? 'Desactivado'
                                    : pctIslrActual === 'Manual'
                                      ? `${parseFloat(dData.porcentajeRetencionIslrManual) || 0}% s/ Base`
                                      : `${pctIslrActual}% (${pctIslrActual === '2' ? 'Servicios' : 'Honorarios'})`;

                                  return (
                                    <div className="f-field calc retencion-islr-field">
                                      <label>
                                        Retención ISLR
                                        <label className="toggle-switch-small">
                                          <input 
                                            type="checkbox" 
                                            checked={aplicaIslr} 
                                            onChange={(e) => manejarCambioDoc(docId, 'aplicaRetencionIslr', e.target.checked)}
                                            disabled={!puedeEditar}
                                          />
                                          <span className="slider-small round"></span>
                                        </label>
                                      </label>
                                      <div className={`retencion-iva-container ${!aplicaIslr ? 'disabled' : ''}`}>
                                        <div className="retencion-pct-selector islr-pct-selector">
                                          <button
                                            type="button"
                                            disabled={!puedeEditar || !aplicaIslr}
                                            className={`pct-option islr-option ${pctIslrActual === '2' ? 'selected' : ''}`}
                                            onClick={() => manejarCambioDoc(docId, 'porcentajeRetencionIslr', '2')}
                                            title="Servicios (2%)"
                                          >
                                            2% Serv.
                                          </button>
                                          <button
                                            type="button"
                                            disabled={!puedeEditar || !aplicaIslr}
                                            className={`pct-option islr-option ${pctIslrActual === '5' ? 'selected' : ''}`}
                                            onClick={() => manejarCambioDoc(docId, 'porcentajeRetencionIslr', '5')}
                                            title="Honorarios Profesionales (5%)"
                                          >
                                            5% Hon.
                                          </button>
                                          <button
                                            type="button"
                                            disabled={!puedeEditar || !aplicaIslr}
                                            className={`pct-option islr-option ${pctIslrActual === 'Manual' ? 'selected' : ''}`}
                                            onClick={() => manejarCambioDoc(docId, 'porcentajeRetencionIslr', 'Manual')}
                                            title="Otro porcentaje de ISLR"
                                          >
                                            Otro %
                                          </button>
                                        </div>
                                        <div className="auto-calc-display ret-islr">
                                          <span className="auto-calc-icon">📋</span>
                                          <span className="auto-calc-value">${parseFloat(dData.retencionIslr || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                          <span className="auto-calc-label">{etiquetaIslr}</span>
                                        </div>
                                      </div>
                                      {aplicaIslr && pctIslrActual === 'Manual' && (
                                        <div className="islr-manual-row">
                                          <label>% ISLR Manual:</label>
                                          <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={dData.porcentajeRetencionIslrManual || ''}
                                            onChange={(e) => manejarCambioDoc(docId, 'porcentajeRetencionIslrManual', e.target.value)}
                                            placeholder="Ej: 3"
                                            disabled={!puedeEditar}
                                          />
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            )}

                            {/* ─── Total del Registro (Neto) ─── */}
                            <div className="f-field total-dia-field">
                              <label>Total del Registro <span className="formula-hint">(Monto + IVA) − Ret. Municipal − Ret. IVA − Ret. ISLR</span></label>
                              <div className={`total-dia-display ${esResta ? 'resta' : 'suma'}`}>
                                <span className="total-dia-sign">{esResta ? '−' : '+'}</span>
                                <span className="total-dia-value">
                                  ${calcularTotalRegistro(dData).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </span>
                                <div className="total-breakdown">
                                  <span className="breakdown-item">Base: ${Math.abs(parseFloat(dData.monto) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                  {tipoDoc !== 'Pago' && (
                                    <>
                                      <span className="breakdown-item">+ IVA: ${(dData.tasaIva === 'Manual' ? (parseFloat(dData.ivaManual) || 0) : (Math.abs(parseFloat(dData.iva16) || 0) + Math.abs(parseFloat(dData.iva8) || 0))).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                      <span className="breakdown-item subtract">− Ret.M: ${parseFloat(dData.retencion || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                      <span className="breakdown-item subtract">− Ret.IVA: ${parseFloat(dData.retencionIva || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                      <span className="breakdown-item subtract">− Ret.ISLR: ${parseFloat(dData.retencionIslr || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className={`form-grid-${tipoDoc === 'Pago' ? '1' : '2'}`}>
                              {tipoDoc !== 'Pago' && (
                                <div className="f-field">
                                  <label>Referencia / Método de Pago</label>
                                  <input type="text" value={dData.referencia || ''} onChange={(e) => manejarCambioDoc(docId, 'referencia', e.target.value)} placeholder="Efectivo, Transferencia #0000, Pago Móvil..." disabled={!puedeEditar} />
                                </div>
                              )}
                              <div className="f-field">
                                <label>URL Soporte (Opcional)</label>
                                <input type="text" value={dData.facturaUrl || ''} onChange={(e) => manejarCambioDoc(docId, 'facturaUrl', e.target.value)} placeholder="https://..." disabled={!puedeEditar} />
                              </div>
                            </div>

                            <div className="f-field">
                              <label>{tipoDoc === 'Pago' ? 'Número de Referencia' : 'Observaciones'}</label>
                              <textarea value={dData.observaciones || ''} onChange={(e) => manejarCambioDoc(docId, 'observaciones', e.target.value)} placeholder={tipoDoc === 'Pago' ? 'Número de referencia...' : 'Detalles adicionales sobre esta transacción...'} className="observaciones-textarea" disabled={!puedeEditar} />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tabActivo === 'historial' && (
              <div className="tab-content historial-view">
                <div className="historial-header">
                  <h3>Historial de Operaciones</h3>
                  <div className="mes-selector">
                    <label>Mes:</label>
                    <select value={mesHistorial} onChange={(e) => setMesHistorial(Number(e.target.value))}>
                      {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => (
                        <option key={m} value={m}>{new Date(2025, m-1, 1).toLocaleString('es', { month: 'long' }).toUpperCase()}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="historial-table-container">
                  <table className="historial-table">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Tipo</th>
                        <th>Nro Control</th>
                        <th>Total Neto</th>
                        <th>Pagado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {docsMes.length === 0 ? (
                        <tr><td colSpan="5" className="text-center">No hay operaciones en este mes.</td></tr>
                      ) : (
                        docsMes.map((doc, idx) => {
                          const esResta = esDocumentoResta(doc.tipoDocumento);
                          let total = calcularTotalRegistro(doc);
                          let pagado = parseFloat(doc.pagado || 0);
                          if (doc.tipoDocumento === 'Pago') {
                            pagado = total;
                            total = 0;
                          }
                          return (
                            <tr key={idx}>
                              <td>{doc.fechaOperacion || doc.diaKey}</td>
                              <td>
                                <span className={`tipo-badge-table ${esResta ? 'resta' : 'suma'}`} style={{'--badge-color': (TIPO_DOC_CONFIG[doc.tipoDocumento] || TIPO_DOC_CONFIG['Factura']).color}}>
                                  {doc.tipoDocumento || 'Factura'}
                                </span>
                              </td>
                              <td>{doc.numeroFactura || '-'}</td>
                              <td className={`monto-col ${esResta ? 'neg' : 'pos'}`}>
                                {total === 0 ? '$0.00' : (esResta ? `-$${total.toLocaleString(undefined, {minimumFractionDigits: 2})}` : `+$${total.toLocaleString(undefined, {minimumFractionDigits: 2})}`)}
                              </td>
                              <td>${pagado.toLocaleString(undefined, {minimumFractionDigits: 2})}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </main>

        <footer className="ficha-footer">
          <p className="footer-status">Los cambios se sincronizarán con la base de datos de Firebase.</p>
          <div className="f-actions">
            <button className="btn-secondary-full" onClick={onClose}>Cerrar</button>
            {puedeEditar && (
              <button className="btn-primary-full" onClick={() => onSave(datosDetalle)}>Guardar Cambios</button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};

export default FichaProveedor;
