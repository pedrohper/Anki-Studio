import { type ExternalToast, toast as sonner } from "sonner";
import { tc } from "@/lib/i18n/client";

/**
 * Toast com tradução automática: título e descrição em português passam pelo
 * dicionário (inclusive mensagens montadas, como erros do servidor e do Anki).
 */
type Message = Parameters<typeof sonner>[0];

const tr = (message: Message): Message => (typeof message === "string" ? tc(message) : message);
const trOptions = (options?: ExternalToast): ExternalToast | undefined =>
  options && typeof options.description === "string" ? { ...options, description: tc(options.description) } : options;

type Variant = (message: Message, options?: ExternalToast) => string | number;
const wrap =
  (fn: Variant): Variant =>
  (message, options) =>
    fn(tr(message), trOptions(options));

export const toast = Object.assign(wrap(sonner), {
  success: wrap(sonner.success),
  error: wrap(sonner.error),
  info: wrap(sonner.info),
  warning: wrap(sonner.warning),
  message: wrap(sonner.message),
  loading: wrap(sonner.loading),
  dismiss: sonner.dismiss,
  promise: sonner.promise,
});
