export const instant = false;

import { getPanelName, getSettings, SETTING_KEYS } from "@/lib/settings";
import { LoginView } from "@/components/login-view";

export default async function LoginPage() {
  const [panelName, settings] = await Promise.all([
    getPanelName(),
    getSettings([SETTING_KEYS.panelTagline]),
  ]);
  return <LoginView panelName={panelName} tagline={settings[SETTING_KEYS.panelTagline] ?? ""} />;
}
