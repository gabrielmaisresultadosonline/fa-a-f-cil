export class ProductionRegistry<T> {
  private entries = new Map<string, { value: T; busy: boolean; controller: AbortController; task: Promise<void> }>();
  private listeners = new Map<string, Set<() => void>>();
  constructor(private retainCompleted = false) {}
  /** Saves are shared with every open surface, including direct regeneration outside a production run. */
  remember(key: string, value: T) {
    const previous = this.entries.get(key);
    if (previous) previous.value = value;
    else this.entries.set(key, { value, busy: false, controller: new AbortController(), task: Promise.resolve() });
    this.emit(key);
  }
  get(key: string) { return this.entries.get(key); }
  subscribe(key: string, listener: () => void) {
    const set = this.listeners.get(key) ?? new Set<() => void>();
    set.add(listener); this.listeners.set(key, set);
    return () => { set.delete(listener); if (!set.size) this.listeners.delete(key); };
  }
  private emit(key: string) { this.listeners.get(key)?.forEach(listener => listener()); }
  run(key: string, value: T, execute: (value: T, update: (value: T) => void, signal: AbortSignal) => Promise<void>) {
    const previous = this.entries.get(key);
    if (previous?.busy) return previous.task;
    const entry = { value, busy: true, controller: new AbortController(), task: Promise.resolve() };
    this.entries.set(key, entry);
    entry.task = Promise.resolve().then(() => execute(value, next => { entry.value = next; this.emit(key); }, entry.controller.signal))
      .finally(() => { entry.busy = false; if(this.entries.get(key)===entry){this.emit(key);if(!this.retainCompleted)this.entries.delete(key);} });
    this.emit(key);
    return entry.task;
  }
  stop(key: string) { this.entries.get(key)?.controller.abort(); }
  remove(key: string) { if (!this.entries.get(key)?.busy) this.entries.delete(key); }
  clear() { this.entries.forEach(entry => entry.controller.abort()); this.entries.clear(); this.listeners.clear(); }
}