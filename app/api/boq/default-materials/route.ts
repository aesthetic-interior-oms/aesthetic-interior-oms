import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'

const STARTER_DEFAULT_MATERIALS = [
  // Wall Paneling — Decorative Panels
  { scope: 'WALL_PANELING', subType: 'DECORATIVE_PANEL', name: 'Charcoal Panel', category: 'Panel', spec: '', defaultUnit: 'Pcs', description: 'Decorative charcoal fluted/sheet panel' },
  { scope: 'WALL_PANELING', subType: 'DECORATIVE_PANEL', name: 'PU Stone', category: 'Panel', spec: '', defaultUnit: 'Pcs', description: 'Lightweight polyurethane decorative stone panel' },
  { scope: 'WALL_PANELING', subType: 'DECORATIVE_PANEL', name: 'WPC Louver', category: 'Louver', spec: '', defaultUnit: 'Pcs', description: 'Wood plastic composite fluted louver' },
  { scope: 'WALL_PANELING', subType: 'DECORATIVE_PANEL', name: 'T-Bit Profile', category: 'Profile', spec: '8mm', defaultUnit: 'RFT', description: 'Metallic T-bit decorative accent profile' },
  { scope: 'WALL_PANELING', subType: 'DECORATIVE_PANEL', name: 'Fluted MDF Panel', category: 'Panel', spec: '', defaultUnit: 'Pcs', description: 'Custom routed fluted MDF panel' },
  { scope: 'WALL_PANELING', subType: 'DECORATIVE_PANEL', name: 'UV Marble Sheet', category: 'Sheet', spec: '3mm', defaultUnit: 'Pcs', description: 'High-gloss UV marble decorative sheet' },

  // Wall Paneling — Hardware (Screws & Fasteners)
  { scope: 'WALL_PANELING', subType: 'SCREW_FASTENER', name: 'Star Screw', category: 'Screw', spec: '1.25", 1.5", 2", 2.5"', defaultUnit: 'Pcs', description: 'Standard woodworking star screw' },
  { scope: 'WALL_PANELING', subType: 'SCREW_FASTENER', name: 'Gypsum Screw', category: 'Screw', spec: '1", 1.5", 2"', defaultUnit: 'Pcs', description: 'Black phosphate drywall/gypsum screw' },
  { scope: 'WALL_PANELING', subType: 'SCREW_FASTENER', name: 'Masking Tape', category: 'Tape', spec: '1", 2"', defaultUnit: 'Pcs', description: 'Surface protection & holding tape' },
  { scope: 'WALL_PANELING', subType: 'SCREW_FASTENER', name: 'Poli (Poly Sheet)', category: 'Protection', spec: '', defaultUnit: 'Roll', description: 'Protective polythene sheet roll' },

  // Wall Paneling — Nails & Pins
  { scope: 'WALL_PANELING', subType: 'NAIL_PIN', name: 'Tarkata / Wire Nail', category: 'Nail', spec: '1.25", 2"', defaultUnit: 'Kg', description: 'Standard framing wire nail' },
  { scope: 'WALL_PANELING', subType: 'NAIL_PIN', name: 'Steel Nail', category: 'Nail', spec: '0.5", 1"', defaultUnit: 'Pack', description: 'Hardened masonry steel nail' },
  { scope: 'WALL_PANELING', subType: 'NAIL_PIN', name: 'Both Side Pin (F-30 / Brad Pin)', category: 'Pin', spec: '30mm', defaultUnit: 'Pack', description: 'Pneumatic brad pin' },
  { scope: 'WALL_PANELING', subType: 'NAIL_PIN', name: 'Royal Bolt / Anchor', category: 'Anchor', spec: '8mm, 10mm', defaultUnit: 'Pcs', description: 'Heavy duty wall anchor bolt' },

  // Wall Paneling — Adhesives & Glues
  { scope: 'WALL_PANELING', subType: 'ADHESIVE', name: 'Solution Gum', category: 'Solvent', spec: '', defaultUnit: 'Kg', description: 'Contact adhesive for HPL & laminates' },
  { scope: 'WALL_PANELING', subType: 'ADHESIVE', name: 'Aika Gum', category: 'PVA', spec: '', defaultUnit: 'Kg', description: 'Woodworking PVA white glue' },
  { scope: 'WALL_PANELING', subType: 'ADHESIVE', name: 'Lichu Gum', category: 'Adhesive', spec: '', defaultUnit: 'Pcs', description: 'Silicone / panel mounting adhesive' },
  { scope: 'WALL_PANELING', subType: 'ADHESIVE', name: 'Super Glue', category: 'Cyanoacrylate', spec: '', defaultUnit: 'Pcs', description: 'Instant bond adhesive' },

  // Cabinets — Hardware & Hinges
  { scope: 'CABINETS', subType: 'CABINET_HARDWARE', name: 'Soft Close Hinge (Full Overlay)', category: 'Hinge', spec: '110°', defaultUnit: 'Pcs', description: 'Hydraulic soft-close cabinet hinge' },
  { scope: 'CABINETS', subType: 'CABINET_HARDWARE', name: 'Soft Close Hinge (Half Overlay)', category: 'Hinge', spec: '110°', defaultUnit: 'Pcs', description: 'Half-overlay hydraulic cabinet hinge' },
  { scope: 'CABINETS', subType: 'CABINET_HARDWARE', name: 'Telescopic Drawer Channel', category: 'Channel', spec: '16", 18", 20"', defaultUnit: 'Pair', description: 'Heavy-duty ball-bearing drawer slide' },
  { scope: 'CABINETS', subType: 'CABINET_HARDWARE', name: 'Cabinet Profile Handle', category: 'Handle', spec: '', defaultUnit: 'Pcs', description: 'Aluminum edge profile handle' },
  { scope: 'CABINETS', subType: 'CABINET_HARDWARE', name: 'PVC Edge Banding Tape', category: 'Edging', spec: '22mm x 0.8mm', defaultUnit: 'Roll', description: 'Color-matched PVC edge tape' },

  // Cabinets — Deliverables
  { scope: 'CABINETS', subType: 'CABINET_DELIVERABLE', name: 'Factory Fabrication & Edge Banding', category: 'Service', spec: '', defaultUnit: 'Lot', description: 'Automated factory cutting & edge banding' },
  { scope: 'CABINETS', subType: 'CABINET_DELIVERABLE', name: 'Site Installation & Alignment', category: 'Service', spec: '', defaultUnit: 'Lot', description: 'On-site cabinet assembly & leveling' },

  // General Hardware
  { scope: 'HARDWARE', subType: 'GENERAL_HARDWARE', name: 'Concealed Door Closer', category: 'Hardware', spec: '', defaultUnit: 'Pcs', description: 'Hydraulic concealed door closer' },
  { scope: 'HARDWARE', subType: 'GENERAL_HARDWARE', name: 'Glass Shelf Support Pin', category: 'Hardware', spec: '', defaultUnit: 'Pcs', description: 'Heavy duty shelf support pin' },
]

