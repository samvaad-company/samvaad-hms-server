/**
 * Creates a root admin for the panel, or sets a new password for an existing one. Everything comes from the environment so no
 * credential is typed into a command line, a file in the repo or the shell history:
 *
 *   ROOT_ADMIN_EMAIL=you@example.com ROOT_ADMIN_PASSWORD='a long passphrase' [ROOT_ADMIN_NAME='Your name'] [ROOT_ADMIN_RESET=true] \
 *     npm run root:create
 *
 * (PowerShell: $env:ROOT_ADMIN_EMAIL="..."; $env:ROOT_ADMIN_PASSWORD="..."; npm run root:create). It uses the server's own
 * database settings (server/.env). It prints the email only, never the password.
 */
const email = process.env.ROOT_ADMIN_EMAIL;
const password = process.env.ROOT_ADMIN_PASSWORD;
if (!email || !password) {
  console.error("Set ROOT_ADMIN_EMAIL and ROOT_ADMIN_PASSWORD in the environment first.");
  process.exit(1);
}
const { createRootAdmin } = await import("@/services/root-auth-service");
const row = await createRootAdmin({ email, password, name: process.env.ROOT_ADMIN_NAME ?? "Root admin", reset: process.env.ROOT_ADMIN_RESET === "true" });
console.log(`Root admin ready: ${row.email}. Sign in at the root admin panel (two-step sign-in can be switched on under Security).`);
process.exit(0);
export {};
