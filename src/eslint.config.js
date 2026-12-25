const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
    expoConfig,
    {
        ignores: ['dist/*'],
    },
    {
        rules: {
            'react-hooks/immutability': 'off',
            'react-hooks/refs': 'off',
        },
    },
]);
