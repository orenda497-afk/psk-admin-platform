export const STATUS_LABEL:Record<string,string>={succeeded:'Verified',failed:'Failed',expired:'Expired',refunded:'Refunded',disputed:'Disputed'}
export const REVIEW_LABEL:Record<string,string>={
 late_payment:'Received after the order expired. Decide whether to honour the booking or refund.',
 overpayment:'More than the amount due. The extra is not counted. Review for a refund.',
 currency_mismatch:'Paid in a currency other than KES. Not counted. Review.'}
