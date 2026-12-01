// A rider without a profile or with an incomplete/rejected KYC application must be
// able to reopen registration. Submitted, approved and blocked riders stay in the app gate.
export function shouldResumeRiderRegistration(rider) {
  return !rider || ['pending_verification', 'rejected'].includes(rider.status);
}
