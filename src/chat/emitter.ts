export class Emitter<E extends { type: string }> {
  private readonly listeners = new Map<string, Set<(e: never) => void>>();

  on<T extends E['type']>(type: T, fn: (e: Extract<E, { type: T }>) => void): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
    return () => {
      set.delete(fn);
    };
  }

  emit(e: E): void {
    const set = this.listeners.get(e.type);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        (fn as (event: E) => void)(e);
      } catch (err) {
        console.error('fxidian: event listener failed', err);
      }
    }
  }
}
