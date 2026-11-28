import { setTimeout as sleep } from "node:timers/promises";
import { detectImageFormat } from "./image-compress";
import { kieResultUrl } from "./kie-jobs";
import { safeFetch } from "./url-guard";

const JOBS_URL = "https://api.kie.ai/api/v1/jobs";
const MAX_BYTES = 12 * 1024 * 1024;

type ImageErrorStage = "queue" | "create" | "poll" | "task" | "result" | "download" | "decode" | "upload";

/** Safe to display in editor chat and job history. Never pass raw provider messages here. */
export class EditorImageError extends Error {
  readonly code?: string;

  constructor(readonly stage: ImageErrorStage, message: string, rawCode?: unknown) {
    const code = typeof rawCode === "string" || typeof rawCode === "number" ? String(rawCode) : "";
    const safeCode = /^\d{3}$/.test(code) ? code : undefined;
    super(safeCode ? `${message} (код ${safeCode})` : message);
    this.name = "EditorImageError";
    this.code = safeCode;
  }
}

/** One KIE task per planned still. Never resubmit a create with an unknown outcome. */
export async function generateEditorImage(apiKey: string, prompt: string, ratio: string) {
  const headers = { Authorization: `Bearer ${apiKey}` };
  let create: Response;
  let job: { code?: number; data?: { taskId?: string } } | null;
  try {
    create = await fetch(`${JOBS_URL}/createTask`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000),
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-image-2-text-to-image", input: { prompt, aspect_ratio: ratio, resolution: "1K" } }),
    });
    job = create.ok ? await create.json() : null;
  } catch {
    throw new EditorImageError("create", "Не удалось получить ответ KIE при запуске генерации");
  }
  if (!create.ok || job?.code !== 200) {
    throw new EditorImageError("create", "Не удалось запустить генерацию в KIE", create.ok ? job?.code : create.status);
  }
  const taskId = job.data?.taskId;
  if (typeof taskId !== "string" || !taskId.trim()) {
    throw new EditorImageError("create", "KIE не вернул идентификатор задачи");
  }

  const deadline = Date.now() + 180_000;
  const statusUrl = `${JOBS_URL}/recordInfo?${new URLSearchParams({ taskId })}`;
  while (Date.now() < deadline) {
    const data = await fetch(statusUrl, {
      headers, redirect: "error", signal: AbortSignal.timeout(Math.min(12_000, Math.max(1, deadline - Date.now()))),
    }).then(async (response) => response.ok ? response.json() : null)
      .catch(() => null);
    if (data?.code === 200 && data.data?.state === "success") {
      const result = kieResultUrl(data.data);
      if (!result) throw new EditorImageError("result", "KIE завершил генерацию без ссылки на изображение");
      let url: URL;
      try {
        url = new URL(result);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      } catch {
        throw new EditorImageError("result", "KIE вернул недопустимую ссылку на изображение");
      }
      return await downloadEditorImage(url.href);
    }
    if (data?.code === 200 && ["fail", "failed", "error"].includes(data.data?.state)) {
      throw new EditorImageError("task", "KIE завершил генерацию с ошибкой", data.data.failCode);
    }
    await sleep(Math.min(3000, Math.max(0, deadline - Date.now())));
  }
  throw new EditorImageError("poll", "KIE не вернул результат генерации за отведённое время");
}

async function downloadEditorImage(url: string) {
  let response: Response;
  try {
    // Report a redirect status without following an unvalidated Location.
    response = await safeFetch(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new EditorImageError("download", "Не удалось подключиться к серверу с изображением KIE");
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new EditorImageError("download", "Не удалось скачать файл изображения KIE", response.ok ? undefined : response.status);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    if (Number(response.headers.get("content-length")) > MAX_BYTES) {
      throw new EditorImageError("download", "Размер изображения KIE превышает 12 МБ");
    }
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw new EditorImageError("download", "Размер изображения KIE превышает 12 МБ");
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof EditorImageError) throw error;
    throw new EditorImageError("download", "Загрузка файла изображения KIE прервалась");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const buffer = Buffer.concat(chunks, bytes);
  const format = detectImageFormat(buffer);
  if (!format) throw new EditorImageError("decode", "KIE вернул файл неподдерживаемого формата");
  const { default: sharp } = await import("sharp").catch(() => {
    throw new EditorImageError("decode", "На сервере недоступен декодер изображений");
  });
  try {
    // A recognizable header does not guarantee the browser can decode the image.
    await sharp(buffer, { limitInputPixels: 16_777_216 }).stats();
  } catch {
    throw new EditorImageError("decode", "Полученный файл не удалось декодировать");
  }
  return { buffer, ...format };
}
