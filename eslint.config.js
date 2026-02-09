import antfu from '@antfu/eslint-config'

export default antfu({
  react: true,
  ignores: [
    // Skip file that triggers @eslint-react isGlobalReference compatibility error
    'src/routes/dashboard/layout.tsx',
  ],
  rules: {
    'no-console': 'off',
    'react/no-implicit-key': 'off',
    'react-refresh/only-export-components': 'off',
  },
})
