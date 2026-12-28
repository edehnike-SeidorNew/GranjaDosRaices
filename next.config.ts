import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "3mb" } }, // las imágenes de Configuración viajan como data URL
  devIndicators: false, // el botón de Next tapaba el pie del menú en la demo
};

export default nextConfig;
