import { HomeIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-6 py-16">
      <div className="grid max-w-md justify-items-center gap-5 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-muted text-muted-foreground">
          <SearchXIcon className="size-7" />
        </span>
        <div className="grid gap-2">
          <p className="font-mono text-muted-foreground text-xs uppercase tracking-widest">Erro 404</p>
          <h1 className="font-semibold text-2xl tracking-tight">Página não encontrada</h1>
          <p className="text-muted-foreground text-sm">O endereço que você acessou não existe ou foi movido.</p>
        </div>
        <Link href="/" className={buttonVariants()}>
          <HomeIcon /> Voltar para o Anki Studio
        </Link>
      </div>
    </main>
  );
}
