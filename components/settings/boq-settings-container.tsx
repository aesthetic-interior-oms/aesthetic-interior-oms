'use client'

import React, { useState } from 'react'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { BoqBoardFinishCatalogSettings } from './boq-board-finish-catalog-settings'
import { AccessoriesAppliancesCatalogSettings } from './accessories-appliances-catalog-settings'
import { BoqDefaultMaterialsSettings } from './boq-default-materials-settings'
import { Layers, Package, PanelTop, DoorOpen, Wrench } from 'lucide-react'

type SettingsTab =
  | 'boards-finishes'
  | 'wall-paneling'
  | 'cabinets'
  | 'hardware'
  | 'accessories-appliances'

export function BoqSettingsContainer() {
  const [activeMainTab, setActiveMainTab] = useState<SettingsTab>('boards-finishes')

  return (
    <div className="space-y-6">
      <Tabs value={activeMainTab} onValueChange={(val) => setActiveMainTab(val as SettingsTab)} className="w-full">
        <TabsList className="flex flex-wrap h-auto gap-1 p-1 bg-muted/80">
          <TabsTrigger value="boards-finishes" className="flex items-center gap-2 text-xs font-semibold">
            <Layers className="h-4 w-4" />
            Shared: Boards &amp; Finishes
          </TabsTrigger>
          <TabsTrigger value="wall-paneling" className="flex items-center gap-2 text-xs font-semibold">
            <PanelTop className="h-4 w-4" />
            Wall Paneling
          </TabsTrigger>
          <TabsTrigger value="cabinets" className="flex items-center gap-2 text-xs font-semibold">
            <DoorOpen className="h-4 w-4" />
            Cabinets
          </TabsTrigger>
          <TabsTrigger value="hardware" className="flex items-center gap-2 text-xs font-semibold">
            <Wrench className="h-4 w-4" />
            Hardware
          </TabsTrigger>
          <TabsTrigger value="accessories-appliances" className="flex items-center gap-2 text-xs font-semibold">
            <Package className="h-4 w-4" />
            Accessories &amp; Appliances
          </TabsTrigger>
        </TabsList>

        <TabsContent value="boards-finishes" className="mt-6 focus-visible:outline-none">
          <div className="mb-3 rounded-xl border border-blue-500/20 bg-blue-500/5 px-4 py-2.5 text-xs text-blue-900 dark:text-blue-200">
            <strong>Shared Catalog:</strong> Boards, Prelaminate, HPL, and Docu items edited here automatically apply to both <strong>Wall Paneling</strong> and <strong>Cabinets &amp; Closets</strong>.
          </div>
          <BoqBoardFinishCatalogSettings />
        </TabsContent>

        <TabsContent value="wall-paneling" className="mt-6 focus-visible:outline-none">
          <BoqDefaultMaterialsSettings scope="WALL_PANELING" />
        </TabsContent>

        <TabsContent value="cabinets" className="mt-6 focus-visible:outline-none">
          <BoqDefaultMaterialsSettings scope="CABINETS" />
        </TabsContent>

        <TabsContent value="hardware" className="mt-6 focus-visible:outline-none">
          <BoqDefaultMaterialsSettings scope="HARDWARE" />
        </TabsContent>

        <TabsContent value="accessories-appliances" className="mt-6 focus-visible:outline-none">
          <AccessoriesAppliancesCatalogSettings />
        </TabsContent>
      </Tabs>
    </div>
  )
}
