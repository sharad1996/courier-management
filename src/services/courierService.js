const Order = require('../models/order');
const TrackingHistory = require('../models/trackingHistory');
const BulkJob = require('../models/bulkJob');
const { getAdapter } = require('../adapters');
const { randomUUID } = require('crypto');

const createLimiter = (concurrency) => {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= concurrency || queue.length === 0) return;
    const task = queue.shift();
    active += 1;
    task().then(() => {
      active -= 1;
      next();
    }).catch(() => {
      active -= 1;
      next();
    });
  };
  return (fn) => new Promise((resolve, reject) => {
    queue.push(async () => {
      try {
        const result = await fn();
        resolve(result);
      } catch (error) {
        reject(error);
      }
    });
    next();
  });
};

const normalizeOrderPayload = (payload) => {
  return {
    courier_partner: payload.courier_partner,
    order_id: payload.order_id,
    pickup: payload.pickup,
    delivery: payload.delivery,
    items: payload.items,
    service: payload.service,
    payment_mode: payload.payment_mode,
    total_value: payload.total_value
  };
};

const createCourierOrder = async (payload, requestId) => {
  const courierPartner = payload.courier_partner;
  const adapter = getAdapter(courierPartner);

  let order;
  try {
    order = await Order.create({
      orderId: payload.order_id,
      courierPartner,
      status: 'PROCESSING',
      courierRequest: payload,
      createdAt: new Date(),
      updatedAt: new Date()
    });
  } catch (error) {
    if (error.code === 11000) {
      // const existingOrder = await Order.findOne({ orderId: payload.order_id });
      // return { order: existingOrder, alreadyExists: true };

       const err = new Error(
      `Order with order_id '${payload.order_id}' already exists`
      );

      err.status = 409;
      err.code = "DUPLICATE_ORDER";

      throw err;
    }
    throw error;
  }

  const normalized = normalizeOrderPayload(payload);
  try {
    const adapterResult = await adapter.createOrder(normalized);

    order = await Order.findOneAndUpdate(
      { orderId: payload.order_id },
      {
        $set: {
          courierOrderId: adapterResult.courierOrderId,
          awb: adapterResult.awb,
          status: adapterResult.status,
          courierRequest: adapterResult.courierRequest,
          courierResponse: adapterResult.courierResponse,
          rawPayload: adapterResult.courierResponse,
          updatedAt: new Date()
        }
      },
      { new: true }
    );

    await TrackingHistory.create({
      order: order._id,
      orderId: order.orderId,
      courierPartner,
      status: order.status,
      rawPayload: adapterResult.courierResponse
    });

    return { order, alreadyExists: false };
  } catch (error) {
    await Order.findOneAndUpdate(
      { orderId: payload.order_id },
      { $set: { status: 'FAILED', courierResponse: error.courierResponse || error.message, updatedAt: new Date() } }
    );
    throw error;
  }
};

const trackCourierOrder = async ({ orderId, courierPartner }) => {
  const order = await Order.findOne({ orderId });
  if (!order) {
    const err = new Error('Order not found');
    err.status = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }
  if (order.courierPartner !== courierPartner) {
    const err = new Error('Courier partner mismatch');
    err.status = 400;
    err.code = 'BAD_REQUEST';
    throw err;
  }

  const adapter = getAdapter(courierPartner);
  const result = await adapter.trackShipment({ awb: order.awb });

  order.status = result.status;
  order.courierResponse = result.raw;
  await order.save();
  await TrackingHistory.create({
    order: order._id,
    orderId: order.orderId,
    courierPartner,
    status: result.status,
    rawPayload: result.raw
  });

  return { order, tracking: result };
};

const cancelCourierOrder = async ({ orderId, courier_partner }) => {
  const order = await Order.findOne({ orderId });
  if (!order) {
    const err = new Error('Order not found');
    err.status = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }
  if (order.courierPartner !== courier_partner) {
    const err = new Error('Courier partner mismatch');
    err.status = 400;
    err.code = 'BAD_REQUEST';
    throw err;
  }

  const adapter = getAdapter(order.courierPartner);
  const result = await adapter.cancelOrder({ awb: order.awb });

  order.status = result.status;
  order.courierResponse = result.raw;
  await order.save();
  await TrackingHistory.create({
    order: order._id,
    orderId: order.orderId,
    courierPartner: order.courierPartner,
    status: result.status,
    rawPayload: result.raw
  });

  return { order, cancellation: result };
};

