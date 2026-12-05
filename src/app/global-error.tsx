"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="grid min-h-screen place-items-center bg-neutral-950 px-6 text-neutral-100 antialiased">
        <div className="grid max-w-md justify-items-center gap-4 text-center">
          <h1 className="font-semibold text-xl">Something went wrong · Erro crítico na aplicação</h1>
          <p className="text-neutral-400 text-sm">
            The page couldn't start. Reload to try again. · Não foi possível inicializar a página. Recarregue para
            tentar novamente.
          </p>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-sm text-white hover:bg-indigo-500"
          >
            Reload · Recarregar
          </button>
        </div>
      </body>
    </html>
  );
}
