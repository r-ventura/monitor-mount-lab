/** Bounded immutable document history. A continuous edit occupies one undo step. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  grouping: boolean;
  groupSaved: boolean;
}
export type HistoryAction<T> =
  | { type: 'set'; value: T | ((previous: T) => T) }
  | { type: 'begin' | 'end' | 'undo' | 'redo' };
export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], grouping: false, groupSaved: false };
}
export function historyReducer<T>(state: History<T>, action: HistoryAction<T>): History<T> {
  switch (action.type) {
    case 'begin': return { ...state, grouping: true, groupSaved: false };
    case 'end': return { ...state, grouping: false, groupSaved: false };
    case 'undo': {
      if (!state.past.length) return state;
      return { ...createHistory(state.past[state.past.length - 1]),
        past: state.past.slice(0, -1), future: [state.present, ...state.future] };
    }
    case 'redo': {
      if (!state.future.length) return state;
      return { ...createHistory(state.future[0]),
        past: [...state.past, state.present], future: state.future.slice(1) };
    }
    case 'set': {
      const next = typeof action.value === 'function'
        ? (action.value as (previous: T) => T)(state.present) : action.value;
      // Editor documents are small JSON values. Ignore identical edits without losing redo.
      if (next === state.present || JSON.stringify(next) === JSON.stringify(state.present)) return state;
      const past = state.grouping && state.groupSaved ? state.past : [...state.past.slice(-99), state.present];
      return { ...state, past, present: next, future: [], groupSaved: state.grouping };
    }
  }
}
