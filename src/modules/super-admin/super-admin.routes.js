const express = require('express');
const controller = require('./super-admin.controller');

const router = express.Router();
router.use(controller);

module.exports = router;
