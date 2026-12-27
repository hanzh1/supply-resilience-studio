import evidence from '../../../data/mock/mirofish/evidence.json'
import graph from '../../../data/mock/mirofish/graph.json'
import snapshot from '../../../data/mock/mirofish/snapshot.json'
import overlay from '../../../data/mock/mirofish/overlay.json'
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
