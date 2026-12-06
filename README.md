# Kinetic Lab

**Cross-platform technical apparel storefront with synchronized shopping carts.**

Kinetic Lab combines a Next.js web storefront and an Expo mobile application with a shared Supabase backend. The project explores a consistent shopping experience across devices, from product discovery to account-based cart synchronization and web checkout.

**[Live storefront](https://kinetic-lab-azure.vercel.app/)**

## Key features

- Product catalogue, category filtering, search and product details.
- Browser-based wishlist and guest cart.
- Google sign-in and account-based cart synchronization across web and mobile.
- Realtime quantity updates and synchronized cart removals.
- Web checkout, order persistence and Mailgun confirmation emails.

## Architecture

```mermaid
flowchart TD
 W[Next.js web storefront] --> A[Supabase Auth]
 M[Expo mobile app] --> A
 W <--> D[Supabase PostgreSQL]
 M <--> D
 D --> R[Realtime cart updates]
 R --> W
 R --> M
 W --> S[Next.js server action]
 S --> E[Mailgun confirmation email]
```

| Layer | Technologies |
| --- | --- |
| Web | Next.js, React, TypeScript, Tailwind CSS |
| Mobile | Expo, React Native, TypeScript |
| Data and authentication | Supabase, PostgreSQL, Google OAuth |
| Synchronization | Supabase Realtime, user-scoped row-level security |
| Email | Mailgun |

## Implementation highlights

The shared cart uses a composite user/product key and row-level security to isolate each account's items. A removal timestamp allows clients to synchronize deleted cart lines through update events. The website merges guest cart items on sign-in; the mobile client subscribes to account cart changes.

## Application walkthrough

### Storefront

Browse the technical apparel collection.

![Storefront](docs/assets/storefront.png)

### Product details

Inspect product information and availability.

![Product details](docs/assets/product.png)

### Shopping cart

Review quantities and delivery costs.

![Shopping cart](docs/assets/cart.png)

### Checkout

Enter shipping details and review the order summary.

![Checkout](docs/assets/checkout.png)

## Scope and verification

The repository contains a functional implementation of the storefront and mobile cart flows, but this documentation review did not execute builds, live synchronization or email delivery. Checkout is an order-submission flow; integrated payment processing is not established by the reviewed code. Production use requires further validation of order integrity, email abuse prevention and database policies.

## Author

Boluwatife Abiona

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

To enable carts shared between the website and mobile app, run [`supabase/migrations/03_cart_items.sql`](supabase/migrations/03_cart_items.sql) in the Supabase SQL Editor after the `products` table exists. It stores each signed-in user's product quantities, restricts access to that user's rows, and adds the table to Supabase Realtime. Removed cart lines are marked with `removed_at` so clients can sync removals as RLS-protected updates. Guest carts remain client-side until the user signs in and the clients merge them.

If you already ran an earlier version of `03_cart_items.sql`, run the current complete file again to add `removed_at`; the migration is safe to rerun.

To seed four sample apparel products, run this from the project root in PowerShell:

```powershell
$env:TS_NODE_COMPILER_OPTIONS='{"module":"CommonJS","moduleResolution":"node"}'; npx ts-node scripts/seed.ts
```

The seed script inserts the products from `scripts/seed.ts`; avoid rerunning it because the product SKUs are unique.

## iOS app and Expo Go

The Expo/React Native app is in [`mobile/`](mobile/). Its ignored `mobile/.env` file must define `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` for the same Supabase project as the website. Keep service-role and other server keys out of this file; Expo public variables are included in the client bundle.

From the repository root in PowerShell, start the tunnel-backed dev server with `Set-Location .\mobile; npm run start:tunnel`. Install Expo Go on the iPhone, scan the QR code, and keep the development server running. If the iPhone and development computer are on the same Wi-Fi, `npm run start:lan` can be used instead.

For Google sign-in in Expo Go, temporarily add `exp://**` to Supabase Authentication > URL Configuration > Redirect URLs. Expo Go generates a development callback URL; the app creates it dynamically. Remove the broad development redirect after testing if it is no longer needed. The app uses the existing Google provider and stores the Supabase session in iOS Keychain via SecureStore. Sign in with the same Google account as the website and verify cart additions, quantity changes, and removals in both directions.

## Email delivery

Order confirmations are sent to the email entered at checkout. Configure `MAILGUN_DOMAIN` and `MAILGUN_API_KEY` in `.env.local`. Mailgun sandbox domains can only send to authorized recipients; sending to arbitrary customers requires a verified sending domain and production sending enabled in Mailgun.

## Project commands

```bash
npm run dev
npx tsc --noEmit
npm run build
npm run lint
```
