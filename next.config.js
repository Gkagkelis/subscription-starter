/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    outputFileTracingIncludes: {
      '/api/hyperadar/ask': ['./data/greeks_coded.csv', './data/model_params.json'],
      '/api/hyperadar/admin': ['./data/greeks_coded.csv'],
      '/api/hyperadar/market': ['./data/products_list.csv.gz']
    }
  }
};

module.exports = nextConfig;
