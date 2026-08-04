const mongoose = require('mongoose');

const trackingHistorySchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  orderId: { type: String, required: true },
  courierPartner: { type: String, required: true },
  status: { type: String, required: true },
  rawPayload: { type: mongoose.Schema.Types.Mixed },
  createdAt: { type: Date, default: () => new Date() }
});

module.exports = mongoose.model('TrackingHistory', trackingHistorySchema);
