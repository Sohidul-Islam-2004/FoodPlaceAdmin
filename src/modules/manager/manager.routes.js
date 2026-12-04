const express = require('express');
const controller = require('./manager.controller');

const router = express.Router();
router.use(controller);

module.exports = router;
