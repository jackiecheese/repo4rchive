-- Supporting indexes for foreign-key lookups used by the backend.
CREATE INDEX IF NOT EXISTS idx_board_photos_author_id ON public.board_photos (author_id);
CREATE INDEX IF NOT EXISTS idx_board_postits_author_id ON public.board_postits (author_id);
CREATE INDEX IF NOT EXISTS idx_capsule_items_uploaded_by ON public.capsule_items (uploaded_by);
CREATE INDEX IF NOT EXISTS idx_classes_created_by ON public.classes (created_by);
CREATE INDEX IF NOT EXISTS idx_reports_reporter_id ON public.reports (reporter_id);
CREATE INDEX IF NOT EXISTS idx_senior_quotes_user_id ON public.senior_quotes (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions (user_id);
