module.exports = function(api) {
  api.cache(true);
  
  return {
    presets: [
      ['babel-preset-expo', {
        web: {
          unstable_transformProfile: 'hermes-stable'
        }
      }]
    ],
    plugins: [
      '@babel/plugin-syntax-import-meta',
      [
        'babel-plugin-transform-define',
        {
          'import.meta.env.MODE': 'process.env.NODE_ENV || "development"',
          'import.meta.env.NODE_ENV': 'process.env.NODE_ENV || "development"',
          'import.meta.env': 'process.env',
          'import.meta': '{ env: process.env }'
        }
      ],
      'react-native-reanimated/plugin'
    ],
    env: {
      web: {
        plugins: [
          [
            'babel-plugin-transform-define',
            {
              'import.meta.env.MODE': 'process.env.NODE_ENV || "development"',
              'import.meta.env.NODE_ENV': 'process.env.NODE_ENV || "development"',
              'import.meta.env': 'process.env',
              'import.meta': '{ env: process.env }'
            }
          ]
        ]
      }
    }
  };
};