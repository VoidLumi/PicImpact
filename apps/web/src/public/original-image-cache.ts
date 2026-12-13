type CachedOriginal = { url: string; size: number; users: number };

export class OriginalImageCache {
  private readonly entries = new Map<string, CachedOriginal>();
  private size = 0;

  constructor(
    private readonly maxSize: number,
    private readonly createUrl: (blob: Blob) => string = URL.createObjectURL,
    private readonly revokeUrl: (url: string) => void = URL.revokeObjectURL,
  ) {}

  get(source: string) {
    const entry = this.entries.get(source);
    if (!entry) return undefined;
    this.entries.delete(source);
    this.entries.set(source, entry);
    entry.users += 1;
    return entry.url;
  }

  release(source: string) {
    const entry = this.entries.get(source);
    if (!entry) return;
    entry.users = Math.max(0, entry.users - 1);
    this.trim();
  }

  store(source: string, blob: Blob) {
    const url = this.createUrl(blob);
    if (blob.size > this.maxSize) return { url, cached: false };

    const previous = this.entries.get(source);
    if (previous) {
      this.entries.delete(source);
      this.size -= previous.size;
      this.revokeUrl(previous.url);
    }

    this.entries.set(source, { url, size: blob.size, users: 1 });
    this.size += blob.size;
    this.trim();
    return { url, cached: this.entries.has(source) };
  }

  private trim() {
    while (this.size > this.maxSize) {
      const oldestKey = [...this.entries].find(([, entry]) => entry.users === 0)?.[0];
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey)!;
      this.entries.delete(oldestKey);
      this.size -= oldest.size;
      this.revokeUrl(oldest.url);
    }
  }
}

export const originalImageCache = new OriginalImageCache(128 * 1024 * 1024);
