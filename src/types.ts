export type Category = { id: string; user_id: string; name: string }
export type GarmentStatus = 'available' | 'laundry' | 'archived'
export type Garment = {
  id: string
  user_id: string
  category_id: string | null
  name: string | null
  brand: string
  color: string
  size: string
  notes: string
  status: GarmentStatus
  price: number | null
  wear_count: number | null
  original_image_path: string | null
  processed_image_path: string | null
  created_at: string
}
export type Outfit = {
  id: string
  user_id: string
  name: string
  created_at: string
  outfit_items: { garment_id: string; position: number }[]
}
