import { Link } from 'react-router-dom'
import { BackIcon } from '../components/Icons'
import { DriveTileIcon } from '../components/TileIcons'

/** IE shared Drive folder. Placeholder until the folder owner agrees to share it on the site. */
export default function Drive() {
  return (
    <main className="page narrow">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <section className="card drive-soon">
        <span className="drive-soon-icon"><DriveTileIcon /></span>
        <h1 className="h1">Drive</h1>
        <p className="drive-soon-ar" dir="rtl" lang="ar">بتتوفر قريباً</p>
        <p className="muted">
          Slides, notes and past files from the IE shared folder, browsable and opened right here on the site. Coming soon.
        </p>
      </section>
    </main>
  )
}
