"use client";

export type UpgradeDialogReason = "auth_required" | "insufficient_credits" | "upgrade" | "sign_in" | "checkout_sign_in";

export interface UpgradeRequest {
  reason: UpgradeDialogReason;
  callbackURL?: string;
}

const listeners = new Set<(request: UpgradeRequest) => void>();

export function openUpgradeDialog(reason: UpgradeDialogReason, callbackURL?: string): void {
  const request = { reason, callbackURL };
  for (const listener of listeners) listener(request);
}

export function subscribeToUpgradeDialog(listener: (request: UpgradeRequest) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
