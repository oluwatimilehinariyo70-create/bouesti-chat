import { NextResponse } from "next/server";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ storyId: string }> };
export async function POST(_request: Request, context: Context) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const { storyId } = await context.params;
    const story = await prisma.story.findFirst({ where: { id: storyId, expiresAt: { gt: new Date() } }, select: { id: true, authorId: true } });
    if (!story) return NextResponse.json({ message: "Story not found or expired." }, { status: 404 });
    if (story.authorId === student.id) return NextResponse.json({ success: true, ownStory: true, viewCount: await prisma.storyView.count({ where: { storyId } }) });
    const friendship = await prisma.friendRequest.findFirst({
      where: { status: "ACCEPTED", OR: [{ senderId: student.id, receiverId: story.authorId }, { senderId: story.authorId, receiverId: student.id }] },
      select: { id: true },
    });
    if (!friendship) return NextResponse.json({ message: "This story is only available to accepted friends." }, { status: 403 });
    await prisma.storyView.createMany({ data: [{ storyId, viewerId: student.id }], skipDuplicates: true });
    return NextResponse.json({ success: true, viewCount: await prisma.storyView.count({ where: { storyId } }) });
  } catch (error) {
    console.error("Story view error:", error);
    return NextResponse.json({ message: "Unable to record this view." }, { status: 500 });
  }
}
