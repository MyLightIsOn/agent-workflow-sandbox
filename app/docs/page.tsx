import { redirect } from 'next/navigation'
import { GUIDES } from '@/lib/docs/guides'

export default function DocsIndex() {
  redirect(`/docs/${GUIDES[0].slug}`)
}
