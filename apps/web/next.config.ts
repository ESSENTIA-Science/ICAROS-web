import { resolve } from 'node:path'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // EC2 container (infra/ec2/Dockerfile.web) runs the standalone server. OpenNext ignores these.
  output: 'standalone',
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  trailingSlash: true,
  ...(process.env.ICAROS_BUILD_ID ? { generateBuildId: async () => process.env.ICAROS_BUILD_ID! } : {}),
  images: { unoptimized: true },
  // ./dev.sh serves the dev server at 127.0.0.1:4200; without this Next blocks its live-reload socket. Dev only.
  allowedDevOrigins: ['127.0.0.1'],
}

export default nextConfig
