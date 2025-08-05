module.exports = {
  // External dependencies to avoid bundling native binaries
  externals: {
    'c2pa-node': 'commonjs c2pa-node',
    'sharp': 'commonjs sharp',
    'node-fetch': 'commonjs node-fetch'
  },
  
  // Handle .node files properly
  module: {
    rules: [
      {
        test: /\.node$/,
        use: 'node-loader',
        type: 'javascript/auto'
      }
    ]
  },
  
  // Resolve configuration
  resolve: {
    fallback: {
      fs: false,
      path: false,
      crypto: false
    }
  },
  
  // Optimization settings
  optimization: {
    minimize: false
  }
}; 