import { Marquee } from '../kit/Marquee'

/**
 * A stop's name on one line, in Anybody at 75% width (the kit's floor for a
 * name: it is never condensed further). A name longer than its room is cut
 * and runs as a marquee.
 */
export function StopName({ text }: { text: string }) {
  return <Marquee className="night-name">{text}</Marquee>
}
