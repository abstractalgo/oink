import tseslint from 'typescript-eslint';
import oink from 'eslint-plugin-oink';

export default tseslint.config(
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.base],
    plugins: {
      oink,
    },
    rules: {
      'oink/no-dynamic': 'error',
    },
  },
);
