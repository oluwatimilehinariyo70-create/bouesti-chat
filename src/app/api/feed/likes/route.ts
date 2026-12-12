import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const schema = z.object({ postId: z.string().trim().min(1).max(100) });

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: "A valid post ID is required." }, { status: 400 });

    const post = await prisma.campusPost.findUnique({
      where: { id: parsed.data.postId },
      select: { id: true },
    });
    if (!post) return NextResponse.json({ message: "This post no longer exists." }, { status: 404 });

    const existing = await prisma.campusPostLike.findUnique({
      where: { postId_studentId: { postId: post.id, studentId: student.id } },
      select: { id: true },
    });

    let liked: boolean;
    if (existing) {
      await prisma.campusPostLike.delete({ where: { id: existing.id } });
      liked = false;
    } else {
      await prisma.campusPostLike.create({
        data: { postId: post.id, studentId: student.id },
      });
      liked = true;
    }

    const likeCount = await prisma.campusPostLike.count({ where: { postId: post.id } });
    return NextResponse.json({ liked, likeCount });
  } catch (error) {
    console.error("Feed like error:", error);
    return NextResponse.json({ message: "Unable to update the like right now." }, { status: 500 });
  }
}
