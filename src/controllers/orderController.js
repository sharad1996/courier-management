const express = require('express');
const Joi = require('joi');
const { createCourierOrder, trackCourierOrder, cancelCourierOrder, createBulkOrders, getBulkJob } = require('../services/courierService');
const { supportedCouriers } = require('../adapters');

const router = express.Router();

const orderSchema = Joi.object({
  courier_partner: Joi.string().valid(...supportedCouriers).required(),
  order_id: Joi.string().required(),
  pickup: Joi.object({
    name: Joi.string().required(),
    phone: Joi.string().required(),
    address_line1: Joi.string().required(),
    city: Joi.string().required(),
    state: Joi.string().required(),
    pincode: Joi.string().required()
  }).required(),
  delivery: Joi.object({
    name: Joi.string().required(),
    phone: Joi.string().required(),
    address_line1: Joi.string().required(),
    city: Joi.string().required(),
    state: Joi.string().required(),
    pincode: Joi.string().required()
  }).required(),
  items: Joi.array().items(Joi.object({ name: Joi.string().required(), quantity: Joi.number().required(), price: Joi.number().required() })).required(),
  service: Joi.string().required(),
  payment_mode: Joi.string().required(),
  total_value: Joi.number().required()
});

const bulkSchema = Joi.object({
  orders: Joi.array().items(orderSchema).min(1).max(100).required()
});

const cancelSchema = Joi.object({
  courier_partner: Joi.string().valid(...supportedCouriers).required()
});

router.post('/', async (req, res) => {
  const { error, value } = orderSchema.validate(req.body, { abortEarly: false });
  if (error) throw error;

  const { order, alreadyExists } = await createCourierOrder(value, req.requestId);
  return res.status(alreadyExists ? 200 : 201).json({ order_id: order.orderId, courier_partner: order.courierPartner, courier_order_id: order.courierOrderId, awb: order.awb, status: order.status });
});

router.get('/:order_id/track', async (req, res) => {
  const { order_id } = req.params;
  const courierPartner = req.query.courier_partner;
  if (!courierPartner || !supportedCouriers.includes(courierPartner)) {
    const err = new Error('Invalid or missing courier_partner');
    err.status = 400;
    err.body = {
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid or missing courier_partner',
        supported: supportedCouriers
      }
    };
    throw err;
  }

  const { order, tracking } = await trackCourierOrder({ orderId: order_id, courierPartner });
  return res.json({ order_id: order.orderId, courier_partner: order.courierPartner, awb: order.awb, status: order.status, tracking: tracking.raw });
});

router.post('/:order_id/cancel', async (req, res) => {
  const { error, value } = cancelSchema.validate(req.body, { abortEarly: false });
  if (error) throw error;
  const { order_id } = req.params;
  const result = await cancelCourierOrder({ orderId: order_id, courier_partner: value.courier_partner });
  return res.json({ order_id: result.order.orderId, courier_partner: result.order.courierPartner, awb: result.order.awb, status: result.order.status });
});

router.post('/bulk', async (req, res) => {
  const { error, value } = bulkSchema.validate(req.body, { abortEarly: false });
  if (error) throw error;

  const result = await createBulkOrders(value, req.requestId);
  return res.status(202).json({ batch_id: result.batchId, results: result.results });
});

router.get('/bulk/:batch_id', async (req, res) => {
  const job = await getBulkJob(req.params.batch_id);
  return res.json(job);
});

module.exports = router;
