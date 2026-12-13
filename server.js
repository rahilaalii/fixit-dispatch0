// Entry point: creates the Express app, connects to MongoDB, starts the server.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const connectDB = require('./config/db');
const rateLimit = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
app.set('trust proxy', 1); // we run behind Render's proxy, so req.ip is the real visitor

app.use(helmet());
// CLIENT_URL can hold several websites separated by commas
app.use(cors({ origin: (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()) }));
app.use(express.json({ limit: '100kb' })); // lets us read JSON from req.body

app.get('/', (req, res) => res.json({ success: true, message: 'FixIt Dispatch API is running' }));

// 15 login or register attempts per 15 minutes per visitor
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, message: 'Too many attempts, please try again in a few minutes.' });
app.use('/api/auth/login', authLimit);
app.use('/api/auth/register', authLimit);

app.use('/api/public', require('./routes/publicRoutes')); // no login needed
app.use('/api/chat', require('./routes/chatRoutes'));     // AI assistant, no login needed
app.use('/api/automation', require('./routes/automationRoutes')); // for n8n, needs x-api-key
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/providers', require('./routes/providerRoutes'));
app.use('/api/jobs', require('./routes/jobRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
connectDB().then(() => {
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
});
