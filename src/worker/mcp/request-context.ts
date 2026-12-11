import { AsyncLocalStorage } from 'node:async_hooks';
import type { AuditNoticeCaller } from '../audit/notice';

const storage = new AsyncLocalStorage<Request>();
const callerStorage = new AsyncLocalStorage<AuditNoticeCaller>();

export function runWithMcpRequest<T>(request: Request, fn: () => T | Promise<T>): T | Promise<T> {
  return storage.run(request, fn);
}

export function getMcpRequest(): Request | undefined {
  return storage.getStore();
}

/** Enter what the dispatch knows about the caller, which an audit tool's operator email names. */
export function runWithMcpCaller<T>(caller: AuditNoticeCaller, fn: () => T | Promise<T>): T | Promise<T> {
  return callerStorage.run(caller, fn);
}

export function getMcpCaller(): AuditNoticeCaller | undefined {
  return callerStorage.getStore();
}
