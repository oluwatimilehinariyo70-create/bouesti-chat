import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentStudent } from "@/lib/auth";

export const runtime = "nodejs";

// This feed never marks messages as read. Conversation GET owns read receipts.
export async function GET(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const value = searchParams.get("after");
    const date = value ? new Date(value) : null;
    const after = date && !Number.isNaN(date.getTime()) ? date : null;
    const friendships = await prisma.friendRequest.findMany({
      where: { status: "ACCEPTED", OR: [{ senderId: student.id }, { receiverId: student.id }] },
      select: { senderId: true, receiverId: true },
    });
    const friendIds = friendships.map((friendship) =>
      friendship.senderId === student.id ? friendship.receiverId : friendship.senderId
    );
    const messages = friendIds.length
      ? await prisma.message.findMany({
          where: {
            receiverId: student.id,
            senderId: { in: friendIds },
            ...(after ? { createdAt: { gte: after } } : {}),
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 100,
          select: {
            id: true, content: true, type: true, createdAt: true,
            sender: { select: { id: true, fullName: true } },
          },
        })
      : [];
    return NextResponse.json({ messages });
  } catch (error) {
    console.error("Get message notifications error:", error);
    return NextResponse.json({ message: "Unable to load message notifications." }, { status: 500 });
  }
}
