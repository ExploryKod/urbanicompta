/**
 * The game's conversation on the desktop, shaped like the WebSocket it replaces (remoteSimulation.js): each message is a request to the
 * application's window, which hands it to the Rust program beside it (desktop/localGame.mjs). No network, no port.
 */
export function openLocalConnection() {
  let closed = false;
  const connection = {
    onopen: null,
    onmessage: null,
    onclose: null,
    send(text) {
      fetch('/urbanicompta-api/game', { method: 'POST', body: text })
        .then(async (response) => {
          const reply = await response.text();
          if (!response.ok) throw new Error(reply || `status ${response.status}`);
          if (!closed) connection.onmessage({ data: reply });
        })
        .catch((error) => {
          console.error('[desktop] the days are not computed:', error);
          if (!closed) connection.onclose();
        });
    },
    close() {
      closed = true;
    },
  };
  queueMicrotask(() => connection.onopen());
  return connection;
}
