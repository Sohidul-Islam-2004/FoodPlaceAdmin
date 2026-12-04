require('dotenv').config();
const dns = require('dns');
const SYSTEM_DNS = dns.getServers(); // সাব-অ্যাপ লোড হওয়ার আগে সিস্টেমের DNS মনে রাখা হয়
const express = require('express');
const mongoose = require('mongoose');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
const path = require('path');

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/index.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/manifest.json', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, 'manifest.json'));
});

app.get('/sw.js', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, 'sw.js'));
});

const fullCashierApp = require('./cashier/server');
const managerApp = require('./manager/server');
const staffApp = require('./staff/server');

app.use('/manager', managerApp);
app.use('/staff', staffApp);
app.use('/cashier', fullCashierApp);

// MongoDB connection & server start
const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function seedAdmin() {
    const { Admin } = require('./manager/schema');
    if (!await Admin.countDocuments()) {
        const bcrypt = require('bcryptjs');
        await Admin.create({
            username: process.env.ADMIN_USER || 'admin',
            password: await bcrypt.hash(process.env.ADMIN_PASS || 'admin123', 10)
        });
    }
}

// ডাটাবেস চালু না থাকলেও সার্ভার আগে চালু হয়; সংযোগ না হওয়া পর্যন্ত নিজে থেকে বারবার চেষ্টা করে
async function connectDb() {
    if (!MONGO_URI) {
        console.log('No MONGO_URI found in .env — starting server without DB connection');
        return;
    }
    const GOOGLE_DNS = ['8.8.8.8', '1.1.1.1'];
    for (let attempt = 1; ; attempt++) {
        try {
            if (SYSTEM_DNS.length) dns.setServers(attempt % 2 ? GOOGLE_DNS : SYSTEM_DNS); // এক বার Google DNS, এক বার সিস্টেম DNS
            await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
            console.log('MongoDB connected');
            await seedAdmin();
            return;
        } catch (err) {
            const wait = Math.min(30000, attempt * 3000);
            console.warn(`MongoDB unavailable (${err.message}); ${wait / 1000}s পর আবার চেষ্টা (চেষ্টা #${attempt})`);
            await mongoose.disconnect().catch(() => { });
            await new Promise(r => setTimeout(r, wait));
        }
    }
}

app.listen(PORT, () => {
    console.log(`Food Place server running on http://localhost:${PORT}`);
    connectDb();
});
