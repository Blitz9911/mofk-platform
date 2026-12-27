const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const mobileRoot = path.resolve(__dirname, "..");
const supabase = fs.readFileSync(path.join(mobileRoot, "lib/supabase.ts"), "utf8");
const verify = fs.readFileSync(path.join(mobileRoot, "app/verify.tsx"), "utf8");
const eas = JSON.parse(fs.readFileSync(path.join(mobileRoot, "eas.json"), "utf8"));

assert.match(supabase, /export const DEV_PHONE_OTP_CODE/);
assert.match(supabase, /isMockPhoneOtpEnabled/);
assert.match(supabase, /EXPO_PUBLIC_AUTH_OTP_MODE !== "sms"/);
assert.match(supabase, /phoneAuthEmail|phoneAuthPassword/);
assert.match(verify, /وضع الاختبار مفعل/);
assert.equal(eas.build.uat.env.EXPO_PUBLIC_AUTH_OTP_MODE, "mock");
assert.equal(eas.build["testflight-uat"].env.EXPO_PUBLIC_AUTH_OTP_MODE, "mock");
assert.equal(eas.build.uat.env.MFK_PUSH_SEND_ENABLED, "true");
assert.equal(eas.build["testflight-uat"].env.MFK_PUSH_SEND_ENABLED, "true");
assert.equal(eas.build.uat.env.MFK_UAT_PUSH_PROBE, "true");
assert.equal(eas.build["testflight-uat"].env.MFK_UAT_PUSH_PROBE, "true");

console.log("OTP mock checks: 9/9 PASS");
