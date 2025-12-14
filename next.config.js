// Provide a safe global.location fallback during Node build/SSR to avoid
// ReferenceError when some bundles reference `location` (browser global).
if (typeof global !== 'undefined' && typeof global.location === 'undefined') {
  global.location = {
    origin: process.env.NEXT_PUBLIC_SITE_ORIGIN || process.env.NEXT_PUBLIC_VERCEL_URL || 'http://localhost:3000',
    href: process.env.NEXT_PUBLIC_SITE_ORIGIN || process.env.NEXT_PUBLIC_VERCEL_URL || 'http://localhost:3000',
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '3000',
        pathname: '/uploads/**',
      },
    ],
  },
}

module.exports = nextConfig