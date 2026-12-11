import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    permissions: ['storage'],
    options_ui: {
      open_in_tab: true,
    },
    host_permissions: [
      'https://x.com/*',
      'https://twitter.com/*',
      'https://api.x.com/*',
    ],
    browser_specific_settings: {
      gecko: {
        id: 'quick-block-x@igorm.dev',
        strict_min_version: '142.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
  },
});
