export type WorkbookCellValue = string | number | boolean | Date | null | undefined

export type AnalysedWorkbookRow = Record<string, WorkbookCellValue>

export type AnalysedWorkbookSheet = {
  name: string
  description: string
  rows: AnalysedWorkbookRow[]
  percentageColumns?: string[]
  decimalColumns?: string[]
  integerColumns?: string[]
  dataBarColumns?: string[]
}

export type AnalysedWorkbookData = {
  title: string
  organisation: string
  survey: string
  scope: string
  generatedAt: Date
  summary: AnalysedWorkbookRow[]
  sheets: AnalysedWorkbookSheet[]
}

const COLOURS = {
  navy: 'FF0D2342',
  teal: 'FF1BBFB0',
  paleTeal: 'FFE8F8F6',
  paleBlue: 'FFF2F7FB',
  border: 'FFD8E3ED',
  text: 'FF0D2342',
  muted: 'FF6F819B',
  white: 'FFFFFFFF',
}

function normaliseCellValue(value: WorkbookCellValue): WorkbookCellValue {
  if (value == null) return ''
  if (value instanceof Date) return value
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  return String(value)
}

function safeSheetName(name: string): string {
  return name.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31) || 'Analysis'
}

function setColumnWidths(worksheet: any, headers: string[], rows: AnalysedWorkbookRow[]) {
  worksheet.columns = headers.map((header) => {
    const longest = rows.reduce((length, row) => {
      const value = normaliseCellValue(row[header])
      const text = value instanceof Date ? value.toISOString() : String(value)
      return Math.max(length, text.length)
    }, header.length)

    return {
      key: header,
      width: Math.min(Math.max(longest + 2, 12), header.includes('Question') ? 52 : 34),
    }
  })
}

function styleTitleRows(worksheet: any, lastColumn: string, title: string, description: string) {
  worksheet.mergeCells(`A1:${lastColumn}1`)
  worksheet.mergeCells(`A2:${lastColumn}2`)
  const titleCell = worksheet.getCell('A1')
  titleCell.value = title
  titleCell.font = { bold: true, size: 18, color: { argb: COLOURS.white } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS.navy } }
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' }
  worksheet.getRow(1).height = 32

  const descriptionCell = worksheet.getCell('A2')
  descriptionCell.value = description
  descriptionCell.font = { size: 10, color: { argb: COLOURS.muted } }
  descriptionCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS.paleBlue } }
  descriptionCell.alignment = { vertical: 'middle', wrapText: true }
  worksheet.getRow(2).height = 30
}

function styleDataSheet(worksheet: any, sheet: AnalysedWorkbookSheet) {
  const rows = sheet.rows
  const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Status']
  setColumnWidths(worksheet, headers, rows)
  const lastColumn = worksheet.getColumn(headers.length).letter
  styleTitleRows(worksheet, lastColumn, sheet.name, sheet.description)

  const headerRowNumber = 4
  const headerRow = worksheet.getRow(headerRowNumber)
  headerRow.values = headers
  headerRow.height = 26
  headerRow.eachCell((cell: any) => {
    cell.font = { bold: true, color: { argb: COLOURS.white } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS.navy } }
    cell.alignment = { vertical: 'middle', wrapText: true }
    cell.border = { bottom: { style: 'thin', color: { argb: COLOURS.teal } } }
  })

  if (rows.length === 0) {
    worksheet.getCell('A5').value = 'No data available for the selected scope.'
    worksheet.getCell('A5').font = { italic: true, color: { argb: COLOURS.muted } }
  } else {
    rows.forEach((row, rowIndex) => {
      const excelRow = worksheet.getRow(headerRowNumber + rowIndex + 1)
      excelRow.values = headers.map((header) => normaliseCellValue(row[header]))
      excelRow.alignment = { vertical: 'top', wrapText: true }
      if (rowIndex % 2 === 1) {
        excelRow.eachCell((cell: any) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS.paleBlue } }
        })
      }
      excelRow.eachCell((cell: any) => {
        cell.border = { bottom: { style: 'hair', color: { argb: COLOURS.border } } }
      })
    })

    worksheet.autoFilter = { from: `A${headerRowNumber}`, to: `${lastColumn}${headerRowNumber}` }
  }

  const finalRow = Math.max(headerRowNumber + rows.length, headerRowNumber + 1)
  const percentageColumns = new Set(sheet.percentageColumns || [])
  const decimalColumns = new Set(sheet.decimalColumns || [])
  const integerColumns = new Set(sheet.integerColumns || [])

  headers.forEach((header, index) => {
    const column = worksheet.getColumn(index + 1)
    if (percentageColumns.has(header)) column.numFmt = '0.0%'
    if (decimalColumns.has(header)) column.numFmt = '0.00'
    if (integerColumns.has(header)) column.numFmt = '0'
  })

  ;(sheet.dataBarColumns || []).forEach((header) => {
    const index = headers.indexOf(header)
    if (index < 0 || rows.length === 0) return
    const letter = worksheet.getColumn(index + 1).letter
    worksheet.addConditionalFormatting({
      ref: `${letter}${headerRowNumber + 1}:${letter}${finalRow}`,
      rules: [{
        type: 'dataBar',
        cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 1 }],
        color: COLOURS.teal,
        showValue: true,
      }],
    })
  })

  worksheet.views = [{ state: 'frozen', ySplit: headerRowNumber }]
  worksheet.pageSetup = {
    orientation: headers.length > 7 ? 'landscape' : 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  }
  worksheet.headerFooter.oddFooter = '&LCultureXe analysed export&RPage &P of &N'
}

