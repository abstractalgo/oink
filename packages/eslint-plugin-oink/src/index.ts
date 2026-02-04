import noDynamicOink from './rules/no-dynamic-oink.js';

const plugin = {
  meta: {
    name: 'eslint-plugin-oink',
    version: '0.0.1',
  },
  rules: {
    'no-dynamic': noDynamicOink,
  },
  configs: {},
};

// Add recommended config that references the plugin
Object.assign(plugin.configs, {
  recommended: {
    plugins: {
      oink: plugin,
    },
    rules: {
      'oink/no-dynamic': 'error',
    },
  },
});

export default plugin;
