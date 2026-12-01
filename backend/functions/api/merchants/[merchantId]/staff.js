import { addMerchantStaff, removeMerchantStaff } from "../../../_shared/phase7/service.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
import { lookupFirebaseUser } from "../../../_shared/identity/firebase-admin-identity.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) {
  return withUser(context, async user => addMerchantStaff(context.env, user, context.params.merchantId, await readJson(context.request), {
    verifyUid: async uid => {
      const account = await lookupFirebaseUser(uid, context.env);
      return account && !account.disabled ? account.uid : null;
    }
  }));
}

export async function onRequestDelete(context) {
  return withUser(context, async user => {
    const body = await readJson(context.request);
    return removeMerchantStaff(context.env, user, context.params.merchantId, body.uid);
  });
}
