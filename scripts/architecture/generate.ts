import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { Project } from 'ts-morph'

const generatorDirectory = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(generatorDirectory, '../..')
const outputFile = path.join(root, 'docs/application.md')

const posix = (value: string) => value.split(path.sep).join('/')
const relative = (value: string) => posix(path.relative(root, value))
const unique = <T>(values: T[]) => [...new Set(values)]
const code = (value: string) => `\`${value.replaceAll('`', '\\`')}\``
const title = (value: string) => value
  .replace(/\.[^.]+$/, '')
  .replace(/^\d+_?/, '')
  .replace(/[-_]+/g, ' ')
  .replace(/\b\w/g, (character) => character.toUpperCase())

async function filesBelow(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(entries
    .filter((entry) => !['.git', 'node_modules', 'dist', '.vercel', '.temp'].includes(entry.name))
    .map((entry) => {
    const fullPath = path.join(directory, entry.name)
    return entry.isDirectory() ? filesBelow(fullPath) : Promise.resolve([fullPath])
    }))
  return nested.flat().sort()
}

async function read(file: string) {
  return readFile(file, 'utf8')
}

function markdownTable(headers: string[], rows: string[][]) {
  const safe = (value: string) => value.replaceAll('|', '\\|').replaceAll('\n', '<br>')
  return [
    `| ${headers.map(safe).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map((value) => safe(value)).join(' | ')} |`),
  ].join('\n')
}

function apiPath(file: string) {
  const withoutExtension = relative(file).replace(/\.ts$/, '')
  return `/${withoutExtension.replace(/\/index$/, '')}`
}

