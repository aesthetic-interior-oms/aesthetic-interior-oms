import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireMobileAuth } from "@/lib/mobile-auth";
import { compareVersionsDesc, isVersionOlder } from "@/lib/app-version";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResult = await requireMobileAuth(request);
  if (!authResult.ok) {
    return authResult.response;
  }

  // Record mobile activity timestamp
  const platformHeader = request.headers.get("x-platform");
  const appVersionHeader = request.headers.get("x-app-version")?.trim() || null;
  const deviceModelHeader = request.headers.get("x-device-model");

  prisma.user.update({
    where: { id: authResult.user.id },
    data: {
      lastMobileActiveAt: new Date(),
      ...(platformHeader ? { mobilePlatform: platformHeader.trim().toLowerCase() } : {}),
      ...(appVersionHeader ? { mobileAppVersion: appVersionHeader } : {}),
      ...(deviceModelHeader ? { mobileDeviceModel: deviceModelHeader.trim() } : {}),
    },
  }).catch((err) => {
    console.warn("[GET /api/mobile/auth/me] Could not update lastMobileActiveAt:", err);
  });

  // Determine latest mobile app version (env override or highest seen across active users)
  let latestVersion = process.env.MOBILE_LATEST_APP_VERSION?.trim() || null;
  if (!latestVersion) {
    const distinctVersions = await prisma.user.findMany({
      where: { isActive: true, mobileAppVersion: { not: null } },
      distinct: ["mobileAppVersion"],
      select: { mobileAppVersion: true },
    });
    const sorted = distinctVersions
      .map((u) => u.mobileAppVersion?.trim())
      .filter((v): v is string => Boolean(v))
      .sort(compareVersionsDesc);
    latestVersion = sorted[0] ?? null;
  }

  const minVersion = process.env.MOBILE_MIN_APP_VERSION?.trim() || null;
  const updateAvailable = Boolean(
    appVersionHeader && latestVersion && isVersionOlder(appVersionHeader, latestVersion),
  );
  const forceUpdate = Boolean(
    appVersionHeader && minVersion && isVersionOlder(appVersionHeader, minVersion),
  );

  return NextResponse.json({
    ok: true,
    user: authResult.user,
    appUpdate: latestVersion
      ? {
          latestVersion,
          currentVersion: appVersionHeader,
          updateAvailable,
          forceUpdate,
          message:
            process.env.MOBILE_UPDATE_MESSAGE?.trim() ||
            `A new version (v${latestVersion}) of Aesthetic OMS is available. Please install the latest APK shared on WhatsApp.`,
        }
      : null,
  });
}
