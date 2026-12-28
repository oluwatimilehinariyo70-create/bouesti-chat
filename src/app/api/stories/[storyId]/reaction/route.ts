import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({ emoji: z.enum(["❤️", "😂", "😮", "😢", "👍", "🔥", "🙏"]) });
type Context = { params: Promise<{ storyId: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: "Choose a valid reaction." }, { status: 400 });
    const { storyId } = await context.params;
    const story = await prisma.story.findFirst({ where: { id: storyId, expiresAt: { gt: new Date() } }, select: { authorId: true } });
    if (!story) return NextResponse.json({ message: "Story not found or expired." }, { status: 404 });
    if (story.authorId === student.id) return NextResponse.json({ message: "You cannot react to your own story." }, { status: 400 });
    const friendship = await prisma.friendRequest.findFirst({
      where: { status: "ACCEPTED", OR: [{ senderId: student.id, receiverId: story.authorId }, { senderId: story.authorId, receiverId: student.id }] },
      select: { id: true },
    });
    if (!friendship) return NextResponse.json({ message: "This story is only available to accepted friends." }, { status: 403 });
    const reaction = await prisma.storyReaction.upsert({
      where: { storyId_studentId: { storyId, studentId: student.id } },
      create: { storyId, studentId: student.id, emoji: parsed.data.emoji },
      update: { emoji: parsed.data.emoji, createdAt: new Date() },
      select: { emoji: true },
    });
    return NextResponse.json({ reaction });
  } catch (error) {
    console.error("Story reaction error:", error);
    return NextResponse.json({ message: "Unable to save reaction." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const { storyId } = await context.params;
    await prisma.storyReaction.deleteMany({ where: { storyId, studentId: student.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Story reaction removal error:", error);
    return NextResponse.json({ message: "Unable to remove reaction." }, { status: 500 });
  }
}
