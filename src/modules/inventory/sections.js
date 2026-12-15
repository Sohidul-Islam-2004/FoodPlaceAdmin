// ইনভেন্টরির ৭টি ক্যাটাগরি — মূল ভাণ্ডার এখানে নেই, সেটা আলাদা সেকশন (mainstock.js)
const SECTIONS = {
  bkitchen: { label: 'বাংলা কিচেন' },
  tea: { label: 'চা স্ট্যান্ড' },
  grill: { label: 'গ্রিল স্ট্যান্ড' },
  ruti: { label: 'রুটি' },
  paratha: { label: 'পরটা' },
  chall: { label: 'চাইনিজ হল' },
  bhall: { label: 'বাংলা হল' }
};
const KEYS = Object.keys(SECTIONS);
const sectionList = keys => keys.map(key => ({ key, label: SECTIONS[key].label }));
const labelOf = key => (SECTIONS[key] || {}).label || '';

module.exports = { SECTIONS, KEYS, sectionList, labelOf };
