// পুরনো কর্মীদের show_in_pos ঘর বসানো। শুধু যাদের ঘরটি একেবারেই নেই; আগের true/false কখনো বদলায় না।
const { isWaiterRole } = require('../utils/roles');

const MISSING = { show_in_pos: { $exists: false } };

const countPending = Staff => Staff.countDocuments(MISSING);

// শুধু পড়ে (dry run)
async function planShowInPos(Staff) {
  const rows = await Staff.find(MISSING).select('staffId name role').lean();
  return rows.map(r => ({ _id: r._id, staffId: r.staffId, name: r.name, role: r.role, show_in_pos: isWaiterRole(r.role) }));
}

async function applyShowInPos(Staff, plan) {
  let changed = 0;
  for (const value of [true, false]) {
    const ids = plan.filter(r => r.show_in_pos === value).map(r => r._id);
    if (!ids.length) continue;
    // $exists আবার দেওয়া: plan বানানোর পর ম্যানেজার কিছু বসালে সেটিই থাকে
    const result = await Staff.updateMany({ _id: { $in: ids }, ...MISSING }, { $set: { show_in_pos: value } }, { timestamps: false });
    changed += result.modifiedCount;
  }
  return changed;
}

module.exports = { countPending, planShowInPos, applyShowInPos };
