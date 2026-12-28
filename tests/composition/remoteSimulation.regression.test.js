import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { DayGivenUp, createRemoteSimulation } from '../../src/composition/remoteSimulation.js';

/** A server whose first connection dies when the day is asked. */
function fakeServer() {
  const received = [];
  let connections = 0;
  class FakeSocket {
    constructor() {
      this.number = (connections += 1);
      queueMicrotask(() => this.onopen());
    }

    send(text) {
      const { type } = JSON.parse(text);
      received.push(`${this.number}:${type}`);
      if (type === 'advance' && this.number === 1) return queueMicrotask(() => this.onclose());
      const reply = { resume: { type: 'ready', version: 1, limits: { messageBytes: 1024 } },open: { type: 'snapshot', turn: 4 }, advance: { type: 'diff', turn: 5 } }[type];
      return queueMicrotask(() => this.onmessage({ data: JSON.stringify(reply) }));
    }

    close() {}
  }
  return { FakeSocket, received };
}

describe('the days computed by the server', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('reconnects after a lost connection, sends the game again and writes the day once', async () => {
    jest.useFakeTimers({ doNotFake: ['performance', 'queueMicrotask'] });
    const { FakeSocket, received } = fakeServer();
    const applyDay = jest.fn();
    const onLost = jest.fn();
    const remote = createRemoteSimulation({
      openConnection: () => new FakeSocket(),
      session: { load: () => ({ pseudo: 'demo' }) },
      readGame: async () => ({ hamletId: 'h' }),
      watch: { changed: () => false, reset: () => {}, applying: (work) => work() },
      applyDay,
      onLost,
      onSize: () => {},
    });

    const played = remote.advance({ turn: 5, hamletId: 'h', opensMonth: false });
    await jest.runAllTimersAsync();

    expect((await played).day.turn).toBe(5);
    expect(received).toEqual(['1:resume', '1:open', '1:advance', '2:resume', '2:open', '2:advance']);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(applyDay).toHaveBeenCalledTimes(1);
  });

  // Leaving a game waits for its day to end, before the database is deleted: a day that waits for a silent server would never let the player go.
  it('lets the player leave while the server is waited for, finishes a day being written, and can be joined again', async () => {
    let answers = false;
    let finishWriting;
    let isWriting;
    const writing = new Promise((resolve) => { isWriting = resolve; });
    const openConnection = () => {
      const socket = {
        send(text) {
          const { type } = JSON.parse(text);
          if (type === 'advance' && !answers) return;
          const reply = { resume: { type: 'ready', version: 1, limits: { messageBytes: null } }, open: { type: 'snapshot', turn: 4 }, advance: { type: 'diff', turn: 5 } }[type];
          queueMicrotask(() => socket.onmessage({ data: JSON.stringify(reply) }));
        },
        close() {},
      };
      queueMicrotask(() => socket.onopen());
      return socket;
    };
    const remote = createRemoteSimulation({
      openConnection,
      session: { load: () => ({ pseudo: 'demo' }) },
      readGame: async () => ({ hamletId: 'h' }),
      watch: { changed: () => false, reset: () => {}, applying: (work) => work() },
      applyDay: () => new Promise((resolve) => {
        finishWriting = resolve;
        isWriting();
      }),
      onLost: () => { throw new Error('leaving is no lost connection'); },
      onSize: () => {},
    });
    const day = { turn: 5, hamletId: 'h', opensMonth: false };

    await remote.join(4);
    const silent = remote.advance(day);
    remote.giveUp();
    await expect(silent).rejects.toThrow(DayGivenUp);
    await expect(remote.advance(day)).rejects.toThrow(DayGivenUp);

    answers = true;
    await remote.join(4);
    const played = remote.advance(day);
    await writing;
    remote.giveUp();
    finishWriting();
    expect((await played).day.turn).toBe(5);
  });
});
