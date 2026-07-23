# Shop.com

A multi-tenant retail ERP for Indian shops, built with Next.js 15, Prisma, and PostgreSQL. Each business gets its own isolated workspace on a subdomain (`clothing.shop.com`, `yours.shop.com`) with GST-compliant billing, inventory management, and a platform-wide superadmin console.

## Features

- **Multi-tenant by subdomain** — every business signs up and operates entirely within its own subdomain, enforced end-to-end with PostgreSQL Row-Level Security.
- **GST-ready billing** — fast, keyboard-driven invoicing with automatic CGST/SGST/IGST splits based on store and customer state codes.
- **Two business types** — a tenant can sell physical, stock-tracked products, provide services (salon, laundry, repairs) with no stock to track, or mix both on a per-item basis.
- **Inventory management** — stock levels, reorder thresholds, valuation, CSV bulk import/export, and a full stock-adjustment audit trail.
- **Customers & suppliers** — customer statements with running balances, supplier records tied to stock receipts.
- **Team & roles** — OWNER, BILLING_MANAGER, and CASHIER roles with per-action permission gates.
- **Public invoice links** — shareable, tokenized invoice pages with optional SMS delivery via MSG91.
- **Superadmin console** — a separate platform-admin area to create and manage tenants, view cross-tenant activity, reset any user's password, and impersonate a shop owner to verify their account.
- **Audit log** — every sensitive action (stock changes, invoice creation, team changes, admin actions) is recorded per tenant.

## Tech stack

- [Next.js 15](https://nextjs.org/) (App Router, Server Actions, Server Components)
- [Prisma](https://www.prisma.io/) + PostgreSQL, with FORCE ROW LEVEL SECURITY for tenant isolation
- [Tailwind CSS 4](https://tailwindcss.com/) + [Base UI](https://base-ui.com/) components
- [Zod](https://zod.dev/) for validation
- [Vitest](https://vitest.dev/) for unit and integration tests

## Getting started

### Prerequisites

- Node.js 20+
- A PostgreSQL database

### Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` and set `DATABASE_URL` to your PostgreSQL connection string. `ROOT_DOMAIN` / `NEXT_PUBLIC_ROOT_DOMAIN` control the base domain tenants are addressed under (defaults to `shop.com`; for local development this becomes `<subdomain>.localhost`).

Apply migrations and generate the Prisma client:

```bash
npx prisma migrate deploy
npx prisma generate
```

Run the dev server:

```bash
npm run dev
```

Visit `http://localhost:3000` to register a new business, or bootstrap a platform superadmin:

```bash
node scripts/create-superadmin.js
```

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `ROOT_DOMAIN` / `NEXT_PUBLIC_ROOT_DOMAIN` | Yes | Base domain tenants are served under |
| `MSG91_AUTH_KEY` / `MSG91_TEMPLATE_ID` | No | Enables "Send SMS" on invoice links; without these, only "Copy link" is available |

See `.env.example` for the full template.

## Testing

Tests run against a dedicated database (`.env.test`) so they never touch development data:

```bash
npm test          # run once
npm run test:watch
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Start the production server |
| `npm run typecheck` | Run TypeScript checks with no emit |
| `npm run prisma:generate` | Regenerate the Prisma client |
| `npm run prisma:migrate` | Create/apply a migration in development |
| `npm run prisma:studio` | Open Prisma Studio |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Run the test suite in watch mode |

## Project structure

```
app/
  [subdomain]/       Tenant-facing app (dashboard, invoices, inventory, settings, ...)
  admin/              Platform superadmin console
  register/           Tenant signup
lib/                  Auth, validation schemas, tenant scoping, shared utilities
prisma/               Schema and migrations
components/           Shared UI components
scripts/               CLI utilities (e.g. superadmin bootstrap)
```
