// ব্যবসার দিন বাংলাদেশ সময় রাত ৩টায় বদলায় (রাত ১২টা – ৩টার বিক্রি আগের দিনের)
const DAY_MS = 864e5;
// UTC+6 − ৩ ঘণ্টা
const bizDay = (d = new Date()) => new Date(new Date(d).getTime() + 3 * 36e5).toISOString().slice(0, 10);
const dayStart = date => new Date(date + 'T03:00:00+06:00');
const dayEnd = date => new Date(dayStart(date).getTime() + DAY_MS - 1);

module.exports = { bizDay, dayStart, dayEnd };
