import type { NextConfig } from 'next';
const config: NextConfig = { serverExternalPackages: ['node:sqlite'], poweredByHeader: false, allowedDevOrigins: ['127.0.0.1','localhost'] };
export default config;
