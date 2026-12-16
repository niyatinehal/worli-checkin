import { useEffect, useState, type ReactNode } from 'react'

const photos = [
  ['/img/cottages.jpg', 'The A-frame cottages'],
  ['/img/gate.jpg', 'The front gate'],
  ['/img/grounds.jpg', 'The grounds'],
  ['/img/hall.jpg', 'The main hall'],
  ['/img/dining.jpg', 'Dining'],
]

/** Photo panel on one side, the form on the other. */
export function Shell({ photo, children }: { photo: number; children: ReactNode }) {
  const [shown, setShown] = useState(photo)
  useEffect(() => {
    if (photo === shown) return
    const t = setTimeout(() => setShown(photo), 150)
    return () => clearTimeout(t)
  }, [photo, shown])
  const [src, caption] = photos[shown]
  return (
    <main className="guest">
      <aside className="photo">
        <img src={src} alt={caption} style={{ opacity: photo === shown ? 1 : 0 }} />
        <div className="brand">Worli Cottage</div>
        <div className="cap">{caption}</div>
      </aside>
      <div className="form-col wrap">
        <div className="form-inner">{children}</div>
      </div>
    </main>
  )
}
