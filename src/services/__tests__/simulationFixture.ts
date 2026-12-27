import evidence from '../../../data/demo/mirofish/evidence.json'
import graph from '../../../data/demo/mirofish/graph.json'
import snapshot from '../../../data/demo/mirofish/snapshot.json'
import overlay from '../../../data/demo/mirofish/studio-overlay.json'
import type { MirofishFiles } from '../../adapters/mirofish/files'
import { adaptMirofishDataset } from '../mirofishAdapter'
import { anchors, lanes, sites } from '../scenarioCatalog'

export const fixtureFiles = {
  evidence,
  graph,
  snapshot,
  overlay,
  impactReport: null,
} as unknown as MirofishFiles
export const fixtureCatalog = adaptMirofishDataset(fixtureFiles, { anchors, sites, lanes })
