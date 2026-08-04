const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true },
  courierPartner: { type: String, required: true },
  courierOrderId: { type: String },
  awb: { type: String },
  status: { type: String, required: true, default: 'CREATED' },
  courierRequest: { type: mongoose.Schema.Types.Mixed },
  courierResponse: { type: mongoose.Schema.Types.Mixed },
  rawPayload: { type: mongoose.Schema.Types.Mixed },
  createdAt: { type: Date, default: () => new Date() },
  updatedAt: { type: Date, default: () => new Date() }
});

orderSchema.pre('save', function () {
  this.updatedAt = new Date();
  // next();
});

module.exports = mongoose.model('Order', orderSchema);
