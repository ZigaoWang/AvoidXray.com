'use client'

import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import type { CameraOption, CatalogItem } from '@/components/useCatalog'
import type { FilmStockOption } from '@/lib/filmSearch'
import type { Album } from './types'

async function getList<T>(url: string): Promise<T[]> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(url)
  const data = await res.json()
  if (!Array.isArray(data)) throw new Error(url)
  return data
}

/**
 * The lists the upload form picks from: cameras and films together, and the
 * owner's albums apart.
 *
 * A failed request is kept as a failure with a way to ask again. It used to
 * become an empty list, so the pickers came up blank and the prompt for a
 * missing camera then asked for one that could not be chosen.
 *
 * `onGearLoaded` hears the cameras and films once, when they arrive, so the
 * page can check an id it was handed in the URL against them.
 */
export function useUploadCatalog(
  loadAlbums: boolean,
  onGearLoaded: (cameras: CameraOption[], films: FilmStockOption[]) => void,
) {
  const [cameras, setCameras] = useState<CameraOption[] | null>(null)
  const [films, setFilms] = useState<FilmStockOption[] | null>(null)
  const [gearFailed, setGearFailed] = useState(false)
  const [gearAttempt, setGearAttempt] = useState(0)
  const gearLoaded = useEffectEvent(onGearLoaded)

  useEffect(() => {
    let live = true
    Promise.all([getList<CameraOption>('/api/cameras'), getList<FilmStockOption>('/api/filmstocks')]).then(
      ([cameraList, filmList]) => {
        if (!live) return
        setCameras(cameraList)
        setFilms(filmList)
        gearLoaded(cameraList, filmList)
      },
      () => { if (live) setGearFailed(true) },
    )
    return () => { live = false }
  }, [gearAttempt])

  const [albums, setAlbums] = useState<Album[] | null>(null)
  const [albumsFailed, setAlbumsFailed] = useState(false)
  const [albumsAttempt, setAlbumsAttempt] = useState(0)

  useEffect(() => {
    if (!loadAlbums) return
    let live = true
    getList<Album>('/api/albums').then(
      list => { if (live) setAlbums(list) },
      () => { if (live) setAlbumsFailed(true) },
    )
    return () => { live = false }
  }, [loadAlbums, albumsAttempt])

  const retryGear = useCallback(() => { setGearFailed(false); setGearAttempt(n => n + 1) }, [])
  const retryAlbums = useCallback(() => { setAlbumsFailed(false); setAlbumsAttempt(n => n + 1) }, [])

  /** A camera or film just added to the catalog, so its picker can show it. */
  const addItem = useCallback((type: 'camera' | 'film', item: CatalogItem) => {
    if (type === 'camera') {
      setCameras(list => (list?.some(c => c.id === item.id) ? list : [...(list ?? []), item]))
    } else {
      // The API answers with the whole film; CatalogItem names the part every type shares.
      setFilms(list => (list?.some(f => f.id === item.id) ? list : [...(list ?? []), item as CatalogItem & FilmStockOption]))
    }
  }, [])

  return { cameras, films, gearFailed, retryGear, albums, albumsFailed, retryAlbums, addItem }
}
