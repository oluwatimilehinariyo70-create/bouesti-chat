import { put, del } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const captionSchema = z.string().trim().max(140).optional().default("");

const studentSelect = { id: true, fullName: true, department: true, level: true, profileImageUrl: true } as const;

async function acceptedFriendIds(studentId: string) {
  const records = await prisma.friendRequest.findMany({
    where: { status: "ACCEPTED", OR: [{ senderId: studentId }, { receiverId: studentId }] },
    select: { senderId: true, receiverId: true },
  });
  return records.map((record) => record.senderId === studentId ? record.receiverId : record.senderId);
}

async function validImage(file: File) {
  if (!allowedTypes.includes(file.type) || file.size < 1 || file.size > MAX_IMAGE_SIZE) return false;
  const bytes = Buffer.from(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (file.type === "image/webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  return true;
}

function extensionFor(type: string) {
  return ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[type] ?? "img";
}

export async function GET() {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    // Opportunistically clean up expired stories and their private media.
    const expired = await prisma.story.findMany({
      where: { expiresAt: { lte: new Date() } },
      orderBy: { expiresAt: "asc" },
      take: 50,
      select: { id: true, mediaPath: true },
    });
    for (const item of expired) {
      try {
        await del(item.mediaPath);
        await prisma.story.deleteMany({ where: { id: item.id, expiresAt: { lte: new Date() } } });
      } catch (cleanupError) {
        console.error("Expired story cleanup deferred:", cleanupError);
      }
    }

    const friendIds = await acceptedFriendIds(student.id);
    const stories = await prisma.story.findMany({
      where: { expiresAt: { gt: new Date() }, authorId: { in: [student.id, ...friendIds] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true, caption: true, createdAt: true, expiresAt: true,
        author: { select: studentSelect },
        views: { where: { viewerId: student.id }, select: { id: true } },
        reactions: { select: { emoji: true, studentId: true } },
        _count: { select: { views: true } },
      },
    });

    const grouped = new Map<string, { author: typeof stories[number]["author"]; stories: Array<Record<string, unknown>>; latestAt: Date }>();
    for (const story of stories) {
      const existing = grouped.get(story.authorId);
      const item = {
        id: story.id,
        caption: story.caption,
        createdAt: story.createdAt,
        expiresAt: story.expiresAt,
        viewedByMe: story.views.length > 0,
        viewCount: story._count.views,
        myReaction: story.reactions.find((reaction) => reaction.studentId === student.id)?.emoji ?? null,
        reactionCounts: story.reactions.reduce<Record<string, number>>((counts, reaction) => {
          counts[reaction.emoji] = (counts[reaction.emoji] ?? 0) + 1;
          return counts;
        }, {}),
      };
      if (existing) {
        existing.stories.push(item);
        if (story.createdAt > existing.latestAt) existing.latestAt = story.createdAt;
      } else {
        grouped.set(story.authorId, { author: story.author, stories: [item], latestAt: story.createdAt });
      }
    }

    const result = [...grouped.values()].sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime());
    return NextResponse.json({ groups: result, currentStudentId: student.id });
  } catch (error) {
    console.error("Stories GET error:", error);
    return NextResponse.json({ message: "Unable to load stories." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in to post a story." }, { status: 401 });

    const form = await request.formData();
    const candidate = form.get("image");
    const file = candidate instanceof File ? candidate : null;
    const captionResult = captionSchema.safeParse(form.get("caption") ?? "");
    if (!captionResult.success) return NextResponse.json({ message: "Caption must be 140 characters or fewer." }, { status: 400 });
    if (!file || !(await validImage(file))) {
      return NextResponse.json({ message: "Choose a valid JPEG, PNG, WebP, or GIF image up to 5 MB." }, { status: 400 });
    }

    const blob = await put(`stories/${student.id}/${randomUUID()}.${extensionFor(file.type)}`, file, {
      access: "private", contentType: file.type, addRandomSuffix: false,
    });
    try {
      const story = await prisma.story.create({
        data: { authorId: student.id, mediaPath: blob.pathname, caption: captionResult.data || null, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
        select: { id: true, caption: true, createdAt: true, expiresAt: true },
      });
      return NextResponse.json({ story }, { status: 201 });
    } catch (error) {
      await del(blob.pathname).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error("Stories POST error:", error);
    return NextResponse.json({ message: "Unable to publish your story right now." }, { status: 500 });
  }
}
