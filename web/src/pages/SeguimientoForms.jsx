import { useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';

function Header({ title }) {
  return <header className="modal-header"><h2 id="tracking-dialog">{title}</h2></header>;
}

function Footer({ close, busy, label, disabled, danger }) {
  return <footer className="modal-footer">
    <button type="button" className="btn secondary" disabled={busy} onClick={close}>{label ? 'Cancelar' : 'Cerrar'}</button>
    {label && <button type="submit" className={'btn ' + (danger ? 'danger' : 'primary')} disabled={busy || disabled}>
      {busy ? 'Guardando…' : label}</button>}
  </footer>;
}

const short = value => value?.slice(0, 5) ?? '';
const personName = row => row.nombres + ' ' + row.apellidos;
const horaVacia = () => ({ hora: '', minuto: '00', periodo: 'AM' });
function separarHora(value) {
  if (!/^\d{2}:\d{2}$/.test(value ?? '')) return horaVacia();
  const [hora24, minuto] = value.split(':').map(Number);
  return { hora: String(hora24 % 12 || 12), minuto: String(minuto).padStart(2, '0'), periodo: hora24 < 12 ? 'AM' : 'PM' };
}
function convertirHora({ hora, minuto, periodo }) {
  if (!hora) return '';
  const hora24 = Number(hora) % 12 + (periodo === 'PM' ? 12 : 0);
  return String(hora24).padStart(2, '0') + ':' + minuto;
}
function TimePicker({ label, value, onChange }) {
  function update(key, next) { onChange({ ...value, [key]: next }); }
  return <fieldset className="time-picker"><legend>{label}</legend>
    <label><span>Hora</span><select required value={value.hora} onChange={event => update('hora', event.target.value)}>
      <option value="">--</option>{Array.from({ length: 12 }, (_, index) => String(index + 1)).map(hour =>
        <option key={hour} value={hour}>{hour}</option>)}
    </select></label>
    <label><span>Minutos</span><select required value={value.minuto} onChange={event => update('minuto', event.target.value)}>
      {Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0')).map(minute =>
        <option key={minute} value={minute}>{minute}</option>)}
    </select></label>
    <label><span>Periodo</span><select value={value.periodo} onChange={event => update('periodo', event.target.value)}>
      <option value="AM">a. m.</option><option value="PM">p. m.</option>
    </select></label>
  </fieldset>;
}

export function SessionForm({ action, groupId, busy, error, save, close }) {
  const row = action.row;
  const cancel = action.kind === 'cancel';
  const [form, setForm] = useState({ fecha: row?.fecha?.slice(0, 10) ?? '', horaInicio: separarHora(short(row?.hora_inicio)),
    horaFin: separarHora(short(row?.hora_fin)), motivoCancelacion: '' });
  const horaInicio = convertirHora(form.horaInicio);
  const horaFin = convertirHora(form.horaFin);
  const horariosValidos = Boolean(horaInicio && horaFin && horaInicio < horaFin);

  function submit(event) {
    event.preventDefault();
    if (cancel) return save('/sesiones/' + row.id + '/cancelar', 'PATCH',
      { motivoCancelacion: form.motivoCancelacion.trim() }, 'Sesión cancelada.');
    const { fecha } = form;
    return save(row ? '/sesiones/' + row.id + '/reprogramar' : '/sesiones', row ? 'PATCH' : 'POST',
      { fecha, horaInicio, horaFin, ...(!row && { grupoId }) },
      row ? 'Sesión reprogramada; la lista ya está actualizada.' : 'Sesión guardada correctamente; ya aparece en la lista.');
  }

  return <form onSubmit={submit}>
    <Header title={cancel ? 'Cancelar sesión' : row ? 'Reprogramar sesión' : 'Programar sesión'} />
    <div className="modal-body">
      {cancel ? <>
        <p>{row.fecha} · {short(row.hora_inicio)} – {short(row.hora_fin)}</p>
        <label>Motivo de cancelación<textarea required maxLength={120} value={form.motivoCancelacion}
          onChange={event => setForm({ ...form, motivoCancelacion: event.target.value })} /></label>
      </> : <div className="form-grid session-form-grid">
        <p className="muted session-time-hint">Selecciona la hora, los minutos y si corresponde a. m. o p. m.</p>
        <label>Fecha<input type="date" required value={form.fecha}
          onChange={e => setForm({ ...form, fecha: e.target.value })} /></label>
        <TimePicker label="Hora de inicio" value={form.horaInicio}
          onChange={horaInicio => setForm(previous => ({ ...previous, horaInicio }))} />
        <TimePicker label="Hora de fin" value={form.horaFin}
          onChange={horaFin => setForm(previous => ({ ...previous, horaFin }))} />
        {horaInicio && horaFin && horaInicio >= horaFin &&
          <p className="form-error" role="alert">La hora de fin debe ser posterior a la hora de inicio.</p>}
      </div>}
      {error && <p className="form-error" role="alert">No se pudo guardar la sesión. {error}</p>}
    </div>
    <Footer close={close} busy={busy} danger={cancel} label={cancel ? 'Confirmar cancelación' : 'Guardar sesión'}
      disabled={cancel ? !form.motivoCancelacion.trim() : !form.fecha || !horariosValidos} />
  </form>;
}

