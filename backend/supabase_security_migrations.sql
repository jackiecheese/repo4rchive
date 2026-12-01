-- Applied to the selected rchive. Supabase project after the user chose
-- backend-only data access. FastAPI connects with a private database URL and
-- continues to enforce the member/profile access checks in server.py.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capsule_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.board_postits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.board_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senior_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE
  public.users,
  public.profiles,
  public.classes,
  public.class_memberships,
  public.capsule_items,
  public.board_postits,
  public.board_photos,
  public.senior_quotes,
  public.reports,
  public.user_sessions
FROM anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
