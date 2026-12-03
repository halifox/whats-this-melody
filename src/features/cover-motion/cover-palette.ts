import { useEffect, useState } from "react"

export type CoverPalette = [number, number, number]

export function useCoverPalette(cover: string | undefined) {
  const [sample, setSample] = useState<{ cover: string; palette: CoverPalette }>()
  useEffect(() => {
    if (!cover) return
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.referrerPolicy = "no-referrer"
    image.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = 1
      const context = canvas.getContext("2d", { willReadFrequently: true })
      if (!context) return
      try {
        context.drawImage(image, 0, 0, 1, 1)
        const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
        if (alpha) setSample({ cover, palette: [red, green, blue] })
      } catch {
        // Some image providers restrict reading artwork pixels.
      }
    }
    image.src = cover
    return () => { image.onload = null }
  }, [cover])
  return sample?.cover === cover ? sample?.palette : undefined
}