function addExecutiveSummary(workbook: any, data: AnalysedWorkbookData) {
  const worksheet = workbook.addWorksheet('Executive Summary', {
    properties: { tabColor: { argb: COLOURS.teal } },
  })
  worksheet.columns = [{ width: 34 }, { width: 26 }, { width: 72 }]
  styleTitleRows(
    worksheet,
    'C',
    data.title,
    'Presentation-ready survey results for the selected CultureXe reporting scope.',
  )

  const metadata = [
    ['Organisation', data.organisation],
    ['Survey', data.survey],
    ['Analysis scope', data.scope],
    ['Generated', data.generatedAt],
  ]
  metadata.forEach(([label, value], index) => {
    const row = worksheet.getRow(index + 4)
    row.values = [label, value]
    row.getCell(1).font = { bold: true, color: { argb: COLOURS.text } }
    row.getCell(2).font = { color: { argb: COLOURS.muted } }
    if (value instanceof Date) row.getCell(2).numFmt = 'dd mmm yyyy, hh:mm'
  })

  const summaryHeaderRow = 9
  const headers = data.summary.length > 0 ? Object.keys(data.summary[0]) : ['Metric', 'Value']
  const header = worksheet.getRow(summaryHeaderRow)
  header.values = headers
  header.eachCell((cell: any) => {
    cell.font = { bold: true, color: { argb: COLOURS.white } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS.navy } }
  })
  data.summary.forEach((summaryRow, index) => {
    const row = worksheet.getRow(summaryHeaderRow + index + 1)
    row.values = headers.map((key) => normaliseCellValue(summaryRow[key]))
    row.alignment = { vertical: 'top', wrapText: true }
    if (index % 2 === 1) {
      row.eachCell((cell: any) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS.paleBlue } }
      })
    }
  })
  worksheet.views = [{ state: 'frozen', ySplit: summaryHeaderRow }]
  worksheet.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
  worksheet.headerFooter.oddFooter = '&LCultureXe analysed export&RPage &P of &N'
}

export async function createAnalysedWorkbook(
  data: AnalysedWorkbookData,
): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'CultureXe'
  workbook.lastModifiedBy = 'CultureXe'
  workbook.created = data.generatedAt
  workbook.modified = data.generatedAt
  workbook.subject = `${data.survey} analysed survey results`
  workbook.title = data.title
  workbook.company = 'CultureXe'
  workbook.calcProperties.fullCalcOnLoad = true

  addExecutiveSummary(workbook, data)
  data.sheets.forEach((sheet, index) => {
    const worksheet = workbook.addWorksheet(safeSheetName(sheet.name), {
      properties: { tabColor: { argb: index % 2 === 0 ? COLOURS.teal : COLOURS.navy } },
    })
    styleDataSheet(worksheet, sheet)
  })

  return workbook.xlsx.writeBuffer() as Promise<ArrayBuffer>
}
