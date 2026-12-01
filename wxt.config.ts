import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'ClearTerms',
    description: 'Plain-English summaries of Terms of Service and Privacy Policies, with every claim linked to the clause it came from.',
    permissions: ['sidePanel', 'activeTab', 'scripting', 'storage', 'unlimitedStorage'],
    // Requested only when needed: one site at a time, the AI API you pick, or all
    // sites if you turn on sign-up badges.
    optional_host_permissions: ['<all_urls>'],
    action: { default_title: 'Open ClearTerms' },
  },
  hooks: {
    // WXT adds <all_urls> host access for runtime-registered content scripts. The sign-up
    // badge script is opt-in and asks for that access itself, so keep the install prompt clean.
    'build:manifestGenerated': (_wxt, manifest) => {
      delete manifest.host_permissions;
      if (!manifest.content_scripts?.length) delete manifest.content_scripts;
    },
  },
});
