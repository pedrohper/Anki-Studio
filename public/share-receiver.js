/*
 * Script externo (mesma origem) do fallback POST de /compartilhar quando o
 * service worker ainda não está ativo. Lê o JSON escapado do documento, grava
 * no cache efêmero local (consumido uma única vez pela tela Início) e substitui
 * a entrada atual do histórico para não expor conteúdo do usuário na URL.
 */
(() => {
  const SHARE_CACHE = "anki-studio-share";
  const SHARE_DATA_PATH = "/__compartilhado/dados";
  const SHARE_FILE_PATH = "/__compartilhado/arquivo";
  const SHARE_SESSION_KEY = "anki-studio:shared-item";
  const MAX_TITLE_CHARS = 300;
  const MAX_TEXT_CHARS = 20_000;
  const MAX_URL_CHARS = 2_000;

  const clamp = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

  async function persistAndRedirect() {
    const node = document.getElementById("anki-share-payload");
    const raw = node ? node.textContent : "";
    if (node) node.remove();

    if (!raw) {
      window.location.replace("/");
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      window.location.replace("/");
      return;
    }

    const payload = {
      title: clamp(parsed?.title, MAX_TITLE_CHARS),
      text: clamp(parsed?.text, MAX_TEXT_CHARS),
      url: clamp(parsed?.url, MAX_URL_CHARS),
      fileName: null,
      fileType: null,
      createdAt: Date.now(),
    };

    if (!payload.title && !payload.text && !payload.url) {
      window.location.replace("/");
      return;
    }

    const serialized = JSON.stringify(payload);
    let stored = false;

    if ("caches" in window) {
      try {
        const cache = await caches.open(SHARE_CACHE);
        await cache.put(
          SHARE_DATA_PATH,
          new Response(serialized, {
            headers: {
              "content-type": "application/json",
              "cache-control": "no-store",
            },
          }),
        );
        await cache.delete(SHARE_FILE_PATH);
        stored = true;
      } catch {
        // Sem acesso ao Cache Storage (ex.: modo privado ou HTTP): tenta sessionStorage.
      }
    }

    if (!stored) {
      try {
        window.sessionStorage.setItem(SHARE_SESSION_KEY, serialized);
        stored = true;
      } catch {
        // Sem armazenamento disponível: volta para o Início sem colocar dados na URL.
      }
    }

    window.location.replace(stored ? "/?compartilhado=1" : "/");
  }

  void persistAndRedirect();
})();
