export type AudioEngine = "browser" | "ffmpeg";

const maximumInputBytes = 48 * 1024 * 1024;
const maximumOutputBytes = 96 * 1024 * 1024;

export function supportsFFmpegAudio() {
  return typeof Worker === "function" &&
    typeof WebAssembly === "object" &&
    typeof DecompressionStream === "function" &&
    typeof AbortSignal.any === "function" &&
    typeof AbortSignal.timeout === "function" &&
    typeof URL.createObjectURL === "function";
}

async function readInput(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error("无法读取音频文件");
  const size = Number(response.headers.get("Content-Length"));
  const mime = response.headers.get("Content-Type") ?? "";
  const reader = response.body.getReader();
  try {
    if (size > maximumInputBytes || /mpegurl|dash\+xml/i.test(mime)) {
      throw new Error("音频文件不适合 FFmpeg 解码");
    }
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximumInputBytes) throw new Error("音频文件超出 FFmpeg 解码大小限制");
      chunks.push(value);
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

type WorkerAction = "LOAD" | "WRITE_FILE" | "EXEC" | "READ_FILE";

// The pinned FFmpeg worker speaks this protocol. Use a native module worker so
// the bundler never resolves the worker's runtime core URL as an import.
function requestWorker(worker: Worker, signal: AbortSignal, action: WorkerAction, data: object, transfer: Transferable[] = []) {
  return new Promise<unknown>((resolve, reject) => {
    signal.throwIfAborted();
    // These requests run serially on a dedicated worker for this track.
    const id = 1;
    const cleanup = () => {
      worker.removeEventListener("message", reply);
      worker.removeEventListener("error", fail);
      signal.removeEventListener("abort", abort);
    };
    const reply = ({ data: response }: MessageEvent<{ id?: number; type: string; data: unknown }>) => {
      if (response.id !== id) return;
      cleanup();
      if (response.type === "ERROR") reject(new Error(String(response.data)));
      else resolve(response.data);
    };
    const fail = (error: ErrorEvent) => {
      cleanup();
      reject(new Error(error.message || "无法加载 FFmpeg 工作线程"));
    };
    const abort = () => {
      cleanup();
      reject(signal.reason);
    };
    worker.addEventListener("message", reply);
    worker.addEventListener("error", fail);
    signal.addEventListener("abort", abort, { once: true });
    try {
      worker.postMessage({ id, type: action, data }, transfer);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function decodeFFmpegAudio(url: string, requestSignal: AbortSignal): Promise<Blob> {
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(30_000)]);
  const assets = new URL("/ffmpeg/", window.location.origin);
  const input = await readInput(url, signal);
  const compressed = await fetch(new URL("ffmpeg-core.wasm.gz", assets), { signal });
  if (!compressed.ok || !compressed.body) throw new Error("无法加载 FFmpeg 解码器");
  const wasm = await new Response(compressed.body.pipeThrough(new DecompressionStream("gzip"))).blob();
  signal.throwIfAborted();
  const wasmURL = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
  let worker: Worker | undefined;
  try {
    const workerURL = new URL("worker.js", assets);
    worker = new Worker(workerURL, { type: "module" });
    await requestWorker(worker, signal, "LOAD", {
      coreURL: new URL("ffmpeg-core.js", assets).href,
      wasmURL,
    });
    await requestWorker(worker, signal, "WRITE_FILE", { path: "input", data: input }, [input.buffer]);
    const code = await requestWorker(worker, signal, "EXEC", { args: [
      "-protocol_whitelist", "file,pipe", "-i", "input", "-map", "0:a:0", "-ac", "2", "-c:a", "pcm_f32le",
      "-fs", String(maximumOutputBytes), "output.wav",
    ] });
    if (code !== 0) throw new Error("FFmpeg 无法解码此音频");
    const output = await requestWorker(worker, signal, "READ_FILE", { path: "output.wav", encoding: "binary" });
    signal.throwIfAborted();
    if (!(output instanceof Uint8Array) || output.length <= 44 || output.length >= maximumOutputBytes) {
      throw new Error("FFmpeg 解码结果超出可播放范围");
    }
    return new Blob([new Uint8Array(output)], { type: "audio/wav" });
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(wasmURL);
  }
}
