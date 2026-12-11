export const PRIYA = {
  name: "Priya",
  context:
    "Priya is a second-year student with ₹1,800 left for the next 12 days. She gets part-time job DMs every week, and she is eyeing ₹4,000 earbuds.",
  // The scam and real texts must match backend/app/mock.py (PRIYA_SCAM) and
  // backend/scripts/warm_cache.py character for character, so the demo is
  // served from the pre-warmed cache.
  scam:
    "Hi Priya! Work from home job: like YouTube videos and earn ₹2,500 per day. Pay ₹499 registration fee to join. DM us on Telegram now, only 10 seats left! Register at earn-daily.xyz/join",
  real:
    "Hi, this is the HR team at Nimbus Labs. You have an interview on Monday 11 AM for the SDE internship. Stipend 25,000 per month. Please confirm on this email.",
  buy: { product: "boAt earbuds", price: 4000, budget: 1800 },
} as const;
