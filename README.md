# Courier Platform Backend

A Node.js + Express + MongoDB backend for a courier integration platform. This service exposes a unified API for order creation, tracking, cancellation, and bulk order intake while routing requests through courier-specific adapters.

## Features

- Unified courier-agnostic API for internal consumers
- Pluggable courier adapter architecture
- UrbaneBolt adapter implementation
- MockCourier adapter for validating extensibility
- Order persistence with raw courier request/response auditing
- Tracking history stored as append-only events
- Bulk order intake with background processing and partial success handling
- Configurable retry and timeout behavior

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the repository root. Example:

```env
PORT=4000
MONGODB_URI=mongodb://localhost:27017/courier_platform

URBANEBOLT_BASE_URL=https://uat.urbanebolt.in
URBANEBOLT_USERNAME=info@urbanebolt.com
URBANEBOLT_PASSWORD=EKIcygsLVV5RCtPZ
URBANEBOLT_REQUEST_TIMEOUT_MS=10000
URBANEBOLT_RETRY_COUNT=2
URBANEBOLT_RETRY_DELAY_MS=1000

LOG_LEVEL=info
```

3. Start the service:

```bash
npm run dev
```

## API Endpoints

- `POST /api/v1/orders`
- `GET /api/v1/orders/:order_id/track?courier_partner=<partner>`
- `POST /api/v1/orders/:order_id/cancel`
- `POST /api/v1/orders/bulk`
- `GET /api/v1/orders/bulk/:batch_id`

## Supported Couriers

- `urbanebolt`
- `mockcourier`

## How to Add a New Courier

1. Add a new adapter under `src/adapters/` that implements `createOrder`, `trackShipment`, and `cancelOrder`.
2. Register the adapter in `src/adapters/index.js`.
3. Add the new courier name to `src/config/index.js` supported courier list.
4. Provide any courier-specific config through environment variables.

No route/controller changes are required.

## Assumptions

- The internal API uses a normalized payload with `courier_partner` and `order_id`.
- Bulk requests are accepted immediately and processed asynchronously to preserve responsiveness.
- Persisted orders are keyed by internal `order_id` for idempotency.
- Courier-specific payload translation is handled entirely by adapters.

## Curl Examples

Create single order:

```bash
curl -X POST http://localhost:4000/api/v1/orders \
  -H "Content-Type: application/json" \
  -d '{
    "courier_partner": "mockcourier",
    "order_id": "ORDER123",
    "pickup": {"name": "Warehouse", "phone": "9999999999", "address_line1": "12 Courier Way", "city": "Delhi", "state": "Delhi", "pincode": "110001"},
    "delivery": {"name": "Customer", "phone": "8888888888", "address_line1": "24 Recipient Lane", "city": "Gurgaon", "state": "Haryana", "pincode": "122001"},
    "items": [{"name": "Shoes", "quantity": 1, "price": 999.99}],
    "service": "standard",
    "payment_mode": "prepaid",
    "total_value": 999.99
  }'
```

Bulk create:

```bash
curl -X POST http://localhost:4000/api/v1/orders/bulk \
  -H "Content-Type: application/json" \
  -d '{"orders": [{"courier_partner": "mockcourier", "order_id": "BATCH1", "pickup": {...}, "delivery": {...}, "items": [...], "service": "standard", "payment_mode": "prepaid", "total_value": 1000}]}'
```

Track order:

```bash
curl "http://localhost:4000/api/v1/orders/ORDER123/track?courier_partner=mockcourier"
```

Cancel order:

```bash
curl -X POST http://localhost:4000/api/v1/orders/ORDER123/cancel \
  -H "Content-Type: application/json" \
  -d '{"courier_partner":"mockcourier"}'
```
