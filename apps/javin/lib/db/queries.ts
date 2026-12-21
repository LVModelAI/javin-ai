import "server-only";

import { genSaltSync, hashSync } from "bcrypt-ts";
import { and, asc, desc, eq, gt, gte, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as Sentry from "@sentry/nextjs";
import { GUEST_DAILY_TOTAL_LIMIT, GUEST_MESSAGE_LIMIT } from "@/lib/guest";
import {
  user,
  chat,
  type User,
  document,
  type Suggestion,
  suggestion,
  type Message,
  message,
  vote,
  password_reset_tokens,
  ToolTracking,
  toolTracking,
} from "./schema";

// Optionally, if not using email/pass login, you can
// use the Drizzle adapter for Auth.js / NextAuth
// https://authjs.dev/reference/adapter/drizzle

// biome-ignore lint: Forbidden non-null assertion.
const client = postgres(process.env.POSTGRES_URL!);
const db = drizzle(client);

export async function getUser(email: string): Promise<Array<User>> {
  try {
    return await db.select().from(user).where(eq(user.email, email));
  } catch (error) {
    console.error("Failed to get user from database");
    Sentry.captureException(error);
    throw error;
  }
}
export async function getUserById(id: string): Promise<Array<User>> {
  try {
    return await db.select().from(user).where(eq(user.id, id));
  } catch (error) {
    console.error("Failed to get user from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function createUser(
  id: string | null,
  email: string,
  password: string | null
) {
  const salt = genSaltSync(10);
  const hash = password ? hashSync(password, salt) : null;

  try {
    if (id) {
      return await db.insert(user).values({ id, email, password: hash });
    } else {
      return await db.insert(user).values({ email, password: hash });
    }
  } catch (error) {
    console.error("Failed to create user in database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function saveChat({
  id,
  userId,
  title,
}: {
  id: string;
  userId: string;
  title: string;
}) {
  try {
    return await db.insert(chat).values({
      id,
      createdAt: new Date(),
      userId,
      title,
    });
  } catch (error) {
    console.error("Failed to save chat in database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function updateUserPassword(email: string, newPassword: string) {
  const salt = genSaltSync(10);
  const hash = hashSync(newPassword, salt);

  try {
    return await db
      .update(user)
      .set({ password: hash })
      .where(eq(user.email, email));
  } catch (error) {
    console.error("Failed to update user password in database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function savePasswordResetToken(email: string, token: string) {
  await db
    .insert(password_reset_tokens)
    .values({ email, token, expiry: new Date(Date.now() + 3600000) })
    .onConflictDoUpdate({
      target: password_reset_tokens.email,
      set: { token, expiry: new Date(Date.now() + 3600000) },
    });
}

export async function getPasswordResetToken(token: string) {
  try {
    const [resetToken] = await db
      .select()
      .from(password_reset_tokens)
      .where(eq(password_reset_tokens.token, token));

    return resetToken;
  } catch (error) {
    console.error("Failed to get password reset token from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function getPasswordResetTokenUsingEmail(email: string) {
  try {
    const [token] = await db
      .select()
      .from(password_reset_tokens)
      .where(eq(password_reset_tokens.email, email));
    return token;
  } catch (error) {
    console.error("Failed to get password reset token from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function deletePasswordResetToken(token: string) {
  try {
    return await db
      .delete(password_reset_tokens)
      .where(eq(password_reset_tokens.token, token));
  } catch (error) {
    console.error("Failed to delete password reset token from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function deleteChatById({ id }: { id: string }) {
  try {
    await db.delete(vote).where(eq(vote.chatId, id));
    await db.delete(message).where(eq(message.chatId, id));

    return await db.delete(chat).where(eq(chat.id, id));
  } catch (error) {
    console.error("Failed to delete chat by id from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function getChatsByUserId({ id }: { id: string }) {
  try {
    return await db
      .select()
      .from(chat)
      .where(eq(chat.userId, id))
      .orderBy(desc(chat.createdAt))
      .limit(20);
  } catch (error) {
    console.error("Failed to get chats by user from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function getChatById({ id }: { id: string }) {
  try {
    const [selectedChat] = await db.select().from(chat).where(eq(chat.id, id));
    return selectedChat;
  } catch (error) {
    console.error("Failed to get chat by id from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function saveToolTracking({
  toolTrackingData,
}: {
  toolTrackingData: ToolTracking;
}) {
  try {
    return await db.insert(toolTracking).values(toolTrackingData);
  } catch (error) {
    console.error("Failed to save tool tracking data in database", error);
    Sentry.captureException(error);
    throw error;
  }
}

export async function saveMessages({ messages }: { messages: Array<Message> }) {
  try {
    return await db.insert(message).values(messages);
  } catch (error) {
    console.error("Failed to save messages in database", error);
    Sentry.captureException(error);
    throw error;
  }
}

export async function getMessagesByChatId({ id }: { id: string }) {
  try {
    return await db
      .select()
      .from(message)
      .where(eq(message.chatId, id))
      .orderBy(asc(message.createdAt));
  } catch (error) {
    console.error("Failed to get messages by chat id from database", error);
    Sentry.captureException(error);
    throw error;
  }
}

export async function voteMessage({
  chatId,
  messageId,
  type,
}: {
  chatId: string;
  messageId: string;
  type: "up" | "down";
}) {
  try {
    const [existingVote] = await db
      .select()
      .from(vote)
      .where(and(eq(vote.messageId, messageId)));

    if (existingVote) {
      return await db
        .update(vote)
        .set({ isUpvoted: type === "up" })
        .where(and(eq(vote.messageId, messageId), eq(vote.chatId, chatId)));
    }
    return await db.insert(vote).values({
      chatId,
      messageId,
      isUpvoted: type === "up",
    });
  } catch (error) {
    console.error("Failed to upvote message in database", error);
    Sentry.captureException(error);
    throw error;
  }
}

export async function getVotesByChatId({ id }: { id: string }) {
  try {
    return await db.select().from(vote).where(eq(vote.chatId, id));
  } catch (error) {
    console.error("Failed to get votes by chat id from database", error);
    Sentry.captureException(error);
    throw error;
  }
}

// export async function saveDocument({
//   id,
//   title,
//   kind,
//   content,
//   userId,
// }: {
//   id: string;
//   title: string;
//   kind: BlockKind;
//   content: string;
//   userId: string;
// }) {
//   try {
//     return await db.insert(document).values({
//       id,
//       title,
//       kind,
//       content,
//       userId,
//       createdAt: new Date(),
//     });
//   } catch (error) {
//     console.error("Failed to save document in database");
//     throw error;
//   }
// }

export async function getDocumentsById({ id }: { id: string }) {
  try {
    const documents = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .orderBy(asc(document.createdAt));

    return documents;
  } catch (error) {
    console.error("Failed to get document by id from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function getDocumentById({ id }: { id: string }) {
  try {
    const [selectedDocument] = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .orderBy(desc(document.createdAt));

    return selectedDocument;
  } catch (error) {
    console.error("Failed to get document by id from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function deleteDocumentsByIdAfterTimestamp({
  id,
  timestamp,
}: {
  id: string;
  timestamp: Date;
}) {
  try {
    await db
      .delete(suggestion)
      .where(
        and(
          eq(suggestion.documentId, id),
          gt(suggestion.documentCreatedAt, timestamp)
        )
      );

    return await db
      .delete(document)
      .where(and(eq(document.id, id), gt(document.createdAt, timestamp)));
  } catch (error) {
    console.error(
      "Failed to delete documents by id after timestamp from database"
    );
    Sentry.captureException(error);
    throw error;
  }
}

export async function saveSuggestions({
  suggestions,
}: {
  suggestions: Array<Suggestion>;
}) {
  try {
    return await db.insert(suggestion).values(suggestions);
  } catch (error) {
    console.error("Failed to save suggestions in database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function getSuggestionsByDocumentId({
  documentId,
}: {
  documentId: string;
}) {
  try {
    return await db
      .select()
      .from(suggestion)
      .where(and(eq(suggestion.documentId, documentId)));
  } catch (error) {
    console.error(
      "Failed to get suggestions by document version from database"
    );
    Sentry.captureException(error);
    throw error;
  }
}

export async function getMessageById({ id }: { id: string }) {
  try {
    return await db.select().from(message).where(eq(message.id, id));
  } catch (error) {
    console.error("Failed to get message by id from database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function deleteMessagesByChatIdAfterTimestamp({
  chatId,
  timestamp,
}: {
  chatId: string;
  timestamp: Date;
}) {
  try {
    const messagesToDelete = await db
      .select({ id: message.id })
      .from(message)
      .where(
        and(eq(message.chatId, chatId), gte(message.createdAt, timestamp))
      );

    const messageIds = messagesToDelete.map((message) => message.id);

    if (messageIds.length > 0) {
      await db
        .delete(vote)
        .where(
          and(eq(vote.chatId, chatId), inArray(vote.messageId, messageIds))
        );

      return await db
        .delete(message)
        .where(
          and(eq(message.chatId, chatId), inArray(message.id, messageIds))
        );
    }
  } catch (error) {
    console.error(
      "Failed to delete messages by id after timestamp from database"
    );
    Sentry.captureException(error);
    throw error;
  }
}

export async function updateChatVisiblityById({
  chatId,
  visibility,
}: {
  chatId: string;
  visibility: "private" | "public";
}) {
  try {
    return await db.update(chat).set({ visibility }).where(eq(chat.id, chatId));
  } catch (error) {
    console.error("Failed to update chat visibility in database");
    Sentry.captureException(error);
    throw error;
  }
}

export async function decrementRemainingMessageCount(userId: string) {
  await db
    .update(user)
    .set({
      dailyMessageRemaining: sql`${user.dailyMessageRemaining} - 1`,
      messageCount: sql`${user.messageCount} + 1`,
    })
    .where(eq(user.id, userId));
}
export async function resetRemainingMessageCountForEveryone() {
  await db.update(user).set({
    dailyMessageRemaining: sql`CASE WHEN tier = 'free' THEN ${process.env.FREE_USER_MESSAGE_LIMIT} WHEN tier = 'pro' THEN ${process.env.PRO_USER_MESSAGE_LIMIT} WHEN tier = 'guest' THEN ${GUEST_MESSAGE_LIMIT} ELSE ${user.dailyMessageRemaining} END`,
  });
}

/**
 * Takes one message from a guest's daily allowance, creating the guest on first
 * use. Counted before the model runs, so parallel requests cannot overspend.
 */
export async function claimGuestMessage(
  guestId: string
): Promise<"ok" | "guest-limit" | "total-limit"> {
  const [{ used }] = await db
    .select({
      used: sql<number>`COALESCE(SUM(${GUEST_MESSAGE_LIMIT}::int - ${user.dailyMessageRemaining}), 0)::int`,
    })
    .from(user)
    .where(eq(user.tier, "guest"));
  if (used >= GUEST_DAILY_TOTAL_LIMIT) return "total-limit";

  await db
    .insert(user)
    .values({
      id: guestId,
      tier: "guest",
      dailyMessageRemaining: GUEST_MESSAGE_LIMIT,
    })
    .onConflictDoNothing({ target: user.id });

  const claimed = await db
    .update(user)
    .set({
      dailyMessageRemaining: sql`${user.dailyMessageRemaining} - 1`,
      messageCount: sql`${user.messageCount} + 1`,
    })
    .where(and(eq(user.id, guestId), gt(user.dailyMessageRemaining, 0)))
    .returning({ id: user.id });
  return claimed.length > 0 ? "ok" : "guest-limit";
}


export async function getMessageCount(userId: string): Promise<number> {
  const result = await db
    .select({ messageCount: user.messageCount })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (result.length === 0) {
    throw new Error("User not found");
  }
  return result[0].messageCount;
}
export async function getUserTier(userId: string) {
  const result = await db
    .select({ tier: user.tier })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (result.length === 0) {
    throw new Error("User not found");
  }
  return result[0].tier;
}
