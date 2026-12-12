import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const reactionSchema = z.object({
  messageId: z.string().trim().min(1),
  emoji: z
    .string()
    .trim()
    .min(1)
    .max(16)
    .refine((value) => !/[\u0000-\u001f\u007f\s]/u.test(value), {
      message: "Emoji must be a single reaction without spaces.",
    })
    .refine((value) => /\p{Extended_Pictographic}/u.test(value), {
      message: "Choose an emoji reaction.",
    }),
});

function errorResponse(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

async function getReactions(messageId: string) {
  return prisma.messageReaction.findMany({
    where: { messageId },
    select: { id: true, studentId: true, emoji: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return errorResponse("Please log in first.", 401);

    const parsed = reactionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return errorResponse("Choose a valid emoji reaction.", 400);
    }

    const { messageId, emoji } = parsed.data;
    const message = await prisma.message.findFirst({
      where: {
        id: messageId,
        OR: [{ senderId: student.id }, { receiverId: student.id }],
      },
      select: { id: true },
    });

    if (!message) {
      return errorResponse("You cannot react to this message.", 403);
    }

    const existing = await prisma.messageReaction.findUnique({
      where: { messageId_studentId: { messageId, studentId: student.id } },
      select: { id: true, emoji: true },
    });

    if (existing?.emoji === emoji) {
      await prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      await prisma.messageReaction.upsert({
        where: { messageId_studentId: { messageId, studentId: student.id } },
        create: { messageId, studentId: student.id, emoji },
        update: { emoji },
      });
    }

    return NextResponse.json({ reactions: await getReactions(messageId) });
  } catch (error) {
    console.error("Message reaction error:", error);
    return errorResponse("Unable to update this reaction right now.", 500);
  }
}
