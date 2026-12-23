const jwt = require('jsonwebtoken');
const { permsOf, allows } = require('../utils/perms');

// secret: JWT সই করার গোপন কী
// options.loadAdmin(id): ডাটাবেসের অ্যাডমিন রেকর্ড ({ active, ver }) অথবা null
// প্রতিটি অনুরোধে ডাটাবেস দেখা হয়, তাই OFF করলে বা মুছলে সঙ্গে সঙ্গে ঢোকা বন্ধ হয়।
function createManagerAuth(secret, options = {}) {
  const { loadAdmin = async () => null, loadStaffAdmin = async () => null } = options;
  const deny = res => res.status(401).json({ error: 'আবার প্রবেশ করুন' });

  return async function managerAuth(req, res, next) {
    let claims;
    try {
      claims = jwt.verify((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), secret);
    } catch {
      return deny(res);
    }

    let admin;
    try {
      if (claims.su) return deny(res);
      admin = claims.sid ? await loadStaffAdmin(claims.sid) : await loadAdmin(claims.id);
      if (!admin || admin.active !== true || (admin.ver || 0) !== (claims.v || 0)) return deny(res);
    } catch {
      return res.status(503).json({ error: 'যাচাই করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
    }

    req.admin = { ...claims, name: admin.name || admin.username, perms: claims.sid ? admin.perms : permsOf(admin) };
    if (!allows(req.admin.perms, req.method, req.path))
      return res.status(403).json({ error: 'এই কাজের অনুমতি আপনার নেই' });
    next();
  };
}

module.exports = { createManagerAuth };
