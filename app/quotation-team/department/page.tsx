"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  UserRound,
} from "lucide-react";
import { CrmPageHeader } from "@/components/crm/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// ─── Types ───────────────────────────────────────────────────────────────────

type ChangesSummary = {
  added: { name: string }[];
  removed: { name: string }[];
  modified: { name: string; field: string; oldValue: unknown; newValue: unknown }[];
  totalDiff: number;
  productCountDiff: number;
} | null;

type SubmissionRecord = {
  id: string;
  versionNumber: number;
  versionName: string;
  note: string | null;
  grandTotal: number | null;
  productCount: number | null;
  changesSummary: ChangesSummary;
  createdAt: string;
  isPostAgreement: boolean;
  quotationType: string | null;
  submittedBy: { id: string; fullName: string } | null;
  files: Array<{ id: string; fileName: string; url: string; fileType: string | null; sizeBytes: number | null }>;
};

type QuotationFileEntry = {
  leadId: string;
  leadName: string;
  phone: string | null;
  location: string | null;
  stage: string;
  subStatus: string | null;
  budget: number | null;
  agreementType: string | null;
  firstQuotationDate: string;
  monthKey: string;
  isLegacy: boolean;
  srCrmAssignee: { id: string; fullName: string } | null;
  quotationAssignee: { id: string; fullName: string } | null;
  whenLead: SubmissionRecord[];
  afterAgreement: SubmissionRecord[];
};