function methods(source: string) {
  return unique([...source.matchAll(/request\.method\s*===?\s*['"]([A-Z]+)['"]/g)].map((match) => match[1]))
}

function sqlIdentifiers(sql: string, expression: RegExp) {
  return unique([...sql.matchAll(expression)].map((match) => match[1].toLowerCase())).sort()
}

function tableNameFromPolicyMatch(match: RegExpMatchArray) {
  return (match[2] || '').toLowerCase()
}

async function generate() {
  const packageJson = JSON.parse(await read(path.join(root, 'package.json'))) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const environmentExample = await read(path.join(root, '.env.example')).catch(() => '')
  const sourceFiles = (await filesBelow(path.join(root, 'src')))
    .filter((file) => /\.(?:ts|tsx|js|jsx)$/.test(file))
  const apiFiles = (await filesBelow(path.join(root, 'api')))
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
  const sharedFiles = (await filesBelow(path.join(root, 'shared')))
    .filter((file) => /\.(?:ts|js)$/.test(file))
  const migrationFiles = (await filesBelow(path.join(root, 'supabase/migrations')))
    .filter((file) => file.endsWith('.sql'))
  const validatorFiles = (await filesBelow(path.join(root, 'supabase/validators')))
    .filter((file) => file.endsWith('.sql'))
  const testFiles = (await filesBelow(root))
    .filter((file) => !file.includes('/node_modules/') && /(?:\.test\.[jt]sx?|\/validators\/.*\.sql)$/.test(posix(file)))

  const project = new Project({
    tsConfigFilePath: path.join(root, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: true,
  })
  project.addSourceFilesAtPaths([
    path.join(root, 'src/**/*.{ts,tsx,js,jsx}'),
    path.join(root, 'api/**/*.ts'),
    path.join(root, 'shared/**/*.ts'),
  ])

  const allApplicationFiles = [...sourceFiles, ...apiFiles, ...sharedFiles]
  const applicationText = (await Promise.all(allApplicationFiles.map(read))).join('\n')
  const appSource = await read(path.join(root, 'src/App.jsx'))

  const routeRows = [...appSource.matchAll(/<Route\s+path="([^"]+)"([\s\S]*?)(?=<Route\s+path=|<\/Routes>)/g)]
    .map((match) => {
      const block = match[2]
      const element = block.match(/element=\{?<([A-Z][A-Za-z0-9]*)/)?.[1] || 'Inline route tree'
      const roles = block.match(/requiredRole=\{\[([^\]]+)\]\}/)?.[1]
        ?.replaceAll(/['"\s]/g, '')
        .split(',')
        .filter(Boolean)
        .join(', ') || 'Public or token-scoped'
      const guards = [block.includes('<ProtectedRoute') && 'ProtectedRoute', block.includes('<RequireMfa') && 'MFA']
        .filter(Boolean).join(', ') || 'None'
      return [code(match[1]), code(element), roles, guards]
    })

  const apiRows = await Promise.all(apiFiles.map(async (file) => {
    const source = await read(file)
    const detectedMethods = methods(source)
    return [code(apiPath(file)), detectedMethods.length ? detectedMethods.map(code).join(', ') : 'Handler-defined', code(relative(file))]
  }))

  const featureRoot = path.join(root, 'src/features')
  const featureDirectories = (await readdir(featureRoot, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(featureRoot, entry.name))
    .sort()
  const featureRows = await Promise.all(featureDirectories.map(async (directory) => {
    const files = (await filesBelow(directory)).filter((file) => /\.(?:ts|tsx|js|jsx)$/.test(file))
    const count = (segment: string) => files.filter((file) => posix(file).includes(`/${segment}/`)).length
    return [code(path.basename(directory)), String(files.length), String(count('pages')), String(count('components')), String(count('hooks')), String(count('services'))]
  }))

  const featureEdges = new Set<string>()
  for (const sourceFile of project.getSourceFiles()) {
    const sourcePath = relative(sourceFile.getFilePath())
    const sourceFeature = sourcePath.match(/^src\/features\/([^/]+)/)?.[1]
    if (!sourceFeature) continue
    for (const declaration of sourceFile.getImportDeclarations()) {
      const specifier = declaration.getModuleSpecifierValue()
      const targetFeature = specifier.match(/(?:^@\/|^\.\.\/|^)features\/([^/]+)/)?.[1]
        || declaration.getModuleSpecifierSourceFile()?.getFilePath().replaceAll('\\', '/').match(/\/src\/features\/([^/]+)/)?.[1]
      if (targetFeature && targetFeature !== sourceFeature) featureEdges.add(`${sourceFeature}|${targetFeature}`)
    }
  }

  const migrationSources = await Promise.all(migrationFiles.map(read))
  const sql = migrationSources.join('\n')
  const publicSchema = '(?:"?public"?\\.)?'
  const tables = sqlIdentifiers(sql, new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${publicSchema}"?([a-zA-Z_][\\w]*)"?`, 'gi'))
  const functions = sqlIdentifiers(sql, new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${publicSchema}"?([a-zA-Z_][\\w]*)"?`, 'gi'))
  const triggers = sqlIdentifiers(sql, /create\s+trigger\s+"?([a-zA-Z_][\w]*)"?/gi)
  const rlsTables = sqlIdentifiers(sql, new RegExp(`alter\\s+table\\s+(?:only\\s+)?${publicSchema}"?([a-zA-Z_][\\w]*)"?\\s+enable\\s+row\\s+level\\s+security`, 'gi'))
  const policyMatches = [...sql.matchAll(new RegExp(`create\\s+policy\\s+(?:"([^"]+)"|([a-zA-Z_][\\w\\s-]*?))\\s+on\\s+${publicSchema}"?([a-zA-Z_][\\w]*)"?`, 'gi'))]
  const policies = policyMatches.map((match) => ({
    name: match[1] || match[2].trim(),
    table: (match[3] || tableNameFromPolicyMatch(match)).toLowerCase(),
  }))
  const policyCounts = new Map<string, number>()
  policies.forEach(({ table }) => policyCounts.set(table, (policyCounts.get(table) || 0) + 1))
  const tableRows = tables.map((table) => [code(table), rlsTables.includes(table) ? 'Yes' : 'Not detected', String(policyCounts.get(table) || 0)])

  const environmentKeys = unique([
    ...[...applicationText.matchAll(/(?:process\.env\.|import\.meta\.env\.)([A-Z][A-Z0-9_]*)/g)].map((match) => match[1]),
    ...[...applicationText.matchAll(/\benv\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g)].map((match) => match[1]),
    ...[...environmentExample.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]),
  ]).sort()
  const errorCodes = unique([...applicationText.matchAll(/['"]((?:CXE-[A-Z]+-\d{3})|(?:CX\d{3}))['"]/g)].map((match) => match[1])).sort()
  const postmarkFiles = apiFiles.filter((file) => file.includes('/email/') || file.includes('/webhooks/') || file.includes('/surveys/'))
  const postmarkRows = (await Promise.all(postmarkFiles.map(async (file) => ({ file, source: await read(file) }))))
    .filter(({ source }) => /postmark|sendPostmark|sendWithTemplate|TemplateAlias/i.test(source))
    .map(({ file, source }) => [
      code(relative(file)),
      unique([...source.matchAll(/(?:tag|Tag)\s*:\s*['"]([^'"]+)['"]/g)].map((match) => code(match[1]))).join(', ') || 'Not statically declared',
    ])

  const dependencies = Object.entries(packageJson.dependencies || {}).sort(([a], [b]) => a.localeCompare(b))
  const devDependencies = Object.entries(packageJson.devDependencies || {}).sort(([a], [b]) => a.localeCompare(b))
  const dependencyRows = dependencies.map(([name, version]) => [code(name), code(version), 'Runtime'])
    .concat(devDependencies.map(([name, version]) => [code(name), code(version), 'Development']))

  const migrationRows = migrationFiles.map((file) => {
    const name = path.basename(file, '.sql')
    const match = name.match(/^(\d+)_?(.*)$/)
    return [code(match?.[1] || 'Unversioned'), title(match?.[2] || name), code(relative(file))]
  })
  const validatorRows = validatorFiles.map((file) => [title(path.basename(file, '.sql').replace(/^validate_/, '')), code(relative(file))])

  const featureDiagram = [...featureEdges].sort().map((edge) => {
    const [from, to] = edge.split('|')
    return `  ${from.replaceAll('-', '_')} --> ${to.replaceAll('-', '_')}`
  }).join('\n') || '  application --> features'

  const sections = [
    '# CultureXe — Generated Application Architecture',
    '',
    '> This document is generated deterministically from the CultureXe repository. Do not edit it directly; update the source code or generator and run `npm run docs:architecture`.',
    '',
    '## Table of Contents',
    '',
    '- [System Overview](#system-overview)',
    '- [Runtime Architecture](#runtime-architecture)',
    '- [Technology Stack](#technology-stack)',
    '- [Application Routes](#application-routes)',
    '- [Feature Modules](#feature-modules)',
    '- [Server API](#server-api)',
    '- [Database and Row-Level Security](#database-and-row-level-security)',
    '- [Database Functions and Triggers](#database-functions-and-triggers)',
    '- [Schema Migration History](#schema-migration-history)',
    '- [Email and Webhook Surfaces](#email-and-webhook-surfaces)',
    '- [Error Handling](#error-handling)',
    '- [Environment Configuration](#environment-configuration)',
    '- [Tests and Database Validators](#tests-and-database-validators)',
    '- [Source Inventory](#source-inventory)',
    '',
    '## System Overview',
    '',
    'CultureXe is a multi-tenant culture-assessment platform with consultant and client portals, token-scoped survey participation, organisation-scoped administration, analytics, email delivery, realtime updates, and automated issue reporting.',
    '',
    '**Core operational hierarchy:** Organisation → Survey → Respondent assignment → Response → Aggregate analytics',
    '',
    'The browser application is built with React and Vite. Server operations run through Vercel API functions. Authentication, PostgreSQL data, storage, row-level security, database functions, and realtime delivery are provided through Supabase. Transactional email and delivery engagement events use Postmark.',
    '',
    '## Runtime Architecture',
    '',
    '```mermaid',
    'flowchart LR',
    '  Browser[React browser application] --> Vercel[Vercel API functions]',
    '  Browser --> SupabaseAuth[Supabase Auth]',
    '  Browser --> SupabaseData[Supabase PostgreSQL and Realtime]',
    '  Browser --> Storage[Supabase Storage]',
    '  Vercel --> SupabaseData',
    '  Vercel --> Storage',
    '  Vercel --> Postmark[Postmark email]',
    '  Postmark --> Webhook[Postmark webhook API]',
    '  Webhook --> SupabaseData',
    '  Cron[Vercel scheduled jobs] --> Vercel',
    '```',
    '',
    `The repository currently contains **${sourceFiles.length} frontend source files**, **${apiFiles.length} server TypeScript files**, **${migrationFiles.length} database migrations**, and **${validatorFiles.length} SQL validators**.`,
    '',
    '## Technology Stack',
    '',
    markdownTable(['Package', 'Version', 'Scope'], dependencyRows),
    '',
    '## Application Routes',
    '',
    'Routes are extracted from `src/App.jsx`. Role and MFA requirements are reported when they are statically present in the route tree.',
    '',
    markdownTable(['Route', 'Entry component', 'Roles', 'Guards'], routeRows),
    '',
    '## Feature Modules',
    '',
    markdownTable(['Feature', 'Files', 'Pages', 'Components', 'Hooks', 'Services'], featureRows),
    '',
    '### Cross-feature imports',
    '',
    '```mermaid',
    'flowchart LR',
    featureDiagram,
    '```',
    '',
    'Only imports that cross feature boundaries are included. Shared components, contexts, and libraries remain application-level dependencies.',
    '',
    '## Server API',
    '',
    'Each entry represents a deployable or supporting server module under `api/`. HTTP methods are included when they can be detected statically.',
    '',
    markdownTable(['Endpoint', 'Detected methods', 'Source'], apiRows),
    '',
    '### Scheduled operations',
    '',
    markdownTable(['Path', 'Schedule'], [['`/api/cron/survey-reminders`', '`*/5 * * * *`']]),
    '',
    '## Database and Row-Level Security',
    '',
    `The migration history defines **${tables.length} detected application tables**, **${rlsTables.length} RLS-enabled tables**, and **${policies.length} named policies**.`,
    '',
    markdownTable(['Table', 'RLS enabled', 'Detected policies'], tableRows),
    '',
    'RLS status is reported from explicit `ENABLE ROW LEVEL SECURITY` statements in committed migrations. Access must still be reviewed whenever a policy, security-definer function, or role grant changes.',
    '',
    '## Database Functions and Triggers',
    '',
    '### Functions',
    '',
    functions.length ? functions.map((name) => `- ${code(`public.${name}`)}`).join('\n') : 'No functions detected.',
    '',
    '### Triggers',
    '',
    triggers.length ? triggers.map((name) => `- ${code(name)}`).join('\n') : 'No triggers detected.',
    '',
    '## Schema Migration History',
    '',
    markdownTable(['Version', 'Purpose derived from filename', 'Source'], migrationRows),
    '',
    '## Email and Webhook Surfaces',
    '',
    'Postmark-related modules and their statically declared tags:',
    '',
    postmarkRows.length ? markdownTable(['Module', 'Tags'], postmarkRows) : 'No Postmark modules detected.',
    '',
    'Email engagement events are received through the Postmark webhook endpoint and stored as aggregate-safe delivery analytics. Template configuration and secrets remain external deployment configuration.',
    '',
    '## Error Handling',
    '',
    `The shared error catalogue currently defines **${errorCodes.length} detected application error codes**:`,
    '',
    errorCodes.map((value) => `- ${code(value)}`).join('\n'),
    '',
    'Frontend errors are normalised before display. Handled errors, uncaught runtime errors, rejected promises, failed HTTP responses, failed resources, and React render failures feed the authenticated automatic issue-reporting workflow. Automatic reports are deduplicated by fingerprint and do not send reporter emails.',
    '',
    '## Environment Configuration',
    '',
    'Only environment-variable names are documented. Values and secrets are never read or written by the generator.',
    '',
    environmentKeys.length ? environmentKeys.map((value) => `- ${code(value)}`).join('\n') : 'No environment keys detected.',
    '',
    '## Tests and Database Validators',
    '',
    `The repository contains **${testFiles.length} detected automated test or validator files**.`,
    '',
    '### Application tests',
    '',
    testFiles.filter((file) => !file.includes('/supabase/validators/')).map((file) => `- ${code(relative(file))}`).join('\n') || 'No application tests detected.',
    '',
    '### Database validators',
    '',
    validatorRows.length ? markdownTable(['Validator', 'Source'], validatorRows) : 'No database validators detected.',
    '',
    '## Source Inventory',
    '',
    markdownTable(['Area', 'Count'], [
      ['Frontend source files', String(sourceFiles.length)],
      ['Feature modules', String(featureDirectories.length)],
      ['Server TypeScript files', String(apiFiles.length)],
      ['Supabase migrations', String(migrationFiles.length)],
      ['Supabase validators', String(validatorFiles.length)],
      ['Database tables detected', String(tables.length)],
      ['Database functions detected', String(functions.length)],
      ['Database triggers detected', String(triggers.length)],
      ['Environment keys detected', String(environmentKeys.length)],
      ['Error codes detected', String(errorCodes.length)],
    ]),
    '',
    '---',
    '',
    'Generated by `scripts/architecture/generate.ts`.',
    '',
  ]

  await mkdir(path.dirname(outputFile), { recursive: true })
  await writeFile(outputFile, sections.join('\n'), 'utf8')
  console.log(`Generated ${relative(outputFile)}`)
}

await generate()
