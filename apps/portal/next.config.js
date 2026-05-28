/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  transpilePackages: ['@fbr/auth', '@fbr/portal-bridge', '@fbr/ui'],
  allowedDevOrigins: ['192.168.60.101', 'localhost', '127.0.0.1'],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      // @napi-rs/canvas não está disponível no ambiente de container/Alpine.
      // Ignoramos o módulo para silenciar os warnings do pdfjs-dist permanentemente.
      config.resolve.alias = {
        ...config.resolve.alias,
        '@napi-rs/canvas': false,
      };
    }
    return config;
  },
};

export default nextConfig;
