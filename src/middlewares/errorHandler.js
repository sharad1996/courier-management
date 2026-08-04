const createError = require('http-errors');

const normalizeError = (err, requestId) => {
  if (err.isJoi) {
    return {
      status: 400,
      body: {
        error: {
          code: 'BAD_REQUEST',
          message: 'Invalid request payload',
          details: err.details.map((detail) => ({ path: detail.path.join('.'), message: detail.message }))
        },
        request_id: requestId
      }
    };
  }

  if (err.status && err.body) {
    return { status: err.status, body: err.body };
  }

  const status = err.status || 500;
  return {
    status,
    body: {
      error: {
        code: err.code || 'INTERNAL_SERVER_ERROR',
        message: err.message || 'Internal server error'
      },
      request_id: requestId
    }
  };
};

module.exports = (logger) => (err, req, res, next) => {
  const requestId = req.requestId || 'unknown';
  logger.error({ err, orderId: req.body?.order_id || req.params?.order_id, courier_partner: req.body?.courier_partner, requestId }, 'Request failed');
  const { status, body } = normalizeError(err, requestId);
  res.status(status).json(body);
};
