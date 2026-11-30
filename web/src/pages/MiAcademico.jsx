import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Icon } from '../icons.js';

const month = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' });

export default function MiAcademico() {
  const { usuario } = useAuth();
  const guardian = usuario?.rol === 'acudiente';
  const [students, setStudents] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [agenda, setAgenda] = useState({});
  const student = students?.find(person => String(person.id) === selected) ?? students?.[0];
  const studentId = student?.id;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/mi/estudiantes', { signal }).then(items => {
      if (!signal.aborted) setStudents(items);
    }).catch(err => { if (!signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!studentId) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/mi/estudiantes/' + studentId + '/sesiones', { signal }).then(items => {
      if (!signal.aborted) setAgenda({ studentId, items });
    }).catch(err => { if (!signal.aborted) setAgenda({ studentId, error: err.message }); });
    return () => controller.abort();
  }, [studentId]);

  const firstName = usuario?.nombre?.split(' ')[0];
  return <>
    <header className="page-title">
      <div><h1>{firstName ? 'Hola, ' + firstName : 'Mi información académica'}</h1>
        <p>{guardian ? 'Consulta y gestiona la actividad académica de tus menores.' : 'Consulta tus clases y continúa tu formación artística.'}</p></div>
      <div className="actions"><Link className="btn primary" to={guardian ? '/menores' : '/matriculas'}>
        <Icon name={guardian ? 'users' : 'arrow'} /> {guardian ? 'Gestionar menores' : 'Explorar oferta'}
      </Link></div>
    </header>
    <section className="welcome-banner">
      <div><h2>{guardian ? 'Un espacio para crecer en familia.' : 'Tu talento, en constante evolución.'}</h2>
        <p>Centro Cultural Lucy Tejada · Pereira</p>
        {student && <Link className="btn light" to={'/hoja-vida/' + student.id}>Consultar hoja de vida <Icon name="arrow" /></Link>}
      </div>
      <div className="banner-art" aria-hidden="true"><i /><i /><i /><i /></div>
    </section>
    {error ? <p className="panel" role="alert">{error}</p> : !students ? <p className="panel" role="status">Cargando perfiles…</p> :
      <div className="dashboard-grid">
        <section className="panel">
          <header className="panel-head"><div><h2>Próximas clases</h2><p>Sesiones programadas en los próximos siete días.</p></div></header>
          {guardian && students.length > 0 && <div className="filter-strip"><label>Menor representado
            <select value={student.id} onChange={event => setSelected(event.target.value)}>
              {students.map(person => <option key={person.id} value={person.id}>{person.nombres} {person.apellidos}</option>)}
            </select></label></div>}
          {!student ? <p className="empty">No hay perfiles vinculados.</p>
            : agenda.studentId !== student.id ? <p role="status">Cargando sesiones…</p>
            : agenda.error ? <p role="alert">{agenda.error}</p>
            : !agenda.items.length ? <p className="empty">No hay sesiones programadas en los próximos siete días.</p>
            : <div className="session-list">{agenda.items.map(session => <article key={session.id} className="session-item">
              <time className="date-tile" dateTime={session.fecha}><strong>{Number(session.fecha.slice(8, 10))}</strong>
                <small>{month.format(new Date(session.fecha))}</small></time>
              <div><strong>{session.programa_nombre} · {session.grupo_codigo}</strong>
                <p>{session.hora_inicio} – {session.hora_fin} · {session.salon}</p></div>
              <span className="pill success">Programada</span>
            </article>)}</div>}
        </section>
        <section className="panel">
          <header className="panel-head"><h2>Información académica</h2></header>
          <div className="quick-list">
            <Link className="btn ghost" to={guardian && student ? "/matriculas?menor=" + student.id : "/matriculas"}><Icon name="book" /> Oferta y matrículas</Link>
            {student && <Link className="btn ghost" to={'/hoja-vida/' + student.id}><Icon name="file" /> Hoja de vida</Link>}
            {guardian && <Link className="btn ghost" to="/menores"><Icon name="users" /> Menores a cargo</Link>}
            <Link className="btn ghost" to="/perfil"><Icon name="user" /> Mi perfil</Link>
          </div>
        </section>
      </div>}
  </>;
}
