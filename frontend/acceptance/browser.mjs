import { chromium } from 'playwright';

// Use a locally installed browser when explicitly supplied, otherwise use
// Playwright's matching managed browser. Never download a browser at runtime.
export function launchAcceptanceBrowser() {
  const executablePath = process.env.OREBRIDGE_BROWSER_EXECUTABLE;
  return chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
}
