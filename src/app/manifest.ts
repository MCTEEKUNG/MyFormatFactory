import { MetadataRoute } from 'next'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MyFormatFactory',
    short_name: 'FormatFactory',
    description: 'Convert PDF to images, images to PDF, create GIFs, generate Minecraft icons, and convert video formats locally.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      {
        src: '/icon.png',
        sizes: 'any',
        type: 'image/png',
      },
    ],
    file_handlers: [
      {
        action: '/pdf-converter',
        accept: {
          'application/pdf': ['.pdf'],
        },
      },
      {
        action: '/gif-maker',
        accept: {
          'image/png': ['.png'],
          'image/jpeg': ['.jpg', '.jpeg'],
          'image/webp': ['.webp'],
        },
      },
      {
        action: '/video-converter',
        accept: {
          'video/mp4': ['.mp4'],
          'video/quicktime': ['.mov'],
        },
      },
    ],
  }
}
