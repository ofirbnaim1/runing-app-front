export type AsyncAction<TArgs extends unknown[], TResult> = (...args: TArgs) => Promise<TResult>;

export function createAsyncActionGate() {
  let running = false;

  return {
    get isRunning() {
      return running;
    },

    async run<TArgs extends unknown[], TResult>(
      action: AsyncAction<TArgs, TResult>,
      ...args: TArgs
    ): Promise<TResult | undefined> {
      if (running) return undefined;

      running = true;
      try {
        return await action(...args);
      } finally {
        running = false;
      }
    },
  };
}
