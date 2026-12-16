import { useEffect } from 'react'
import { Shell } from './Shell'

// If this changes in substance, bump CONSENT_TEXT_VERSION in the submit-checkin function.
const sections = [
  ['What we collect', "Each adult's name, nationality and photo ID. For the person checking in, also a phone number, email, home address, arrival time and signature. We record the IP address and browser used to sign."],
  ['Why', "To meet guest-registration rules and to reach you about your stay. For guests who aren't Indian citizens, we check that each visa is valid for the dates of the stay. We don't use your details for anything else."],
  ['Who can see it', 'Only the hosts of Worli Cottage. Each time a host opens an ID, it is recorded. We may have to show guest records to the authorities if the law requires it.'],
  ['Where it is kept', 'IDs are stored encrypted in a private store in Mumbai, run for us by our hosting provider, Supabase. This site has no ads or trackers.'],
  ['When it is deleted', 'Everything about your stay, including your IDs, is deleted automatically 6 months after check-out.'],
  ['Your choices', 'You can ask to see or correct your details, or ask us to delete them after check-out, by messaging your host.'],
]

export function Privacy() {
  useEffect(() => {
    document.title = 'How we handle your data · Worli Cottage'
  }, [])
  return (
    <Shell photo={0}>
      <h1 className="h1">How we handle your data</h1>
      {sections.map(([title, text]) => <section className="stack-sm" key={title}><h2 className="h2">{title}</h2><p>{text}</p></section>)}
    </Shell>
  )
}
