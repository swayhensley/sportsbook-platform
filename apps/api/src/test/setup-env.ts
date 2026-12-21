process.env.NODE_ENV = "test";
// Existing payment tests cover the M-Pesa path; play-money has its own test.
process.env.PAYMENT_PROVIDER ??= "mpesa";
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-min-32-characters";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-min-32-characters";
process.env.DARAJA_WEBHOOK_SECRET ??= "test-daraja-webhook-secret-min-32";
process.env.DARAJA_B2C_WEBHOOK_SECRET ??= "test-daraja-b2c-webhook-secret-min-32";
process.env.RESULT_WEBHOOK_SECRET ??= "test-result-webhook-secret-min-32";
