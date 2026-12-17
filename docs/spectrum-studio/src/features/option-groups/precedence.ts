// Copyright 2026 Adobe. All rights reserved.
// Shared precedence for option differences (component-model D2, D4): highest
// priority first, then the most conditions, then the later entry. Components
// and Structures both pick winners here so they resolve overlaps the same way.

export interface Contender<T> {
  id: string;
  value: T;
  priority: number;
  /** Number of conditions the difference checks. */
  rank: number;
  /** Authored order; later entries win ties. */
  order: number;
}

export interface Precedence<T> {
  winner: Contender<T>;
  /** Losing contenders, best first. */
  overridden: Contender<T>[];
  /** An equally ranked contender disagreed with the winner. */
  tie?: Contender<T>;
}

export function pickWinner<T>(contenders: Contender<T>[]): Precedence<T> {
  const sorted = [...contenders].sort(
    (a, b) => b.priority - a.priority || b.rank - a.rank || b.order - a.order,
  );
  const [winner, runnerUp] = sorted;
  const tie =
    runnerUp &&
    runnerUp.priority === winner.priority &&
    runnerUp.rank === winner.rank &&
    JSON.stringify(runnerUp.value) !== JSON.stringify(winner.value)
      ? runnerUp
      : undefined;
  return { winner, overridden: sorted.slice(1), ...(tie && { tie }) };
}
