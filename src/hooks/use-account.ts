"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { fetchAccount } from "@/lib/client/billing";

export const ACCOUNT_QUERY_KEY = ["account"] as const;

/** Status da conta, plano e créditos no modo hosted (no modo local retorna ANONYMOUS_ACCOUNT). */
export function useAccount() {
  return useQuery({
    queryKey: ACCOUNT_QUERY_KEY,
    queryFn: ({ signal }) => fetchAccount(signal),
    staleTime: 30_000,
    retry: false,
  });
}

/** Invalida o cache de conta após login, logout ou consumo de créditos. */
export function useInvalidateAccount() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: ACCOUNT_QUERY_KEY }), [queryClient]);
}
