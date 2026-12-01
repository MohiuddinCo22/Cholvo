import { listRiderWalletTransactions } from "../../../../_shared/wallet/service.js";
import { withUser } from "../../../../_shared/phase7/handler.js";

export async function onRequestOptions(context) {
  return withUser(context, async () => ({ status: 204, body: null }));
}
export async function onRequestGet(context) {
  return withUser(context, user => {
    const raw = new URL(context.request.url).searchParams.get("limit");
    const limit = raw === null ? 50 : Number(raw);
    return listRiderWalletTransactions(context.env, user, { limit });
  });
}
