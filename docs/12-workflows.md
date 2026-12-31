# 12 — Customer & Admin Workflows

## 1. End-to-end customer order (steps 1–14)

```mermaid
sequenceDiagram
  autonumber
  actor C as Customer (Web/App)
  participant API as FastAPI
  participant DB as PostgreSQL
  participant PG as Payment Gateway
  participant Q as Celery Workers
  participant OPS as Admin/Ops
  participant CR as Courier

  C->>API: Browse/search (GET /products, /search/suggest)
  C->>API: View product, choose size & color
  C->>API: POST /cart/items
  C->>API: POST /checkout/quote (area, payment method)
  API-->>C: shipping fee, totals, requires_otp?
  C->>API: POST /orders (Idempotency-Key)
  API->>DB: TX: validate prices/coupon, lock inventory, reserve stock, insert order (pending)
  alt Prepaid (bKash/SSLCommerz)
    API-->>C: redirect URL
    C->>PG: Pay
    PG->>API: callback / IPN
    API->>PG: verify/query (server-to-server)
    API->>DB: payment succeeded, payment_status=paid
  else COD
    API-->>C: order placed (SC100245)
  end
  API->>Q: event OrderPlaced (outbox)
  Q-->>C: SMS/push "Order SC100245 received" (neutral text)
  Q-->>OPS: new-order alert in dashboard
  OPS->>C: Confirmation call / WhatsApp (COD)
  OPS->>API: status → confirmed
  OPS->>API: pack (pick list, scan) → status processing
  OPS->>API: Book courier
  API->>CR: create consignment
  CR-->>API: consignment_id, tracking
  API->>DB: shipment booked; on dispatch: on_hand -= qty, reserved -= qty; status shipped
  Q-->>C: SMS "Shipped, track: link"
  CR->>API: webhook delivered
  API->>DB: status delivered (COD: payment pending remittance)
  Q-->>C: "Delivered — rate your order" (+ review coupon)
  CR-->>OPS: COD remittance → reconciliation → payment_status=paid
```

## 2. Order status state machine

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> confirmed: staff confirms / prepaid verified
  pending --> cancelled: customer/staff cancel, unpaid timeout
  pending --> on_hold: needs info / risk review
  on_hold --> confirmed
  on_hold --> cancelled
  confirmed --> processing: picked & packed
  confirmed --> cancelled
  processing --> shipped: courier picked up
  shipped --> delivered
  shipped --> delivery_failed: refused / unreachable
  delivery_failed --> shipped: re-attempt
  delivery_failed --> returned: back at warehouse (restock)
  delivered --> returned: approved return received
  delivered --> [*]
  cancelled --> [*]
  returned --> [*]
```

Stock effects:
- `pending`: reserve
- `cancelled` (before ship): release
- `shipped`: deduct
- `returned`: restock if resellable, otherwise post as damage.

## 3. Risk check at order placement

```mermaid
flowchart TD
  A[New order] --> B{Phone in blocklist?}
  B -- yes --> X[Reject with generic message]
  B -- no --> C[Compute risk score]
  C --> D[Signals: first order, outside Dhaka, amount > threshold,<br/>courier success ratio < 60%, many orders/IP, name/address quality]
  D --> E{Score}
  E -- low --> F[pending → normal confirmation queue]
  E -- medium --> G[Require OTP or call-confirm before booking]
  E -- high --> H[on_hold: ask delivery-fee advance via bKash]
```

## 4. Returns / exchange / refund

```mermaid
flowchart TD
  R[Customer requests return in app/web or via WhatsApp<br/>within 72h + photo/video] --> P{Policy check}
  P -- panty / used / late --> RJ[Reject with reason]
  P -- eligible --> AP[Approve]
  AP --> PU[Schedule reverse pickup with courier]
  PU --> RC[Warehouse receives]
  RC --> IN{Inspect}
  IN -- resellable --> RS[Restock movement]
  IN -- damaged --> DM[Damage movement]
  RS & DM --> RES{Resolution}
  RES -- exchange --> EX[Create zero-value exchange order → normal fulfilment]
  RES -- refund --> RF[Refund to bKash/Nagad/card ≤ 7 working days]
  EX & RF --> CL[Close RMA, notify customer]
```

- A refund is what the customer paid for the returned pieces, so after their share of the coupon. Staff see the amount before they confirm.
- An exchange can be completed without a refund.
- A return can still be rejected after the goods arrived. That takes the pieces out of stock again and sets the order back to delivered. It is refused when those pieces were sold meanwhile.

## 5. Supplier purchasing & stock in

```mermaid
flowchart LR
  L[Low-stock alert / reorder report] --> PO[Create PO draft<br/>suggested qty]
  PO --> AP{Owner approves}
  AP --> SND[Send PO to supplier<br/>PDF / WhatsApp]
  SND --> PAY[Advance payment recorded]
  PAY --> GR[Goods arrive → Goods receipt:<br/>count, QC, landed cost]
  GR --> SM[Stock movements purchase_receipt<br/>update weighted avg cost]
  SM --> PH[Photograph new products → list in catalog]
  SM --> BIS[Trigger back-in-stock notifications]
```

## 6. Inventory adjustment & cycle count
1. Inventory manager generates a count sheet (by category or bin).
2. Counts are entered in the admin (or by barcode scanner).
3. The system shows the variance (expected vs counted, value at cost).
4. A manager approves → `count_correction` movements are posted → shrinkage report.
5. Damage found during packing → `damage` adjustment with reason and photo.

## 7. Customer support
| Channel | Flow |
|---|---|
| WhatsApp / Messenger / Hotline | Agent looks up the customer by phone in the admin global search → sees orders and status → acts (edit address, cancel, create return, place phone order). Every action is logged on the order timeline |
| Size consulting | Agent uses the size-chart templates and suggests a variant; can send the product link |
| Complaints | Tag the order with an issue type; SLA: first response within 1h during 10am–10pm |
| Escalation | Refund over ৳3,000 or a repeat complaint → Admin |

## 8. Daily operations rhythm
| Time | Task |
|---|---|
| 10:00 | Review overnight orders, confirm by call/WhatsApp, handle the risk queue |
| 12:00 | Print pick list + invoices; pack batch 1 |
| 14:00 | Courier pickup batch 1 (bulk booking) |
| 16:00 | Confirm afternoon orders; pack batch 2 |
| 17:30 | Courier pickup batch 2 |
| 18:00 | Process returns received; answer reviews/Q&A |
| Daily | Check delivery-failed list → call customers for re-attempt |
| Weekly | Reorder review, ad performance, COD remittance reconciliation |
| Monthly | Cycle count, P&L report, supplier review |

## 9. Financial reporting flow
```mermaid
flowchart LR
  O[Delivered orders] --> NS[Net sales]
  OI[order_items.unit_cost] --> COGS
  SH[Shipments: delivery charge + COD fee] --> LC[Logistics cost]
  PY[Payments: gateway fees] --> GF[Gateway fees]
  EXP[Expenses: ads, packaging, salary, rent] --> OPEX
  NS & COGS & LC & GF & OPEX --> PL[Monthly P&L]
  SH --> AR[COD receivable outstanding]
  AR --> REC[Remittance reconciliation]
```