export function AttendanceForm({ action, educator, busy, error, save, close }) {
  const endpoint = '/asistencia/sesion/' + action.row.id;
  const roster = useCarga(signal => apiFetch(endpoint, { signal }), [endpoint]);
  const [changes, setChanges] = useState({});
  const [updated, setUpdated] = useState(null);
  const data = updated ?? roster.datos;
  const participants = data?.estudiantes ?? [];
  const records = participants.flatMap(row => {
    const estado = changes[row.estudiante_id];
    return estado && estado !== row.estado ? [{ estudianteId: row.estudiante_id, estado }] : [];
  });
  const [losses, setLosses] = useState([]);
  const [saved, setSaved] = useState(false);
  const [bulk, setBulk] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (!educator || !records.length) return;
    const response = await save(endpoint, 'POST', { registros: records }, 'Asistencia guardada.', true);
    if (!response) return;
    setChanges({});
    setSaved(true);
    setUpdated(response);
    setLosses(response.perdidasCupo ?? []);
  }

  return <form onSubmit={submit}>
    <Header title="Registro de asistencia" />
    <div className="modal-body">
      <p>{action.row.fecha} · {short(action.row.hora_inicio)} – {short(action.row.hora_fin)}</p>
      {roster.cargando && !data && <p role="status">Cargando participantes elegibles…</p>}
      {(error || roster.error) && <p role="alert">{error || roster.error}</p>}
      {saved && <p role="status">Asistencia guardada.</p>}
      {losses.length > 0 && <p role="status">Pérdida de cupo aplicada a {losses.length} participante(s) por acumulación de ausencias.</p>}
      {data && <>
        <dl className="detail-list">
          <div><dt>Elegibles</dt><dd>{data.elegibles}</dd></div>
          <div><dt>Registrados</dt><dd>{data.registrados}/{data.elegibles}</dd></div>
          <div><dt>Presentes / Ausentes</dt><dd>{data.presentes} / {data.ausentes}</dd></div>
          <div><dt>Sin registrar</dt><dd>{data.sinRegistrar}</dd></div>
          <div><dt>Completitud</dt><dd>{data.elegibles ? Math.round(100 * data.registrados / data.elegibles) + ' %' : 'Sin participantes'}</dd></div>
          <div><dt>Asistencia registrada</dt><dd>{data.porcentajeAsistencia == null ? 'Sin registros' : data.porcentajeAsistencia.toFixed(1) + ' %'}</dd></div>
        </dl>
        {educator && participants.length > 0 && <div className="filter-strip">
          <label>Acción en bloque <select value={bulk} onChange={e => setBulk(e.target.value)}>
            <option value="">Selecciona</option><option>Presente</option><option>Ausente</option>
          </select></label>
          <button type="button" className="btn secondary" disabled={busy || !bulk}
            onClick={() => { setChanges(Object.fromEntries(participants.map(row => [row.estudiante_id, bulk]))); setSaved(false); }}>
            Aplicar al listado</button>
        </div>}
        {participants.length ? <div className="table-scroll"><table>
          <thead><tr><th scope="col">Participante</th><th scope="col">Estado</th></tr></thead>
          <tbody>{participants.map(row => <tr key={row.estudiante_id}>
            <th scope="row">{personName(row)}</th>
            <td>{educator ? <select aria-label={'Asistencia de ' + personName(row)}
              value={changes[row.estudiante_id] || row.estado || ''} disabled={busy}
              onChange={e => { setChanges({ ...changes, [row.estudiante_id]: e.target.value }); setSaved(false); }}>
              <option value="" disabled={Boolean(row.estado)}>Sin registrar</option><option>Presente</option><option>Ausente</option>
            </select> : row.estado || 'Sin registrar'}</td>
          </tr>)}</tbody>
        </table></div> : <p>No hay participantes elegibles para esta sesión.</p>}
      </>}
    </div>
    <Footer close={close} busy={busy} label={educator ? 'Guardar asistencia' : null} disabled={!records.length} />
  </form>;
}

