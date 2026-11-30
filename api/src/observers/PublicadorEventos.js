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

  async emitir(evento, payload) {
    for (const observador of this.observadores.get(evento) ?? []) {
      await observador.actualizar(evento, payload);
    }
  }
}

export const publicadorEventos = new PublicadorEventos();