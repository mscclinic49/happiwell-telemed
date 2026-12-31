import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // สมุดสุขภาพเก่าในเว็บเลิกใช้แล้ว ลิงก์เดิมพาไปหน้าเปิดสมุดใน LINE
  async redirects() {
    return [
      { source: '/health-book/:path+', destination: '/health-book', permanent: false },
      { source: '/health-journal', destination: '/health-book', permanent: false },
      { source: '/admin/health-book', destination: '/admin/patients', permanent: false },
    ]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'brfddpdynusxiiqopark.supabase.co',
        pathname: '/storage/v1/object/**',
      },
    ],
  },
};

export default nextConfig;
