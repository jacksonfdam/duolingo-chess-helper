importScripts('engine.js');
self.onmessage = (e) => {
  const { id, fen, opts } = e.data;
  try {
    self.postMessage({ id, result: self.ChessEngine.analyse(fen, opts) });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
