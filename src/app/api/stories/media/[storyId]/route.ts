import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
type Context = { params: Promise<{ storyId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const { storyId } = await context.params;
    const story = await prisma.story.findFirst({
      where: { id: storyId, expiresAt: { gt: new Date() } },
      select: { authorId: true, mediaPath: true },
    });
    if (!story) return NextResponse.json({ message: "Story not found or expired." }, { status: 404 });
    if (story.authorId !== student.id) {
      const friendship = await prisma.friendRequest.findFirst({
        where: { status: "ACCEPTED", OR: [{ senderId: student.id, receiverId: story.authorId }, { senderId: story.authorId, receiverId: student.id }] },
        select: { id: true },
      });
      if (!friendship) return NextResponse.json({ message: "This story is only available to accepted friends." }, { status: 403 });
    }
    if (!story.mediaPath.startsWith("stories/") || story.mediaPath.includes("..") || story.mediaPath.startsWith("/")) {
      return NextResponse.json({ message: "Invalid story media reference." }, { status: 400 });
    }
    const result = await get(story.mediaPath, { access: "private", ifNoneMatch: request.headers.get("if-none-match") ?? undefined });
    if (!result) return NextResponse.json({ message: "Story media not found." }, { status: 404 });
    if (result.statusCode === 304) return new Response(null, { status: 304, headers: { ETag: result.blob.etag, "Cache-Control": "private, no-store" } });
    return new Response(result.stream, {
      status: 200,
      headers: {
        "Content-Type": result.blob.contentType || "image/jpeg",
        "Content-Length": String(result.blob.size),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        ETag: result.blob.etag,
      },
    });
  } catch (error) {
    console.error("Story media route error:", error);
    return NextResponse.json({ message: "Unable to load story media." }, { status: 500 });
  }
}
