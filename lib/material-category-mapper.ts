/**
 * Maps procurement material metadata (name, specifications, stock category, work category)
 * to the existing Accounts Project Transaction categories.
 */

export interface MaterialCategoryInput {
  materialName: string
  specifications?: string | null
  stockCategory?: string | null
  workCategory?: string | null
}

const KEYWORD_RULES: Array<{ category: string; pattern: RegExp }> = [
  // Pasting / Adhesive / Glue (checked before HPL so "HPL Pasting Materials" maps to PASTING_BILL)
  {
    category: 'PASTING_BILL',
    pattern: /\b(pasting|adhesive|glue|gum|fevicol|contact\s*cement|silicone|sealant|bond|araldite|paste)\b/i,
  },
  // Specific decorative / sheet / board sub-types
  {
    category: 'ACRYLIC',
    pattern: /\b(acrylic)\b/i,
  },
  {
    category: 'LINER',
    pattern: /\b(liner)\b/i,
  },
  {
    category: 'LUBER',
    pattern: /\b(luber|louver|louvre|fluted|decorative\s*panel|3d\s*panel|charcoal\s*panel|wpc\s*panel|pvc\s*panel)\b/i,
  },
  {
    category: 'HPL',
    pattern: /\b(hpl|laminate|mica|formica|veneer)\b/i,
  },
  {
    category: 'FARING',
    pattern: /\b(faring|furring|batten|battens)\b/i,
  },
  {
    category: 'BOARD_MATERIAL',
    pattern: /\b(board|mdf|hdf|plywood|ply|particle\s*board|melamine|chipboard|block\s*board|marine\s*ply|wpc\s*board|pvc\s*board|gypsum|wood|timber|garjan|teak)\b/i,
  },
  // Hardware & fittings
  {
    category: 'HARDWARE',
    pattern: /\b(hardware|screw|nail|hinge|channel|slider|handle|knob|lock|latch|bolt|nut|washer|bracket|clamp|drawer|runner|basket|telescopic|soft\s*close|hydraulic|fitting|stopper|magnet|caster|wheel|pin|dowel)\b/i,
  },
  // Glass & Glass Profile
  {
    category: 'GLASS_PROFILE',
    pattern: /\b(glass\s*profile|profile\s*glass|alumin(?:i)?um\s*profile|edging\s*profile|gola\s*profile)\b/i,
  },
  {
    category: 'GLASS',
    pattern: /\b(glass|mirror|tempered|frosted|lacquered)\b/i,
  },
  // Doors
  {
    category: 'FOLDING_DOOR',
    pattern: /\b(folding\s*door)\b/i,
  },
  {
    category: 'DOOR',
    pattern: /\b(door|chaukhat|door\s*frame)\b/i,
  },
  // Tiles & Stone
  {
    category: 'TILES_PURCHASE',
    pattern: /\b(tile|tiles|marble|granite|stone|ceramic|porcelain)\b/i,
  },
  // Lighting & Electrical
  {
    category: 'LIGHTING',
    pattern: /\b(light|lighting|led|strip\s*light|spot\s*light|cob|downlight|chandelier|pendant|lamp|bulb|tube\s*light|track\s*light|profile\s*light)\b/i,
  },
  {
    category: 'ELECTRIC_ITEM',
    pattern: /\b(electric|electrical|wire|cable|switch|socket|breaker|mcb|db\s*box|conduit|fan|exhaust|adapter|driver|power\s*supply)\b/i,
  },
  // Paint & Finishes
  {
    category: 'PAINT_MATERIALS',
    pattern: /\b(paint|primer|putty|thinner|lacquer|varnish|enamel|emulsion|polish|wood\s*stain|duco|spray|roller|brush|sandpaper)\b/i,
  },
  // Civil work
  {
    category: 'CIVIL_WORK',
    pattern: /\b(cement|sand|brick|rod|rebar|concrete|aggregate|plaster|mortar)\b/i,
  },
]

const STOCK_CATEGORY_FALLBACK: Record<string, string> = {
  BOARD: 'BOARD_MATERIAL',
  LAMINATE_HPL: 'HPL',
  HARDWARE: 'HARDWARE',
  FITTINGS: 'HARDWARE',
  PAINT_FINISHES: 'PAINT_MATERIALS',
  LIGHTING_ELECTRICAL: 'LIGHTING',
  GLASS_MIRROR: 'GLASS',
  TOOLS_CONSUMABLES: 'SITE_EXPENSE',
  RAW_MATERIALS: 'MATERIAL_COST',
  STATIONERY_OFFICE: 'OTHERS',
  PANTRY_HYGIENE: 'OTHERS',
  IT_EQUIPMENT: 'OTHERS',
}

const WORK_CATEGORY_FALLBACK: Record<string, string> = {
  ELECTRICAL_WORK: 'ELECTRIC_ITEM',
  PAINT: 'PAINT_MATERIALS',
}

export function detectAccountCategoryForMaterial(input: MaterialCategoryInput): string {
  const searchText = [input.materialName, input.specifications].filter(Boolean).join(' ')

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(searchText)) {
      return rule.category
    }
  }

  if (input.stockCategory && STOCK_CATEGORY_FALLBACK[input.stockCategory]) {
    return STOCK_CATEGORY_FALLBACK[input.stockCategory]
  }

  if (input.workCategory && WORK_CATEGORY_FALLBACK[input.workCategory]) {
    return WORK_CATEGORY_FALLBACK[input.workCategory]
  }

  return 'MATERIAL_COST'
}
