import { Etiqueta } from './ui.jsx';

const TIPO = {
  Pendiente: 'aviso',
  'En revisión': 'aviso',
  Aprobada: 'ok',
  Rechazada: 'mal',
  Finalizada: undefined,
  'Asignada/Remitida': 'aviso',
  'En proceso': 'aviso',
};

/** Etiqueta de estado (texto + color: el color nunca es la única señal). */
export const EstadoSolicitud = ({ estado }) => <Etiqueta tipo={TIPO[estado]}>{estado}</Etiqueta>;
