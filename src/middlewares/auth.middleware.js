const jwt = require('jsonwebtoken');

function createManagerAuth(secret) {
  return function managerAuth(req, res, next) {
    try {
      const authorization = req.headers.authorization || '';
      req.admin = jwt.verify(authorization.replace(/^Bearer\s+/i, ''), secret);
      next();
    } catch {
      res.status(401).json({ error: 'আবার প্রবেশ করুন' });
    }
  };
}

module.exports = { createManagerAuth };
