import { processDueOfferTimeouts } from "../functions/_shared/logistics/offer-timeout-processor.js";
import { processNeedsCandidateJobs } from "../functions/_shared/logistics/dispatch-engine.js";

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      try {
        await processDueOfferTimeouts(env);
        await processNeedsCandidateJobs(env);
      } catch (error) {
        console.error("CHOLVO dispatch scheduler failed", error?.message || error);
        throw error;
      }
    })());
  }
};
