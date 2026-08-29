/**
 * Generic free-list object pool. Nothing in the frame loop allocates: dead
 * objects are recycled instead of garbage-collected.
 *
 * `?pool=0` disables reuse (every acquire allocates) so the GC cost is
 * measurable for the before/after performance study — see docs/PERFORMANCE.md.
 */
export class ObjectPool<T extends { active: boolean }> {
  readonly items: T[] = [];
  private readonly free: T[] = [];
  private readonly factory: () => T;
  private readonly reuseEnabled: boolean;
  /** perf counters, surfaced in the overlay */
  allocations = 0;
  reuses = 0;

  constructor(factory: () => T, prewarm = 0, reuseEnabled = true) {
    this.factory = factory;
    this.reuseEnabled = reuseEnabled;
    for (let i = 0; i < prewarm; i++) {
      const item = factory();
      item.active = false;
      this.items.push(item);
      this.free.push(item);
    }
  }

  acquire(): T {
    let item = this.reuseEnabled ? this.free.pop() : undefined;
    if (item) {
      this.reuses++;
    } else {
      item = this.factory();
      this.allocations++;
      this.items.push(item);
    }
    item.active = true;
    return item;
  }

  release(item: T): void {
    if (!item.active) return;
    item.active = false;
    if (this.reuseEnabled) this.free.push(item);
  }

  /** Iterate live items without allocating an iterator-heavy abstraction. */
  forEachActive(fn: (item: T) => void): void {
    const items = this.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.active) fn(it);
    }
  }

  countActive(): number {
    let n = 0;
    for (let i = 0; i < this.items.length; i++) if (this.items[i]!.active) n++;
    return n;
  }
}
