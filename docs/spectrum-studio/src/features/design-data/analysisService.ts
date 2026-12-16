// Copyright 2026 Adobe. All rights reserved.
import type { WorkExecutor } from "../derived-work/LatestRequest";
import type { TaskWorker, WorkerReply } from "../derived-work/workerTask";
import type { AnalysisInput } from "./comparison";

export type AnalysisJob = { type: "reference"; url: string; packaged: boolean };
export type AnalysisValue = { type: "reference"; result: AnalysisInput };
export interface AnalysisMessage {
  id: number;
  input: AnalysisJob;
}
export type AnalysisReply = WorkerReply<AnalysisValue> & { id: number };
type AnalysisWorker = Omit<
  TaskWorker<AnalysisMessage, AnalysisValue>,
  "onmessage"
> & {
  onmessage: ((event: MessageEvent<AnalysisReply>) => void) | null;
};

export function createAnalysisService(createWorker: () => AnalysisWorker) {
  let worker: AnalysisWorker | undefined;
  let sequence = 0;
  type Job = {
    start: () => void;
    cancel: () => void;
  };
  let active: Job | undefined;
  let pending: Job | undefined;
  const reset = () => {
    worker?.terminate();
    worker = undefined;
  };
  const execute: WorkExecutor<AnalysisJob, AnalysisValue> = (input, signal) =>
    new Promise((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (failure?: unknown, value?: AnalysisValue) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", job.cancel);
        if (active === job) {
          if (worker) {
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
          }
          active = undefined;
        }
        if (pending === job) pending = undefined;
        if (failure !== undefined) reject(failure);
        else if (value) resolve(value);
        if (!active && pending) {
          const next = pending;
          pending = undefined;
          next.start();
        }
      };
      const job: Job = {
        cancel() {
          if (settled) return;
          if (active === job) reset();
          finish(
            new DOMException("Analysis work was superseded.", "AbortError"),
          );
        },
        start() {
          if (signal.aborted) {
            job.cancel();
            return;
          }
          active = job;
          const id = ++sequence;
          try {
            worker ??= createWorker();
            const currentWorker = worker;
            const fail = (failure: unknown) => {
              if (settled || worker !== currentWorker) return;
              reset();
              finish(failure);
            };
            worker.onmessage = (event) => {
              const reply = event.data;
              if (settled || worker !== currentWorker || reply.id !== id)
                return;
              if (reply.type === "ready") {
                finish(undefined, reply.value);
              } else if (reply.type === "error") {
                fail(new Error(reply.error));
              } else {
                fail(new Error("Unexpected Analysis worker response."));
              }
            };
            worker.onerror = (event) =>
              fail(new Error(event.message || "Analysis worker failed."));
            worker.onmessageerror = () =>
              fail(new Error("Analysis worker response could not be read."));
            timer = setTimeout(
              () =>
                fail(
                  new Error(
                    "Analysis work exceeded its 45-second limit. Retry to restart the worker.",
                  ),
                ),
              45_000,
            );
            const message: AnalysisMessage = { id, input };
            worker.postMessage(message);
          } catch (failure) {
            reset();
            finish(failure);
          }
        },
      };
      if (signal.aborted) {
        job.cancel();
        return;
      }
      signal.addEventListener("abort", job.cancel, { once: true });
      if (!active) job.start();
      else {
        const previous = pending;
        pending = job;
        previous?.cancel();
      }
    });
  return {
    execute,
    dispose() {
      const queued = pending;
      pending = undefined;
      queued?.cancel();
      active?.cancel();
      reset();
    },
  };
}

export const analysisService = createAnalysisService(
  () =>
    new Worker(new URL("./analysis.worker.ts", import.meta.url), {
      type: "module",
    }),
);

let analysisUsers = 0;
export function retainAnalysisService() {
  analysisUsers++;
  return () => {
    analysisUsers--;
    queueMicrotask(() => {
      if (!analysisUsers) analysisService.dispose();
    });
  };
}

/**
 * Shares one running load between callers with the same key. A caller that
 * cancels and is immediately replaced (React's development double-mount, for
 * example) keeps the load running; it stops only when nobody is waiting.
 */
export function createSharedLoad<A, T>(
  start: (args: A, signal: AbortSignal) => Promise<T>,
) {
  let shared:
    | {
        key: string;
        controller: AbortController;
        users: number;
        result: Promise<T>;
      }
    | undefined;
  return (args: A, signal: AbortSignal): Promise<T> => {
    if (signal.aborted)
      return Promise.reject(
        new DOMException("Analysis work was superseded.", "AbortError"),
      );
    const key = JSON.stringify(args);
    if (!shared || shared.key !== key || shared.controller.signal.aborted) {
      const controller = new AbortController();
      const entry = {
        key,
        controller,
        users: 0,
        result: start(args, controller.signal),
      };
      const forget = () => {
        if (shared === entry) shared = undefined;
      };
      entry.result.then(forget, forget);
      shared = entry;
    }
    const entry = shared;
    entry.users++;
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        entry.users--;
        queueMicrotask(() => {
          if (!entry.users) entry.controller.abort();
        });
        reject(new DOMException("Analysis work was superseded.", "AbortError"));
      };
      signal.addEventListener("abort", leave, { once: true });
      entry.result.then(
        (value) => {
          signal.removeEventListener("abort", leave);
          resolve(value);
        },
        (failure: unknown) => {
          signal.removeEventListener("abort", leave);
          reject(failure);
        },
      );
    });
  };
}

const sharedReferenceLoad = createSharedLoad(
  async (
    { url, packaged }: { url: string; packaged: boolean; generation: number },
    signal,
  ) => {
    const value = await analysisService.execute(
      { type: "reference", url, packaged },
      signal,
      () => {},
    );
    if (value.type !== "reference")
      throw new Error("Unexpected Analysis reference response.");
    return value.result;
  },
);

/** `generation` changes when a fresh load is required (a manual refresh). */
export function loadAnalysisReference(
  url: string,
  packaged: boolean,
  signal: AbortSignal,
  generation = 0,
) {
  return sharedReferenceLoad({ url, packaged, generation }, signal);
}
