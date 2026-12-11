This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Local SQLite and Cloudflare Tunnel

Metadata is stored in SQLite through Prisma. Photo files remain on the local
disk under `storage/sessions/<sessionId>/`; they are not stored in SQLite or
browser storage.

Initialize the database:

```bash
npx prisma db push
```

The checked-in migration history predates the current Prisma schema, so
`prisma migrate dev` currently requests a database reset. Do not reset a
database containing session data; use `db push` for local schema sync until the
migration history is reconciled.

## Pre-order sessions

Open **Operator → Manajemen PO** to record WhatsApp-paid sessions. Choose
`STRIP` for 4R (2x6) or `KORAN` for A4. Exclusive PNG frames need transparent
photo slots (2–6); they are labeled with the PO code and customer name and are
only served to that PO's active kiosk transaction. Activate one waiting PO,
then start it from the kiosk splash screen or use **Akses PO** with its code.
The session skips package/payment selection and returns to regular kiosk mode
after the final image is saved.

For a public HTTPS QR link during an event:

```bash
npm run dev
npm run tunnel
```

Copy the generated `https://<name>.trycloudflare.com` URL into `app/.env.local`:

```env
NEXT_PUBLIC_BASE_URL=https://<name>.trycloudflare.com
```

Restart Next.js after changing the environment file. If the variable is empty,
QR links automatically use the origin currently opening the kiosk.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
