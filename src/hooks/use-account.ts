"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAccount } from "@/lib/client/billing";

export const ACCOUNT_QUERY_KEY = ["account"] as const;

/** Status da conta, plano e créditos no modo hosted (no modo local retorna ANONYMOUS_ACCOUNT). */
export function useAccount() {
  return useQuery({
    queryKey: ACCOUNT_QUERY_KEY,
    queryFn: fetchAccount,
    staleTime: 30_000,
    retry: false,
  });
}

/** Invalida o cache de conta após login, logout ou consumo de créditos. */
export function useInvalidateAccount() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ACCOUNT_QUERY_KEY });
}
