# KINETIC LAB

KINETIC LAB is a technical apparel storefront built with Next.js and Supabase. Browse the product archive, filter and search items, save favorites in the browser, view product details, and place checkout orders with email confirmation through Mailgun.

## Requirements

- Node.js 20.9 or later
- A Supabase project with the `products` table
- Mailgun credentials for order confirmation email

## Local development

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Create `.env.local` in the project root with the credentials for your own services:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
MAILGUN_DOMAIN=
MAILGUN_API_KEY=
```

The Supabase service-role key is only needed by the local seed script. Keep it and the Mailgun API key server-side; never add secrets to `NEXT_PUBLIC_` variables or commit `.env.local`. In Vercel, configure the required variables in the project settings instead.

## Supabase setup

The storefront reads product records from `public.products`. The expected fields are `id`, `sku`, `name`, `category`, `price`, `description`, `image_url`, and `stock`.

To create the checkout tables, run [`supabase/migrations/02_orders.sql`](supabase/migrations/02_orders.sql) in the Supabase SQL Editor. This creates `orders` and `order_items` with row-level security enabled. The migration grants public insert access for checkout and limits public reads to non-customer-contact columns. SQL migrations are not applied automatically by the application.

To seed four sample apparel products, run this from the project root in PowerShell:

```powershell
$env:TS_NODE_COMPILER_OPTIONS='{"module":"CommonJS","moduleResolution":"node"}'; npx ts-node scripts/seed.ts
```

The seed script inserts the products from `scripts/seed.ts`; avoid rerunning it because the product SKUs are unique.

## Email delivery

Order confirmations are sent to the email entered at checkout. Configure `MAILGUN_DOMAIN` and `MAILGUN_API_KEY` in `.env.local`. Mailgun sandbox domains can only send to authorized recipients; sending to arbitrary customers requires a verified sending domain and production sending enabled in Mailgun.

## Project commands

```bash
npm run dev
npx tsc --noEmit
npm run build
npm run lint
```
