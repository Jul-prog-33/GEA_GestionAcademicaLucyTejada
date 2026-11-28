export class PublicadorEventos {
  constructor() {
    this.observadores = new Map();
  }

  suscribir(evento, observador) {
    if (!this.observadores.has(evento)) {
      this.observadores.set(evento, []);
    }
    this.observadores.get(evento).push(observador);
  }

  emitir(evento, payload) {
    const lista = this.observadores.get(evento) || [];
    for (const obs of lista) {
      try {
        obs.actualizar(evento, payload);
      } catch (err) {
        console.error(`[Observer:${evento}] Error no bloqueante:`, err.message);
      }
    }
  }
}

export const publicadorEventos = new PublicadorEventos();