class MockCourierAdapter {
  constructor() {
    this.orders = new Map();
  }

  async createOrder(order) {
    const courierOrderId = `MOCK-${order.order_id}`;
    const awb = `AWB-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const status = 'CREATED';
    this.orders.set(courierOrderId, { awb, status, order });
    return {
      courierOrderId,
      awb,
      status,
      courierRequest: order,
      courierResponse: { courierOrderId, awb, status }
    };
  }

  async trackShipment({ awb }) {
    const order = Array.from(this.orders.values()).find((entry) => entry.awb === awb);
    if (!order) {
      const err = new Error('Shipment not found');
      err.status = 404;
      err.code = 'COURIER_ERROR';
      throw err;
    }
    return { status: order.status, raw: { awb, status: order.status } };
  }

  async cancelOrder({ awb }) {
    const entry = Array.from(this.orders.values()).find((value) => value.awb === awb);
    if (!entry) {
      const err = new Error('Shipment not found');
      err.status = 404;
      err.code = 'COURIER_ERROR';
      throw err;
    }
    entry.status = 'CANCELLED';
    return { status: 'CANCELLED', raw: { awb, status: 'CANCELLED' } };
  }
}

module.exports = MockCourierAdapter;
