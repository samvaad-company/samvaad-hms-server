import { mobile } from "@/mobile/gateway";

/** App: log out. The login token is stateless, so there is nothing to clear on the server; the app forgets it. */
export const POST = mobile(() => ({}));