export function EvaluationForm({ action, educator, busy, error, save, close }) {
  const base = '/evaluaciones/matricula/' + action.row.matricula_id;
  const current = useCarga(signal => apiFetch(base, { signal }), [base]);
  const [page, setPage] = useState(1);
  const history = useCarga(signal => apiFetch(base + '/historial?limite=15&pagina=' + page, { signal }), [base, page]);
  const [draft, setDraft] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const canEdit = educator && action.row.estado !== 'retirada';
  const values = draft ?? { nivel: current.datos?.nivel ?? '', comentario: current.datos?.comentario ?? '' };

  async function submit(event) {
    event.preventDefault();
    if (!canEdit || !values.nivel) return;
    const result = await save('/evaluaciones', 'POST', { matriculaId: action.row.matricula_id, ...values },
      'Evaluación de ' + personName(action.row) + ' guardada correctamente.', true);
    if (!result) return;
    setDraft(null);
    setPage(1);
    setConfirmed(true);
    current.recargar();
    history.recargar();
  }

  return <form onSubmit={submit}>
    <Header title="Evaluación cualitativa" />
    <div className="modal-body">
      <p><strong>{personName(action.row)}</strong></p>
      {(error || current.error || history.error) && <p role="alert">{error || current.error || history.error}</p>}
      {confirmed && <p role="status">La evaluación de {personName(action.row)} se guardó correctamente.</p>}
      {current.cargando ? <p role="status">Cargando evaluación…</p> : !current.error && <>
        {canEdit ? <div className="form-grid">
          <label>Nivel <select required value={values.nivel} onChange={e => { setConfirmed(false); setDraft({ ...values, nivel: e.target.value }); }}>
            <option value="">Selecciona</option><option>Bajo</option><option>Intermedio</option><option>Alto</option>
          </select></label>
          <label>Comentario <textarea maxLength={4000} value={values.comentario}
            onChange={e => { setConfirmed(false); setDraft({ ...values, comentario: e.target.value }); }} /></label>
        </div> : <p>{current.datos ? current.datos.nivel + ' · ' + current.datos.comentario : 'Sin evaluación registrada.'}</p>}
      </>}
      <h3>Historial de revisiones</h3>
      {history.cargando ? <p role="status">Cargando revisiones…</p> : history.datos?.length ?
        <div className="timeline">{history.datos.map(item => <article key={item.id}>
          <small>{item.creado_en ? new Date(item.creado_en).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) : ''}</small>
          <strong>{item.nivel}</strong><p>{item.comentario}</p>
        </article>)}</div> : !history.error && <p>Sin revisiones en esta página.</p>}
      <div className="pagination">
        <button type="button" className="btn secondary" disabled={page === 1 || history.cargando} onClick={() => setPage(page - 1)}>Anterior</button>
        <button type="button" className="btn secondary" disabled={history.cargando || history.datos?.length !== 15}
          onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>
    </div>
    <Footer close={close} busy={busy} label={canEdit ? 'Guardar evaluación' : null}
      disabled={!values.nivel || current.cargando || history.cargando || Boolean(current.error || history.error)} />
  </form>;
}

export function ObservationForm({ action, groupId, busy, error, save, close }) {
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [visibleAcudiente, setVisibleAcudiente] = useState(false);
  return <form onSubmit={e => {
    e.preventDefault();
    return save('/observaciones', 'POST', { estudianteId: action.row.estudiante_id, grupoId: groupId, texto: text.trim(),
      visibleAcudiente, ...(date && { fecha: date }) }, 'Observación de ' + personName(action.row) + ' registrada correctamente.');
  }}>
    <Header title="Nueva observación" />
    <div className="modal-body form-grid">
      <p>{personName(action.row)}</p>
      {error && <p role="alert">{error}</p>}
      <label>Fecha (opcional)<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>Observación<textarea required maxLength={4000} value={text} onChange={e => setText(e.target.value)} /></label>
      <label className="checkline"><input type="checkbox" checked={visibleAcudiente}
        onChange={e => setVisibleAcudiente(e.target.checked)} /> Compartir esta observación con el acudiente</label>
    </div>
    <Footer close={close} busy={busy} label="Registrar observación" disabled={!text.trim()} />
  </form>;
}
