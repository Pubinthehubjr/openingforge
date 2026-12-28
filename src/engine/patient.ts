import type { Evaluate } from '../lib/mistakes';

/** Asks the engine again if no answer comes in time, perhaps because the phone was asleep. Null once not `live`. */
export function patient(evaluate: Evaluate, live: () => boolean): Evaluate {
  return async (fen, opts) => {
    for (let tries = 1; ; tries++) {
      if (!live()) return null;
      try {
        return await evaluate(fen, opts);
      } catch (e) {
        if (!live()) return null;
        if (tries === 3) throw e;
      }
    }
  };
}
