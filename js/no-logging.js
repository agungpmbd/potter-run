// MediaPipe reports how it is used to odml.pa.googleapis.com once a minute. server.js forbids that
// with a header, but a plain web host such as GitHub Pages cannot send one. So the worker itself
// only talks to the place the game was loaded from. Import this before MediaPipe.
const allowed = (url) => { const u = new URL(url, self.location.href); return u.origin === self.location.origin || u.protocol === 'blob:' || u.protocol === 'data:'; };

const { fetch } = self;
self.fetch = (input, init) => (allowed(input instanceof Request ? input.url : input)
  ? fetch.call(self, input, init)
  : Promise.reject(new TypeError('Only the game itself may be contacted')));

const { open } = XMLHttpRequest.prototype;
XMLHttpRequest.prototype.open = function (method, url, ...rest) {
  if (!allowed(url)) throw new TypeError('Only the game itself may be contacted');
  return open.call(this, method, url, ...rest);
};
