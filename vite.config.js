import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom)[\\/]/ },
            { name: 'firebase', test: /node_modules[\\/]firebase[\\/]/ },
            { name: 'leaflet', test: /node_modules[\\/](leaflet|react-leaflet|leaflet-routing-machine)[\\/]/ },
            { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/ }
          ]
        }
      }
    }
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
      },
      manifest: {
        name: 'EVTN - Recharge Tunisie',
        short_name: 'EVTN',
        description: 'La carte interactive des bornes de recharge pour voitures électriques en Tunisie.',
        theme_color: '#10B981',
        background_color: '#0A0F0D',
        display: 'standalone',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
});

