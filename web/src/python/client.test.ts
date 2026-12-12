import { expect, test, vi } from "vitest";
import { PythonClient } from "./client";
import type { WorkerLike, WorkerMessage, WorkerRequest } from "./protocol";

type MessageListener = (event: MessageEvent<WorkerMessage>) => void;
type ErrorListener = (event: ErrorEvent) => void;

/** Stands in for the Web Worker: records requests, and replies or crashes on demand. */
class FakeWorker implements WorkerLike {
  sent: WorkerRequest[] = [];
  private messageListeners: MessageListener[] = [];
  private errorListeners: ErrorListener[] = [];

  postMessage(message: WorkerRequest): void {
    this.sent.push(message);
  }

  addEventListener(type: "message", listener: MessageListener): void;
  addEventListener(type: "error", listener: ErrorListener): void;
  addEventListener(type: "message" | "error", listener: MessageListener | ErrorListener): void {
    if (type === "message") this.messageListeners.push(listener as MessageListener);
    else this.errorListeners.push(listener as ErrorListener);
  }

  reply(message: WorkerMessage): void {
    for (const listener of this.messageListeners) {
      listener({ data: message } as MessageEvent<WorkerMessage>);
    }
  }

  crash(message: string): void {
    for (const listener of this.errorListeners) listener({ message } as ErrorEvent);
  }

  lastId(): number {
    const last = this.sent.at(-1);
    if (!last) throw new Error("No request was sent");
    return last.id;
  }
}

const ready: WorkerMessage = { type: "status", state: "ready", detail: "" };

function setup() {
  const worker = new FakeWorker();
  const createWorker = vi.fn(() => worker);
  const client = new PythonClient(createWorker);
  client.start();
  return { worker, client, createWorker };
}

test("starts one worker and is loading until the worker is ready", () => {
  const { worker, client, createWorker } = setup();
  client.start();
  expect(createWorker).toHaveBeenCalledTimes(1);
  expect(client.snapshot.state).toBe("loading");
  worker.reply(ready);
  expect(client.snapshot.state).toBe("ready");
});

test("a call sends its name and arguments, shows 'working', and resolves with the result", async () => {
  const { worker, client } = setup();
  worker.reply(ready);
  const result = client.call<{ ok: boolean }>("sample_quartiles", { a: 1 });
  expect(worker.sent[0]).toMatchObject({
    type: "call",
    name: "sample_quartiles",
    kwargs: { a: 1 },
  });
  expect(client.snapshot.state).toBe("working");
  worker.reply({ type: "result", id: worker.lastId(), value: { ok: true } });
  await expect(result).resolves.toEqual({ ok: true });
  expect(client.snapshot.state).toBe("ready");
});

test("a failed call rejects with the worker's message", async () => {
  const { worker, client } = setup();
  worker.reply(ready);
  const result = client.call("sample_quartiles");
  worker.reply({
    type: "failure",
    id: worker.lastId(),
    message: "expression.f32 does not match manifest.json",
  });
  await expect(result).rejects.toThrow("expression.f32 does not match manifest.json");
});

test("if Python fails to load, waiting and later requests are rejected with the reason", async () => {
  const { worker, client } = setup();
  const waiting = client.call("sample_quartiles");
  worker.reply({ type: "status", state: "error", detail: "Failed to fetch" });
  await expect(waiting).rejects.toThrow("Python is unavailable: Failed to fetch");
  await expect(client.call("sample_quartiles")).rejects.toThrow(
    "Python is unavailable: Failed to fetch",
  );
  expect(client.snapshot).toEqual({ state: "error", detail: "Failed to fetch" });
});

test("a crash inside the worker makes Python unavailable", () => {
  const { worker, client } = setup();
  worker.crash("worker script failed");
  expect(client.snapshot.state).toBe("error");
  expect(client.snapshot.detail).toContain("worker script failed");
});

test("loadBundle asks once per dataset, and again after a failure", async () => {
  const { worker, client } = setup();
  worker.reply(ready);
  const loads = () => worker.sent.filter((message) => message.type === "load-bundle");
  const first = client.loadBundle("GSE10072");
  expect(client.loadBundle("GSE10072")).toBe(first);
  expect(loads()).toHaveLength(1);
  worker.reply({ type: "failure", id: worker.lastId(), message: "offline" });
  await expect(first).rejects.toThrow("offline");
  void client.loadBundle("GSE10072");
  expect(loads()).toHaveLength(2);
});

test("listeners hear each change, and the snapshot is the same object between changes", () => {
  const { worker, client } = setup();
  const listener = vi.fn();
  const unsubscribe = client.subscribe(listener);
  const before = client.snapshot;
  expect(client.snapshot).toBe(before);
  worker.reply(ready);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(client.snapshot).not.toBe(before);
  unsubscribe();
  worker.reply({ type: "status", state: "error", detail: "x" });
  expect(listener).toHaveBeenCalledTimes(1);
});
