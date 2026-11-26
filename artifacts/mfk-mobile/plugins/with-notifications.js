const { createRequire } = require("module");
const path = require("path");

function loadFromApp(name) {
  const roots = [path.join(__dirname, ".."), process.cwd()];
  for (const root of roots) {
    try {
      const req = createRequire(path.join(root, "package.json"));
      return req(name);
    } catch {
      /* try next root */
    }
  }
  return null;
}

function apsEnvironment() {
  const profile = String(process.env.EAS_BUILD_PROFILE || "").toLowerCase();
  if (profile.startsWith("development")) return "development";
  return "production";
}

module.exports = function withMfkNotifications(config) {
  const notificationsPlugin = loadFromApp("expo-notifications/app.plugin.js");
  if (notificationsPlugin) {
    const impl = notificationsPlugin.default || notificationsPlugin;
    config = impl(config, {
      color: "#FF6A00",
      defaultChannel: "mofk",
      enableBackgroundRemoteNotifications: true,
    });
  }

  const plugins = loadFromApp("expo/config-plugins") || loadFromApp("@expo/config-plugins");
  if (!plugins) return config;
  const { withEntitlementsPlist, withInfoPlist } = plugins;

  config = withEntitlementsPlist(config, (next) => {
    next.modResults["aps-environment"] = apsEnvironment();
    return next;
  });

  config = withInfoPlist(config, (next) => {
    const modes = Array.isArray(next.modResults.UIBackgroundModes) ? [...next.modResults.UIBackgroundModes] : [];
    if (!modes.includes("remote-notification")) modes.push("remote-notification");
    next.modResults.UIBackgroundModes = modes;
    return next;
  });

  return config;
};
