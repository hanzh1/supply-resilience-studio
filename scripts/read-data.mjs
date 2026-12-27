import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mirofishFiles, validateDataset } from '../src/contracts/mirofishDataset.mjs'

// Both doctor and data:sync validate the exact file selected for each role.
export function readBusinessFile(role, path) {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    if (role === 'news' || role === 'scenario') {
      const fields =
        role === 'news'
          ? ['events', 'extraSources', 'watchlistTemplates']
          : ['avoidanceIds', 'topLanes', 'warehouses', 'strategies']
      for (const field of fields) {
        if (!Array.isArray(value?.[field])) throw new Error(`expected an array at ${field}`)
      }
      if (role === 'news' && (!value.window?.start || !value.window?.end))
        throw new Error('missing news window')
    } else if (!Array.isArray(value)) {
      throw new Error('expected an array')
    }
    return value
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error.message}`)
  }
}

export function readMirofishInputs(dir) {
  function read(role, optional = false) {
    const path = join(dir, mirofishFiles[role])
    try {
      const content = readFileSync(path, 'utf8')
      return role === 'report' ? content : JSON.parse(content)
    } catch (error) {
      if (optional && error.code === 'ENOENT') return null
      throw new Error(`Cannot read ${path}: ${error.message}`)
    }
  }

  const input = {
    evidence: read('evidence'),
    graph: read('graph'),
    snapshot: read('snapshot'),
    overlay: read('overlay', true),
    report: read('report', true),
  }
  validateDataset(input)
  return input
}
