require('dotenv').config();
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

async function startServer() {
    try {
        if (MONGO_URI) {
            await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 3000 });
            console.log('MongoDB connected');
            const { Admin } = require('./manager/schema');
            if (!await Admin.countDocuments()) {
                const bcrypt = require('bcryptjs');
                await Admin.create({
                    username: process.env.ADMIN_USER || 'admin',
                    password: await bcrypt.hash(process.env.ADMIN_PASS || 'admin123', 10)
                });
            }
        } else {
            console.log('No MONGO_URI found in .env — starting server without DB connection');
        }
    } catch (err) {
        console.warn(`MongoDB unavailable (${err.message}); starting UI/API without database`);
    }

    app.listen(PORT, () => {
        console.log(`Food Place server running on http://localhost:${PORT}`);
    });
}

startServer();