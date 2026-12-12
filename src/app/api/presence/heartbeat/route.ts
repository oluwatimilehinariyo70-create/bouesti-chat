import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentStudent } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST() {
  try {
    const student = await getCurrentStudent();

    if (!student) {
      return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    }

    const lastActiveAt = new Date();
    await prisma.student.update({
      where: { id: student.id },
      data: { lastActiveAt },
      select: { id: true },
    });

    return NextResponse.json({ lastActiveAt });
  } catch (error) {
    console.error("Presence heartbeat error:", error);
    return NextResponse.json(
      { message: "Unable to update your online status." },
      { status: 500 }
    );
  }
}
