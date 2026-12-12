import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getCurrentStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ postId: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    const { postId } = await context.params;
    const post = await prisma.campusPost.findUnique({
      where: { id: postId },
      select: { imageUrl: true },
    });
    if (!post?.imageUrl) return NextResponse.json({ message: "Image not found." }, { status: 404 });

    if (!post.imageUrl.startsWith("feed/") || post.imageUrl.includes("..") || post.imageUrl.startsWith("/")) {
      return NextResponse.json({ message: "Invalid image reference." }, { status: 400 });
    }

    const result = await get(post.imageUrl, {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    });
    if (!result) return NextResponse.json({ message: "Image not found in storage." }, { status: 404 });
    if (result.statusCode === 304) {
      return new Response(null, { status: 304, headers: { ETag: result.blob.etag, "Cache-Control": "private, no-cache" } });
    }

    return new Response(result.stream, {
      status: 200,
      headers: {
        "Content-Type": result.blob.contentType || "image/jpeg",
        "Content-Length": String(result.blob.size),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-cache",
        ETag: result.blob.etag,
      },
    });
  } catch (error) {
    console.error("Feed media route error:", error);
    return NextResponse.json({ message: "Unable to load this image right now." }, { status: 500 });
  }
}
