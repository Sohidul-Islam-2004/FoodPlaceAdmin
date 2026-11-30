const mongoose = require('mongoose');
const { Schema } = mongoose;

const Admin = mongoose.model('Admin', new Schema({
  username: { type: String, unique: true },
  password: String
}));

const staffSchema = new Schema({
  staffId: { type: String, unique: true },
  name: { type: String, required: true, trim: true },
  age: Number,
  role: String,
  section: { type: [{ type: String, enum: ['বাংলা রেস্টুরেন্ট', 'চাইনিজ রেস্টুরেন্ট'] }], default: [] },
  dutyHour: Number,
  phonePersonal: String,
  phoneFamily: String,
  presentAddress: String,
  permanentAddress: String,
  salary: { type: Number, required: true, min: 0 },
  joinDate: { type: Date, default: Date.now },
  trackFrom: String, // 'YYYY-MM' — এই মাস থেকে সিস্টেমে হিসাব শুরু
  openLeave: { type: Number, default: 0, min: 0 }, // হিসাব শুরুর আগে থেকে জমা ছুটি
  status: { type: String, enum: ['active', 'archived'], default: 'active' },
  hasPhoto: { type: Boolean, default: false } // ছবি আছে কি না (ছবি নিজে StaffPhoto-তে থাকে)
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
const Attendance = mongoose.model('Attendance', attSchema);

const adjSchema = new Schema({
  staff: { type: Schema.Types.ObjectId, ref: 'Staff' },
  month: String,
  bonus: { type: Number, default: 0 }, // ভাতা
  loan: { type: Number, default: 0 },  // লোন কর্তন
  advance: { type: Number, default: 0 }
});
adjSchema.index({ staff: 1, month: 1 }, { unique: true });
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

// কর্মীর ছবি আলাদা collection-এ, যাতে কর্মীর তালিকা ভারী না হয়
const StaffPhoto = mongoose.model('StaffPhoto', new Schema({
  staff: { type: Schema.Types.ObjectId, ref: 'Staff', required: true, unique: true },
  thumb: Buffer,                      // ছোট ৯৬×৯৬ (~৩-৫ KB): কার্ড ও তালিকার জন্য
  full: Buffer,                       // ৪০০×৪০০ (~৪০-৬০ KB): প্রোফাইল খুললে
  ver: { type: Number, default: 0 }   // ছবি বদলালে বাড়ে
}, { timestamps: true }));

module.exports = { Admin, Staff, Attendance, Adjust, StaffLogin, StaffPhoto };