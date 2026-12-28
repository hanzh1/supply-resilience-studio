import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { buildRecentNewsEvents } from '../../services/newsSnapshotService'
import { anchors, lanes } from '../../services/scenarioCatalog'
import { CompactEventCard } from './CompactEventCard'

it('keeps avoidance types visible, shares via tooltips and limits manual options to details', () => {
  const ids = Object.keys(anchors).slice(0, 3)
  const event = { ...buildRecentNewsEvents(lanes)[0], avoidance: [ids[0]], suggestions: [ids[1]], manualAvoidance: [ids[2]] }
  const render = (detailsOpen: boolean) => renderToStaticMarkup(
    <CompactEventCard event={event} lanes={lanes} language="zh" checked compact detailsOpen={detailsOpen}
      avoided={[ids[2]]} sharedCounts={new Map(ids.map(id => [id, 2]))}
      toggleAvoid={vi.fn()} toggle={vi.fn()} expand={vi.fn()} onHover={vi.fn()} onOpenModel={vi.fn()} />
  )
  const compact = render(false)
  expect(compact).toContain('自动避让')
  expect(compact).toContain('建议避让')
  expect(compact).not.toContain('手动避让')
  expect(compact.match(/title="共享避让：2/g)).toHaveLength(2)
  expect(compact.replace(/<[^>]+>/g, '')).not.toContain('共享避让')
  expect(render(true)).toMatch(/checked=""\s*\/>手动避让/)
})
