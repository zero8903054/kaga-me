import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectWs } from '../src/api';

class FakeSocket extends EventTarget {
  static all: FakeSocket[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.all.push(this);
  }
  emit(type: string, data?: string) {
    this.dispatchEvent(data === undefined ? new Event(type) : new MessageEvent(type, { data }));
  }
  close() {
    this.emit('close');
  }
}

const latest = () => FakeSocket.all[FakeSocket.all.length - 1];

describe('connectWs', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('location', { protocol: 'https:', host: 'kaga.test' });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('forwards events, ignores malformed ones, and does not resync on the first connection', () => {
    const onEvent = vi.fn();
    const onReconnect = vi.fn();
    connectWs({ onEvent, onReconnect });
    expect(latest().url).toBe('wss://kaga.test/ws');
    latest().emit('open');
    latest().emit('message', 'not json');
    latest().emit('message', '{"type":"room:updated"}');
    expect(onEvent).toHaveBeenCalledExactlyOnceWith({ type: 'room:updated' });
    expect(onReconnect).not.toHaveBeenCalled();
  });

  it('uses ws:// on plain http pages such as the on-site kiosk', () => {
    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:5173' });
    connectWs({ onEvent: vi.fn(), onReconnect: vi.fn() });
    expect(latest().url).toBe('ws://localhost:5173/ws');
  });

  it('backs off 1s, 2s, 4s … up to 30s, then resyncs and resets once connected', () => {
    const onReconnect = vi.fn();
    connectWs({ onEvent: vi.fn(), onReconnect });
    latest().emit('open');

    for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      const before = FakeSocket.all.length;
      latest().emit('close');
      vi.advanceTimersByTime(delay - 1);
      expect(FakeSocket.all.length).toBe(before);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all.length).toBe(before + 1);
    }
    expect(onReconnect).not.toHaveBeenCalled();
    latest().emit('open');
    expect(onReconnect).toHaveBeenCalledTimes(1);

    const before = FakeSocket.all.length;
    latest().emit('close');
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all.length).toBe(before + 1);
  });

  it('stops reconnecting after being closed by the caller', () => {
    const stop = connectWs({ onEvent: vi.fn(), onReconnect: vi.fn() });
    latest().emit('open');
    stop();
    vi.advanceTimersByTime(120000);
    expect(FakeSocket.all.length).toBe(1);

    const stopWhileWaiting = connectWs({ onEvent: vi.fn(), onReconnect: vi.fn() });
    latest().emit('close');
    stopWhileWaiting();
    vi.advanceTimersByTime(120000);
    expect(FakeSocket.all.length).toBe(2);
  });
});
