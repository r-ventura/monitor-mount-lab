import { describe, expect, it } from 'vitest';
import { createHistory, historyReducer } from '../src/core/history';
import { makeDefaultProject } from '../src/core/presets';

describe('document undo/redo', () => {
  it('groups a whole drag into one step and restores its final value on redo', () => {
    let h = createHistory({ value: 0 });
    h = historyReducer(h, { type: 'begin' });
    h = historyReducer(h, { type: 'set', value: { value: 1 } });
    h = historyReducer(h, { type: 'set', value: { value: 2 } });
    h = historyReducer(h, { type: 'set', value: { value: 3 } });
    h = historyReducer(h, { type: 'end' });
    expect(h.past).toHaveLength(1);
    expect(h.present.value).toBe(3);

    h = historyReducer(h, { type: 'undo' });
    expect(h.present.value).toBe(0);

    h = historyReducer(h, { type: 'redo' });
    expect(h.present.value).toBe(3);
  });

  it('drops the redo branch only on a real new edit', () => {
    let h = historyReducer(createHistory({ value: 1 }), { type: 'set', value: { value: 2 } });
    h = historyReducer(h, { type: 'undo' });
    expect(h.future).toHaveLength(1);

    h = historyReducer(h, { type: 'set', value: { value: 1 } });
    expect(h.future).toHaveLength(1);

    h = historyReducer(h, { type: 'set', value: { value: 5 } });
    expect(h.future).toHaveLength(0);
    expect(h.present.value).toBe(5);
  });

  it('restores all layouts and specs on import/reset without mutating saved snapshots', () => {
    const original = makeDefaultProject();
    let h = historyReducer(createHistory(original), {
      type: 'set',
      value: prev => ({ ...prev, name: 'Modified Setup', room: { ...prev.room, deskWidth: 200 } }),
    });
    expect(h.present.room.deskWidth).toBe(200);

    h = historyReducer(h, { type: 'undo' });
    expect(h.present.room.deskWidth).toBe(original.room.deskWidth);
    expect(h.present.name).toBe(original.name);
  });

  it('bounds memory and handles empty history safely', () => {
    let h = createHistory(0);
    for (let i = 1; i <= 150; i++) {
      h = historyReducer(h, { type: 'set', value: i });
    }
    expect(h.past.length).toBeLessThanOrEqual(100);
    expect(historyReducer(createHistory(0), { type: 'undo' }).present).toBe(0);
    expect(historyReducer(createHistory(0), { type: 'redo' }).present).toBe(0);
  });
});
