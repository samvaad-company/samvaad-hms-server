/** The people of the caller's hospital they can chat with. */
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { requireSession } from "@/auth/server";
import { noStore } from "@/http/chat-body";
import { listPeople } from "@/services/team-chat-service";

export const GET = withRoute(async () => noStore(ok(await listPeople(await requireSession()))));
