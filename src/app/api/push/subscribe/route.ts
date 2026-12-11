import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentStudent } from "@/lib/auth";
import { ensurePushSubscriptionsTable } from "@/lib/push";

export const runtime = "nodejs";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(500),
    auth: z.string().min(1).max(500),
  }),
});

export async function POST(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });

    const result = subscriptionSchema.safeParse(await request.json());
    if (!result.success) return NextResponse.json({ message: "Invalid push subscription." }, { status: 400 });

    await ensurePushSubscriptionsTable();
    const { endpoint, keys } = result.data;
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, studentId: student.id },
      update: { p256dh: keys.p256dh, auth: keys.auth, studentId: student.id },
    });

    return NextResponse.json({ message: "Push notifications enabled." });
  } catch (error) {
    console.error("Save push subscription error:", error);
    return NextResponse.json({ message: "Unable to enable push notifications." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const student = await getCurrentStudent();
    if (!student) return NextResponse.json({ message: "Please log in first." }, { status: 401 });
    const body = z.object({ endpoint: z.string().url().max(2000) }).safeParse(await request.json());
    if (!body.success) return NextResponse.json({ message: "Invalid push subscription." }, { status: 400 });

    await ensurePushSubscriptionsTable();
    await prisma.pushSubscription.deleteMany({
      where: { endpoint: body.data.endpoint, studentId: student.id },
    });
    return NextResponse.json({ message: "Push notifications disabled." });
  } catch (error) {
    console.error("Delete push subscription error:", error);
    return NextResponse.json({ message: "Unable to disable push notifications." }, { status: 500 });
  }
}
