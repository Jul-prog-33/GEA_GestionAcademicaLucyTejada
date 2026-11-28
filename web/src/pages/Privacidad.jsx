import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export default function Privacidad() {
  const [politica, setPolitica] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/privacidad/vigente')
      .then(setPolitica)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <main className="container" aria-labelledby="privacidad-title">
      <h1 id="privacidad-title">{politica?.titulo || 'Política de Tratamiento de Datos Personales'}</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}
      {politica && (
        <article>
          <p><small>Versión vigente: <strong>{politica.version}</strong> — Publicada: {politica.creado_en}</small></p>
          <div dangerouslySetInnerHTML={{ __html: politica.contenido_html }} />
        </article>
      )}
      <p><Link to="/login">Volver al inicio</Link></p>
    </main>
  );
}