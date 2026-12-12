import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const commentSchema = z.object({
  postId: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1).max(1000),
});

const studentSelect = {
  id: true,
  fullName: true,
  department: true,
  level: true,
  profileImageUrl: true,
} as const;

export async function GET(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const postId = searchParams.get("postId")?.trim() ?? "";
    const cursor = searchParams.get("cursor")?.trim() || undefined;
    const post = await prisma.campusPost.findUnique({ where: { id: postId }, select: { id: true } });
    if (!post) return NextResponse.json({ message: "This post no longer exists." }, { status: 404 });

    const comments = await prisma.campusComment.findMany({
      where: { postId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 31,
      select: { id: true, content: true, createdAt: true, author: { select: studentSelect } },
    });
    const hasMore = comments.length > 30;
    const page = hasMore ? comments.slice(0, 30) : comments;
    return NextResponse.json({ comments: page, nextCursor: hasMore ? page.at(-1)?.id ?? null : null });
  } catch (error) {
    console.error("Feed comments GET error:", error);
    return NextResponse.json({ message: "Unable to load comments right now." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    const parsed = commentSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: "Comments must be between 1 and 1,000 characters." }, { status: 400 });

    const post = await prisma.campusPost.findUnique({ where: { id: parsed.data.postId }, select: { id: true } });
    if (!post) return NextResponse.json({ message: "This post no longer exists." }, { status: 404 });

    const comment = await prisma.campusComment.create({
      data: { postId: post.id, authorId: student.id, content: parsed.data.content },
      select: { id: true, content: true, createdAt: true, author: { select: studentSelect } },
    });
    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    console.error("Feed comment creation error:", error);
    return NextResponse.json({ message: "Unable to add your comment right now." }, { status: 500 });
  }
}
