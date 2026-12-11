import { OUTLINE_TEMPLATE, OUTLINE_TEMPLATE_NAME } from '@/lib/import/template';

export function GET() {
  return new Response(OUTLINE_TEMPLATE, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${OUTLINE_TEMPLATE_NAME}"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
