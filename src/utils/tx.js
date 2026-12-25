// একাধিক ডকুমেন্টের লেখা একসাথে সফল/ব্যর্থ করার সাহায্যকারী।
const mongoose = require('mongoose');

// Atlas (replica set)-এ transaction চলে। transaction-এর ভেতরের সব অপারেশনে { session } দিতে হবে।
// transaction না থাকলে কিছুই লেখা হয় না: আধা-সেভ হওয়ার চেয়ে ব্যর্থ হওয়া নিরাপদ।
async function withTx(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } catch (error) {
    if (/Transaction numbers are only allowed/.test(error.message)) {
      throw Object.assign(new Error('ডাটাবেসে transaction চালু নেই (replica set দরকার), তাই কিছু সেভ হয়নি।'), { code: 'TX_UNSUPPORTED' });
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

// একই চাবির কাজ একটার পর একটা চলে (এই অ্যাপের একটিই সার্ভার instance)। এতে কোনো আর্থিক তথ্য রাখা হয় না।
const tails = new Map();
function withLock(key, work) {
  const run = (tails.get(key) || Promise.resolve()).then(work);
  const tail = run.catch(() => {});
  tails.set(key, tail);
  tail.then(() => { if (tails.get(key) === tail) tails.delete(key); });
  return run;
}

module.exports = { withTx, withLock };
