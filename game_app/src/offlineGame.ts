import { builtInId, getBuiltInHtml } from './builtInGame';

export const GAME_URL = 'https://choudharyashutosh.github.io/ghost_run/';

/** Messages these scripts send to the app, next to the game's own. */
export const USE_BUILT_IN = 'offline:useBuiltIn';
export const UPDATE_SAVED = 'offline:updateSaved';

/**
 * Runs inside the WebView, next to the game. Downloads are kept in the
 * WebView's IndexedDB. A few seconds after the page opens, and whenever
 * window.__syncGame() is called, it saves the hosted game if that changed.
 */
export const syncScript = `(function () {
  if (window.__syncGame) return;
  var url = ${JSON.stringify(GAME_URL)};
  var builtInId = ${JSON.stringify(builtInId)};

  function post(type) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: type }));
  }

  // Runs work(store) in one transaction and resolves with its request's result.
  function withStore(mode, work) {
    return new Promise(function (resolve, reject) {
      var opening = indexedDB.open('qila-offline', 1);
      opening.onupgradeneeded = function () {
        opening.result.createObjectStore('game');
      };
      opening.onerror = function () { reject(opening.error); };
      opening.onsuccess = function () {
        var db = opening.result;
        var tx = db.transaction('game', mode);
        var request = work(tx.objectStore('game'));
        tx.oncomplete = function () { db.close(); resolve(request.result); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function savedVersion() {
    return withStore('readonly', function (store) {
      return store.get('info');
    }).then(function (info) {
      // Another built-in game means the app was updated after this download.
      return info && info.builtInId === builtInId ? info.version : null;
    });
  }

  function fetchHosted(method, timeout) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeout);
    return fetch(url, {
      method: method,
      cache: 'no-store',
      signal: controller.signal
    }).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.text().then(function (html) {
        return { html: html, version: response.headers.get('last-modified') };
      });
    }).finally(function () { clearTimeout(timer); });
  }

  function sync() {
    return Promise.all([fetchHosted('HEAD', 15000), savedVersion()])
      .then(function (found) {
        if (!found[0].version || found[0].version === found[1]) return;
        return fetchHosted('GET', 300000).then(function (page) {
          // Never keep a download that was cut off part way.
          if (!/<\\/html>\\s*$/i.test(page.html)) return;
          // page.version, not the one checked: the CDN can still serve an
          // older page, and the next sync must then try again.
          return withStore('readwrite', function (store) {
            store.put(page.html, 'html');
            return store.put(
              { version: page.version, builtInId: builtInId }, 'info');
          }).then(function () { post('${UPDATE_SAVED}'); });
        });
      });
  }

  var running = null;
  window.__syncGame = function () {
    if (!running) {
      running = sync()
        .catch(function () { /* Offline: keep the current game. */ })
        .then(function () { running = null; });
    }
    return running;
  };

  window.__openSavedGame = function () {
    var settled = false;
    function useBuiltIn() {
      if (settled) return;
      settled = true;
      post('${USE_BUILT_IN}');
    }
    setTimeout(useBuiltIn, 5000);
    savedVersion().then(function (version) {
      return version && withStore('readonly', function (store) {
        return store.get('html');
      });
    }).then(function (html) {
      if (!html) return useBuiltIn();
      if (settled) return;
      settled = true;
      document.open();
      document.write(html);
      document.close();
    }).catch(useBuiltIn);
  };

  setTimeout(window.__syncGame, 5000);
})();
true;`;

/** Opens the downloaded game, or asks the app for the built-in one. */
export const savedGameSource = {
  baseUrl: GAME_URL,
  html: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<style>html{background:#06070f}</style>
</head>
<body><script>${syncScript}
window.__openSavedGame();</script></body>
</html>`,
};

let builtInSource: { baseUrl: string; html: string } | undefined;

/** Built on first use, as most launches open the downloaded game instead. */
export function getBuiltInSource() {
  builtInSource ??= { baseUrl: GAME_URL, html: getBuiltInHtml() };
  return builtInSource;
}
