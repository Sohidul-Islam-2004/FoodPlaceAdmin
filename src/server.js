require('dotenv').config();

// JWT_SECRET না থাকলে যে কেউ লগইন টোকেন বানাতে পারে (কোডের ভেতরের ডিফল্ট জানা)
if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET সেট করা নেই — সার্ভার চালু হলো না।');
  process.exit(1);
}

const mongoose = require('mongoose');
const { connectDb } = require('./config/db');
const { logStorage } = require('./utils/storage');
const app = require('./app');

const port = process.env.PORT || 3000;
const checkStorage = () => logStorage().catch(error => console.warn('storage দেখা যায়নি:', error.message));

// ডাটাবেস সংযোগের আগে API অনুরোধ app.js-এ 503 পায়
const server = app.listen(port, () => {
  console.log(`Food Place server running on http://localhost:${port}`);
  connectDb().then(checkStorage);
});
server.requestTimeout = 60 * 1000;
setInterval(checkStorage, 24 * 60 * 60 * 1000).unref();

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  app.locals.closing = true;
  console.log(`${signal}: চলমান অনুরোধ শেষ করে বন্ধ হচ্ছে`);
  setTimeout(() => process.exit(1), 25 * 1000).unref(); // Render ৩০ সেকেন্ড পর জোর করে বন্ধ করে
  server.close(async () => {
    await mongoose.disconnect().catch(error => console.error(error.message));
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
