// Only store fully checked directory results. A failed refresh never replaces
// previously verified rows with an empty or partially checked catalogue.
export class DirectoryCache<T> {
  private entries = new Map<string, { value?: T; at?: number; retryAt: number; pending?: Promise<T> }>();
  constructor(private ttl = 45_000, private maxAge = 300_000, private now = Date.now) {}
  get(key: string, load: () => Promise<T>): Promise<T> {
    let entry = this.entries.get(key);
    if (!entry) {
      if (this.entries.size >= 128) {
        const oldest = [...this.entries].find(([, value]) => !value.pending);
        if (oldest) this.entries.delete(oldest[0]);
      }
      entry = { retryAt: 0 };
      this.entries.set(key, entry);
    }
    const item = entry;
    const age = item.at === undefined ? Infinity : this.now() - item.at;
    const usable = item.value !== undefined && age < this.maxAge;
    if (usable && age < this.ttl) return Promise.resolve(item.value!);
    if (!item.pending && this.now() >= item.retryAt) {
      item.pending = Promise.resolve().then(load).then(value => {
        item.value = value; item.at = this.now(); item.pending = undefined; item.retryAt = 0;
        return value;
      }, error => {
        item.pending = undefined; item.retryAt = this.now() + 5000;
        throw error;
      });
    }
    if (usable) {
      void item.pending?.catch(() => undefined);
      return Promise.resolve(item.value!);
    }
    return item.pending ?? Promise.reject(new Error('Directory is waiting to retry'));
  }
}