const processBulkOrdersAsync = async (batchId, orders) => {
  const bulkJob = await BulkJob.findOne({ batchId });
  if (!bulkJob) {
    return;
  }

  bulkJob.status = 'PROCESSING';
  bulkJob.orders = orders.map((payload) => ({ orderId: payload.order_id, courierPartner: payload.courier_partner, status: 'IN_PROGRESS' }));
  await bulkJob.save();

  const concurrency = 5;
  const limit = createLimiter(concurrency);
  const results = await Promise.allSettled(
    orders.map((orderPayload) => limit(async () => {
      try {
        // reuse createCourierOrder which performs atomic reservation to guarantee idempotency
        const { order, alreadyExists } = await createCourierOrder(orderPayload, null);
        return { orderId: orderPayload.order_id, status: 'SUCCESS', existing: alreadyExists, result: order };
      } catch (error) {
        return { orderId: orderPayload.order_id, status: 'FAILED', error: error.message || 'Failed processing order' };
      }
    }))
  );

  bulkJob.status = 'COMPLETED';
  bulkJob.orders = results.map((result) => {
    if (result.status === 'fulfilled') {
      return { orderId: result.value.orderId, courierPartner: orders.find(o => o.order_id === result.value.orderId)?.courier_partner || null, status: result.value.status, error: result.value.error, result: result.value.result };
    }
    return { orderId: result.reason?.orderId || 'unknown', courierPartner: null, status: 'FAILED', error: result.reason?.message || 'Unexpected failure' };
  });
  await bulkJob.save();
};

const createBulkOrders = async ({ orders }, requestId) => {
  if (!Array.isArray(orders) || orders.length === 0) {
    const err = new Error('Bulk orders must contain at least one order');
    err.status = 400;
    err.code = 'BAD_REQUEST';
    throw err;
  }
  if (orders.length > 100) {
    const err = new Error('Maximum of 100 orders allowed');
    err.status = 400;
    err.code = 'BAD_REQUEST';
    throw err;
  }

   // 1. Check duplicate order_ids in same request
  const orderIds = orders.map(order => order.order_id);

  const duplicateOrderIds = orderIds.filter(
    (id, index) => orderIds.indexOf(id) !== index
  );

  if (duplicateOrderIds.length > 0) {
    const err = new Error(
      `Duplicate order_id(s) found: ${[...new Set(duplicateOrderIds)].join(", ")}`
    );
    err.status = 400;
    err.code = "DUPLICATE_ORDER_ID";
    throw err;
  }

  // 2. Check if any order already exists in database
  const existingOrders = await Order.find({
    orderId: { $in: orderIds }
  }).select("orderId");

  if (existingOrders.length > 0) {
    const err = new Error(
      `Order(s) already exist: ${existingOrders
        .map(order => order.orderId)
        .join(", ")}`
    );
    err.status = 409;
    err.code = "DUPLICATE_ORDER_ID";
    throw err;
  }

  const batchId = randomUUID();
  const bulkJob = await BulkJob.create({
    batchId,
    status: 'PENDING',
    orders: orders.map((payload) => ({ orderId: payload.order_id, courierPartner: payload.courier_partner, status: 'PENDING' }))
  });

  setImmediate(() => {
    processBulkOrdersAsync(batchId, orders).catch(() => {
    });
  });

  return { batchId, results: bulkJob.orders };
};

const getBulkJob = async (batchId) => {
  const job = await BulkJob.findOne({ batchId });
  if (!job) {
    const err = new Error('Batch job not found');
    err.status = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }
  return job;
};

module.exports = {
  createCourierOrder,
  trackCourierOrder,
  cancelCourierOrder,
  createBulkOrders,
  getBulkJob
};
