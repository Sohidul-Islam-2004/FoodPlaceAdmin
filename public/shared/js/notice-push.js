// ফোনে পুশ নোটিফিকেশন চালু/বন্ধ করার সাহায্যকারী (কর্মীর পোর্টালে ব্যবহার হয়)
(function () {
  const API = '/manager/api';

  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  const toBytes = base64Url => {
    const padded = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
  };
  const toBase64Url = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const headers = token => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + token });

  async function registration() {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' }); // আগে থেকে থাকলে কিছুই বদলায় না
    return navigator.serviceWorker.ready;
  }

  async function currentSub() {
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg ? reg.pushManager.getSubscription() : null;
  }

  // 'unsupported' | 'denied' | 'off' | 'on'
  async function state() {
    if (!supported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    if (Notification.permission !== 'granted') return 'off';
    return (await currentSub()) ? 'on' : 'off';
  }

  async function subscribe(token, askPermission) {
    if (!supported()) return 'unsupported';
    const info = await FoodPlaceAPI.request(API + '/push/key');
    if (!info.enabled || !info.publicKey) throw new Error('সার্ভারে নোটিফিকেশন এখনো চালু করা হয়নি');

    if (askPermission && Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return state();

    const reg = await registration();
    let sub = await reg.pushManager.getSubscription();
    // সার্ভারের কী বদলে গেলে পুরনো সাবস্ক্রিপশন আর কাজ করে না, তাই নতুন করে নিতে হয়
    if (sub && sub.options && sub.options.applicationServerKey
      && toBase64Url(sub.options.applicationServerKey) !== info.publicKey) {
      await sub.unsubscribe();
      sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(info.publicKey) });

    await FoodPlaceAPI.request(API + '/portal/push/subscribe', {
      method: 'POST', headers: headers(token), body: JSON.stringify({ subscription: sub.toJSON() })
    });
    return 'on';
  }

  // বোতামে চাপ দিলে: অনুমতি চায় ও চালু করে
  const enable = token => subscribe(token, true);

  // পেজ খোলার সময় চুপচাপ: অনুমতি আগেই দেওয়া থাকলে ফোনটি বর্তমান কর্মীর নামে যুক্ত রাখে
  async function refresh(token) {
    if (!supported() || Notification.permission !== 'granted') return state();
    try { return await subscribe(token, false); } catch (_) { return state(); }
  }

  async function disable(token) {
    const sub = await currentSub();
    if (sub) {
      await FoodPlaceAPI.request(API + '/portal/push/unsubscribe', {
        method: 'POST', headers: headers(token), body: JSON.stringify({ endpoint: sub.endpoint })
      }).catch(() => {});
      await sub.unsubscribe();
    }
    return state();
  }

  // লগআউটের সময়: ফোন থেকে সাবস্ক্রিপশন না মুছে শুধু এই কর্মীর সাথে সংযোগ কেটে দেয়
  async function unlink(token) {
    try {
      const sub = await currentSub();
      if (!sub) return;
      fetch(API + '/portal/push/unsubscribe', {
        method: 'POST', headers: headers(token), body: JSON.stringify({ endpoint: sub.endpoint }), keepalive: true
      }).catch(() => {});
    } catch (_) { }
  }

  window.FoodPlacePush = Object.freeze({ supported, state, enable, refresh, disable, unlink });
})();
