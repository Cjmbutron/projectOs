import { ACTIVITIES_TEMPLATE, ACTIVITIES_TEMPLATE_NAME } from '@/lib/import/template';

export function GET() {
  return new Response(ACTIVITIES_TEMPLATE, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${ACTIVITIES_TEMPLATE_NAME}"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
