/** The longest wait a timer takes (2^31 - 1 ms, about 24.8 days); Postgres refuses a longer one too. */
export const sharedTimerMaxMs = 2_147_483_647;
