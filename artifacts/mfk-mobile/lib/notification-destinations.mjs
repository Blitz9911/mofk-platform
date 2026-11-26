const ALLOWED_PREFIXES = [
  "/(tabs)",
  "/maintenance",
  "/recommendations",
  "/dtc",
  "/vehicles",
  "/device-binding",
  "/notifications",
  "/notification-settings",
  "/fuel",
  "/diagnostics",
];

export function toSafeMobileRoute(actionUrl) {
  if (!actionUrl || typeof actionUrl !== "string") return "/notifications";
  const trimmed = actionUrl.trim();
  if (/^(javascript|data|file|intent):/i.test(trimmed)) return "/notifications";
  if (trimmed.includes("\\") || trimmed.includes("..")) return "/notifications";
  const clean = trimmed.replace(/^\/app/, "") || "/(tabs)";
  if (/^https?:/i.test(clean) || clean.includes("://") || clean.startsWith("//")) return "/notifications";
  if (ALLOWED_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}?`) || clean.startsWith(`${prefix}/`))) {
    return clean.split("#")[0];
  }
  return "/notifications";
}
