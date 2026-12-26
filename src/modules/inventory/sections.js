// ইনভেন্টরির ১০টি ক্যাটাগরি (দৈনিক মার্কেটিং টপ শিটের ৯টি + পার্টির আলাদা হিসাব) — মূল ভাণ্ডার এখানে নেই, সেটা আলাদা সেকশন (mainstock.js)
const SECTIONS = {
  bkitchen: { label: 'বাংলা বাবুর্চি স্ট্যান্ড' },
  ruti: { label: 'রুটি স্ট্যান্ড' },
  paratha: { label: 'পরোটা স্ট্যান্ড' },
  grill: { label: 'গ্রিল স্ট্যান্ড' },
  faluda: { label: 'ফালুদা স্ট্যান্ড' },
  tea: { label: 'চা স্ট্যান্ড' },
  bhall: { label: 'বাংলা হল রুম' },
  ckitchen: { label: 'চাইনিজ কিচেন' },
  chall: { label: 'চাইনিজ হল রুম' },
  party: { label: 'পার্টি' }
};
const KEYS = Object.keys(SECTIONS);
const sectionList = keys => keys.map(key => ({ key, label: SECTIONS[key].label }));
const labelOf = key => (SECTIONS[key] || {}).label || '';

module.exports = { SECTIONS, KEYS, sectionList, labelOf };
