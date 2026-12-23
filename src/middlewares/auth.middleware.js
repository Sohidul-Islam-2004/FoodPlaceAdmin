const jwt = require('jsonwebtoken');

// secret: JWT সই করার গোপন কী
// options.loadAdmin(id): ডাটাবেসের অ্যাডমিন রেকর্ড ({ active, ver }) অথবা null
// প্রতিটি অনুরোধে ডাটাবেস দেখা হয়, তাই OFF করলে বা মুছলে সঙ্গে সঙ্গে ঢোকা বন্ধ হয়।
function createManagerAuth(secret, options = {}) {
  const { loadAdmin = async () => null } = options;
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
      admin = await loadAdmin(claims.id);
      if (!admin || admin.active !== true || (admin.ver || 0) !== (claims.v || 0)) return deny(res);
    } catch {
      return res.status(503).json({ error: 'যাচাই করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
    }

    req.admin = { ...claims, name: admin.name || admin.username, readOnly: admin.readOnly === true };
    // শুধু দেখার অনুমতি: কোনো পরিবর্তনের অনুরোধ গ্রহণ হয় না
    if (req.admin.readOnly && !['GET', 'HEAD', 'OPTIONS'].includes(req.method))
      return res.status(403).json({ error: 'আপনার শুধু দেখার অনুমতি আছে, বদলাতে পারবেন না' });
    next();
  };
}

module.exports = { createManagerAuth };