async function ensureStarterDefaultMaterials() {
  const count = await prisma.boqDefaultMaterialItem.count({ where: { isActive: true } })
  if (count > 0) return
  await prisma.boqDefaultMaterialItem.createMany({
    data: STARTER_DEFAULT_MATERIALS.map((item, i) => ({
      ...item,
      serialNo: i + 1,
      isActive: true,
    })),
    skipDuplicates: true,
  })
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    await ensureStarterDefaultMaterials()

    const scope = request.nextUrl.searchParams.get('scope')
    const subType = request.nextUrl.searchParams.get('subType')

    const items = await prisma.boqDefaultMaterialItem.findMany({
      where: {
        isActive: true,
        ...(scope ? { scope } : {}),
        ...(subType ? { subType } : {}),
      },
      orderBy: [{ scope: 'asc' }, { subType: 'asc' }, { serialNo: 'asc' }, { name: 'asc' }],
    })

    return NextResponse.json({ success: true, items })
  } catch (error) {
    console.error('[boq-default-materials][GET]', error)
    return NextResponse.json({ success: false, error: 'Unable to load default materials' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const body = await request.json()
    const scope = String(body.scope || '').trim()
    const subType = String(body.subType || '').trim()
    const name = String(body.name || '').trim()

    if (!scope || !subType || !name) {
      return NextResponse.json({ success: false, error: 'Scope, sub-type, and name are required' }, { status: 400 })
    }

    const existing = await prisma.boqDefaultMaterialItem.findFirst({
      where: {
        scope,
        subType,
        name: { equals: name, mode: 'insensitive' },
        isActive: true,
      },
    })
    if (existing) {
      return NextResponse.json({ success: true, item: existing })
    }

    const maxSerial = await prisma.boqDefaultMaterialItem.aggregate({
      where: { scope, subType, isActive: true },
      _max: { serialNo: true },
    })

    const item = await prisma.boqDefaultMaterialItem.create({
      data: {
        scope,
        subType,
        name,
        category: String(body.category || '').trim(),
        spec: String(body.spec || '').trim(),
        defaultUnit: String(body.defaultUnit || 'Pcs').trim() || 'Pcs',
        description: String(body.description || '').trim(),
        serialNo: (maxSerial._max.serialNo ?? 0) + 1,
        isActive: true,
      },
    })

    return NextResponse.json({ success: true, item })
  } catch (error) {
    console.error('[boq-default-materials][POST]', error)
    return NextResponse.json({ success: false, error: 'Unable to create default material' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const body = await request.json()
    const id = String(body.id || '').trim()
    if (!id) {
      return NextResponse.json({ success: false, error: 'Item ID is required' }, { status: 400 })
    }

    const updated = await prisma.boqDefaultMaterialItem.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.category !== undefined ? { category: String(body.category).trim() } : {}),
        ...(body.spec !== undefined ? { spec: String(body.spec).trim() } : {}),
        ...(body.defaultUnit !== undefined ? { defaultUnit: String(body.defaultUnit).trim() } : {}),
        ...(body.description !== undefined ? { description: String(body.description).trim() } : {}),
        ...(body.scope !== undefined ? { scope: String(body.scope).trim() } : {}),
        ...(body.subType !== undefined ? { subType: String(body.subType).trim() } : {}),
      },
    })

    return NextResponse.json({ success: true, item: updated })
  } catch (error) {
    console.error('[boq-default-materials][PATCH]', error)
    return NextResponse.json({ success: false, error: 'Unable to update default material' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const id = request.nextUrl.searchParams.get('id')
    if (!id) {
      return NextResponse.json({ success: false, error: 'Item ID is required' }, { status: 400 })
    }

    await prisma.boqDefaultMaterialItem.update({
      where: { id },
      data: { isActive: false },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[boq-default-materials][DELETE]', error)
    return NextResponse.json({ success: false, error: 'Unable to delete default material' }, { status: 500 })
  }
}
