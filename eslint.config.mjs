// Flat config for the TypeScript workspaces (packages/*, apps/web, apps/mobile).
// The Java services are linted by the compiler; native projects are out of scope.
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/.expo/**',
      '**/target/**',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
      'services/**',
      '**/*.config.js',
      '**/*.config.ts',
      'apps/mobile/index.js',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
);
