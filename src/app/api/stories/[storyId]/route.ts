import { del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
type Context = { params: Promise<{ storyId: string }> };

export async function DELETE(_request: Request, context: Context) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const { storyId } = await context.params;
    const story = await prisma.story.findUnique({ where: { id: storyId }, select: { id: true, authorId: true, mediaPath: true } });
    if (!story) return NextResponse.json({ message: "Story not found." }, { status: 404 });
    if (story.authorId !== student.id) return NextResponse.json({ message: "You can only delete your own stories." }, { status: 403 });
    await prisma.story.delete({ where: { id: story.id } });
    await del(story.mediaPath).catch((error) => console.error("Story blob cleanup failed:", error));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Story DELETE error:", error);
    return NextResponse.json({ message: "Unable to delete this story." }, { status: 500 });
  }
}
