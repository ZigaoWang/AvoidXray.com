'use client'

import { useEffect, useState } from 'react'
import type { FilmStockOption } from '@/lib/filmSearch'

export interface CameraOption { id: string; name: string; brand?: string | null; aliases?: string[]; imageUrl?: string | null; defaultFilmStockId?: string | null }
export interface LabOption { id: string; name: string; aliases?: string[]; city?: string | null; country?: string | null }

/** Every film stock, camera and lab, as the pickers show them. */
export interface Catalog {
  films: FilmStockOption[]
  cameras: CameraOption[]
  labs: LabOption[]
}

export type CatalogType = 'camera' | 'film' | 'lab'
/** A catalog entry just added: its id and name, and for a camera the film it usually takes. */
export interface CatalogItem { id: string; name: string; defaultFilmStockId?: string | null }

const LIST_KEY = { film: 'films', camera: 'cameras', lab: 'labs' } as const

/** The catalog with a newly added item in its list. */
export function withCatalogItem(catalog: Catalog, type: CatalogType, item: CatalogItem): Catalog {
  const key = LIST_KEY[type]
  const list: CatalogItem[] = catalog[key]
  return list.some(i => i.id === item.id) ? catalog : { ...catalog, [key]: [...list, item] }
}

/** Loaded once per page visit and shared by every picker on it. */
let catalogPromise: Promise<Catalog> | null = null

/**
 * The catalog, loaded when first needed, and a way to put a newly added item
 * in it. Every picker that asks gets the same lists, so a camera added in one
 * dialog is there in the next.
 *
 * The third value is true when the lists could not be loaded. A failure used
 * to come back as three empty lists, which a picker shows as a catalog with
 * nothing in it; a caller should show SectionError with `retry` instead. A
 * failed load is not kept, so the retry, or the next picker, asks again.
 */
export function useCatalog(enabled = true): [Catalog | null, (type: CatalogType, item: CatalogItem) => void, boolean, () => void] {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const get = async (url: string) => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(url)
      const data = await res.json()
      if (!Array.isArray(data)) throw new Error(url)
      return data
    }
    const loading = catalogPromise ??= Promise.all([get('/api/filmstocks'), get('/api/cameras'), get('/api/labs')])
      .then(([films, cameras, labs]) => ({ films, cameras, labs }))
    let live = true
    loading.then(
      c => { if (live) { setFailed(false); setCatalog(c) } },
      () => {
        if (catalogPromise === loading) catalogPromise = null
        if (live) setFailed(true)
      },
    )
    return () => { live = false }
  }, [enabled, attempt])
  const add = (type: CatalogType, item: CatalogItem) => {
    catalogPromise = catalogPromise?.then(c => withCatalogItem(c, type, item)) ?? null
    setCatalog(c => (c ? withCatalogItem(c, type, item) : c))
  }
  const retry = () => { setFailed(false); setAttempt(n => n + 1) }
  return [catalog, add, failed, retry]
}

/**
 * The fields a newly added item fills: its own, and for a camera the film it
 * usually takes when no film is chosen yet, as on the upload page.
 */
export function fieldsForNewItem(type: CatalogType, item: CatalogItem, current: { filmStockId?: string | null }): Record<string, string> {
  if (type === 'film') return { filmStockId: item.id }
  if (type === 'lab') return { labId: item.id }
  return !current.filmStockId && item.defaultFilmStockId
    ? { cameraId: item.id, filmStockId: item.defaultFilmStockId }
    : { cameraId: item.id }
}
