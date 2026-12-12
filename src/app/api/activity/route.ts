import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentStudent } from "@/lib/auth";

export const runtime = "nodejs";

const activitySchema = z.object({
  friendId: z.string().trim().min(1),
  type: z.enum(["TYPING", "RECORDING", "IMAGE"]),
});

async function areFriends(studentId: string, friendId: string) {
  return Boolean(
    await prisma.friendRequest.findFirst({
      where: {
        status: "ACCEPTED",
        OR: [
          { senderId: studentId, receiverId: friendId },
          { senderId: friendId, receiverId: studentId },
        ],
      },
      select: { id: true },
    })
  );
}

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) {
      return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    }

    const result = activitySchema.safeParse(await request.json());
    if (!result.success || result.data.friendId === student.id) {
      return NextResponse.json({ message: "A valid friend and activity are required." }, { status: 400 });
    }

    const { friendId, type } = result.data;
    if (!(await areFriends(student.id, friendId))) {
      return NextResponse.json({ message: "You can only share activity with accepted friends." }, { status: 403 });
    }

    await prisma.chatActivity.upsert({
      where: { actorId_recipientId: { actorId: student.id, recipientId: friendId } },
      create: { actorId: student.id, recipientId: friendId, type },
      update: { type, updatedAt: new Date() },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Publish chat activity error:", error);
    return NextResponse.json({ message: "Unable to update chat activity." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) {
      return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    }

    const result = z.object({ friendId: z.string().trim().min(1) }).safeParse(await request.json());
    if (!result.success) {
      return NextResponse.json({ message: "A valid friend is required." }, { status: 400 });
    }

    await prisma.chatActivity.deleteMany({
      where: { actorId: student.id, recipientId: result.data.friendId },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Clear chat activity error:", error);
    return NextResponse.json({ message: "Unable to clear chat activity." }, { status: 500 });
  }
}
