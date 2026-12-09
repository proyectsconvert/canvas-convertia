import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const DATABASE_URL = process.env.DATABASE_URL;

const SUPERADMIN_EMAIL = process.env.SUPERADMIN_EMAIL || "nuevpro2020@gmail.com";
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD || "Conver123*";
const SUPERADMIN_NAME = process.env.SUPERADMIN_NAME || "Super Administrador";
const DEFAULT_TENANT_ID = "00000000-0000-4000-8000-000000000001";

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY || !DATABASE_URL) {
  console.error(
    "Faltan variables de entorno requeridas: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL",
  );
  process.exit(1);
}

const sql = postgres(DATABASE_URL, { max: 1 });

try {
  // 1. Apply drizzle migrations idempotently
  await sql`
    CREATE TABLE IF NOT EXISTS public._applied_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  const migrationsDir = path.resolve(process.cwd(), "drizzle/migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const appliedRows = await sql`SELECT filename FROM public._applied_migrations`;
  const applied = new Set(appliedRows.map((r) => r.filename));

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`↷ Omitida (ya aplicada): ${file}`);
      continue;
    }
    const content = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    console.log(`→ Aplicando migración: ${file}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(content);
      await tx`INSERT INTO public._applied_migrations (filename) VALUES (${file})`;
    });
  }

  // 2. Ensure default tenant and private storage bucket exist
  await sql`
    INSERT INTO public.tenants (id, name)
    VALUES (${DEFAULT_TENANT_ID}::uuid, 'Convertia')
    ON CONFLICT (id) DO NOTHING
  `;

  // 3. Create or update super_admin user and storage bucket via Supabase Admin API
  const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: buckets, error: bucketsErr } = await supabaseAdmin.storage.listBuckets();
  if (bucketsErr) throw bucketsErr;
  if (!buckets.some((b) => b.id === "documents" || b.name === "documents")) {
    const { error: bucketErr } = await supabaseAdmin.storage.createBucket("documents", {
      public: false,
    });
    if (bucketErr) throw bucketErr;
    console.log("✓ Bucket privado 'documents' creado en Storage.");
  } else {
    console.log("↷ Bucket 'documents' ya existe.");
  }

  const { data: listData, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) throw listErr;

  let user = listData.users.find(
    (u) => u.email?.toLowerCase() === SUPERADMIN_EMAIL.toLowerCase(),
  );

  if (!user) {
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: SUPERADMIN_EMAIL,
      password: SUPERADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: SUPERADMIN_NAME },
    });
    if (createErr || !created.user) throw createErr ?? new Error("No se pudo crear el usuario");
    user = created.user;
    console.log(`✓ Usuario creado en auth.users: ${user.email} (${user.id})`);
  } else {
    const { data: updated, error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(
      user.id,
      {
        password: SUPERADMIN_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: SUPERADMIN_NAME },
      },
    );
    if (updateErr) throw updateErr;
    user = updated.user;
    console.log(`✓ Usuario actualizado en auth.users: ${user.email} (${user.id})`);
  }

  // 4. Ensure profile tenant_id and super_admin role
  await sql`
    UPDATE public.profiles
    SET tenant_id = ${DEFAULT_TENANT_ID}::uuid, full_name = ${SUPERADMIN_NAME}, email = ${SUPERADMIN_EMAIL}
    WHERE id = ${user.id}::uuid
  `;
  await sql`DELETE FROM public.user_roles WHERE user_id = ${user.id}::uuid`;
  await sql`
    INSERT INTO public.user_roles (user_id, role)
    VALUES (${user.id}::uuid, 'super_admin')
  `;

  // 5. Verify login with ANON_KEY
  const supabaseClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signInData, error: signInErr } = await supabaseClient.auth.signInWithPassword({
    email: SUPERADMIN_EMAIL,
    password: SUPERADMIN_PASSWORD,
  });
  if (signInErr || !signInData.session) {
    throw signInErr ?? new Error("Falló la verificación de inicio de sesión");
  }
  console.log("✓ Verificación de login super_admin exitosa.");
} finally {
  await sql.end();
}
