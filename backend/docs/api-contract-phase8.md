# Phase 8 API examples

All requests include `Authorization: Bearer <Firebase ID token>`.

## Create product

```http
POST /api/catalog/products
Authorization: Bearer <token>
Idempotency-Key: product-create-0001
Content-Type: application/json

{
  "merchantId": "merchant_document_id",
  "branchId": "branch_document_id",
  "categoryId": "category_document_id",
  "name": "Miniket Rice 5kg",
  "description": "Premium rice",
  "sku": "RICE-MINI-5KG",
  "price": 650,
  "currencyCode": "BDT",
  "productType": "physical",
  "status": "draft",
  "isAvailable": true
}
```

## Adjust inventory

```http
POST /api/catalog/inventory
Authorization: Bearer <token>
Idempotency-Key: stock-adjust-0001
Content-Type: application/json

{
  "merchantId": "merchant_document_id",
  "branchId": "branch_document_id",
  "productId": "product_document_id",
  "delta": 20,
  "reason": "Opening stock received"
}
```

A positive `delta` adds stock; a negative `delta` reduces stock. The server rejects adjustments that would put on-hand stock below reserved stock.

## Create restaurant menu

```http
POST /api/catalog/menus
Authorization: Bearer <token>
Idempotency-Key: menu-create-0001
Content-Type: application/json

{
  "merchantId": "merchant_document_id",
  "branchId": "branch_document_id",
  "name": "Dinner Menu",
  "items": [
    { "productId": "product_document_id", "available": true }
  ]
}
```
