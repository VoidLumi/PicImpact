import { Show, createEffect, createSignal } from "solid-js";
import { BlurhashImage } from "../components/BlurhashImage";
import { readBlobWithProgress } from "../transfer-progress";
import { PreviewProgress } from "./PreviewProgress";
import { originalImageCache } from "./original-image-cache";

export type DisplayedImage = { source: string; image: HTMLImageElement; original?: string };

export function PreviewOriginal(props: {
  source: string;
  fallback?: string | null;
  blurhash?: string | null;
  alt: string;
  onPreviewLoad: (image: HTMLImageElement) => void;
  onReady: (loaded: DisplayedImage) => void;
  onError: () => void;
}) {
  const [original, setOriginal] = createSignal<string>();
  const [progress, setProgress] = createSignal<number | null>(null);
  const [phase, setPhase] = createSignal<"loading" | "ready" | "fallback" | "failed">("loading");
  const [fallbackLoaded, setFallbackLoaded] = createSignal<DisplayedImage>();
  const [fallbackFailed, setFallbackFailed] = createSignal(false);
  const fallback = () => props.fallback !== props.source ? props.fallback : undefined;

  async function revealOriginal(image: HTMLImageElement) {
    // Safari 的 load 可能早于大图解码完成。显示原图和读取像素共用这次解码。
    try {
      await image.decode();
    } catch {
      if (image.isConnected) originalFailed();
      return;
    }
    if (!image.isConnected) return;
    setPhase("ready");
    props.onReady({ source: image.currentSrc, image, original: props.source });
  }

  function originalFailed() {
    if (!fallback() || fallbackFailed()) { fail(); return; }
    setPhase("fallback");
    const loaded = fallbackLoaded();
    if (loaded) props.onReady(loaded);
  }

  function fail() {
    setPhase("failed");
    props.onError();
  }

  createEffect(() => props.source, (url) => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    let cachedObjectUrl = false;

    const cached = originalImageCache.get(url);
    if (cached) {
      setOriginal(cached);
      return () => {
        controller.abort();
        originalImageCache.release(url);
      };
    }

    void (async () => {
      let response: Response;
      try {
        response = await fetch(url, { signal: controller.signal });
      } catch {
        if (!controller.signal.aborted) setOriginal(url);
        return;
      }

      try {
        const blob = await readBlobWithProgress(response, (value) => {
          if (!controller.signal.aborted) setProgress(value);
        });
        if (controller.signal.aborted) return;
        const stored = originalImageCache.store(url, blob);
        objectUrl = stored.url;
        cachedObjectUrl = stored.cached;
        setOriginal(stored.url);
      } catch {
        if (!controller.signal.aborted) originalFailed();
      }
    })();

    return () => {
      controller.abort();
      if (cachedObjectUrl) originalImageCache.release(url);
      else if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  });

  return (
    <>
      <div class="preview-image-frame preview-media">
        <Show when={phase() === "loading" && !props.blurhash && !fallbackLoaded()}>
          <div class="preview-image-placeholder" aria-hidden="true" />
        </Show>
        <BlurhashImage class="preview-media" src={fallback()} blurhash={props.blurhash}
          alt={phase() === "ready" ? "" : props.alt} fit="contain" loading="eager" fadeIn={false} onLoad={(source, image) => {
            const loaded = { source, image };
            setFallbackLoaded(loaded);
            if (phase() === "fallback") props.onReady(loaded);
            else if (phase() === "loading") props.onPreviewLoad(image);
          }} onError={() => {
            setFallbackFailed(true);
            if (phase() === "fallback") fail();
          }} />
        <Show when={(phase() === "loading" || phase() === "ready") && original()} keyed>
          {(url) => <img class="preview-original preview-media" src={url} alt={phase() === "ready" ? props.alt : ""}
            data-ready={phase() === "ready" ? "true" : undefined} data-fade={fallbackLoaded() ? "true" : undefined}
            onLoad={(event) => void revealOriginal(event.currentTarget)} onError={originalFailed} />}
        </Show>
      </div>
      <Show when={phase() === "loading"}>
        <PreviewProgress class="preview-original-progress" value={progress()}
          label={progress() === 100 ? "正在解码原图…" : "正在加载原图…"} />
      </Show>
      <Show when={phase() === "fallback"}>
        <span class="preview-original-progress" role="status">{fallbackLoaded() ? "原图无法显示，已切换到预览图" : "原图无法显示，正在加载预览图…"}</span>
      </Show>
    </>
  );
}
