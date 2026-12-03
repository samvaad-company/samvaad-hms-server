/** Staff chat (/api/team-chat/*), shared by the server and the web app. */
export type ChatKind = "everyone" | "direct" | "group";

/** Accounts that are not employees of the hospital (outside partners, the platform operator) have no staff chat. */
const NOT_STAFF_ROLES = ["Platform Admin", "Radiology Partner", "Lab Partner"];
export const hasStaffChat = (account: { hospitalId: number | null; role: string }): boolean => account.hospitalId != null && !NOT_STAFF_ROLES.includes(account.role);

export const CHAT_MESSAGE_MAX = 4000;
export const CHAT_GROUP_NAME_MAX = 60;

/** Someone in the hospital you can chat with. Only what the chat needs: never email or other account details. */
export interface ChatPersonDTO {
  id: number;
  name: string;
  role: string;
}

export interface ChatMessageDTO {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface ChatConversationDTO {
  id: number;
  kind: ChatKind;
  /** The channel's name, the group's name, or the other person's name. */
  title: string;
  /** A one-to-one chat: the other person, and whether their account is still active. */
  peer: (ChatPersonDTO & { active: boolean }) | null;
  /** A group: its members (empty for other kinds). */
  members: (ChatPersonDTO & { admin: boolean })[];
  /** Whether you may rename the group or change its members. */
  canManage: boolean;
  unread: number;
  lastMessage: ChatMessageDTO | null;
}

export interface ChatMessagePageDTO {
  /** Oldest first. */
  messages: ChatMessageDTO[];
  /** There are older (or, with ?after=, newer) messages beyond this page. */
  hasMore: boolean;
}
