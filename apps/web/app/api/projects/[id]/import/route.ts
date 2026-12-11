import { NextResponse } from 'next/server';
import { handleImport } from '@/lib/import/import-handler';
import { createClient } from '@/lib/supabase/server';
import { csrfOk, readJson, toResponse } from '@/lib/route-utils';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!csrfOk(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { id } = await ctx.params;
  const supabase = await createClient();
  const result = await handleImport(
    {
      getUserId: async () => {
        const { data } = await supabase.auth.getClaims();
        return typeof data?.claims?.sub === 'string' ? data.claims.sub : null;
      },
      importRows: async (projectId, rows) => {
        const { data, error } = await supabase.rpc('import_activities', { p_project: projectId, p_rows: rows });
        if (error) {
          const code = error.message.split('\n')[0].trim();
          return { ok: false, code: code === 'import_invalid' || code === 'dependency_cycle' ? code : error.code === '42501' ? 'forbidden' : 'other', detail: error.details ?? undefined };
        }
        const d = data as { activities: number; dependencies: number };
        return { ok: true, activities: d.activities, dependencies: d.dependencies };
      },
      importOutline: async (projectId, groups, rows) => {
        const { data, error } = await supabase.rpc('import_outline', { p_project: projectId, p_groups: groups, p_rows: rows });
        if (error) {
          const code = error.message.split('\n')[0].trim();
          const known = ['import_invalid', 'dependency_cycle', 'wbs_too_deep', 'wbs_too_large'];
          return { ok: false, code: known.includes(code) ? code : error.code === '42501' ? 'forbidden' : 'other', detail: error.details ?? undefined };
        }
        const d = data as { activities: number; dependencies: number; groups_created: number; groups_reused: number };
        return { ok: true, activities: d.activities, dependencies: d.dependencies, groupsCreated: d.groups_created, groupsReused: d.groups_reused };
      },
    },
    id,
    await readJson(request),
  );
  return toResponse(result);
}