type DepartmentData = {
  data: QuotationFileEntry[];
  availableMonths: string[];
  metrics: {
    totalLeads: number;
    totalVersions: number;
    preAgreementCount: number;
    postAgreementCount: number;
  };
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MONTH_NAMES = [
  "", "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatMonthKey(mk: string): string {
  const [year, month] = mk.split("-");
  return `${MONTH_NAMES[parseInt(month, 10)]} ${year}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatCurrency(amount: number | null): string {
  if (amount === null || amount === undefined) return "—";
  return `৳ ${Number(amount).toLocaleString("en-BD")}`;
}

function formatLabel(value: string | null | undefined): string {
  if (!value) return "N/A";
  if (value === "CONVERSION") return "Agreement Signed";
  if (value === "DISCOVERY") return "Consulting Phase";
  if (value === "PROPOSAL_SENT") return "Quotation Sent";
  return value.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function isPostAgreementStage(stage: string): boolean {
  return ["CONVERSION", "PROJECT_SETUP", "MATERIAL_PLANNING", "PROCUREMENT", "SITE_EXECUTION", "QUALITY_CHECK", "HANDOVER"].includes(stage);
}

function formatChangesSummary(cs: ChangesSummary): string | null {
  if (!cs) return null;
  const parts: string[] = [];
  if (cs.added?.length > 0) parts.push(`+${cs.added.length} added`);
  if (cs.removed?.length > 0) parts.push(`-${cs.removed.length} removed`);
  const priceChanges = cs.modified?.filter((m) => m.field === "unitPrice").length ?? 0;
  const qtyChanges = cs.modified?.filter((m) => m.field === "quantity").length ?? 0;
  if (priceChanges > 0) parts.push(`${priceChanges} price${priceChanges !== 1 ? "s" : ""} modified`);
  if (qtyChanges > 0) parts.push(`${qtyChanges} qty updated`);
  return parts.length > 0 ? parts.join("  •  ") : null;
}

// ─── Version Row ──────────────────────────────────────────────────────────────

function VersionRow({ sub, isPost }: { sub: SubmissionRecord; isPost: boolean }) {
  const changeText = formatChangesSummary(sub.changesSummary);
  return (
    <div className={`rounded-md border p-2.5 space-y-1.5 text-xs ${
      isPost
        ? "border-orange-200/60 bg-orange-50/50 dark:bg-orange-950/20 dark:border-orange-800/40"
        : "border-purple-200/60 bg-purple-50/50 dark:bg-purple-950/20 dark:border-purple-800/40"
    }`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`shrink-0 inline-flex items-center justify-center rounded text-[10px] font-bold w-5 h-5 ${
            isPost ? "bg-orange-200 text-orange-900 dark:bg-orange-900/50 dark:text-orange-200"
                   : "bg-purple-200 text-purple-900 dark:bg-purple-900/50 dark:text-purple-200"
          }`}>
            {sub.versionNumber}
          </span>
          <span className={`font-semibold truncate ${isPost ? "text-orange-950 dark:text-orange-100" : "text-purple-950 dark:text-purple-100"}`}>
            {sub.versionName}
          </span>
        </div>
        <span className="shrink-0 text-[10px] text-muted-foreground whitespace-nowrap">{formatDate(sub.createdAt)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
        {sub.submittedBy && <span>By <span className="font-medium text-foreground/80">{sub.submittedBy.fullName}</span></span>}
        {sub.grandTotal !== null && sub.grandTotal > 0 && (
          <span className="font-medium text-foreground/80">{formatCurrency(sub.grandTotal)}</span>
        )}
        {sub.productCount !== null && sub.productCount > 0 && (
          <span>{sub.productCount} product{sub.productCount !== 1 ? "s" : ""}</span>
        )}
        {sub.quotationType && (
          <span className="uppercase tracking-wide text-[9px] font-semibold">{sub.quotationType}</span>
        )}
      </div>

      {changeText && (
        <p className="text-[10px] text-muted-foreground italic">{changeText}</p>
      )}

      {sub.note && (
        <p className="text-[10px] text-muted-foreground italic line-clamp-2 border-l-2 border-muted pl-1.5">
          &ldquo;{sub.note}&rdquo;
        </p>
      )}

      {sub.files.length > 0 && (
        <div className="flex flex-col gap-0.5 pt-0.5">
          {sub.files.map((file) => (
            <a key={file.id} href={file.url} target="_blank" rel="noopener noreferrer" download
              className="inline-flex items-center gap-1.5 text-[11px] text-primary hover:underline font-medium truncate" title={file.fileName}>
              <Download className="h-3 w-3 shrink-0" />
              <span className="truncate">{file.fileName}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Quotation File Card ──────────────────────────────────────────────────────

function QuotationFileCard({ entry }: { entry: QuotationFileEntry }) {
  const [openWhenLead, setOpenWhenLead] = useState(true);
  const [openAfterAgreement, setOpenAfterAgreement] = useState(true);
  const [folderOpen, setFolderOpen] = useState(false);
  const postAgreement = isPostAgreementStage(entry.stage) || Boolean(entry.agreementType);
  const totalVersions = entry.whenLead.length + entry.afterAgreement.length;

  return (
    <Card className="overflow-hidden border border-border/60 hover:border-border transition-colors">
      <CardContent className="p-0">
        <button type="button" onClick={() => setFolderOpen(!folderOpen)}
          className="w-full text-left p-3 flex items-start gap-2.5 hover:bg-muted/30 transition-colors">
          <span className="mt-0.5 shrink-0 text-amber-500">
            {folderOpen ? <FolderOpen className="h-5 w-5" /> : <Folder className="h-5 w-5" />}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm text-foreground truncate">{entry.leadName}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                {entry.isLegacy && (
                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4">Legacy</Badge>
                )}
                <Badge variant="outline" className={`text-[10px] px-1.5 py-0 h-4 ${
                  postAgreement
                    ? "border-green-500/40 bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400"
                    : "border-blue-500/40 bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400"
                }`}>
                  {postAgreement ? "Production" : "Lead Stage"}
                </Badge>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] text-muted-foreground">
              {entry.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{entry.location}</span>}
              {entry.srCrmAssignee && <span className="flex items-center gap-1"><UserRound className="h-3 w-3" />{entry.srCrmAssignee.fullName}</span>}
              {entry.budget && <span className="flex items-center gap-1"><Building2 className="h-3 w-3" />{formatCurrency(entry.budget)}</span>}
              <span className="flex items-center gap-1 text-[10px]">
                <GitBranch className="h-3 w-3" />{totalVersions} version{totalVersions !== 1 ? "s" : ""}
              </span>
              <span className={`text-[10px] font-medium ${postAgreement ? "text-green-600 dark:text-green-400" : "text-blue-600 dark:text-blue-400"}`}>
                {formatLabel(entry.stage)}
              </span>
            </div>
          </div>
          <span className="shrink-0 text-muted-foreground mt-0.5">
            {folderOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {folderOpen && (
          <div className="border-t border-border/40 divide-y divide-border/30">
            {/* When Lead */}
            <div className="p-3">
              <button type="button" onClick={() => setOpenWhenLead(!openWhenLead)}
                className="w-full flex items-center justify-between text-xs font-semibold text-purple-700 dark:text-purple-400 hover:text-purple-900 dark:hover:text-purple-200 transition-colors mb-2">
                <span className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  📋 When Lead
                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                    ({entry.whenLead.length} version{entry.whenLead.length !== 1 ? "s" : ""})
                  </span>
                </span>
                {openWhenLead ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {openWhenLead && (
                <div className="space-y-2">
                  {entry.whenLead.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic py-1 pl-1">No pre-agreement quotations recorded.</p>
                  ) : (
                    [...entry.whenLead].reverse().map((sub) => <VersionRow key={sub.id} sub={sub} isPost={false} />)
                  )}
                </div>
              )}
            </div>

            {/* After Agreement */}
            <div className="p-3">
              <button type="button" onClick={() => setOpenAfterAgreement(!openAfterAgreement)}
                className="w-full flex items-center justify-between text-xs font-semibold text-orange-700 dark:text-orange-400 hover:text-orange-900 dark:hover:text-orange-200 transition-colors mb-2">
                <span className="flex items-center gap-1.5">
                  <Archive className="h-3.5 w-3.5" />
                  🏗️ After Agreement
                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                    ({entry.afterAgreement.length} version{entry.afterAgreement.length !== 1 ? "s" : ""})
                  </span>
                </span>
                {openAfterAgreement ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {openAfterAgreement && (
                <div className="space-y-2">
                  {entry.afterAgreement.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic py-1 pl-1">No post-agreement quotations recorded.</p>
                  ) : (
                    [...entry.afterAgreement].reverse().map((sub) => <VersionRow key={sub.id} sub={sub} isPost={true} />)
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function QuotationDepartmentPage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DepartmentData | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const loadData = useCallback(async (month: string, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (month !== "ALL") params.set("month", month);
      const res = await fetch(`/api/quotation/department?${params.toString()}`);
      const json = await res.json();
      if (json.success) setData(json);
    } catch {
      // silent fail
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(selectedMonth); }, [selectedMonth, loadData]);

  const filteredEntries = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.data;
    return data.data.filter(
      (e) =>
        e.leadName.toLowerCase().includes(q) ||
        (e.phone && e.phone.includes(q)) ||
        (e.location && e.location.toLowerCase().includes(q)) ||
        e.srCrmAssignee?.fullName.toLowerCase().includes(q) ||
        e.quotationAssignee?.fullName.toLowerCase().includes(q),
    );
  }, [data, searchQuery]);

  const availableMonths = data?.availableMonths ?? [];
  const metrics = data?.metrics;

  return (
    <div className="min-h-screen bg-background">
      <CrmPageHeader
        title="Quotation Department"
        subtitle="All lead quotation files — version history by lead, organized month-wise"
        actions={
          <Button variant="outline" size="sm" onClick={() => loadData(selectedMonth, true)} className="h-8 gap-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />Refresh
          </Button>
        }
      />

      <div className="max-w-7xl mx-auto px-4 py-5 space-y-5">

        {/* Metrics */}
        {metrics && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Total Leads", value: metrics.totalLeads, color: "text-foreground" },
              { label: "Total Versions", value: metrics.totalVersions, color: "text-blue-600 dark:text-blue-400" },
              { label: "Pre-Agreement", value: metrics.preAgreementCount, color: "text-purple-600 dark:text-purple-400" },
              { label: "Post-Agreement", value: metrics.postAgreementCount, color: "text-orange-600 dark:text-orange-400" },
            ].map((m) => (
              <Card key={m.label} className="border border-border/50">
                <CardContent className="p-3">
                  <p className="text-[11px] text-muted-foreground">{m.label}</p>
                  <p className={`text-2xl font-bold mt-0.5 ${m.color}`}>{m.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Month Pills + Search */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 flex-nowrap shrink-0">
            <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
            <button type="button" onClick={() => setSelectedMonth("ALL")}
              className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                selectedMonth === "ALL" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}>
              All
            </button>
            {availableMonths.map((mk) => (
              <button key={mk} type="button" onClick={() => setSelectedMonth(mk)}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedMonth === mk ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
                }`}>
                {formatMonthKey(mk)}
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-0 w-full sm:w-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by lead, location, SR..." className="pl-8 h-8 text-xs w-full" />
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
            <Folder className="h-14 w-14 text-muted-foreground/40" />
            <p className="text-sm font-medium text-muted-foreground">No quotation files found</p>
            <p className="text-xs text-muted-foreground/70">
              {selectedMonth !== "ALL"
                ? `No quotations for ${formatMonthKey(selectedMonth)}`
                : "No quotation submissions have been recorded yet"}
            </p>
          </div>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              Showing <span className="font-semibold text-foreground">{filteredEntries.length}</span> quotation file{filteredEntries.length !== 1 ? "s" : ""}
              {selectedMonth !== "ALL" && ` for ${formatMonthKey(selectedMonth)}`}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredEntries.map((entry) => (
                <QuotationFileCard key={entry.leadId} entry={entry} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
