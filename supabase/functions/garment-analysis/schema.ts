export const garmentKinds = ['top', 'trousers', 'skirt', 'dress', 'outerwear', 'footwear', 'bag', 'accessory', 'other', 'uncertain'] as const
export const garmentColors = ['black', 'white', 'gray', 'blue', 'green', 'red', 'pink', 'purple', 'yellow', 'orange', 'brown', 'beige', 'multicolor', 'uncertain'] as const
export const garmentMaterials = ['cotton', 'wool', 'denim', 'leather', 'linen', 'synthetic', 'silk', 'uncertain'] as const

export type GarmentSuggestion = {
  kind: typeof garmentKinds[number]
  color: typeof garmentColors[number]
  material: typeof garmentMaterials[number]
}

export function isGarmentSuggestion(value: unknown): value is GarmentSuggestion {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return Object.keys(record).length === 3 &&
    typeof record.kind === 'string' && garmentKinds.some(item => item === record.kind) &&
    typeof record.color === 'string' && garmentColors.some(item => item === record.color) &&
    typeof record.material === 'string' && garmentMaterials.some(item => item === record.material)
}
