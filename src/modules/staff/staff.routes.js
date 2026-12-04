const express = require('express');
const controller = require('./staff.controller');

const router = express.Router();
router.use(controller);

module.exports = router;
