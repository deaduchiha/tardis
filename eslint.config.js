import antfu from '@antfu/eslint-config'

export default antfu(
  {
    react: true,
    // Flat config: use `ignores` instead of .eslintignore (extends antfu defaults + .gitignore)
    ignores: [
      // 'dist/**',
      // 'dist-electron/**',
      // 'dist-ssr/**',
      // 'out/**',
      // 'release/**',
      // // Drizzle-generated SQL and snapshots
      // 'src/server/db/migrations/**',
      // // shadcn/ui primitives — overwritten by CLI; lint app code instead
      // 'src/components/ui/**',
    ],
    rules: {
      // 'no-console': 'off',
      // 'react/no-implicit-key': 'off',
      // 'react-refresh/only-export-components': 'off',
      // 'react/no-nested-component-definitions': 'off',
    },
  },
)
