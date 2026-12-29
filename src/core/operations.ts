import type { Progress } from './model';
export interface OperationOptions { signal?: { throwIfAborted(): void }; progress?: (progress: Progress) => void }
export function operationProgress(options: OperationOptions,phase:string,done:number,total:number): void {
  options.signal?.throwIfAborted();options.progress?.({phase,done,total});options.signal?.throwIfAborted();
}
/** Shared memory lets the main process cancel even while a worker is doing synchronous work. */
export function sharedOperationSignal(buffer: SharedArrayBuffer): NonNullable<OperationOptions['signal']> {
  const flag=new Int32Array(buffer);
  return {throwIfAborted(){if(Atomics.load(flag,0)){const error=new Error('Operacja anulowana.');error.name='AbortError';throw error;}}};
}
