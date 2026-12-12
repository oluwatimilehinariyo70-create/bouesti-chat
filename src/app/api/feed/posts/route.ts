import { put } from "@vercel/blob";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_POST_LENGTH = 2000;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const postJsonSchema = z.object({
  content: z.string().trim().min(1).max(MAX_POST_LENGTH),
});

const studentSelect = {
  id: true,
  fullName: true,
  department: true,
  level: true,
  profileImageUrl: true,
} as const;

function errorResponse(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

function extensionFor(type: string) {
  return ({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  } as Record<string, string>)[type] ?? "img";
}

async function validImage(file: File) {
  if (!allowedImageTypes.includes(file.type)) return false;
  if (file.size === 0 || file.size > MAX_IMAGE_SIZE) return false;

  const bytes = Buffer.from(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (file.type === "image/png") {
    return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (file.type === "image/webp") {
    return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  }
  return true;
}

export async function GET(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return errorResponse("Please log in to view the feed.", 401);

    const { searchParams } = new URL(request.url);
    const cursor = searchParams.get("cursor")?.trim() || undefined;
    const requestedLimit = Number(searchParams.get("limit") ?? "10");
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), 20)
      : 10;

    const posts = await prisma.campusPost.findMany({
      where: { type: "POST" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
      select: {
        id: true,
        content: true,
        type: true,
        imageUrl: true,
        createdAt: true,
        updatedAt: true,
        author: { select: studentSelect },
        comments: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 3,
          select: {
            id: true,
            content: true,
            createdAt: true,
            author: { select: studentSelect },
          },
        },
        _count: { select: { likes: true, comments: true } },
        likes: {
          where: { studentId: student.id },
          select: { id: true },
        },
      },
    });

    const hasMore = posts.length > limit;
    const page = hasMore ? posts.slice(0, limit) : posts;

    return NextResponse.json({
      currentStudentId: student.id,
      posts: page.map(({ likes, _count, ...post }) => ({
        ...post,
        imageUrl: Boolean(post.imageUrl),
        likeCount: _count.likes,
        commentCount: _count.comments,
        likedByCurrentStudent: likes.length > 0,
      })),
      nextCursor: hasMore ? page.at(-1)?.id ?? null : null,
    });
  } catch (error) {
    console.error("Feed posts GET error:", error);
    return errorResponse("Unable to load the campus feed right now.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return errorResponse("Please log in to publish a post.", 401);

    const contentType = request.headers.get("content-type") ?? "";
    let content = "";
    let file: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      content = typeof formData.get("content") === "string" ? String(formData.get("content")).trim() : "";
      const candidate = formData.get("image");
      file = candidate instanceof File ? candidate : null;
    } else {
      const parsed = postJsonSchema.safeParse(await request.json());
      if (!parsed.success) return errorResponse("Write a post of 1–2,000 characters.", 400);
      content = parsed.data.content;
    }

    if (!content || content.length > MAX_POST_LENGTH) {
      return errorResponse("Write a post of 1–2,000 characters.", 400);
    }

    let imageUrl: string | undefined;
    if (file) {
      if (!(await validImage(file))) {
        return errorResponse("Choose a valid JPEG, PNG, WebP, or GIF image up to 5 MB.", 400);
      }

      const blob = await put(
        `feed/${student.id}/${randomUUID()}.${extensionFor(file.type)}`,
        file,
        {
          access: "private",
          contentType: file.type,
          addRandomSuffix: false,
        }
      );
      imageUrl = blob.pathname;
    }

    const post = await prisma.campusPost.create({
      data: {
        content,
        authorId: student.id,
        type: "POST",
        imageUrl,
      },
      select: { id: true, content: true, type: true, imageUrl: true, createdAt: true },
    });

    return NextResponse.json(
      { post: { ...post, imageUrl: Boolean(post.imageUrl) } },
      { status: 201 }
    );
  } catch (error) {
    console.error("Feed post creation error:", error);
    return errorResponse("Unable to publish your post right now.", 500);
  }
}
