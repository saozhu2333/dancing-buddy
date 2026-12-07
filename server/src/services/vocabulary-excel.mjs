import { promisify } from 'node:util'
import multer from 'multer'
import yauzl from 'yauzl'
import { readSheet } from 'read-excel-file/node'
import XLSX from 'xlsx'
import { RequestError } from '../lib/request-error.mjs'

const openZip = promisify(yauzl.fromBuffer)
export const wordLimit = 10000
const upload = multer({ limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 0 } }).single('file')

export function uploadWorkbook(request, response, next) {
  upload(request, response, error => {
    if (error) return next(new RequestError(400, '请上传一个不超过 4 MB 的 Excel 文件'))
    next()
  })
}

async function checkWorkbook(buffer) {
  const zip = await openZip(buffer, { lazyEntries: true })
  let declaredSize = 0
  const names = new Set()
  try {
    if (zip.entryCount > 128) throw new Error('too many parts')
    for await (const entry of zip.eachEntry()) {
      declaredSize += entry.uncompressedSize
      if (declaredSize > 6 * 1024 * 1024 || names.has(entry.fileName)) throw new Error('invalid archive size')
      names.add(entry.fileName)
      if (entry.fileName.endsWith('/')) continue
      const stream = await promisify(zip.openReadStream.bind(zip))(entry)
      const xml = /\.(?:xml|rels)$/i.test(entry.fileName)
      const chunks = []
      for await (const chunk of stream) if (xml) chunks.push(chunk)
      if (!xml) continue
      const content = Buffer.concat(chunks).toString('utf8')
      if (/<!DOCTYPE/i.test(content)) throw new Error('invalid XML')
      for (const [, column, row] of content.matchAll(/<(?:[\w.-]+:)?c\s[^>]*?\br\s*=\s*["']([A-Z]+)(\d+)["']/gi)) {
        if (column.length > 1 || Number(row) > wordLimit + 20) throw new Error('worksheet out of bounds')
      }
    }
  } finally {
    zip.close()
  }
}

export async function readVocabularyWorkbook(file) {
  if (!file || !/\.xlsx$/i.test(file.originalname)) throw new RequestError(400, '请选择 .xlsx 文件')
  let rows
  try {
    await checkWorkbook(file.buffer)
    rows = await readSheet(file.buffer, '词汇')
  } catch {
    throw new RequestError(400, '无法读取 Excel。请使用下载的模板，并保留「词汇」工作表。')
  }
  const words = readRows(rows, '词汇')
  if (!words.length) throw new RequestError(400, '工作表中没有可导入的单词')
  return words
}

function readRows(rows, sheet) {
  const headerIndex = rows.slice(0, 10).findIndex(row => row.some((cell, index) => cell === '英文' && row[index + 1] === '中文释义'))
  if (headerIndex === -1) throw new RequestError(400, `「${sheet}」缺少「英文」和「中文释义」表头`)
  const column = rows[headerIndex].indexOf('英文')
  const partColumn = rows[headerIndex].indexOf('词性')
  const words = rows.slice(headerIndex + 1).flatMap((row, index) => {
    const [english, chinese] = row.slice(column, column + 2)
    if ([english, chinese].every(value => value == null || (typeof value === 'string' && !value.trim()))) return []
    return [{ english, chinese, part: partColumn < 0 ? null : row[partColumn], label: `「${sheet}」第 ${headerIndex + index + 2} 行` }]
  })
  if (words.length > wordLimit) throw new RequestError(400, `「${sheet}」最多可导入 ${wordLimit} 个词`)
  return words
}

function filenameOf(name) {
  if (!/^[\x00-\xff]+$/.test(name)) return name
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(name, 'latin1')) }
  catch { return name }
}

export function readLibraryWorkbook(file) {
  if (!file || !/\.xls$/i.test(file.originalname)) throw new RequestError(400, '请选择 .xls 词库文件')
  const name = filenameOf(file.originalname).replace(/\.xls$/i, '')
  let workbook
  try {
    if (file.buffer.subarray(0, 8).toString('hex') !== 'd0cf11e0a1b11ae1') throw new Error('Expected binary XLS')
    workbook = XLSX.read(file.buffer, { sheetRows: wordLimit + 12, cellFormula: false })
  } catch {
    throw new RequestError(400, '无法读取 Excel 97–2003 工作簿，请使用 .xls 词库模板')
  }
  if (!workbook.SheetNames.length || workbook.SheetNames.length > 32) {
    throw new RequestError(400, '每个 .xls 工作簿须包含 1–32 个子分类工作表')
  }
  const banks = workbook.SheetNames.map(sheetName => {
    const sheet = workbook.Sheets[sheetName]
    const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'] || 'A1')
    if (range.e.c >= 32 || range.e.r > wordLimit + 10) {
      throw new RequestError(400, `「${sheetName}」超出词库工作表的大小限制`)
    }
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: true, defval: null, range: { s: { r: 0, c: 0 }, e: range.e } })
    return { name: sheetName, words: readRows(rows, sheetName) }
  })
  return { name, banks }
}
