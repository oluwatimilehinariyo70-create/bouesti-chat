import { NextResponse } from "next/server";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ storyId: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const { storyId } = await context.params;
    const story = await prisma.story.findUnique({ where: { id: storyId }, select: { authorId: true, expiresAt: true } });
    if (!story || story.expiresAt <= new Date()) return NextResponse.json({ message: "Story not found or expired." }, { status: 404 });
    if (story.authorId !== student.id) return NextResponse.json({ message: "Only the story owner can see viewers." }, { status: 403 });
    const views = await prisma.storyView.findMany({
      where: { storyId }, orderBy: { createdAt: "desc" }, take: 100,
      select: { createdAt: true, viewer: { select: { id: true, fullName: true, profileImageUrl: true, department: true, level: true } } },
    });
    return NextResponse.json({ views });
  } catch (error) {
    console.error("Story viewers error:", error);
    return NextResponse.json({ message: "Unable to load story viewers." }, { status: 500 });
  }
}
