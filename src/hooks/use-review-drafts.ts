"use client";

import { useCallback, useRef, useState } from "react";
import { deleteReviewDraft, getReviewDraft, saveReviewDraft } from "@/lib/client/db";
import type { ReviewState } from "@/lib/review";
import { type ReviewDraft, recoverReviewDraft } from "@/lib/schemas/review-draft";
import { nowIso } from "@/lib/shared/id";

export type DraftLoadState = { status: "loading" } | { status: "ready" } | { status: "error"; message: string };

export type DraftSyncStatus =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved"; updatedAt: string }
  | { state: "deleting" }
  | { state: "error"; operation: "save" | "delete"; message: string };

export interface TabDraftSnapshot {
  review: ReviewState | undefined;
  recoverableDraft: ReviewDraft | undefined;
  loadState: DraftLoadState;
  syncStatus: DraftSyncStatus;
  hasPendingHistory: boolean;
  generationBlocked: boolean;
  /** Revisão aberta com cards marcados que ainda não foram entregues: gerar de novo os substituiria. */
  hasUnsentReview: boolean;
}

type QueuedMutation = { kind: "save"; draft: ReviewDraft; seq: number } | { kind: "delete"; seq: number };

interface TabQueue {
  running: QueuedMutation | null;
  runningPromise: Promise<void> | null;
  saveTimer: ReturnType<typeof setTimeout> | null;
  next: QueuedMutation | null;
  failed: QueuedMutation | null;
  latestSeq: number;
  loadSeq: number;
  loadPhase: "unloaded" | "loading" | "ready" | "error";
  removed: boolean;
}

const DEFAULT_LOAD_STATE: DraftLoadState = { status: "loading" };
const DEFAULT_SYNC_STATUS: DraftSyncStatus = { state: "idle" };
const SAVE_DELAY_MS = 250;

