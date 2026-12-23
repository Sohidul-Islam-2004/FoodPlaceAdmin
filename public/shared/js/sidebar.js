// ম্যানেজার ও স্টাফ পোর্টালের সাইডবার খোলা/বন্ধ। ক্যাশিয়ারের সাথে একই সেটিং (fpSideOff)।
// স্টাফ পোর্টাল (#portal): Spotify-র মতো, বন্ধ করলে শুধু আইকনের সরু সাইডবার থাকে
(function () {
  'use strict';
  var top = document.querySelector('#portal .po-top');
  if (!top) return;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fp-po-btn';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>';
  top.insertBefore(btn, top.firstChild);

  function apply(off) {
    document.body.classList.toggle('side-off', off);
    btn.title = off ? 'সাইডবার খুলুন' : 'সাইডবার ছোট করুন';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', String(!off));
  }
  var saved = false;
  try { saved = localStorage.getItem('fpSideOff') === '1'; } catch (_) { }
  apply(saved);
  btn.addEventListener('click', function () {
    var off = !document.body.classList.contains('side-off');
    (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition.bind(document) : function (f) { f(); })(function () { apply(off); });
    try { localStorage.setItem('fpSideOff', off ? '1' : '0'); } catch (_) { }
  });
  // ট্যাবগুলো পরে যোগ হয়, তাই মাউস আনার সময় নাম বসানো হয়
  document.getElementById('portal').addEventListener('mouseover', function (e) {
    var b = e.target.closest('.po-nav button, .po-top-actions button');
    if (!b) return;
    if (document.body.classList.contains('side-off')) b.title = b.textContent.trim();
    else b.removeAttribute('title');
  });
})();

(function () {
  'use strict';
  var side = document.querySelector('#app > aside');
  if (!side) return;

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fp-side-btn';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>';
  side.insertBefore(btn, side.firstChild);

  function apply(off) {
    document.body.classList.toggle('side-off', off);
    btn.title = off ? 'সাইডবার খুলুন' : 'সাইডবার ছোট করুন';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', String(!off));
    // বন্ধ অবস্থায় আইকনের উপর মাউস রাখলে নাম দেখা যাবে
    side.querySelectorAll('nav button, .out-btn').forEach(function (b) {
      var label = b.querySelector('.lg') || b.querySelector('span');
      var text = (label ? label.textContent : b.textContent).trim();
      if (off && text) b.title = text; else b.removeAttribute('title');
    });
  }

  var saved = false;
  try { saved = localStorage.getItem('fpSideOff') === '1'; } catch (_) { }
  apply(saved);

  btn.addEventListener('click', function () {
    var off = !document.body.classList.contains('side-off');
    (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition.bind(document) : function (f) { f(); })(function () { apply(off); });
    try { localStorage.setItem('fpSideOff', off ? '1' : '0'); } catch (_) { }
  });
})();
