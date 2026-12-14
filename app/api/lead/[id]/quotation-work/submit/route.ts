import { NextRequest, NextResponse } from "next/server";
import {
  ActivityType,
  CadSubmissionFileType,
  LeadAssignmentDepartment,
  LeadPhaseTaskStatus,
  LeadPhaseType,
  LeadStage,
  LeadSubStatus,
  NotificationType,
} from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { requireDatabaseRoles } from "@/lib/authz";
import {
  logActivity,
  logLeadSubStatusChanged,
} from "@/lib/activity-log-service";
import { ensureSeniorCrmAssignment } from "@/lib/lead-handoff";
import { sendPushToUser } from "@/lib/fcm-service";
import { recalculateQuotationUserPerformance } from "@/lib/quotation-performance";
import { isGCSUploadUrl } from "@/lib/gcs-storage";
import {
  computeDetailedQuotationDiff,
  extractQuotationItems,
  suggestQuotationVersionName,
} from "@/lib/quotation-version-impact";

type RouteContext = { params: Promise<{ id: string }> };

const POST_AGREEMENT_STAGES = new Set<LeadStage>([
  LeadStage.CONVERSION,
  LeadStage.PROJECT_SETUP,
  LeadStage.MATERIAL_PLANNING,
  LeadStage.PROCUREMENT,
  LeadStage.SITE_EXECUTION,
  LeadStage.QUALITY_CHECK,
  LeadStage.HANDOVER,
]);

type SubmitQuotationBody = {
  note?: unknown;
  files?: unknown;
  budget?: unknown;
  quotationType?: unknown;
  versionName?: unknown;        // NEW: user-provided or suggested name
  contentSnapshot?: unknown;    // NEW: full quotation JSON for snapshotting
};

// ─── Types for quotation content snapshot ────────────────────────────────────

type LineItem = {
  id?: string;
  name?: string;
  description?: string;
  quantity?: number;
  unitPrice?: number;
  total?: number;
};

type QuotationArea = {
  lineItems?: LineItem[];
};

type QuotationSection = {
  areas?: QuotationArea[];
};

type QuotationDraftContent = {
  sections?: QuotationSection[];
};

type ChangesSummary = {
  added: { name: string }[];
  removed: { name: string }[];
  modified: { name: string; field: string; oldValue: unknown; newValue: unknown }[];
  totalDiff: number;
  productCountDiff: number;
};

function extractLineItems(snapshot: unknown): LineItem[] {
  if (!snapshot || typeof snapshot !== "object") return [];
  const content = snapshot as QuotationDraftContent;
  const items: LineItem[] = [];
  for (const section of content.sections ?? []) {
    for (const area of section.areas ?? []) {
      for (const item of area.lineItems ?? []) {
        items.push(item);
      }
    }
  }
  return items;
}

function computeChangesSummary(
  current: unknown,
  previous: unknown,
): ChangesSummary {
  const currentItems = extractLineItems(current);
  const previousItems = extractLineItems(previous);

  const previousById = new Map<string, LineItem>();
  const previousByName = new Map<string, LineItem>();
  for (const item of previousItems) {
    if (item.id) previousById.set(item.id, item);
    if (item.name) previousByName.set(item.name, item);
  }

  const currentById = new Map<string, LineItem>();
  const currentByName = new Map<string, LineItem>();
  for (const item of currentItems) {
    if (item.id) currentById.set(item.id, item);
    if (item.name) currentByName.set(item.name, item);
  }

  const added: { name: string }[] = [];
  const removed: { name: string }[] = [];
  const modified: { name: string; field: string; oldValue: unknown; newValue: unknown }[] = [];

  for (const item of currentItems) {
    const prev = (item.id && previousById.get(item.id)) ||
                 (item.name && previousByName.get(item.name)) ||
                 null;
    if (!prev) {
      added.push({ name: item.name ?? "Unnamed item" });
    } else {
      if (item.quantity !== prev.quantity) {
        modified.push({ name: item.name ?? "Unnamed item", field: "quantity", oldValue: prev.quantity, newValue: item.quantity });
      }
      if (item.unitPrice !== prev.unitPrice) {
        modified.push({ name: item.name ?? "Unnamed item", field: "unitPrice", oldValue: prev.unitPrice, newValue: item.unitPrice });
      }
    }
  }

  for (const item of previousItems) {
    const curr = (item.id && currentById.get(item.id)) ||
                 (item.name && currentByName.get(item.name)) ||
                 null;
    if (!curr) {
      removed.push({ name: item.name ?? "Unnamed item" });
    }
  }

  const currentTotal = currentItems.reduce((sum, i) => sum + (i.total ?? 0), 0);
  const previousTotal = previousItems.reduce((sum, i) => sum + (i.total ?? 0), 0);

  return {
    added,
    removed,
    modified,
    totalDiff: currentTotal - previousTotal,
    productCountDiff: currentItems.length - previousItems.length,
  };
}

