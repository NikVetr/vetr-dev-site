// @ts-check
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    // The site root is served so ../shared modules load as they do on vetr.dev.
    baseURL: process.env.COLOR_TEST_URL || 'http://localhost:8080/color-optimization/',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    viewport: { width: 1920, height: 1080 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `node node_modules/http-server/bin/http-server .. -p ${process.env.COLOR_TEST_PORT || 8080} -c-1`,
    url: process.env.COLOR_TEST_URL || 'http://localhost:8080/color-optimization/',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
