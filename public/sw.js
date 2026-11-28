/*
 * Service worker do Anki Studio.
 * Faz duas coisas: recebe o que você compartilha pelo celular (texto, link ou
 * PDF) para a tela Início, e mostra o lembrete diário. Não faz cache do app,
 * então você sempre usa a versão mais nova do servidor.
 */
const SHARE_CACHE = "anki-studio-share";
const SHARE_DATA_PATH = "/__compartilhado/dados";
const SHARE_FILE_PATH = "/__compartilhado/arquivo";
const SHARE_MAX_TITLE_CHARS = 300;
const SHARE_MAX_TEXT_CHARS = 20_000;
const SHARE_MAX_URL_CHARS = 2_000;
const SHARE_MAX_FILE_BYTES = 40 * 1024 * 1024;
const SHARE_MAX_REQUEST_BYTES = SHARE_MAX_FILE_BYTES + 2 * 1024 * 1024;
const SHARE_MAX_FILENAME_CHARS = 255;
const SHARE_MAX_FILETYPE_CHARS = 100;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && event.request.method === "POST" && url.pathname === "/compartilhar") {
    event.respondWith(receiveShare(event.request));
  }
});

function redirectHome(shared) {
  return new Response(null, {
    status: 303,
    headers: {
      Location: shared ? "/?compartilhado=1" : "/",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function sanitizeFileName(name) {
  if (typeof name !== "string") return "";
  let cleaned = "";
  for (const ch of name) {
    const code = ch.charCodeAt(0);
    cleaned += code < 32 || code === 127 || ch === "/" || ch === "\\" ? "_" : ch;
  }
  return cleaned.trim().slice(0, SHARE_MAX_FILENAME_CHARS);
}

function safeSameOriginPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }
  return value;
}

async function receiveShare(request) {
  try {
    const rawLength = request.headers.get("content-length");
    if (rawLength !== null) {
      const contentLength = Number(rawLength);
      if (!Number.isFinite(contentLength) || contentLength < 0 || contentLength > SHARE_MAX_REQUEST_BYTES) {
        return redirectHome(false);
      }
    }

    const contentType = request.headers.get("content-type");
    if (contentType) {
      const mediaType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
      if (mediaType !== "multipart/form-data" && mediaType !== "application/x-www-form-urlencoded") {
        return redirectHome(false);
      }
    }

    const form = await request.formData();
    const text = (key, max) => {
      const value = form.get(key);
      return typeof value === "string" ? value.slice(0, max) : "";
    };

    const title = text("title", SHARE_MAX_TITLE_CHARS);
    const body = text("text", SHARE_MAX_TEXT_CHARS);
    const url = text("url", SHARE_MAX_URL_CHARS);

    const rawFile = form.getAll("file").find((item) => typeof item !== "string");
    if (rawFile && rawFile.size > SHARE_MAX_FILE_BYTES) {
      return redirectHome(false);
    }
    const file = rawFile && rawFile.size > 0 ? rawFile : null;
    const fileName = file ? sanitizeFileName(file.name) || "arquivo" : null;
    const fileType = file && typeof file.type === "string" ? file.type.slice(0, SHARE_MAX_FILETYPE_CHARS) : null;

    const cache = await caches.open(SHARE_CACHE);
    if (!title && !body && !url && !file) {
      await cache.delete(SHARE_DATA_PATH);
      await cache.delete(SHARE_FILE_PATH);
      return redirectHome(false);
    }

    await cache.put(
      SHARE_DATA_PATH,
      new Response(
        JSON.stringify({
          title,
          text: body,
          url,
          fileName,
          fileType,
          createdAt: Date.now(),
        }),
        { headers: { "content-type": "application/json", "cache-control": "no-store" } },
      ),
    );
    if (file) {
      await cache.put(
        SHARE_FILE_PATH,
        new Response(file, {
          headers: {
            "content-type": fileType || "application/octet-stream",
            "cache-control": "no-store",
          },
        }),
      );
    } else {
      await cache.delete(SHARE_FILE_PATH);
    }
    return redirectHome(true);
  } catch {
    return redirectHome(false);
  }
}

// ---------- lembrete diário (Web Push) ----------

self.addEventListener("push", (event) => {
  let data = { title: "Anki Studio", body: "Hora de revisar!", url: "/" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    // mensagem sem JSON: usa o texto padrão
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/pwa/icon-192.png",
      badge: "/pwa/icon-192.png",
      tag: "lembrete-diario",
      data: { url: safeSameOriginPath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safeSameOriginPath(event.notification.data?.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => "focus" in client);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
