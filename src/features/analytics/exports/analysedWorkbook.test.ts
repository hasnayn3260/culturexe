import assert from 'node:assert/strict'
import test from 'node:test'

import ExcelJS from 'exceljs'

import { createAnalysedWorkbook } from './analysedWorkbook.ts'

test('creates a formatted analysed workbook with native numeric values', async () => {
  const generatedAt = new Date('2026-12-03T08:00:00.000Z')
  const buffer = await createAnalysedWorkbook({
    title: 'CultureXe Analysed Survey Results',
    organisation: 'Example organisation',
    survey: 'Example survey',
    scope: 'Organisation-wide',
    generatedAt,
    summary: [{ Metric: 'Completion rate', Value: 0.75, Notes: 'Three of four.' }],
    sheets: [{
      name: 'Question Analysis',
      description: 'Per-question statistics.',
      rows: [{ Question: 'Q1', Mean: 4.25, Favourable: 0.75, Answers: 4 }],
      percentageColumns: ['Favourable'],
      decimalColumns: ['Mean'],
      integerColumns: ['Answers'],
      dataBarColumns: ['Favourable'],
    }],
  })

  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)

  assert.deepEqual(
    workbook.worksheets.map((worksheet) => worksheet.name),
    ['Executive Summary', 'Question Analysis'],
  )

  const analysis = workbook.getWorksheet('Question Analysis')
  assert.ok(analysis)
  assert.equal(analysis.getCell('B5').value, 4.25)
  assert.equal(analysis.getCell('C5').value, 0.75)
  assert.equal(analysis.getColumn(3).numFmt, '0.0%')
  assert.equal(analysis.getColumn(2).numFmt, '0.00')
  const view = analysis.views[0]
  assert.ok(view?.state === 'frozen', 'Expected the analysis worksheet to have frozen panes.')
  assert.equal(view.ySplit, 4)
  assert.ok(analysis.autoFilter)
})
