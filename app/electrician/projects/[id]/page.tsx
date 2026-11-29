'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  FolderKanban,
  Loader2,
  MapPin,
  Package,
  Phone,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { SiteMaterialsTab } from '@/components/site-materials/site-materials-tab'
import { toast } from 'sonner'

type ProjectSummary = {
  id: string
  name: string
  location: string | null
  phone: string | null
  stage: string
  subStatus: string | null
}

export default function ElectricianProjectDetailPage() {
  const params = useParams()
  const leadId = typeof params?.id === 'string' ? params.id : ''
  const [project, setProject] = useState<ProjectSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'MATERIALS'>('MATERIALS')

  const fetchProjectHeader = useCallback(async () => {
    if (!leadId) return
    try {
      const res = await fetch(`/api/site-materials/${leadId}`)
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to load project')
      setProject(json.data.project)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load project')
    } finally {
      setLoading(false)
    }
  }, [leadId])

  useEffect(() => {
    fetchProjectHeader()
  }, [fetchProjectHeader])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading project details...</span>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link href="/electrician/projects">
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Back to Projects
          </Link>
        </Button>
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Project not found or you do not have access to this site.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link href="/electrician/projects" className="hover:text-foreground inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              Projects
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium truncate">{project.name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <FolderKanban className="w-6 h-6 text-yellow-500 shrink-0" />
              {project.name}
            </h1>
            <Badge variant="outline" className="text-xs">
              {project.stage.replace(/_/g, ' ')}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            {project.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {project.location}
              </span>
            )}
            {project.phone && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Phone className="w-3.5 h-3.5" />
                {project.phone}
              </span>
            )}
          </div>
        </div>

        <Button
          asChild
          size="sm"
          className="text-xs gap-1.5 bg-yellow-500 hover:bg-yellow-600 text-black font-semibold shrink-0"
        >
          <Link href={`/electrician/requisition/new?leadId=${project.id}`}>
            <Zap className="w-4 h-4" />
            New Electrical Requisition
          </Link>
        </Button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border overflow-x-auto">
        <Button
          variant="ghost"
          size="sm"
          className={`h-10 text-xs sm:text-sm font-medium border-b-2 rounded-none px-4 transition-colors shrink-0 ${
            activeTab === 'MATERIALS'
              ? 'border-yellow-500 text-foreground font-bold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => setActiveTab('MATERIALS')}
        >
          <Package className="w-4 h-4 mr-1.5" />
          Materials &amp; Delivery Receiving
        </Button>
      </div>

      {activeTab === 'MATERIALS' && <SiteMaterialsTab leadId={project.id} />}
    </div>
  )
}
