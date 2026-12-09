-- Owner: platform-level role above super_admin. Enum value added on its own (it cannot be used in the same transaction).
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'owner';
