import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export default function MiAcademico() {
  const [estudiantes, setEstudiantes] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/mi/estudiantes').then(setEstudiantes).catch((err) => setError(err.message));
  }, []);

  return (
    <main className="container">
      <h1>Mi Información Académica</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}
      <ul>
        {estudiantes.map((e) => (
          <li key={e.id} className="panel-card">
            <strong>{e.nombres} {e.apellidos}</strong> ({e.tipo_doc} {e.numero_doc}) — Barrio: {e.barrio_zona}{' '}
            <Link to={`/hoja-vida/${e.id}`}>Ver Hoja de Vida Académica</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}