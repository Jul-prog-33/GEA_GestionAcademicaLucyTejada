import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Matriculas() {
  const { usuario } = useAuth();
  const [estudiantes, setEstudiantes] = useState([]);
  const [estudianteId, setEstudianteId] = useState('');
  const [grupoId, setGrupoId] = useState('');
  const [retiroId, setRetiroId] = useState('');
  const [motivoRetiro, setMotivoRetiro] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/mi/estudiantes').then(setEstudiantes).catch((err) => setError(err.message));
  }, []);

  async function crearMatricula(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    try {
      const res = await apiFetch('/matriculas', {
        method: 'POST',
        body: { estudianteId: Number(estudianteId), grupoId: Number(grupoId) }
      });
      setMensaje(`Matrícula #${res.id} confirmada (${res.tipo_solicitante}). Notificación encolada.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function retirarMatricula(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    try {
      await apiFetch(`/matriculas/${retiroId}/retirar`, {
        method: 'POST',
        body: { motivoRetiro }
      });
      setMensaje(`Matrícula #${retiroId} retirada correctamente.`);
      setRetiroId('');
      setMotivoRetiro('');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="container">
      <h1>Gestión de Matrículas</h1>
      {mensaje && <div role="status" className="alert-success">{mensaje}</div>}
      {error && <div role="alert" className="alert-error">{error}</div>}

      <section className="panel-card">
        <h2>Solicitar Matrícula</h2>
        <form onSubmit={crearMatricula}>
          <label htmlFor="est-select">Estudiante</label>
          <select id="est-select" required value={estudianteId} onChange={(e) => setEstudianteId(e.target.value)}>
            <option value="">Seleccione un estudiante...</option>
            {estudiantes.map((e) => (
              <option key={e.id} value={e.id}>{e.nombres} {e.apellidos} ({e.numero_doc})</option>
            ))}
          </select>

          <label htmlFor="grupo-id">ID del Grupo</label>
          <input id="grupo-id" type="number" min="1" required value={grupoId} onChange={(e) => setGrupoId(e.target.value)} />

          <button type="submit">Confirmar matrícula</button>
        </form>
      </section>

      {usuario?.rol === 'administrativo' && (
        <section className="panel-card">
          <h2>Retiro Administrativo (Motivo Obligatorio)</h2>
          <form onSubmit={retirarMatricula}>
            <label htmlFor="retiro-id">ID de Matrícula</label>
            <input id="retiro-id" type="number" min="1" required value={retiroId} onChange={(e) => setRetiroId(e.target.value)} />

            <label htmlFor="motivo-retiro">Motivo de retiro</label>
            <textarea id="motivo-retiro" required value={motivoRetiro} onChange={(e) => setMotivoRetiro(e.target.value)} />

            <button type="submit">Registrar retiro</button>
          </form>
        </section>
      )}
    </main>
  );
}