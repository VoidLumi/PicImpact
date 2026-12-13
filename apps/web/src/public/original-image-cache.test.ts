import { describe, expect, it, vi } from "vitest";
import { OriginalImageCache } from "./original-image-cache";

describe("original image cache", () => {
  it("reuses a downloaded original when its preview is reopened", () => {
    const createObjectURL = vi.fn(() => "blob:original");
    const cache = new OriginalImageCache(1024, createObjectURL, vi.fn());
    const blob = new Blob(["original"]);

    expect(cache.get("/api/media/photo/original")).toBeUndefined();
    expect(cache.store("/api/media/photo/original", blob)).toEqual({ url: "blob:original", cached: true });
    expect(cache.get("/api/media/photo/original")).toBe("blob:original");
    expect(createObjectURL).toHaveBeenCalledOnce();
  });

  it("revokes least recently used originals when the memory budget is exceeded", () => {
    const revokeObjectURL = vi.fn();
    let nextUrl = 0;
    const cache = new OriginalImageCache(12, () => `blob:${++nextUrl}`, revokeObjectURL);

    cache.store("first", new Blob(["123456"]));
    cache.release("first");
    cache.store("second", new Blob(["1234"]));
    cache.release("second");
    cache.get("first");
    cache.store("third", new Blob(["1234"]));

    expect(cache.get("first")).toBe("blob:1");
    expect(cache.get("second")).toBeUndefined();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:2");
  });

  it("does not cache an original larger than its entire budget", () => {
    const revokeObjectURL = vi.fn();
    const cache = new OriginalImageCache(4, () => "blob:large", revokeObjectURL);

    expect(cache.store("large", new Blob(["12345"]))).toEqual({ url: "blob:large", cached: false });
    expect(cache.get("large")).toBeUndefined();
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });
});
