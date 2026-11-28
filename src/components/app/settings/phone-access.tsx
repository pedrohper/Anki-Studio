"use client";

import { useQuery } from "@tanstack/react-query";
import { GlobeIcon, SmartphoneIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAppConfig } from "@/hooks/use-studio";
import { api } from "@/lib/client/api";
import { CopyButton } from "../common/copy-button";
import { QrImage } from "../common/qr-image";
import { RemoteAccess } from "./remote-access";

/**
 * Seção "Abrir no celular" das configurações, com o endereço HTTPS do Studio.
 */
export function PhoneAccess({ open }: { open: boolean }) {
  const { data: config } = useAppConfig();
  const [index, setIndex] = useState(0);
  const { data: addresses = [], isLoading } = useQuery({
    queryKey: ["network"],
    queryFn: api.network,
    enabled: open && Boolean(config?.lanAccess),
  });

  if (!config?.lanAccess) {
    return (
      <p className="text-muted-foreground text-sm">
        Este é o site público: é só abrir o mesmo endereço no navegador do celular.
      </p>
    );
  }

  const current = addresses[Math.min(index, addresses.length - 1)];

  return (
    <div className="grid gap-4">
      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando o endereço do Studio…</p>
      ) : current ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <QrImage url={current.url} />
          <div className="grid min-w-0 gap-2 text-sm">
            <p className="flex items-center gap-1.5 font-medium">
              <GlobeIcon className="size-4 text-primary" /> Endereço do Studio
            </p>
            <p className="text-muted-foreground">Aponte a câmera do celular para o QR ou digite:</p>
            <div className="flex items-center gap-1">
              <code className="truncate rounded bg-muted px-2 py-1 font-mono text-sm" data-testid="lan-url">
                {current.url}
              </code>
              <CopyButton value={current.url} label="Copiar endereço" />
            </div>
            {addresses.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {addresses.map((address, position) => (
                  <Button
                    key={address.ip}
                    size="xs"
                    variant={position === index ? "secondary" : "ghost"}
                    onClick={() => setIndex(position)}
                    title={address.label}
                  >
                    {address.ip}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Configure um endereço HTTPS dedicado no servidor para abrir o Studio no celular.
        </p>
      )}

      <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm">
        <p className="flex items-center gap-1.5 font-medium">
          <SmartphoneIcon className="size-4 text-primary" /> Gerenciar acesso
        </p>
        <RemoteAccess open={open} />
      </div>
    </div>
  );
}
