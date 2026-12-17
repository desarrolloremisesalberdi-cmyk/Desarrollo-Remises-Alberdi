import { apiFetch, readAttachment } from '../session';
import { API_URL } from '../config';
import React, { useState, useEffect, useMemo } from 'react';
import { 
  DollarSign, 
  TrendingUp, 
  Calendar, 
  CreditCard, 
  Banknote, 
  User, 
  ChevronLeft, 
  ChevronRight, 
  FileText, 
  X, 
  RotateCcw,
  Smartphone,
  PhoneCall
} from 'lucide-react';


export default function Finances() {
  // Solapa de origen: 'app' (viajes por aplicación con comisión) o 'operador' (pedidos telefónicos 0% comisión)
  const [sourceTab, setSourceTab] = useState('app');
  // Modos principales: 'semana', 'quincena', 'mes', 'hoy', 'todo'
  const [periodType, setPeriodType] = useState('semana');
  // Para quincenas: 1 (1 al 15) o 2 (16 al fin de mes)
  const [quincenaHalf, setQuincenaHalf] = useState(new Date().getDate() <= 15 ? 1 : 2);
  // Offsets de navegación para retroceder / avanzar semanas o meses
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);

  // Filtro por Chofer
  const [selectedDriver, setSelectedDriver] = useState('todos');
  const [passengerFilter, setPassengerFilter] = useState('');

  // Datos
  const [result, setResult] = useState(null);
  const [navigation, setNavigation] = useState(null);
  const [failedRequest, setFailedRequest] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [tarifas, setTarifas] = useState(null);
  const [receiptModal, setReceiptModal] = useState(null);

  useEffect(() => {
    // 2. Obtener lista completa de choferes registrados
    apiFetch(`${API_URL}/api/choferes`)
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.choferes)) {
          setDrivers(data.choferes);
        }
      })
      .catch(err => console.error("Error fetching choferes:", err));

    // 3. Obtener configuración de tarifas
    apiFetch(`${API_URL}/api/tarifas`)
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setTarifas(data.tarifas);
        }
      })
      .catch(err => console.error("Error fetching tarifas:", err));
  }, []);

  const driverOptions = useMemo(() => [...drivers]
    .sort((a, b) => Number(a.numero_movil || 0) - Number(b.numero_movil || 0)), [drivers]);

  // Cálculo didáctico del rango de fechas activo
  const rangeInfo = useMemo(() => {
    const now = new Date();

    if (periodType === 'todo') {
      return {
        start: null,
        end: null,
        badge: 'Historial',
        label: 'Histórico Completo (Sin límite de fecha)',
        sublabel: 'Mostrando la totalidad de viajes registrados en el sistema'
      };
    }

    if (periodType === 'hoy') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      const dayName = now.toLocaleDateString('es-AR', { weekday: 'long' });
      const formatted = now.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
      return {
        start,
        end,
        badge: 'Hoy',
        label: `Hoy: ${dayName.charAt(0).toUpperCase() + dayName.slice(1)} ${formatted}`,
        sublabel: 'Viajes realizados en la jornada de hoy (00:00 a 23:59 hs)'
      };
    }

    if (periodType === 'semana') {
      const target = new Date(now);
      target.setDate(target.getDate() + weekOffset * 7);
      const daysSinceMonday = (target.getDay() + 6) % 7;
      const start = new Date(target.getFullYear(), target.getMonth(), target.getDate() - daysSinceMonday);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);

      const monthName = end.toLocaleDateString('es-AR', { month: 'long' });
      const year = end.getFullYear();

      return {
        start,
        end,
        badge: weekOffset === 0 ? 'Semana en Curso' : (weekOffset === -1 ? 'Semana Anterior' : 'Semana Seleccionada'),
        label: `Semana: Lunes ${start.getDate()} al Domingo ${end.getDate()} de ${monthName} de ${year}`,
        sublabel: 'Semana de lunes a domingo, con cierre el domingo a las 23:59 hs'
      };
    }

    if (periodType === 'quincena') {
      const target = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
      const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      const monthName = target.toLocaleDateString('es-AR', { month: 'long' });
      const year = target.getFullYear();

      if (quincenaHalf === 1) {
        const start = new Date(target.getFullYear(), target.getMonth(), 1, 0, 0, 0, 0);
        const end = new Date(target.getFullYear(), target.getMonth(), 15, 23, 59, 59, 999);
        return {
          start,
          end,
          badge: '1ª Quincena',
          label: `1ª Quincena de ${monthName.charAt(0).toUpperCase() + monthName.slice(1)} ${year} (1 al 15)`,
          sublabel: `Liquidación del 01 al 15 de ${monthName} de ${year}`
        };
      } else {
        const start = new Date(target.getFullYear(), target.getMonth(), 16, 0, 0, 0, 0);
        const end = new Date(target.getFullYear(), target.getMonth(), lastDay, 23, 59, 59, 999);
        return {
          start,
          end,
          badge: '2ª Quincena',
          label: `2ª Quincena de ${monthName.charAt(0).toUpperCase() + monthName.slice(1)} ${year} (16 al ${lastDay})`,
          sublabel: `Liquidación del 16 al ${lastDay} de ${monthName} de ${year}`
        };
      }
    }

    if (periodType === 'mes') {
      const target = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
      const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      const monthName = target.toLocaleDateString('es-AR', { month: 'long' });
      const year = target.getFullYear();
      const start = new Date(target.getFullYear(), target.getMonth(), 1, 0, 0, 0, 0);
      const end = new Date(target.getFullYear(), target.getMonth(), lastDay, 23, 59, 59, 999);
      return {
        start,
        end,
        badge: 'Mes Completo',
        label: `Mes de ${monthName.charAt(0).toUpperCase() + monthName.slice(1)} ${year}`,
        sublabel: `Del 01 al ${lastDay} de ${monthName} de ${year}`
      };
    }

    return { start: null, end: null, badge: '', label: '', sublabel: '' };
  }, [periodType, quincenaHalf, weekOffset, monthOffset]);

  const filters = new URLSearchParams();
  filters.set('origen', sourceTab);
  if (selectedDriver !== 'todos') filters.set('chofer', selectedDriver);
  if (sourceTab === 'app' && passengerFilter) filters.set('pasajero', passengerFilter);
  if (rangeInfo.start && rangeInfo.end) {
    filters.set('desde', rangeInfo.start.toISOString());
    filters.set('hasta', new Date(rangeInfo.end.getTime() + 1).toISOString());
  }
  const filterKey = filters.toString();
  const page = navigation?.filterKey === filterKey ? navigation.page : 1;
  filters.set('pagina', String(page));
  const query = filters.toString();
  useEffect(() => {
    const request = new AbortController();
    apiFetch(API_URL + '/api/finanzas/admin?' + query, { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('No se pudieron cargar las finanzas');
        const data = await response.json();
        if (!request.signal.aborted) setResult({ query, data });
      })
      .catch(() => {
        if (!request.signal.aborted) setFailedRequest(query);
      });
    return () => request.abort();
  }, [query]);

  const report = result?.query === query ? result.data : null;
  const filteredTrips = report?.viajes ?? [];
  const completedCount = report?.totales.finalizados ?? 0;
  const totalRevenue = Number(report?.totales.recaudacion ?? 0);
  const totalCommission = Number(report?.totales.comision ?? 0);
  const totalCash = Number(report?.totales.efectivo ?? 0);
  const totalDigital = Number(report?.totales.digital ?? 0);
  const pageCount = report ? Math.max(1, Math.ceil(report.registros / report.porPagina)) : page;
  const changePage = nextPage => setNavigation({ filterKey, page: nextPage });

  // Info del chofer seleccionado si no es 'todos'
  const currentDriverObj = driverOptions.find(d => String(d.id) === String(selectedDriver));
  const isOperatorTab = sourceTab === 'operador';

  return (
    <div className="page-container">
      <header className="page-header" style={{ marginBottom: '15px' }}>
        <div>
          <h1>Reportes y Finanzas</h1>
          <p style={{ color: '#94a3b8', fontSize: '13px', marginTop: '4px' }}>
            Control de caja, liquidaciones a choferes y auditoría de recaudación
          </p>
        </div>
      </header>

      {/* SOLAPAS INDEPENDIENTES: VIAJES POR APP vs PEDIDOS DEL OPERADOR */}
      <div className="finance-source-tabs" role="tablist" aria-label="Origen de los viajes">
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === 'app'}
          className={`finance-source-tab ${sourceTab === 'app' ? 'active' : ''}`}
          onClick={() => setSourceTab('app')}
        >
          <Smartphone size={16} />
          <span>Viajes por App</span>
          <small>Con comisión agencia</small>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === 'operador'}
          className={`finance-source-tab ${sourceTab === 'operador' ? 'active operator' : ''}`}
          onClick={() => {
            setSourceTab('operador');
            setPassengerFilter('');
          }}
        >
          <PhoneCall size={16} />
          <span>Pedidos del Operador</span>
          <small>Sin comisión (0%)</small>
        </button>
      </div>

      {/* PANEL DIDÁCTICO DE FILTROS: PERÍODO Y CHOFER */}
      <div className="period-control-card">
        {/* Fila 1: Botones de Modo de Período y Filtro de Chofer */}
        <div className="period-control-top">
          {/* Botones didácticos de período */}
          <div className="period-tabs">
            <button
              type="button"
              className={`period-tab ${periodType === 'semana' ? 'active' : ''}`}
              onClick={() => { setPeriodType('semana'); setWeekOffset(0); }}
            >
              <Calendar size={14} /> Semana
            </button>

            <button
              type="button"
              className={`period-tab ${periodType === 'quincena' ? 'active' : ''}`}
              onClick={() => { 
                setPeriodType('quincena'); 
                setMonthOffset(0); 
                setQuincenaHalf(new Date().getDate() <= 15 ? 1 : 2);
              }}
            >
              <Calendar size={14} /> Quincena
            </button>

            <button
              type="button"
              className={`period-tab ${periodType === 'mes' ? 'active' : ''}`}
              onClick={() => { setPeriodType('mes'); setMonthOffset(0); }}
            >
              <Calendar size={14} /> Mensual
            </button>

            <button
              type="button"
              className={`period-tab ${periodType === 'hoy' ? 'active' : ''}`}
              onClick={() => { setPeriodType('hoy'); }}
            >
              Hoy
            </button>

            <button
              type="button"
              className={`period-tab ${periodType === 'todo' ? 'active' : ''}`}
              onClick={() => { setPeriodType('todo'); }}
            >
              Histórico
            </button>
          </div>

          {/* Filtro por Chofer */}
          <div className="driver-selector-box">
            <User size={16} color="#60a5fa" />
            <span style={{ fontSize: '13px', color: '#94a3b8' }}>Chofer:</span>
            <select
              value={selectedDriver}
              onChange={(e) => setSelectedDriver(e.target.value)}
              className="driver-select"
            >
              <option value="todos">Todos los Choferes</option>
              {driverOptions.map(driver => (
                <option key={driver.id} value={String(driver.id)}>
                  {`Móvil #${driver.numero_movil || '?'} - ${driver.nombre} ${driver.apellido || ''}`.trim()}
                </option>
              ))}
              <option value="sin_asignar">Sin Asignar</option>
            </select>
          </div>
          {!isOperatorTab && (
            <form className="driver-selector-box" onSubmit={event => {
              event.preventDefault();
              const name = new FormData(event.currentTarget).get('pasajero');
              setPassengerFilter(name.trim().replace(/\s+/g, ' '));
            }}>
              <label>Pasajero <input className="driver-select" name="pasajero" type="search"
                placeholder="Nombre o apellido" maxLength={120} /></label>
              <button className="btn" type="submit">Filtrar</button>
              {passengerFilter && <button className="btn" type="reset" onClick={() => setPassengerFilter('')}>Limpiar</button>}
            </form>
          )}
        </div>

        {/* Fila 2: Explicación Didáctica del Rango y Sub-controles de Navegación */}
        <div className="period-control-bottom">
          <div className="period-description">
            <div className="period-main-text">
              <span className="badge-tag">{rangeInfo.badge}</span>
              <strong>{rangeInfo.label}</strong>
            </div>
            <span className="period-sub-text">{rangeInfo.sublabel}</span>
          </div>

          {/* Sub-controles dinámicos según el modo seleccionado */}
          {periodType === 'semana' && (
            <div className="sub-controls-group">
              <button
                type="button"
                className="arrow-btn"
                onClick={() => setWeekOffset(prev => prev - 1)}
                title="Semana anterior de domingo a domingo"
              >
                <ChevronLeft size={15} /> Semana anterior
              </button>

              {weekOffset !== 0 && (
                <button
                  type="button"
                  className="reset-btn"
                  onClick={() => setWeekOffset(0)}
                  title="Volver a la semana en curso"
                >
                  <RotateCcw size={12} style={{ display: 'inline', marginRight: 4 }} /> Semana actual
                </button>
              )}

              <button
                type="button"
                className="arrow-btn"
                onClick={() => setWeekOffset(prev => prev + 1)}
                title="Semana siguiente de domingo a domingo"
              >
                Semana siguiente <ChevronRight size={15} />
              </button>
            </div>
          )}

          {periodType === 'quincena' && (
            <div className="sub-controls-group">
              <button
                type="button"
                className={`half-btn ${quincenaHalf === 1 ? 'active' : ''}`}
                onClick={() => setQuincenaHalf(1)}
              >
                1ª Quincena (1 al 15)
              </button>
              <button
                type="button"
                className={`half-btn ${quincenaHalf === 2 ? 'active' : ''}`}
                onClick={() => setQuincenaHalf(2)}
              >
                2ª Quincena (16 al fin)
              </button>

              <button
                type="button"
                className="arrow-btn"
                onClick={() => setMonthOffset(prev => prev - 1)}
                title="Mes anterior"
                style={{ marginLeft: 6 }}
              >
                <ChevronLeft size={15} /> Mes ant.
              </button>

              {monthOffset !== 0 && (
                <button
                  type="button"
                  className="reset-btn"
                  onClick={() => setMonthOffset(0)}
                >
                  Mes actual
                </button>
              )}

              <button
                type="button"
                className="arrow-btn"
                onClick={() => setMonthOffset(prev => prev + 1)}
                title="Mes siguiente"
              >
                Mes sig. <ChevronRight size={15} />
              </button>
            </div>
          )}

          {periodType === 'mes' && (
            <div className="sub-controls-group">
              <button
                type="button"
                className="arrow-btn"
                onClick={() => setMonthOffset(prev => prev - 1)}
                title="Mes anterior"
              >
                <ChevronLeft size={15} /> Mes anterior
              </button>

              {monthOffset !== 0 && (
                <button
                  type="button"
                  className="reset-btn"
                  onClick={() => setMonthOffset(0)}
                >
                  Mes actual
                </button>
              )}

              <button
                type="button"
                className="arrow-btn"
                onClick={() => setMonthOffset(prev => prev + 1)}
                title="Mes siguiente"
              >
                Mes siguiente <ChevronRight size={15} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tarjetas KPI de Resumen */}
      <div className="kpi-grid">
        <div className="kpi-card total">
          <div className="kpi-icon"><DollarSign size={24} /></div>
          <div className="kpi-data">
            <h3>
              {selectedDriver !== 'todos' && currentDriverObj
                ? `Recaudación Móvil #${currentDriverObj.numero_movil || '?'}`
                : (isOperatorTab ? 'Recaudación Pedidos Operador' : 'Recaudación Total (App)')}
            </h3>
            <h2>${totalRevenue.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</h2>
            <p>
              {completedCount} {completedCount === 1 ? 'viaje completado' : 'viajes completados'}
              {selectedDriver !== 'todos' && currentDriverObj ? ` (${currentDriverObj.nombre} ${currentDriverObj.apellido || ''})` : ''}
            </p>
          </div>
        </div>

        {!isOperatorTab ? (
          <div className="kpi-card cash">
            <div className="kpi-icon"><Banknote size={24} /></div>
            <div className="kpi-data">
              <h3>Comisión Agencia {tarifas ? `(${tarifas.porcentaje_comision_agencia}%)` : ''}</h3>
              <h2>${totalCommission.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h2>
              <p>
                {selectedDriver !== 'todos' && currentDriverObj 
                  ? `A rendir por Móvil #${currentDriverObj.numero_movil || '?'}` 
                  : 'A rendir por choferes (solo viajes por App)'}
              </p>
            </div>
          </div>
        ) : (
          <div className="kpi-card cash">
            <div className="kpi-icon"><Banknote size={24} /></div>
            <div className="kpi-data">
              <h3>Efectivo en Mano</h3>
              <h2>${totalCash.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</h2>
              <p>Pedidos generados por el operador · Sin comisión de app</p>
            </div>
          </div>
        )}

        <div className="kpi-card digital">
          <div className="kpi-icon"><CreditCard size={24} /></div>
          <div className="kpi-data">
            <h3>Transferencias / Digital</h3>
            <h2>${totalDigital.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</h2>
            <p>
              {isOperatorTab
                ? 'Sin retención de comisión de aplicación'
                : `Efectivo en mano: $${totalCash.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`}
            </p>
          </div>
        </div>
      </div>

      {/* Tabla de Viajes Filtrados */}
      <div className="table-container">
        <div className="table-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>
            <TrendingUp size={20} style={{ marginRight: 10 }} />
            {isOperatorTab ? 'Historial de Pedidos del Operador' : 'Historial de Viajes por App'}
          </h2>
          <span style={{ fontSize: '13px', color: '#94a3b8' }}>
            {report ? `Mostrando ${filteredTrips.length} de ${report.registros} registros`
              : failedRequest === query ? 'No se pudieron cargar las finanzas' : 'Cargando finanzas...'}
            {selectedDriver !== 'todos' && currentDriverObj ? ` de Móvil #${currentDriverObj.numero_movil}` : ''}
          </span>
        </div>
        <table className="trips-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Fecha y Hora</th>
              <th>Chofer</th>
              <th>Pasajero</th>
              <th>Método de Pago</th>
              <th>Estado</th>
              <th className="text-right">Monto</th>
            </tr>
          </thead>
          <tbody>
            {report && filteredTrips.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '35px', color: '#94a3b8' }}>
                  No se encontraron viajes para el período y chofer seleccionados
                </td>
              </tr>
            ) : (
              filteredTrips.map(trip => (
                <tr key={trip.id} className={trip.estado === 'cancelado' ? 'row-cancelled' : ''}>
                  <td>#{String(trip.id)}</td>
                  <td>{trip.fecha ? new Date(trip.fecha).toLocaleString('es-AR') : 'N/A'}</td>
                  <td>
                    {trip.numero_movil 
                      ? `Móvil #${trip.numero_movil} - ${trip.chofer_nombre || ''} ${trip.chofer_apellido || ''}`.trim() 
                      : (trip.chofer_nombre ? `${trip.chofer_nombre} ${trip.chofer_apellido || ''}`.trim() : 'Sin asignar')}
                  </td>
                  <td>
                    {trip.es_operador
                      ? 'Pedido telefónico (Operador)'
                      : `${trip.pasajero_nombre || 'Sin pasajero registrado'} ${trip.pasajero_apellido || ''}`.trim()}
                    {(trip.origen_direccion || trip.destino_direccion) && (
                      <div style={{ color: '#94a3b8', fontSize: '12px', marginTop: '2px' }}>
                        {[trip.origen_direccion, trip.destino_direccion].filter(Boolean).join(' → ')}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span className={`pay-badge ${(trip.metodo_pago === 'mercadopago' || trip.metodo_pago === 'transferencia') ? 'pay-mp' : 'pay-cash'}`}>
                        {trip.metodo_pago === 'transferencia' ? 'transferencia' : (trip.metodo_pago || 'efectivo')}
                      </span>
                      {trip.tiene_comprobante && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const response = await apiFetch(API_URL + '/api/viajes/' + encodeURIComponent(trip.id) + '/comprobante');
                              if (!response.ok) throw new Error('Sin acceso al comprobante');
                              const { acceso } = await response.json();
                              const comprobante_url = await readAttachment(acceso);
                              if (!comprobante_url) throw new Error();
                              setReceiptModal({ ...trip, comprobante_url });
                            } catch { window.alert('No se pudo consultar el comprobante.'); }
                          }}
                          style={{
                            background: 'rgba(59, 130, 246, 0.2)',
                            border: '1px solid rgba(59, 130, 246, 0.4)',
                            color: '#60a5fa',
                            borderRadius: '4px',
                            padding: '2px 6px',
                            fontSize: '11px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                          title="Ver Comprobante de Transferencia"
                        >
                          <FileText size={12} /> Comprobante
                        </button>
                      )}
                    </div>
                  </td>
                  <td>
                    <span className={`status-badge ${trip.estado === 'finalizado' ? 'status-ok' : (trip.estado === 'cancelado' ? 'status-bad' : 'status-pending')}`}>
                      {String(trip.estado || 'solicitado').toUpperCase()}
                    </span>
                  </td>
                  <td className="text-right">
                    <strong>{trip.estado === 'finalizado' && trip.monto_calculado != null
                      ? '$' + Number(trip.monto_calculado).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                      : '—'}</strong>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
          {report && pageCount > 1 && (
            <nav aria-label="Paginas de finanzas">
              <button type="button" className="btn" disabled={page <= 1} onClick={() => changePage(page - 1)}>Anterior</button>
              <span> P&aacute;gina {page} de {pageCount} </span>
              <button type="button" className="btn" disabled={page >= pageCount} onClick={() => changePage(page + 1)}>Siguiente</button>
            </nav>
          )}
      </div>

      {/* Modal para ver comprobante de pago */}
      {receiptModal && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
          onClick={() => setReceiptModal(null)}
        >
          <div 
            style={{
              background: '#1e293b',
              borderRadius: '12px',
              padding: '24px',
              maxWidth: '500px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              gap: '15px'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, color: '#f8fafc', fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={20} color="#3b82f6" /> Comprobante de Transferencia (Viaje #{receiptModal.id})
              </h3>
              <button 
                onClick={() => setReceiptModal(null)}
                style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: '1.5' }}>
              <p><strong>Pasajero:</strong> {receiptModal.pasajero_nombre} {receiptModal.pasajero_apellido || ''}</p>
              <p><strong>Monto:</strong> ${Number(receiptModal.monto_calculado || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</p>
              <p><strong>Estado del comprobante:</strong> {receiptModal.comprobante_estado ? String(receiptModal.comprobante_estado).toUpperCase() : 'SUBIDO'}</p>
            </div>

            <div style={{ textAlign: 'center', background: '#0f172a', padding: '10px', borderRadius: '8px' }}>
              <img 
                src={receiptModal.comprobante_url} 
                alt="Comprobante de pago" 
                style={{ maxWidth: '100%', maxHeight: '400px', objectFit: 'contain', borderRadius: '6px' }}
              />
            </div>

            <button 
              onClick={() => setReceiptModal(null)}
              style={{
                background: '#3b82f6',
                color: '#fff',
                padding: '10px',
                borderRadius: '8px',
                border: 'none',
                fontWeight: 'bold',
                cursor: 'pointer',
                marginTop: '5px'
              }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
