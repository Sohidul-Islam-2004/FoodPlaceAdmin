/* ফুড প্লেস — smooth-feel helpers shared by every screen.
   1) a thin top progress bar whenever the app is waiting on the server
      (shows only if a request takes longer than ~150ms, so quick taps stay clean)
   2) FPSmooth.skeleton(kind) — placeholder HTML to show while a section loads */
(function () {
  var bar, pending = 0, showTimer = 0, hideTimer = 0, shown = false;

  function ensureBar() {
    if (bar || !document.body) return bar;
    bar = document.createElement('div');
    bar.className = 'fp-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = '<i></i>';
    document.body.appendChild(bar);
    return bar;
  }

  function start() {
    pending++;
    clearTimeout(hideTimer);
    if (shown || showTimer) return;
    showTimer = setTimeout(function () {
      showTimer = 0;
      if (!pending || !ensureBar()) return;
      shown = true;
      bar.classList.remove('done');
      bar.classList.add('on');
    }, 150);
  }

  function end() {
    pending = Math.max(0, pending - 1);
    if (pending) return;
    clearTimeout(showTimer);
    showTimer = 0;
    if (!shown || !bar) return;
    bar.classList.add('done');
    hideTimer = setTimeout(function () {
      bar.classList.remove('on', 'done');
      shown = false;
    }, 260);
  }

  if (window.fetch) {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function () {
      start();
      var promise;
      try { promise = nativeFetch.apply(null, arguments); }
      catch (error) { end(); throw error; }
      return promise.then(function (r) { end(); return r; }, function (e) { end(); throw e; });
    };
  }

  function skeleton(kind) {
    var n = kind === 'rows' ? 6 : 8, html = '';
    for (var i = 0; i < n; i++) {
      html += kind === 'rows'
        ? '<div class="fp-skel fp-skel-row"><b></b><span></span><em></em></div>'
        : '<div class="fp-skel fp-skel-card"><b></b><span></span><em></em></div>';
    }
    return html;
  }

  window.FPSmooth = { skeleton: skeleton };
})();
