import antfu from '@antfu/eslint-config'

export default antfu({
  react: true,
  rules: {
    'no-console': 'off',
    'react/no-implicit-key': 'off',
    'react-refresh/only-export-components': 'off',
    'react/no-nested-component-definitions': 'off',
  },
})