function clearSaveTimer(queue: TabQueue) {
  if (queue.saveTimer === null) return;
  clearTimeout(queue.saveTimer);
  queue.saveTimer = null;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Coordena os rascunhos de revisão por aba: leitura inicial bloqueante,
 * retomada/descarte explícitos e fila serializada de gravação/exclusão fora de
 * state updaters e effects repetíveis.
 */
export function useReviewDrafts() {
  const [reviews, setReviews] = useState<Record<string, ReviewState | undefined>>({});
  const [recoverableDrafts, setRecoverableDrafts] = useState<Record<string, ReviewDraft | undefined>>({});
  const [loadStates, setLoadStates] = useState<Record<string, DraftLoadState | undefined>>({});
  const [syncStatuses, setSyncStatuses] = useState<Record<string, DraftSyncStatus | undefined>>({});

  const reviewsRef = useRef<Record<string, ReviewState | undefined>>({});
  const recoverableRef = useRef<Record<string, ReviewDraft | undefined>>({});
  const queuesRef = useRef(new Map<string, TabQueue>());

  const getQueue = useCallback((tabId: string): TabQueue => {
    let queue = queuesRef.current.get(tabId);
    if (!queue) {
      queue = {
        running: null,
        runningPromise: null,
        saveTimer: null,
        next: null,
        failed: null,
        latestSeq: 0,
        loadSeq: 0,
        loadPhase: "unloaded",
        removed: false,
      };
      queuesRef.current.set(tabId, queue);
    }
    return queue;
  }, []);

  const setTabSyncStatus = useCallback((tabId: string, status: DraftSyncStatus) => {
    setSyncStatuses((current) => (current[tabId] === status ? current : { ...current, [tabId]: status }));
  }, []);

  const setTabLoadState = useCallback((tabId: string, state: DraftLoadState) => {
    setLoadStates((current) => ({ ...current, [tabId]: state }));
  }, []);

  const pumpQueue = useCallback(
    (tabId: string) => {
      const queue = getQueue(tabId);
      if (queue.removed || queue.running !== null || queue.next === null || queue.saveTimer !== null) return;

      const op = queue.next;
      queue.next = null;
      queue.running = op;
      setTabSyncStatus(tabId, op.kind === "save" ? { state: "saving" } : { state: "deleting" });

      const promise = (op.kind === "save" ? saveReviewDraft(op.draft) : deleteReviewDraft(tabId))
        .then(() => {
          queue.running = null;
          queue.runningPromise = null;
          if (queue.removed) return;
          if (queue.next !== null) {
            pumpQueue(tabId);
            return;
          }
          if (op.seq !== queue.latestSeq) return;
          if (op.kind === "save") {
            setTabSyncStatus(tabId, { state: "saved", updatedAt: op.draft.updatedAt });
          } else {
            setTabSyncStatus(tabId, DEFAULT_SYNC_STATUS);
          }
        })
        .catch((error: unknown) => {
          queue.running = null;
          queue.runningPromise = null;
          if (queue.removed) return;
          if (queue.next !== null) {
            pumpQueue(tabId);
            return;
          }
          if (op.seq !== queue.latestSeq) return;
          queue.failed = op;
          setTabSyncStatus(tabId, {
            state: "error",
            operation: op.kind,
            message: errorMessage(
              error,
              op.kind === "save"
                ? "Não consegui salvar o rascunho desta revisão."
                : "Não consegui descartar o rascunho salvo.",
            ),
          });
        });

      queue.runningPromise = promise;
    },
    [getQueue, setTabSyncStatus],
  );

  const enqueueSave = useCallback(
    (tabId: string, review: ReviewState, immediately: boolean) => {
      const queue = getQueue(tabId);
      if (queue.removed) return;
      const seq = ++queue.latestSeq;
      const draft: ReviewDraft = {
        id: tabId,
        version: 1,
        updatedAt: nowIso(),
        review,
      };
      queue.next = { kind: "save", draft, seq };
      queue.failed = null;
      setTabSyncStatus(tabId, { state: "saving" });
      clearSaveTimer(queue);
      if (immediately) {
        pumpQueue(tabId);
        return;
      }
      queue.saveTimer = setTimeout(() => {
        queue.saveTimer = null;
        pumpQueue(tabId);
      }, SAVE_DELAY_MS);
    },
    [getQueue, pumpQueue, setTabSyncStatus],
  );

  const loadTabDraft = useCallback(
    (tabId: string, force = false) => {
      const queue = getQueue(tabId);
      if (queue.removed) return;
      if (!force && (queue.loadPhase === "loading" || queue.loadPhase === "ready")) return;
      if (force && queue.loadPhase === "loading") return;

      const seq = ++queue.loadSeq;
      queue.loadPhase = "loading";
      setTabLoadState(tabId, { status: "loading" });

      void getReviewDraft(tabId)
        .then((raw) => {
          if (queue.removed || queue.loadSeq !== seq) return;
          if (raw === undefined) {
            queue.loadPhase = "ready";
            recoverableRef.current = { ...recoverableRef.current, [tabId]: undefined };
            setRecoverableDrafts(recoverableRef.current);
            setTabLoadState(tabId, { status: "ready" });
            return;
          }
          if (raw.id !== tabId) {
            throw new Error("O rascunho retornado pertence a outra aba.");
          }
          const recovered = recoverReviewDraft(raw);
          // Não ressuscita snapshot se a aba já assumiu revisão ou descartou enquanto carregava.
          if (reviewsRef.current[tabId] !== undefined || queue.latestSeq > 0) {
            queue.loadPhase = "ready";
            setTabLoadState(tabId, { status: "ready" });
            return;
          }
          queue.loadPhase = "ready";
          recoverableRef.current = { ...recoverableRef.current, [tabId]: recovered };
          setRecoverableDrafts(recoverableRef.current);
          setTabLoadState(tabId, { status: "ready" });
        })
        .catch((error: unknown) => {
          if (queue.removed || queue.loadSeq !== seq) return;
          queue.loadPhase = "error";
          setTabLoadState(tabId, {
            status: "error",
            message: errorMessage(error, "Não consegui carregar o rascunho salvo desta aba."),
          });
        });
    },
    [getQueue, setTabLoadState],
  );

  const ensureTabLoaded = useCallback(
    (tabId: string) => {
      loadTabDraft(tabId, false);
    },
    [loadTabDraft],
  );

  const retryLoadDraft = useCallback(
    (tabId: string) => {
      loadTabDraft(tabId, true);
    },
    [loadTabDraft],
  );

  const changeReview = useCallback(
    (tabId: string, updater: (current: ReviewState | undefined) => ReviewState | undefined) => {
      const queue = getQueue(tabId);
      if (queue.removed) return;

      const previous = reviewsRef.current[tabId];
      const next = updater(previous);
      if (next === previous) return;

      reviewsRef.current = { ...reviewsRef.current, [tabId]: next };
      setReviews(reviewsRef.current);

      if (next !== undefined) {
        if (recoverableRef.current[tabId] !== undefined) {
          recoverableRef.current = { ...recoverableRef.current, [tabId]: undefined };
          setRecoverableDrafts(recoverableRef.current);
        }
        const immediately = previous?.plan !== next.plan || previous.pendingDeliveries !== next.pendingDeliveries;
        enqueueSave(tabId, next, immediately);
      }
    },
    [enqueueSave, getQueue],
  );

  const resumeDraft = useCallback(
    (tabId: string): boolean => {
      const queue = getQueue(tabId);
      if (queue.removed) return false;
      const draft = recoverableRef.current[tabId];
      if (!draft) return false;

      recoverableRef.current = { ...recoverableRef.current, [tabId]: undefined };
      setRecoverableDrafts(recoverableRef.current);

      reviewsRef.current = { ...reviewsRef.current, [tabId]: draft.review };
      setReviews(reviewsRef.current);
      setTabSyncStatus(tabId, DEFAULT_SYNC_STATUS);
      return true;
    },
    [getQueue, setTabSyncStatus],
  );

  const discardDraft = useCallback(
    (tabId: string): boolean => {
      const queue = getQueue(tabId);
      const draft = recoverableRef.current[tabId];
      if (queue.removed || !draft || draft.review.pendingDeliveries.length > 0) return false;

      // Invalida qualquer leitura atrasada e limpa os snapshots antes de enfileirar a exclusão.
      queue.loadSeq++;
      queue.loadPhase = "ready";
      setTabLoadState(tabId, { status: "ready" });

      recoverableRef.current = { ...recoverableRef.current, [tabId]: undefined };
      setRecoverableDrafts(recoverableRef.current);

      const seq = ++queue.latestSeq;
      clearSaveTimer(queue);
      queue.next = { kind: "delete", seq };
      queue.failed = null;
      setTabSyncStatus(tabId, { state: "deleting" });
      pumpQueue(tabId);
      return true;
    },
    [getQueue, pumpQueue, setTabLoadState, setTabSyncStatus],
  );

  const retrySync = useCallback(
    (tabId: string) => {
      const queue = getQueue(tabId);
      if (queue.removed || queue.running !== null || queue.failed === null) return;

      const failed = queue.failed;
      queue.failed = null;
      const seq = ++queue.latestSeq;

      if (failed.kind === "save") {
        const latestReview = reviewsRef.current[tabId] ?? failed.draft.review;
        queue.next = {
          kind: "save",
          draft: { id: tabId, version: 1, updatedAt: nowIso(), review: latestReview },
          seq,
        };
        setTabSyncStatus(tabId, { state: "saving" });
      } else {
        queue.next = { kind: "delete", seq };
        setTabSyncStatus(tabId, { state: "deleting" });
      }
      pumpQueue(tabId);
    },
    [getQueue, pumpQueue, setTabSyncStatus],
  );

  const prepareTabRemoval = useCallback(
    async (tabId: string) => {
      const queue = getQueue(tabId);
      clearSaveTimer(queue);
      pumpQueue(tabId);
      while (queue.runningPromise) await queue.runningPromise;
    },
    [getQueue, pumpQueue],
  );

  const finalizeTabRemoval = useCallback(
    (tabId: string) => {
      const queue = getQueue(tabId);
      queue.removed = true;
      clearSaveTimer(queue);
      queue.loadSeq++;
      queue.latestSeq++;
      queue.next = null;
      queue.failed = null;

      if (reviewsRef.current[tabId] !== undefined) {
        const nextReviews = { ...reviewsRef.current };
        delete nextReviews[tabId];
        reviewsRef.current = nextReviews;
        setReviews(nextReviews);
      }
      if (recoverableRef.current[tabId] !== undefined) {
        const nextRecoverable = { ...recoverableRef.current };
        delete nextRecoverable[tabId];
        recoverableRef.current = nextRecoverable;
        setRecoverableDrafts(nextRecoverable);
      }
      setLoadStates((current) => {
        if (!(tabId in current)) return current;
        const copy = { ...current };
        delete copy[tabId];
        return copy;
      });
      setSyncStatuses((current) => {
        if (!(tabId in current)) return current;
        const copy = { ...current };
        delete copy[tabId];
        return copy;
      });
    },
    [getQueue],
  );

  const getTabSnapshot = useCallback(
    (tabId: string): TabDraftSnapshot => {
      const review = reviews[tabId];
      const recoverableDraft = recoverableDrafts[tabId];
      const loadState = loadStates[tabId] ?? DEFAULT_LOAD_STATE;
      const syncStatus = syncStatuses[tabId] ?? DEFAULT_SYNC_STATUS;
      const hasPendingHistory =
        (review?.pendingDeliveries.length ?? 0) > 0 || (recoverableDraft?.review.pendingDeliveries.length ?? 0) > 0;
      const generationBlocked =
        loadState.status !== "ready" ||
        recoverableDraft !== undefined ||
        syncStatus.state === "deleting" ||
        (syncStatus.state === "error" && syncStatus.operation === "delete");

      const hasUnsentReview =
        review?.items.some((item) => item.included && (item.status === "pending" || item.status === "failed")) ?? false;

      return {
        review,
        recoverableDraft,
        loadState,
        syncStatus,
        hasPendingHistory,
        generationBlocked,
        hasUnsentReview,
      };
    },
    [loadStates, recoverableDrafts, reviews, syncStatuses],
  );

  const hasTabActivity = useCallback(
    (tabId: string): boolean => Boolean(reviews[tabId] || recoverableDrafts[tabId]),
    [recoverableDrafts, reviews],
  );

  return {
    getTabSnapshot,
    hasTabActivity,
    ensureTabLoaded,
    retryLoadDraft,
    changeReview,
    resumeDraft,
    discardDraft,
    retrySync,
    prepareTabRemoval,
    finalizeTabRemoval,
  };
}
