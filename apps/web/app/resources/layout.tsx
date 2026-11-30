import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await getAuthUser(supabase);
  return <AppShell who={data.user?.email ?? null}>{children}</AppShell>;
}