function suggestVersionName(
  changes: ChangesSummary,
  versionNumber: number,
  isPostAgreement: boolean,
): string {
  const { added, removed, modified } = changes;
  const totalChanges = added.length + removed.length + modified.length;

  if (versionNumber === 1 && totalChanges === 0) {
    return "Initial Quotation";
  }

  const parts: string[] = [];
  if (added.length > 0) parts.push(`Added ${added.length} item${added.length !== 1 ? "s" : ""}`);
  if (removed.length > 0) parts.push(`Removed ${removed.length} item${removed.length !== 1 ? "s" : ""}`);

  const priceChanges = modified.filter((m) => m.field === "unitPrice").length;
  const qtyChanges = modified.filter((m) => m.field === "quantity").length;
  if (priceChanges > 0) parts.push(`Modified ${priceChanges} price${priceChanges !== 1 ? "s" : ""}`);
  if (qtyChanges > 0) parts.push(`Updated ${qtyChanges} quantity${qtyChanges !== 1 ? "s" : ""}`);

  if (parts.length > 0) return parts.join(", ");
  if (isPostAgreement) return `Post-Agreement Revision ${versionNumber}`;
  return `Quotation Version ${versionNumber}`;
}

type UploadedQuotationFileMeta = {
  url: string;
  fileName: string;
  fileType: string;
  sizeBytes: number;
};

async function resolveLeadId(context: RouteContext): Promise<string | null> {
  const resolvedParams = await context.params;
  const id = resolvedParams?.id;
  if (typeof id !== "string") return null;
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toUploadedQuotationFileMeta(
  value: unknown,
): UploadedQuotationFileMeta | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const url = toOptionalString(record.url);
  const fileName = toOptionalString(record.fileName);
  const fileType =
    toOptionalString(record.fileType) ?? "application/octet-stream";
  const sizeBytes =
    typeof record.sizeBytes === "number" && Number.isFinite(record.sizeBytes)
      ? record.sizeBytes
      : 0;
  if (!url || !fileName || sizeBytes <= 0 || !isGCSUploadUrl(url, "quotation-work-submissions")) return null;
  return { url, fileName, fileType, sizeBytes };
}

function toOptionalNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value.trim().replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toQuotationType(value: unknown): "PREMIUM" | "STANDARD" | "BASIC" | "MIXED" | "PLATINUM" | "LUXURY" | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  if (normalized === "MIX") return "MIXED";
  if (
    normalized === "PREMIUM" ||
    normalized === "STANDARD" ||
    normalized === "BASIC" ||
    normalized === "MIXED" ||
    normalized === "PLATINUM" ||
    normalized === "LUXURY"
  ) {
    return normalized as "PREMIUM" | "STANDARD" | "BASIC" | "MIXED" | "PLATINUM" | "LUXURY";
  }
  return null;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireDatabaseRoles([]);
    if (!authResult.ok) return authResult.response;

    const leadId = await resolveLeadId(context);
    if (!leadId) {
      return NextResponse.json(
        { success: false, error: "Invalid lead id" },
        { status: 400 },
      );
    }

    const body = (await request
      .json()
      .catch(() => ({}))) as SubmitQuotationBody;
    const note = toOptionalString(body.note);
    const budget = toOptionalNumber(body.budget);
    const quotationType = toQuotationType(body.quotationType);
    const userVersionName = toOptionalString(body.versionName);
    const contentSnapshot: unknown =
      body.contentSnapshot !== null &&
      body.contentSnapshot !== undefined &&
      typeof body.contentSnapshot === "object"
        ? body.contentSnapshot
        : null;
    const requestedFiles = Array.isArray(body.files) ? body.files : [];
    const uploadedFiles = requestedFiles
      .map((item) => toUploadedQuotationFileMeta(item))
      .filter((item): item is UploadedQuotationFileMeta => Boolean(item));

    if (uploadedFiles.length !== requestedFiles.length) {
      return NextResponse.json(
        {
          success: false,
          error: "Each quotation file must be uploaded to Google Cloud Storage before submission",
        },
        { status: 400 },
      );
    }

    const actorDepartments = new Set(authResult.actor.userDepartments ?? []);
    const isAdminOrSr =
      actorDepartments.has("ADMIN") || actorDepartments.has("SR_CRM");
    const isPc =
      actorDepartments.has("PROJECT_COORDINATOR") ||
      actorDepartments.has("PROJECT_CORDINATOR");
    const isQuotation =
      actorDepartments.has("QUOTATION") ||
      actorDepartments.has("QUOTATION_TEAM");
    if (!isAdminOrSr && !isQuotation && !isPc) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Only assigned quotation team members, Project Coordinator, Senior CRM, or Admin can submit quotation work",
        },
        { status: 403 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findFirst({
        where: {
          id: leadId,
          OR: [
            { subStatus: LeadSubStatus.QUOTATION_WORKING },
            ...(isAdminOrSr
              ? [
                  { subStatus: LeadSubStatus.QUOTATION_ASSIGNED },
                  { subStatus: LeadSubStatus.QUOTATION_CORRECTION },
                ]
              : []),
            { stage: { in: Array.from(POST_AGREEMENT_STAGES) } },
            { agreementType: { not: null } },
          ],
          ...(isAdminOrSr || isPc
            ? {}
            : {
                assignments: {
                  some: {
                    department: LeadAssignmentDepartment.QUOTATION,
                    userId: authResult.actorUserId,
                  },
                },
              }),
        },
        select: {
          id: true,
          name: true,
          stage: true,
          subStatus: true,
          agreementType: true,
          assignments: {
            where: {
              department: {
                in: [
                  LeadAssignmentDepartment.SR_CRM,
                  LeadAssignmentDepartment.QUOTATION,
                ],
              },
            },
            select: { userId: true, department: true },
          },
        },
      });

      if (!lead) throw new Error("LEAD_NOT_FOUND_OR_NOT_WORKING");

      const isPostAgreement =
        POST_AGREEMENT_STAGES.has(lead.stage) ||
        lead.stage === LeadStage.CONVERSION ||
        Boolean(lead.agreementType);

      const now = new Date();
      const srAssignment = await ensureSeniorCrmAssignment({
        tx,
        leadId: lead.id,
        actorUserId: authResult.actorUserId,
      });

      // Count from BOTH legacy (cadWorkSubmission) and new (quotationWorkSubmission)
      const existingLegacyCount = await tx.cadWorkSubmission.count({
        where: {
          leadId: lead.id,
          department: LeadAssignmentDepartment.QUOTATION,
        },
      });
      const existingNewCount = await tx.quotationWorkSubmission.count({
        where: {
          leadId: lead.id,
          department: LeadAssignmentDepartment.QUOTATION,
        },
      });
      const versionNumber = Math.max(existingLegacyCount, existingNewCount) + 1;

      // ── Compute content metrics & changes summary ─────────────────────────
      const currentItems = extractQuotationItems(contentSnapshot);
      const snapshotObj =
        contentSnapshot && typeof contentSnapshot === "object"
          ? (contentSnapshot as Record<string, unknown>)
          : null;
      const snapshotGrandTotal =
        snapshotObj && typeof snapshotObj.grandTotal === "number" && Number.isFinite(snapshotObj.grandTotal)
          ? snapshotObj.grandTotal
          : 0;
      const computedItemsTotal = currentItems.reduce((sum, i) => sum + i.total, 0);
      const grandTotal = snapshotGrandTotal > 0 ? snapshotGrandTotal : computedItemsTotal;
      const productCount = currentItems.length;

      // Load previous snapshot for diff
      const previousSubmission = await tx.quotationWorkSubmission.findFirst({
        where: {
          leadId: lead.id,
          department: LeadAssignmentDepartment.QUOTATION,
        },
        orderBy: { createdAt: "desc" },
        select: { contentSnapshot: true, grandTotal: true, productCount: true },
      });

      const changesSummary = previousSubmission?.contentSnapshot
        ? computeDetailedQuotationDiff(contentSnapshot, previousSubmission.contentSnapshot)
        : contentSnapshot
          ? computeDetailedQuotationDiff(contentSnapshot, null)
          : null;

      // ── Determine final version name ──────────────────────────────────────
      const resolvedVersionName =
        userVersionName ||
        (changesSummary
          ? suggestQuotationVersionName(changesSummary, versionNumber, isPostAgreement)
          : isPostAgreement
            ? `Post-Agreement Revision ${versionNumber}`
            : versionNumber === 1
              ? "Initial Quotation"
              : `Quotation Version ${versionNumber}`);

      // ── Create legacy CadWorkSubmission (backward compat) ─────────────────
      const submission = await tx.cadWorkSubmission.create({
        data: {
          leadId: lead.id,
          submittedById: authResult.actorUserId,
          department: LeadAssignmentDepartment.QUOTATION,
          versionNumber,
          versionName: resolvedVersionName,
          note: note ?? null,
          ...(uploadedFiles.length > 0
            ? {
                files: {
                  create: uploadedFiles.map((file) => ({
                    url: file.url,
                    fileName: file.fileName,
                    fileType: file.fileType,
                    sizeBytes: file.sizeBytes,
                    cadFileType: CadSubmissionFileType.OTHERS,
                  })),
                },
              }
            : {}),
        },
        select: { id: true },
      });

      // ── Role-based approval workflow for post-agreement submissions ───────
      const submittedByRole = isPc ? "PC" : isAdminOrSr ? "ADMIN" : "QT";
      const approvalStatus = isPostAgreement
        ? submittedByRole === "QT"
          ? "PENDING_PC_REVIEW"
          : "FORWARDED_TO_ACCOUNTS"
        : "APPROVED";
      const forwardedToAccountsAt =
        isPostAgreement && submittedByRole !== "QT" ? now : null;

      // ── Create new QuotationWorkSubmission (rich snapshot) ────────────────
      const createdVersion = await tx.quotationWorkSubmission.create({
        data: {
          leadId: lead.id,
          submittedById: authResult.actorUserId,
          department: LeadAssignmentDepartment.QUOTATION,
          versionNumber,
          versionName: resolvedVersionName,
          note: note ?? null,
          isPostAgreement,
          approvalStatus,
          submittedByRole,
          forwardedToAccountsAt,
          contentSnapshot: (contentSnapshot as any) ?? undefined,
          grandTotal: grandTotal > 0 ? grandTotal : (budget ?? 0),
          productCount,
          changesSummary: (changesSummary as any) ?? undefined,
          quotationType: quotationType ?? null,
          ...(uploadedFiles.length > 0
            ? {
                files: {
                  create: uploadedFiles.map((file) => ({
                    url: file.url,
                    fileName: file.fileName,
                    fileType: file.fileType,
                    sizeBytes: file.sizeBytes,
                  })),
                },
              }
            : {}),
        },
        select: {
          id: true,
          versionNumber: true,
          versionName: true,
          grandTotal: true,
          productCount: true,
          changesSummary: true,
          isPostAgreement: true,
          approvalStatus: true,
          submittedByRole: true,
          forwardedToAccountsAt: true,
          createdAt: true,
        },
      });

      await tx.leadPhaseTask.updateMany({
        where: {
          leadId: lead.id,
          phaseType: LeadPhaseType.QUOTATION,
          status: LeadPhaseTaskStatus.OPEN,
        },
        data: {
          status: LeadPhaseTaskStatus.IN_REVIEW,
          updatedAt: now,
        },
      });

      let updatedLead = { id: lead.id, stage: lead.stage, subStatus: lead.subStatus };
      if (!isPostAgreement) {
        updatedLead = await tx.lead.update({
          where: { id: lead.id },
          data: {
            subStatus: LeadSubStatus.QUOTATION_COMPLETED,
            ...(budget !== null ? { budget } : {}),
            ...(quotationType ? { quotationType } : {}),
          },
          select: { id: true, stage: true, subStatus: true },
        });

        await logLeadSubStatusChanged(tx, {
          leadId: lead.id,
          userId: authResult.actorUserId,
          from: lead.subStatus,
          to: LeadSubStatus.QUOTATION_COMPLETED,
          reason:
            "Quotation team submitted quotation work for Senior CRM review.",
        });
      } else {
        if (budget !== null || quotationType) {
          await tx.lead.update({
            where: { id: lead.id },
            data: {
              ...(budget !== null ? { budget } : {}),
              ...(quotationType ? { quotationType } : {}),
            },
          });
        }
      }

      await logActivity(tx, {
        leadId: lead.id,
        userId: authResult.actorUserId,
        type: ActivityType.NOTE,
        description: isPostAgreement
          ? (note ? `Quotation revision submitted for review. Note: ${note}` : "Quotation revision submitted for review.")
          : (note ? `Quotation work submitted for Senior CRM review. Note: ${note}` : "Quotation work submitted for Senior CRM review."),
      });

      const adminUsers = await tx.user.findMany({
        where: {
          isActive: true,
          userDepartments: { some: { department: { name: "ADMIN" } } },
        },
        select: { id: true },
      });
      const targetUserIds = Array.from(
        new Set([
          ...lead.assignments
            .filter(
              (assignment) =>
                assignment.department === LeadAssignmentDepartment.SR_CRM,
            )
            .map((assignment) => assignment.userId),
          ...(srAssignment.userId ? [srAssignment.userId] : []),
          ...adminUsers.map((user) => user.id),
        ]),
      ).filter((userId) => userId !== authResult.actorUserId);

      if (targetUserIds.length > 0) {
        await tx.notification.createMany({
          data: targetUserIds.map((userId) => ({
            userId,
            leadId: lead.id,
            type: NotificationType.LEAD_ASSIGNED_TO_YOU,
            title: "Quotation submitted for review",
            message: `${lead.name} quotation work is ready in Review Center.`,
            scheduledFor: now,
          })),
        });

        for (const userId of targetUserIds) {
          sendPushToUser(
            userId,
            "Quotation Ready for Review 📋",
            `${lead.name} quotation work is ready in the Review Center.`,
            { type: "review", leadId: lead.id }
          ).catch(() => {});
        }
      }

      return { lead: updatedLead, submissionId: submission.id, version: createdVersion };
    });

    // Trigger pre-calculated quotation performance update for actor user
    void recalculateQuotationUserPerformance(authResult.actorUserId).catch((err) =>
      console.error('[QuotationSubmit] Recalculation error:', err),
    )

    return NextResponse.json(
      {
        success: true,
        data: result,
        message: "Quotation submitted for Senior CRM review",
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "LEAD_NOT_FOUND_OR_NOT_WORKING"
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Lead is not assigned to you or quotation work has not been started",
        },
        { status: 404 },
      );
    }
    console.error("[lead/:id/quotation-work/submit][POST] Error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to submit quotation work" },
      { status: 500 },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: { Allow: "POST, OPTIONS" },
  });
}
