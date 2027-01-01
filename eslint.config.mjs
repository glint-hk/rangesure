import next from 'eslint-config-next/core-web-vitals';

const config = [
  { ignores: ['.next/**', 'node_modules/**'] },
  ...next,
  // Saved settings and trips can only be read after the first render (the server has no
  // localStorage), so setting state from an effect is intended here.
  { rules: { 'react-hooks/set-state-in-effect': 'off', 'no-undef': 'error', 'no-unused-vars': 'error' } },
];
export default config;
