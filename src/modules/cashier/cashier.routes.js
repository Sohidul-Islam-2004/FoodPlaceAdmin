const express = require('express');
const controller = require('./cashier.controller');

const router = express.Router();
router.use(controller);

module.exports = router;
