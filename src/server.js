require('dotenv').config();

const { connectDb } = require('./config/db');
const app = require('./app');

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Food Place server running on http://localhost:${port}`);
  connectDb();
});
