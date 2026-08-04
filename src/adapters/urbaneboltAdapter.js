const axios = require('axios');

const normalizeStatus = (raw) => {
  if (!raw) return 'UNKNOWN';
  const status = String(raw).toLowerCase();
  if (status.includes('delivered')) return 'DELIVERED';
  if (status.includes('in transit') || status.includes('intransit')) return 'IN_TRANSIT';
  if (status.includes('pickup') || status.includes('picked')) return 'PICKED_UP';
  if (status.includes('cancel')) return 'CANCELLED';
  return 'CREATED';
};

const mapPayMode = (mode) => {
  if (!mode) return 'PPD';
  const normalized = String(mode).toLowerCase();
  if (normalized === 'cod') return 'COD';
  return 'PPD';
};

const mapServiceType = (service) => {
  if (!service) return 'SDD';
  const normalized = String(service).toLowerCase();
  if (normalized.includes('express')) return 'ED';
  if (normalized.includes('standard')) return 'SDD';
  return 'SDD';
};

class UrbaneBoltAdapter {
  constructor({ baseUrl, username, password, timeoutMs, retryCount, retryDelayMs }) {
    if (!username || !password) {
      throw new Error('UrbaneBolt credentials are required');
    }
    this.baseUrl = baseUrl;
    this.username = username;
    this.password = password;
    this.timeoutMs = timeoutMs;
    this.retryCount = retryCount;
    this.retryDelayMs = retryDelayMs;
    this.token = null;
    this.tokenCreatedAt = null;
  }

  async requestWithRetry(options, attempt = 0) {
    try {
      const response = await axios({ timeout: this.timeoutMs, ...options });
      return response.data;
    } catch (error) {
      const status = error.response?.status;
      if (status === 401 && attempt === 0) {
        await this.authenticate();
        return this.requestWithRetry(options, attempt + 1);
      }

      if (attempt < this.retryCount && (!status || status >= 500)) {
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
        return this.requestWithRetry(options, attempt + 1);
      }

      const err = new Error('Courier API request failed');
      err.code = status >= 400 && status < 500 ? 'COURIER_ERROR' : 'COURIER_UNAVAILABLE';
      err.courierResponse = error.response?.data || error.message;
      err.status = status >= 400 && status < 500 ? 502 : 503;
      throw err;
    }
  }

  async authenticate() {
    const url = `${this.baseUrl}/api/v1/auth/getToken/`;
    const body = { username: this.username, password: this.password };
    const response = await axios.post(url, body, { timeout: this.timeoutMs });

    const token = response.data?.token || response.data?.access_token || response.data?.auth_token || response.data?.data?.token;
    if (!token) {
      throw new Error('UrbaneBolt authentication failed: no token returned');
    }

    this.token = `Bearer ${token}`;
    this.tokenCreatedAt = new Date();
  }

  getAuthHeader() {
    if (!this.token) {
      throw new Error('Authenticated token is missing');
    }
    return { Authorization: this.token };
  }

  buildOrderPayload(order) {
    const item = order.items?.[0] || {};
    const payMode = mapPayMode(order.payment_mode);
    const serviceType = mapServiceType(order.service);
    const returnAddress = order.pickup;
    const consigneeAddress = order.delivery;

    return [
      {
        customerCode: 'UEBCUS0008',
        orderNumber: order.order_id,
        declaredValue: order.total_value || 0,
        itemDescription: item.name || 'Parcel',
        collectableValue: payMode === 'COD' ? order.total_value || 0 : 0,
        height: item.height || 10,
        length: item.length || 12,
        pieces: order.items?.length || 1,
        weight: item.weight || 1.1,
        breadth: item.breadth || 10,
        serviceType,
        payMode,
        rtnCity: returnAddress.city,
        rtnName: returnAddress.name,
        consCity: consigneeAddress.city,
        consName: consigneeAddress.name,
        rtnEmail: returnAddress.email || 'noreply@courierplatform.local',
        rtnState: returnAddress.state,
        shprCity: returnAddress.city,
        shprName: returnAddress.name,
        consEmail: consigneeAddress.email || 'noreply@courierplatform.local',
        consState: consigneeAddress.state,
        rtnMobile: returnAddress.phone,
        shprEmail: returnAddress.email || 'noreply@courierplatform.local',
        shprState: returnAddress.state,
        consMobile: consigneeAddress.phone,
        rtnAddress: returnAddress.address_line1,
        rtnAddressType: 'Seller',
        rtnCountry: 'INDIA',
        rtnPincode: Number(returnAddress.pincode),
        shprMobile: returnAddress.phone,
        shprEmail: returnAddress.email || 'noreply@courierplatform.local',
        consAddress: consigneeAddress.address_line1,
        consAddressType: 'Home',
        consCountry: 'INDIA',
        consPincode: Number(consigneeAddress.pincode),
        invoiceNumber: order.order_id,
        invoiceDate: new Date().toISOString().split('T')[0],
        shprAddress: returnAddress.address_line1,
        shprAddressType: 'Seller',
        shprCountry: 'INDIA',
        shprPincode: Number(returnAddress.pincode),
        invoiceValue: order.total_value || 0,
        itemQuantity: item.quantity || 1
      }
    ];
  }

  async createOrder(order) {
    if (!this.token) await this.authenticate();
    const payload = this.buildOrderPayload(order);
    const url = `${this.baseUrl}/api/v1/services/manifest/`;
    const courierResponse = await this.requestWithRetry({
      method: 'post',
      url,
      headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
      data: payload
    });

    const responseItem = Array.isArray(courierResponse?.data) ? courierResponse.data[0] : courierResponse?.data || courierResponse;
    const courierOrderId = responseItem?.orderNumber || responseItem?.manifest_id || order.order_id;
    const awb = responseItem?.awb || responseItem?.air_waybill || null;
    const status = normalizeStatus(responseItem?.status || courierResponse?.status || 'CREATED');

    return { courierOrderId, awb, status, courierRequest: payload, courierResponse };
  }

  async trackShipment({ awb }) {
    if (!this.token) await this.authenticate();
    const url = `${this.baseUrl}/api/v1/services/tracking-pub/?awb=${encodeURIComponent(awb)}`;
    const courierResponse = await this.requestWithRetry({
      method: 'get',
      url,
      headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() }
    });

    const status = normalizeStatus(courierResponse?.status || courierResponse?.shipment_status || courierResponse?.data?.status);
    return { status, raw: courierResponse };
  }

  async cancelOrder({ awb }) {
    if (!this.token) await this.authenticate();
    const url = `${this.baseUrl}/api/v1/services/cancel/`;
    const payload = { awbs: awb };
    const courierResponse = await this.requestWithRetry({
      method: 'post',
      url,
      headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
      data: payload
    });
    const status = 'CANCELLED';
    return { status, raw: courierResponse, courierRequest: payload, courierResponse };
  }
}

module.exports = UrbaneBoltAdapter;
