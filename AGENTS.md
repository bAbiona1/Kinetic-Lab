<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# KINETIC LAB Project Notes

- This project uses Next.js 16.3.8, React 19, TypeScript, Tailwind CSS 4, and Supabase.
- The storefront and checkout UI live in `src/app/page.tsx`; the Mailgun order confirmation server action lives in `src/app/actions.ts`.
- Keep the existing `products` table contract: `id`, `sku`, `name`, `category`, `price`, `description`, `image_url`, and `stock`. Do not change the Supabase schema for UI-only work.
- The orders schema is documented in `supabase/migrations/02_orders.sql`. Apply SQL migrations in the Supabase SQL Editor when required; the app does not run migrations automatically.
- Read `node_modules/next/dist/docs/` for the relevant Next.js 16 guide before changing framework-specific behavior.
- Keep secrets in `.env.local`; never expose `SUPABASE_SERVICE_ROLE_KEY` or `MAILGUN_API_KEY` in client code or commit them.
- Useful checks: `npx tsc --noEmit` and `npm run build`.
