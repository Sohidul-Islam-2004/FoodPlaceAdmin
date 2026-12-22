// ম্যানেজার ও স্টাফ পোর্টালের সাইডবার খোলা/বন্ধ। ক্যাশিয়ারের সাথে একই সেটিং (fpSideOff)।
(function () {
  'use strict';
  var side = document.querySelector('#app > aside');
  if (!side) return;

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fp-side-btn';
  btn.title = 'সাইডবার খুলুন/বন্ধ করুন';
  btn.setAttribute('aria-label', btn.title);
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  side.insertBefore(btn, side.firstChild);

  function apply(off) {
    document.body.classList.toggle('side-off', off);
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
    apply(off);
    try { localStorage.setItem('fpSideOff', off ? '1' : '0'); } catch (_) { }
  });
})();
