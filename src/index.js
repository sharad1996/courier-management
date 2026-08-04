const express = require('express');
const mongoose = require('mongoose');
const pino = require('pino');
const config = require('./config');
const orderRoutes = require('./controllers/orderController');
const errorHandler = require('./middlewares/errorHandler');

const logger = pino({ level: config.logLevel });
const app = express();

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  req.requestId = req.headers['x-request-id'] || require('uuid').v4();
  next();
});
app.use('/api/v1/orders', orderRoutes);
app.use(errorHandler(logger));

const start = async () => {
  await mongoose.connect(config.mongoUri);
  logger.info({ mongoUri: config.mongoUri }, 'Connected to MongoDB');
  app.listen(config.port, () => logger.info({ port: config.port }, 'Server listening'));
};

start().catch((err) => {
  logger.error(err, 'Startup failed');
  process.exit(1);
});
