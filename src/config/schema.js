const mongoose = require('mongoose');
const { Schema } = mongoose;
const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

// ম্যানেজার/অ্যাডমিন অ্যাকাউন্ট (সুপার অ্যাডমিন .env-এ থাকে, এখানে নয়)।
// active ডিফল্ট false: আগের দিনের পুরনো রেকর্ড (active ঘর নেই) যেন নিজে থেকে লগইন করতে না পারে।
// ver বাড়লে (পাসওয়ার্ড বদল) ওই অ্যাকাউন্টের চালু থাকা সব টোকেন বাতিল হয়।
const Admin = mongoose.model('Admin', new Schema({
  name: { type: String, trim: true, default: '' },
  username: { type: String, unique: true, trim: true },
  password: String,
  active: { type: Boolean, default: false },
  ver: { type: Number, default: 0 },
  photo: { type: Buffer, select: false }, // সুপার অ্যাডমিনের দেওয়া ছবি (ছোট JPEG)
  perm: { type: Object } // সুপার অ্যাডমিনের দেওয়া manager portal access
}, { timestamps: true }));

const staffSchema = new Schema({
  staffId: { type: String, unique: true },
  name: { type: String, required: true, trim: true },
  age: Number,
  role: String,
  section: { type: [{ type: String, enum: ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট'] }], default: [] },
  dutyHour: Number,
  phonePersonal: String,
  phoneFamily: String,
  bloodGroup: { type: String, enum: BLOOD_GROUPS, default: '' }, // আইডি কার্ডের জন্য
  presentAddress: String,
  permanentAddress: String,
  salary: { type: Number, required: true, min: 0 },
  joinDate: { type: Date, default: Date.now },
  trackFrom: String, // 'YYYY-MM' — এই মাস থেকে সিস্টেমে হিসাব শুরু
  openLeave: { type: Number, default: 0, min: 0 }, // হিসাব শুরুর আগে থেকে জমা ছুটি
  status: { type: String, enum: ['active', 'archived'], default: 'active' },
  leftDate: String, // 'YYYY-MM-DD' — কোন দিন তালিকা থেকে সরানো হয়েছে (আগের মাসের বেতন শিটে রাখার জন্য)
  hasPhoto: { type: Boolean, default: false }, // ছবি আছে কি না (ছবি নিজে StaffPhoto-তে থাকে)
  invAccess: { type: [String], default: [] }, // যেসব ইনভেন্টরি সেকশনে স্টাফের অনুমতি
  portalAccess: { type: [String], default: [] }, // স্টাফ পোর্টালে অতিরিক্ত অনুমতি: 'mainstock' (মূল ভাণ্ডার), 'shop' (দোকান)
  show_in_pos: { type: Boolean, default: false } // শুধু ওয়েটারের জন্য: true হলে ক্যাশিয়ার/বিলিং পোর্টালের ওয়েটার তালিকায় আসে
}, { timestamps: true });

staffSchema.pre('validate', async function () {
  if (!this.staffId) {
    const last = await this.constructor
      .findOne({ staffId: /^EMP-\d+$/ })
      .collation({ locale: 'en', numericOrdering: true })
      .sort('-staffId')
      .select('staffId');
    const nextNum = last && last.staffId ? parseInt(last.staffId.slice(4), 10) + 1 : 1;
    this.staffId = 'EMP-' + String(nextNum).padStart(3, '0');
  }
});

const Staff = mongoose.model('Staff', staffSchema);

const attSchema = new Schema({
  staff: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
  date: { type: String, required: true },
  status: { type: String, enum: ['present', 'off'], default: 'off' },
  note: String // 'excel' = Excel থেকে ইমপোর্ট করা (তারিখ আনুমানিক)
});
attSchema.index({ staff: 1, date: 1 }, { unique: true });
attSchema.index({ date: 1 });
const Attendance = mongoose.model('Attendance', attSchema);

const adjSchema = new Schema({
  staff: { type: Schema.Types.ObjectId, ref: 'Staff' },
  month: String,
  bonus: { type: Number, default: 0 }, // ভাতা
  loan: { type: Number, default: 0 },  // লোন কর্তন
  advance: { type: Number, default: 0 },
  advanceLog: { type: [new Schema({ date: String, amount: Number }, { _id: false })], default: [] } // কোন দিনে কত অগ্রিম (দৈনিক হিসাবের জন্য)
});
adjSchema.index({ staff: 1, month: 1 }, { unique: true });
adjSchema.index({ month: 1 });
const Adjust = mongoose.model('Adjust', adjSchema);

// কর্মীর পোর্টাল লগইন (আলাদা রাখা, যাতে কর্মীর তথ্যের সাথে PIN কখনো বাইরে না যায়)
const StaffLogin = mongoose.model('StaffLogin', new Schema({
  staff: { type: Schema.Types.ObjectId, ref: 'Staff', required: true, unique: true },
  pin: String,                                  // এনক্রিপ্ট করা PIN
  ver: { type: Number, default: 0 },            // PIN বদলালে বা বন্ধ করলে পুরনো লগইন বাতিল হয়
  enabled: { type: Boolean, default: true },
  fails: { type: Number, default: 0 },          // পরপর ভুল চেষ্টা
  lockUntil: Date
}));

const CashierEditPin = mongoose.model('CashierEditPin', new Schema({
  _id: { type: String, default: 'cashier-edit' },
  hash: { type: String, required: true }
}, { timestamps: true }));

const SiteTheme = mongoose.model('SiteTheme', new Schema({
  _id: { type: String, default: 'global-theme' },
  name: { type: String, default: 'Food Place' },
  accent: { type: String, default: '#a26f21' },
  canvas: { type: String, default: '#fbf8f3' },
  surface: { type: String, default: '#ffffff' },
  text: { type: String, default: '#1f1c1d' },
  sidebar: { type: String, default: '#242122' },
  radius: { type: Number, default: 16, min: 10, max: 24 }
}, { timestamps: true }));

// বাংলা বিভাগ ক্যাশিয়ার পোর্টালে দেখা যাবে কি না (Super Admin বদলান)
const DeptSetting = mongoose.model('DeptSetting', new Schema({
  _id: { type: String, default: 'global' },
  banglaOn: { type: Boolean, default: true },
  kotOn: { type: Boolean, default: false },   // KOT (প্রিন্টার এলে Super Admin চালু করবেন)
  printOn: { type: Boolean, default: false }, // ফাইনাল/কাস্টমার বিল প্রিন্ট
  dailyOn: { type: Boolean, default: true }   // ব্যবস্থাপক পোর্টালে দৈনিক হিসাব শিট
}));
const posSwitches = async () => {
  const d = mongoose.connection.readyState === 1 ? await DeptSetting.findById('global').lean() : null;
  return { banglaOn: d?.banglaOn !== false, kotOn: d?.kotOn === true, printOn: d?.printOn === true, dailyOn: d?.dailyOn !== false };
};
const banglaEnabled = async () => mongoose.connection.readyState !== 1 // সংযোগ না থাকলে ডিফল্ট: চালু
  || (await DeptSetting.findById('global').lean())?.banglaOn !== false;

// কর্মীর ছবি আলাদা collection-এ, যাতে কর্মীর তালিকা ভারী না হয়
const StaffPhoto = mongoose.model('StaffPhoto', new Schema({
  staff: { type: Schema.Types.ObjectId, ref: 'Staff', required: true, unique: true },
  thumb: Buffer,                      // ছোট ৯৬×৯৬ (~৩-৫ KB): কার্ড ও তালিকার জন্য
  full: Buffer,                       // ৪০০×৪০০ (~৪০-৬০ KB): প্রোফাইল খুললে
  ver: { type: Number, default: 0 }   // ছবি বদলালে বাড়ে
}, { timestamps: true }));

// দৈনিক হিসাব শিট (ম্যানেজারের হাতে লেখা দৈনিক হিসাবের ডিজিটাল রূপ): প্রতি তারিখে একটি শিট
// প্রতিটি অংশ একটি সারির তালিকা; ম্যানেজার নিজে সারি যোগ/মুছতে ও নাম বদলাতে পারেন
const sheetRow = new Schema({ label: { type: String, default: '', trim: true, maxlength: 120 }, amount: { type: Number, default: 0, min: 0 }, source: { type: String, enum: ['', 'cashier', 'manual', 'advance'], default: '' } }, { _id: false });
const SHEET_KEYS = ['breakfast', 'lunch', 'dinner', 'chinese', 'other', 'foundation', 'running', 'party', 'purchase', 'staffCost', 'due', 'dueCollect', 'less', 'stock'];
const dailySheetSchema = new Schema({
  date: { type: String, required: true, unique: true }, // 'YYYY-MM-DD'
  breakfast: { type: [sheetRow], default: [] },  // বাংলা আয়: সকালের নাস্তা (ঘণ্টা ধরে)
  lunch: { type: [sheetRow], default: [] },      // বাংলা আয়: দুপুরের লাঞ্চ
  dinner: { type: [sheetRow], default: [] },     // বাংলা আয়: সন্ধ্যা ও রাত (ক্লোজিং সেলসহ)
  chinese: { type: [sheetRow], default: [] },    // চাইনিজ আয় (ঘণ্টা ধরে — মোট অটো চাইনিজ সেলে যাবে)
  other: { type: [sheetRow], default: [] },      // পার্টি সেল, চাইনিজ সেল (অটো), হল ভাড়া, অর্ডারি সেল
  foundation: { type: [sheetRow], default: [] }, // দৈনিক ফাউন্ডেশন
  running: { type: [sheetRow], default: [] },    // রানিং কস্ট
  party: { type: [sheetRow], default: [] },      // পেছনের পাতা: পার্টি খরচ/বিল
  purchase: { type: [sheetRow], default: [] },   // পেছনের পাতা: নতুন ক্রয়
  staffCost: { type: [sheetRow], default: [] },  // পেছনের পাতা: স্টাফ খরচ + বেতন + অগ্রিম
  due: { type: [sheetRow], default: [] },        // ম্যানেজমেন্ট বাকি (ফুড ডিউ)
  dueCollect: { type: [sheetRow], default: [] }, // বাকি আদায়
  less: { type: [sheetRow], default: [] },       // পার্টি বিল + ব্যাংক জমা থেকে বাদ
  stock: { type: [sheetRow], default: [] },      // স্টক (শুধু লিখে রাখা)
  rev: { type: Number, default: 0 } // দুজন একসাথে সেভ করলে পুরনোটা আটকায়
}, { timestamps: true });
const DailySheet = mongoose.model('DailySheet', dailySheetSchema);

// দৈনিক/ব্যালেন্স শিট বদলানো বা মোছার আগের কপি (ভুল হলে ফিরিয়ে আনা যায়)। নিজে থেকে মোছে না।
const SheetHistory = mongoose.model('SheetHistory', new Schema({
  kind: String, date: String, action: String, by: String,
  at: { type: Date, default: Date.now },
  before: Schema.Types.Mixed
}, { minimize: false }));

const BalanceSheet = mongoose.model('BalanceSheet', new mongoose.Schema({
  date: { type: String, required: true, unique: true },
  groups: { type: mongoose.Schema.Types.Mixed, default: {} },
  balanceFood: { type: Number, default: 0 }
}, { timestamps: true, minimize: false }));

module.exports = { DeptSetting, banglaEnabled, posSwitches, SheetHistory, BalanceSheet, Admin, Staff, Attendance, Adjust, StaffLogin, CashierEditPin, SiteTheme, StaffPhoto, DailySheet, SHEET_KEYS, BLOOD_GROUPS };


