import { describe, expect, it } from 'vitest';
import { formatSyncTime } from '../src/pixel/einkRenderer';

describe('formatSyncTime', () => {
  it('converts the UTC timestamp to local time, zero-padded', () => {
    // 用當地時間建構，任何時區的機器都應得到同一個結果
    expect(formatSyncTime(new Date(2026, 11, 17, 16, 5).toISOString())).toBe('12-17 16:05');
    expect(formatSyncTime(new Date(2026, 0, 1, 0, 0).toISOString())).toBe('01-01 00:00');
  });
});
