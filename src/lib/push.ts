import { sendNotification, setVapidDetails } from "web-push";
import { prisma } from "@/lib/prisma";

type PushPayload = {
  title: string;
  body: string;
  url: string;
  messageId: string;
  friendId: string;
};

let pushTableReady: Promise<void> | null = null;

// The existing project has no migration history. Create this additive table
// lazily so enabling push remains safe on databases that predate Web Push.
export function ensurePushSubscriptionsTable() {
  if (!pushTableReady) {
    pushTableReady = (async () => {
      // Prisma sends each raw query as a prepared statement. PostgreSQL does
      // not allow multiple SQL commands in one prepared statement, so these
      // must remain separate queries.
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PushSubscription" (
          "id" TEXT NOT NULL,
          "endpoint" TEXT NOT NULL,
          "p256dh" TEXT NOT NULL,
          "auth" TEXT NOT NULL,
          "studentId" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "PushSubscription_endpoint_key" UNIQUE ("endpoint"),
          CONSTRAINT "PushSubscription_studentId_fkey"
            FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "PushSubscription_studentId_idx"
          ON "PushSubscription" ("studentId");
      `);
    })();
  }
  return pushTableReady;
}

function configureWebPush() {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (!subject || !publicKey || !privateKey) return false;
  setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export async function sendPushToStudent(studentId: string, payload: PushPayload) {
  if (!configureWebPush()) return;

  await ensurePushSubscriptionsTable();

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { studentId },
  });

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(payload)
        );
      } catch (error) {
        const statusCode =
          typeof error === "object" && error !== null && "statusCode" in error
            ? error.statusCode
            : undefined;

        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: subscription.id } });
          return;
        }

        console.error("Push notification delivery failed:", error);
      }
    })
  );
}
