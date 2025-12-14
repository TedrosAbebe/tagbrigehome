import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest, context: any) {
  const { params } = context || { params: [] }
  // Create a simple SVG placeholder
  const width = params?.params?.[0] || '400'
  const height = params?.params?.[1] || '300'
  
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f3f4f6"/>
      <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="16" fill="#9ca3af" text-anchor="middle" dy=".3em">
        ${width} × ${height}
      </text>
    </svg>
  `
  
  return new NextResponse(svg, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=31536000'
    }
  })
}