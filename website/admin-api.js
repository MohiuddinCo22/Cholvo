/* CHOLVO Phase 11 Admin API adapter.
 * Fail closed: no implicit Production/Staging API host and no Firestore fallback.
 * Configure window.CHOLVO_API_BASE in the environment-specific deployment config.
 */
(function (global) {
  'use strict';
  function apiBase() {
    const value = String(global.CHOLVO_API_BASE || '').trim();
    if (!value) throw new Error('Admin API is not configured. Set CHOLVO_API_BASE for this environment.');
    return value.replace(/\/+$/, '');
  }
  async function request(path, options) {
    const user = global.firebase && global.firebase.auth().currentUser;
    if (!user) throw new Error('Please sign in again.');
    const token = await user.getIdToken();
    const headers = new Headers((options && options.headers) || {});
    headers.set('Authorization', 'Bearer ' + token);
    headers.set('Content-Type', 'application/json');
    const response = await fetch(apiBase() + path, { ...options, headers });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.ok === false) {
      const messages = {
        UNAUTHENTICATED: 'Session expired. Sign in again.',
        ADMIN_MEMBERSHIP_REQUIRED: 'This account is not enabled for the new Admin API.',
        ADMIN_ONLY: 'Admin permission is required.',
        RIDER_UNAVAILABLE: 'This rider is not approved and online.',
        RIDER_BUSY: 'This rider already has an active delivery.',
        ORDER_NOT_READY_FOR_DISPATCH: 'This order is no longer ready for assignment.',
        ORDER_ALREADY_DISPATCHED: 'This order already has an active assignment.',
        ORDER_ALREADY_ASSIGNED: 'Pickup GPS cannot be changed after a rider has been assigned.',
        ORDER_TERMINAL: 'Pickup GPS cannot be changed for a completed or cancelled order.',
        SERVICE_AREA_NOT_FOUND: 'The selected service area does not exist or is inactive.',
        INVALID_PICKUP_LOCATION: 'Enter valid pickup coordinates.',
        INVALID_ORDER_TRANSITION: 'This status change is not valid for the current delivery stage.',
        ACTIVE_DELIVERY_REQUIRED: 'An active rider delivery is required for this status.',
        ORDER_ALREADY_TERMINAL: 'A delivered or returned order cannot be cancelled.',
        INVALID_ORDER_STATUS: 'This order status is not supported.',
        INVALID_TRACKING_NUMBER: 'Invalid tracking number.',
        MERCHANT_NOT_FOUND: 'Merchant account was not found.',
        MERCHANT_REQUEST_ALREADY_DECIDED: 'This registration request has already been decided.',
        MERCHANT_ACCOUNT_EXISTS: 'A merchant account already exists for this login.',
        VERIFICATION_NOT_PENDING: 'This merchant verification is no longer pending.',
        MERCHANT_NOT_VERIFIED: 'Merchant verification must be approved before reactivation.',
        RIDER_NOT_FOUND: 'Rider was not found. Refresh the list.',
        KYC_NOT_SUBMITTED: 'This rider cannot be approved or rejected now: the required KYC documents are missing or the review was already decided. Open Review details and refresh.',
        REJECTION_REASON_REQUIRED: 'Give a specific rejection reason (at least 5 characters).',
        INVALID_REVIEW: 'Invalid review request.',
        INVALID_RIDER_ACTION: 'This rider action is not supported.',
        FIELD_NOT_ALLOWED: 'The request contained a field that is not allowed.',
        RIDER_NO_LOGIN: 'This rider has no app login. Use Deactivate / Activate or Archive.',
        RIDER_BLOCKED: 'This rider is blocked. Unblock the rider first.',
        RIDER_ARCHIVED: 'This rider is archived. Restore the rider first.',
        RIDER_NOT_APPROVED: 'Only an approved rider can be activated. Approve the rider KYC first.',
        RIDER_HAS_ACTIVE_DELIVERY: 'This rider still has an active delivery. Reassign or finish it first.'
      };
      const failure = (body && body.error) || {};
      const code = failure.code || body.code;
      throw new Error(messages[code] || failure.message || body.message || ('Admin API request failed (' + response.status + ').'));
    }
    return body;
  }
  const RIDER_ACTIONS = ['block', 'unblock', 'activate', 'deactivate', 'reopen_review', 'archive', 'restore'];
  function riderIdOrThrow(value) {
    const id = String(value || '');
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(id)) throw new Error('Invalid rider ID.');
    return id;
  }
  // Same rule as the server: at least 5 characters, of which at least 3 letters/digits (any script).
  function isMeaningfulReason(text) {
    return text.length >= 5 && text.length <= 240 && (text.match(/[\p{L}\p{N}]/gu) || []).length >= 3;
  }
  global.CholvoAdminApi = {
    updateLegacyOrderStatus: function (trackingNumber, status) {
      if (!/^CHV-[A-Z0-9]{4,12}$/i.test(String(trackingNumber || ''))) throw new Error('Invalid tracking number.');
      return request('/api/admin/legacy-orders/' + encodeURIComponent(trackingNumber) + '/status', {
        method: 'PATCH', body: JSON.stringify({ status: status })
      });
    },
    setMerchantBlocked: function (merchantId, blocked) {
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(String(merchantId || ''))) throw new Error('Invalid merchant ID.');
      return request('/api/admin/merchants/' + encodeURIComponent(merchantId) + '/status', { method: 'PATCH', body: JSON.stringify({ blocked: !!blocked }) });
    },
    decideMerchantRequest: function (requestId, decision, merchantUid) {
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(String(requestId || ''))) throw new Error('Invalid merchant request ID.');
      const body = { decision: decision }; if (merchantUid) body.merchantUid = merchantUid;
      return request('/api/admin/merchant-requests/' + encodeURIComponent(requestId) + '/decision', { method: 'POST', body: JSON.stringify(body) });
    },
    reviewMerchantVerification: function (merchantId, decision) {
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(String(merchantId || ''))) throw new Error('Invalid merchant ID.');
      return request('/api/admin/merchants/' + encodeURIComponent(merchantId) + '/verification', { method: 'POST', body: JSON.stringify({ decision: decision }) });
    },
    dispatchMerchantOrder: function (merchantOrderId, riderUid, idempotencyKey) {
      if (!merchantOrderId || !riderUid || !idempotencyKey) throw new Error('Choose an order and rider first.');
      return request('/api/deliveries/dispatch', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify({ merchantOrderId, riderUid }) });
    },
    retryDispatchJob: function (deliveryId) {
      if (!deliveryId) throw new Error('Missing delivery ID.');
      return request('/api/admin/dispatch/' + encodeURIComponent(deliveryId) + '/retry', { method: 'POST', body: '{}' });
    },
    getDispatchHistory: function () { return request('/api/admin/dispatch/history', { method: 'GET' }); },
    getDispatchQueue: function () { return request('/api/admin/dispatch/queue', { method: 'GET' }); },
    getRiderWallets: function () { return request('/api/admin/wallets', { method: 'GET' }); },
    getDispatchSettings: function () { return request('/api/admin/dispatch/settings', { method: 'GET' }); },
    updateDispatchSettings: function (settings) {
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid dispatch settings.');
      return request('/api/admin/dispatch/settings', { method: 'PATCH', body: JSON.stringify(settings) });
    },
    unassignLegacyOrder: function (trackingNumber) {
      if (!/^CHV-[A-Z0-9]{4,12}$/i.test(String(trackingNumber || ''))) throw new Error('Invalid tracking number.');
      return request('/api/admin/legacy-orders/' + encodeURIComponent(trackingNumber) + '/unassign', { method: 'POST', body: '{}' });
    },
    dispatchLegacyOrder: function (trackingNumber, riderUid, idempotencyKey) {
      if (!/^CHV-[A-Z0-9]{4,12}$/i.test(String(trackingNumber || ''))) throw new Error('Invalid tracking number.');
      if (!riderUid) throw new Error('Choose a rider first.');
      if (!idempotencyKey) throw new Error('Missing dispatch request key.');
      return request('/api/deliveries/dispatch', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ trackingNumber: trackingNumber, riderUid: riderUid })
      });
    },
    // ---- Phase 12: Rider administration. Server-authoritative; there is intentionally NO Firestore fallback for any of these.
    reviewRiderKyc: function (riderUid, decision, reason) {
      const id = riderIdOrThrow(riderUid);
      if (decision !== 'approve' && decision !== 'reject') throw new Error('Decision must be approve or reject.');
      const body = { decision: decision };
      if (decision === 'reject') {
        const text = String(reason == null ? '' : reason).trim();
        if (!isMeaningfulReason(text)) throw new Error('Give a specific rejection reason (at least 5 characters).');
        body.reason = text;
      }
      return request('/api/admin/riders/' + encodeURIComponent(id) + '/verification', { method: 'POST', body: JSON.stringify(body) });
    },
    setRiderState: function (riderUid, action) {
      const id = riderIdOrThrow(riderUid);
      if (RIDER_ACTIONS.indexOf(action) < 0) throw new Error('Unsupported rider action.');
      return request('/api/admin/riders/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: JSON.stringify({ action: action }) });
    },
    blockRider: function (riderUid) { return this.setRiderState(riderUid, 'block'); },
    unblockRider: function (riderUid) { return this.setRiderState(riderUid, 'unblock'); },
    activateRider: function (riderUid) { return this.setRiderState(riderUid, 'activate'); },
    deactivateRider: function (riderUid) { return this.setRiderState(riderUid, 'deactivate'); },
    reopenRiderReview: function (riderUid) { return this.setRiderState(riderUid, 'reopen_review'); },
    archiveRider: function (riderUid) { return this.setRiderState(riderUid, 'archive'); },
    restoreRider: function (riderUid) { return this.setRiderState(riderUid, 'restore'); },
    // Phase 13F: admin-only canonical pickup GPS correction; no direct Firestore write.
    updatePickupLocation: function (targetType, targetId, pickupLocation, serviceAreaId) {
      if (targetType !== 'legacy_order' && targetType !== 'merchant_branch' && targetType !== 'legacy_restaurant') throw new Error('Unsupported pickup target.');
      if (!targetId) throw new Error('Pickup target ID is required.');
      if (!pickupLocation || !Number.isFinite(Number(pickupLocation.latitude)) || !Number.isFinite(Number(pickupLocation.longitude))) throw new Error('Valid latitude and longitude are required.');
      const body = { targetType: targetType, targetId: String(targetId), pickupLocation: { latitude: Number(pickupLocation.latitude), longitude: Number(pickupLocation.longitude) } };
      if (serviceAreaId) body.serviceAreaId = String(serviceAreaId);
      return request('/api/admin/pickup-location', { method: 'PATCH', body: JSON.stringify(body) });
    }
  };
})(window);
