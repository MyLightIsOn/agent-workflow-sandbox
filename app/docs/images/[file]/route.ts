import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { GUIDE_DIR } from '@/lib/docs/guides'

const IMAGE_DIR = path.join(GUIDE_DIR, 'images')

// The guide's screenshots, written out at build time like the pages that show them
export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return readdirSync(IMAGE_DIR).map((file) => ({ file }))
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  const bytes = await readFile(path.join(IMAGE_DIR, path.basename(file)))
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/png' } })
}
