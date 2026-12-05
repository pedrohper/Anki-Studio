import "server-only";

/**
 * Envio de e-mail do modo hosted (link mágico de login). Resend em produção;
 * no desenvolvimento, sem RESEND_API_KEY, o link sai no console do servidor.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export function createResendSender(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): EmailSender {
  return {
    async send(message) {
      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (!response?.ok) {
        // Só o status: o corpo pode ter o e-mail da pessoa.
        console.error(`[email] Resend recusou o envio (${response?.status ?? "sem resposta"})`);
        throw new Error("email_failed");
      }
    },
  };
}

/** Só para desenvolvimento: mostra a mensagem no console em vez de enviar. */
export const consoleEmailSender: EmailSender = {
  async send(message) {
    console.info(`[email] (dev, não enviado) ${message.subject}\n${message.text}`);
  },
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** E-mail do link mágico (português e inglês: o idioma da pessoa ainda não é conhecido aqui). */
export function magicLinkEmail(to: string, url: string): EmailMessage {
  const safe = escapeHtml(url);
  return {
    to,
    subject: "Seu link para entrar no Anki Studio / Your Anki Studio sign-in link",
    text: [
      "Use este link para entrar no Anki Studio (vale por 10 minutos):",
      url,
      "",
      "Use this link to sign in to Anki Studio (valid for 10 minutes):",
      url,
      "",
      "Se não foi você, ignore este e-mail. / If this wasn't you, ignore this email.",
    ].join("\n"),
    html: `<p>Use este link para entrar no Anki Studio (vale por 10 minutos):<br><a href="${safe}">Entrar no Anki Studio</a></p>
<p>Use this link to sign in to Anki Studio (valid for 10 minutes):<br><a href="${safe}">Sign in to Anki Studio</a></p>
<p style="color:#666">Se não foi você, ignore este e-mail. / If this wasn't you, ignore this email.</p>`,
  };
}
