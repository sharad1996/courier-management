const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const env = process.env;

const supportedCouriers = ['urbanebolt', 'mockcourier'];

module.exports = {
  port: Number(env.PORT || 4000),
  mongoUri: env.MONGODB_URI || 'mongodb://localhost:27017/courier_platform',
  logLevel: env.LOG_LEVEL || 'info',
  supportedCouriers,
  urbaneBolt: {
    baseUrl: env.URBANEBOLT_BASE_URL || 'https://uat.urbanebolt.in',
    username: env.URBANEBOLT_USERNAME,
    password: env.URBANEBOLT_PASSWORD,
    timeoutMs: Number(env.URBANEBOLT_REQUEST_TIMEOUT_MS || 10000),
    retryCount: Number(env.URBANEBOLT_RETRY_COUNT || 2),
    retryDelayMs: Number(env.URBANEBOLT_RETRY_DELAY_MS || 1000)
  }
};
