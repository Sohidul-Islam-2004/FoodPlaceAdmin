// ব্যাকআপ ফাইল: "FPBK1" + salt(16) + iv(12) + AES-256-GCM(gzip(NDJSON)) + tag(16)
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
const readline = require('readline');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const MAGIC = Buffer.from('FPBK1');
const HEAD = MAGIC.length + 16 + 12;
const keyFrom = (passphrase, salt) => crypto.scryptSync(passphrase, salt, 32);
const passphrase = () => {
  const p = process.env.BACKUP_PASSPHRASE || '';
  if (p.length < 16) throw new Error('BACKUP_PASSPHRASE কমপক্ষে ১৬ অক্ষরের দিন');
  return p;
};

async function write(file, lines) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFrom(passphrase(), salt), iv);
  fs.writeFileSync(file, Buffer.concat([MAGIC, salt, iv]), { flag: 'wx', mode: 0o600 });
  await pipeline(Readable.from(lines), zlib.createGzip(), cipher, fs.createWriteStream(file, { flags: 'a' }));
  fs.appendFileSync(file, cipher.getAuthTag());
}

// প্রতিটি লাইনে onLine চালায়; ফাইল কাটা/বদলানো হলে বা পাসফ্রেজ ভুল হলে ত্রুটি
async function read(file, onLine) {
  const size = fs.statSync(file).size;
  if (size <= HEAD + 16) throw new Error('ব্যাকআপ ফাইল অসম্পূর্ণ');
  const fd = fs.openSync(file, 'r'), head = Buffer.alloc(HEAD), tag = Buffer.alloc(16);
  fs.readSync(fd, head, 0, HEAD, 0);
  fs.readSync(fd, tag, 0, 16, size - 16);
  fs.closeSync(fd);
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('এটি Food Place ব্যাকআপ ফাইল নয়');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFrom(passphrase(), head.subarray(5, 21)), head.subarray(21));
  decipher.setAuthTag(tag);
  await pipeline(
    fs.createReadStream(file, { start: HEAD, end: size - 17 }),
    decipher,
    zlib.createGunzip(),
    async source => { for await (const line of readline.createInterface({ input: Readable.from(source), crlfDelay: Infinity })) if (line) await onLine(line); }
  );
}

module.exports = { write, read };
