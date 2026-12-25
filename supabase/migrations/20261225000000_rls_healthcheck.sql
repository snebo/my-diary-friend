-- healthcheck was the only application table without row level security
ALTER TABLE public.healthcheck ENABLE ROW LEVEL SECURITY;
