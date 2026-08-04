const mongoose = require('mongoose');

const bulkJobItemSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true, index: true },
  courierPartner: { type: String, required: true },
  status: { type: String, required: true, enum: ['PENDING', 'IN_PROGRESS', 'SUCCESS', 'FAILED'], default: 'PENDING' },
  error: { type: String },
  result: { type: mongoose.Schema.Types.Mixed }
});

const bulkJobSchema = new mongoose.Schema({
  batchId: { type: String, required: true, unique: true },
  status: { type: String, enum: ['PENDING', 'PROCESSING', 'COMPLETED'], default: 'PENDING' },
  orders: { type: [bulkJobItemSchema], default: [] },
  createdAt: { type: Date, default: () => new Date() },
  updatedAt: { type: Date, default: () => new Date() }
});

bulkJobSchema.pre('save', function () {
  this.updatedAt = new Date();
  // next();
});

module.exports = mongoose.model('BulkJob', bulkJobSchema);
