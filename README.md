# WebTools

A local-first suite of image, video, animation, and developer utilities that runs directly in your browser. All processing happens on your device, and the app can be installed as a standalone Progressive Web App (PWA).

Live site: https://webtools.tealsys.dev

## Included Tools

### Image & Graphic Tools
- Image Editor (blur, color adjustments, rotation, rounded corners)
- Background Remover (on-device AI cutout and backdrops)
- AI Image Upscaler (local 2x and 4x super-resolution)
- Photo Collage Maker
- Content Extractor (extract media from PDF, PPTX, DOCX, XLSX, and ZIP files)
- SVG Converter
- Color Picker
- Shape Generator

### Video & Animation
- YouTube Downloader
- Video Compressor (client-side FFmpeg)
- Video to GIF & Cropper
- Video Frame Extractor
- Lottie to GIF & Inspector

### Web & Developer Utilities
- Website Asset Extractor
- QR Code Generator
- Text Editor (rich text, plain text, and JSON formatting)
- Timezone Converter
- HTML Live Preview
- Component Generator

## Development

```bash
npm install
npm run dev
```

## Build & Deploy

```bash
npm run build
npm run lint
npm run deploy
```

Built with React, Vite, and Cloudflare Workers Static Assets.
