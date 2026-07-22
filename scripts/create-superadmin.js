// One-time bootstrap for the very first platform admin account. There's no
// UI to create a SUPERADMIN (deliberately — see app/admin/login), so this
// runs directly against the database as a local CLI tool:
//
//   node scripts/create-superadmin.js
//
// Safe to re-run — it lets you create additional superadmins later too,
// once the first one exists (a superadmin currently has no in-app "add
// another admin" UI either; use this script again for that until one is
// built).

const readline = require("readline");
const { PrismaClient } = require("@prisma/client");
const { hash } = require("bcryptjs");

const prisma = new PrismaClient();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Mirrors lib/validations/password.ts's passwordSchema — duplicated here
// rather than imported since this script runs under plain Node, not
// through Next's TypeScript build.
const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

// A queue rather than sequential rl.question() calls: readline fires
// 'line' for every buffered line as soon as it arrives, not just the one
// the most recent question() is waiting on — a burst of input (piped
// stdin, or a human pasting all three answers at once) delivers 'line'
// events for later prompts before those prompts have even been asked, and
// question()'s one-shot listener drops whichever ones arrive between
// calls. Queueing every line as it comes in and having prompt() pull from
// that queue (waiting only if it's empty) handles both a burst and true
// one-at-a-time interactive typing correctly.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const pendingLines = [];
let notifyNextLine = null;

rl.on("line", (line) => {
  pendingLines.push(line);
  if (notifyNextLine) {
    const notify = notifyNextLine;
    notifyNextLine = null;
    notify();
  }
});

async function prompt(question, { hidden = false } = {}) {
  process.stdout.write(question);
  if (hidden) {
    // No dependency-free way to mask input with core readline; this is a
    // local one-time bootstrap tool, not a public-facing form, so a
    // visible password prompt is an acceptable tradeoff here.
    process.stdout.write("(input will be visible — run this somewhere private) ");
  }
  while (pendingLines.length === 0) {
    await new Promise((resolve) => {
      notifyNextLine = resolve;
    });
  }
  process.stdout.write("\n");
  return pendingLines.shift().trim();
}

async function main() {
  console.log("Create a platform superadmin account\n");

  // All prompts run back-to-back with no async work (DB calls, etc.)
  // between them — readline delivers piped/pasted multi-line input as a
  // burst, and any await between two rl.question() calls risks stdin
  // reaching EOF (and the interface auto-closing) before the next
  // question() is even registered. Validation happens after, once input
  // collection is done.
  const email = (await prompt("Email: ")).toLowerCase();
  const firstName = await prompt("First name: ");
  const password = await prompt("Password (min 8 chars, at least one letter and one number): ", { hidden: true });
  rl.close();

  if (!EMAIL_PATTERN.test(email)) {
    throw new Error("That doesn't look like a valid email address.");
  }
  if (!firstName) {
    throw new Error("First name is required.");
  }
  if (!PASSWORD_PATTERN.test(password)) {
    throw new Error("Password must be 8-72 characters with at least one letter and one number.");
  }

  // @@unique([tenantId, email]) in schema.prisma can't stop two
  // tenantId=NULL rows sharing an email (Postgres never treats NULL as
  // equal to NULL) — enforced here instead, matching the User model's
  // documented app-layer invariant for superadmin emails.
  const existing = await prisma.user.findFirst({ where: { tenantId: null, email } });
  if (existing) {
    throw new Error(`A superadmin with email "${email}" already exists.`);
  }

  const passwordHash = await hash(password, 12);

  const user = await prisma.user.create({
    data: {
      tenantId: null,
      email,
      passwordHash,
      firstName,
      role: "SUPERADMIN",
      isActive: true,
    },
  });

  console.log(`\nSuperadmin created: ${user.email} (${user.id})`);
  console.log("Sign in at /admin/login on your root domain.");
}

main()
  .catch((err) => {
    console.error(`\nFailed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    rl.close();
    prisma.$disconnect();
  });
