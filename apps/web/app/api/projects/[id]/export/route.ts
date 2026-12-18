import { NextResponse } from 'next/server';
import { buildScheduleCsv, exportFileName, type ExpActivity, type ExpDependency, type ExpNode } from '@/lib/export/schedule-csv';
import { UUID_RE } from '@/lib/http';
import { createClient } from '@/lib/supabase/server';

/** Cronograma del proyecto en CSV (lo que la persona puede leer según RLS). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const supabase = await createClient();
  const [{ data: project }, { data: acts }, { data: deps }, { data: nodes }] = await Promise.all([
    supabase.from('projects').select('code').eq('id', id).maybeSingle(),
    supabase.from('activities').select('id,name,duration,early_start,early_finish,total_float,is_critical,wbs_node_id,percent_complete').eq('project_id', id).order('sort_order').order('created_at').limit(5000),
    supabase.from('activity_dependencies').select('predecessor_id,successor_id,type,lag').eq('project_id', id).limit(20000),
    supabase.from('wbs_nodes').select('id,code,name,parent_id').eq('project_id', id).limit(5000),
  ]);
  if (!project) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const csv = buildScheduleCsv((nodes ?? []) as ExpNode[], (acts ?? []) as ExpActivity[], (deps ?? []) as ExpDependency[]);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportFileName(project.code)}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
