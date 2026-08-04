# Courier Platform Design

## Architecture Overview

This backend uses a clean adapter-based architecture to separate courier-specific behavior from the unified API and business logic. The main components are:

- **Express controllers/routes**: expose a normalized REST API to internal consumers.
- **Courier service layer**: selects the correct courier adapter by partner ID.
- **Courier adapters**: implement partner-specific request transformation, authentication, and API calls.
- **Persistence layer**: stores order metadata, courier request/response payloads, and tracking history.

### Pattern Used

The system follows the **Strategy / Adapter** pattern:

- Each courier partner is a strategy/adapater implementing the same interface.
- The controller and business services depend only on that interface.
- Adding a new courier requires only a new adapter and registration in the adapter factory.

This ensures the requirements are met:

- No controller/route changes when adding a new courier.
- No modifications to normalized request/response DTOs.
- No changes to business logic for new partners.

## Database Schema

### Orders

Orders are persisted with:

- `orderId`: internal order identifier
- `courierPartner`: the selected courier
- `courierOrderId`: courier-specific shipment ID
- `awb`: courier tracking number
- `status`: normalized shipment status
- `courierRequest`: full request payload sent to courier
- `courierResponse`: full response received from courier
- `createdAt` / `updatedAt`

### TrackingHistory

Tracking events are stored separate from the order to maintain append-only history:

- `order`: reference to the parent order
- `orderId`: internal order identifier
- `courierPartner`
- `status`: normalized status
- `rawPayload`: raw courier metadata
- `createdAt`

### BulkJob

Bulk processing is modeled as a separate job entity:

- `batchId`
- `status`
- per-order status and errors
- timestamps

## Bulk Processing Trade-offs

The platform accepts bulk requests immediately and processes them asynchronously in the background with a controlled concurrency limit.

Pros:

- The HTTP request returns quickly with a `batch_id`.
- The service remains responsive even under large batches.
- Partial failures are recorded per order.

Cons:

- Consumers must poll a batch status endpoint to observe results.
- Real-time end-to-end visibility depends on the batch job lifecycle.

## Error Handling

A single normalized error structure is used across all endpoints. Errors are classified as:

- Validation errors (`BAD_REQUEST`)
- Unknown courier partner (`UNKNOWN_COURIER`)
- Courier API errors (`COURIER_ERROR`)
- Courier infrastructure failures (`COURIER_UNAVAILABLE`)
- Duplicate or idempotent order submissions (`DUPLICATE_ORDER`)

All errors are logged with contextual metadata:

- `order_id`
- `courier_partner`
- `request_id`
- error type
- stack trace when available

## Configuration

Courier base URLs, credentials, timeouts, and retry behavior are loaded from environment configuration and never hardcoded.

## Extensibility

Adding a new courier partner requires:

1. Implementing a new adapter in `src/adapters/`.
2. Registering it in `src/adapters/index.js`.
3. Updating supported courier values in `src/config/index.js`.
4. Providing any partner-specific environment variables.

No changes are needed in routes, controllers, DTO schemas, or core services.
